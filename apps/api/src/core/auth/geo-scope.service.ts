import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Types, type Connection } from 'mongoose';
import type { Permission } from '@bijliwala/contracts';
import { NotFoundError } from '../errors/domain-error';
import type { AuthUser, GeoArea } from './auth.types';
import { geoAreaOf } from './guards';

/**
 * Location limits that must ALL hold (AND): the caller's STATE/CITY grants and, for reports, the
 * state or city chosen in the filter. An empty list means "no location limit".
 */
export type GeoAreas = GeoArea[];

/** Address ids are stored as hex strings (contracts `addressSchema`); match ObjectIds as well. */
function idValues(ids: string[]): Array<string | Types.ObjectId> {
  return ids.flatMap((id) => (Types.ObjectId.isValid(id) ? [id, new Types.ObjectId(id)] : [id]));
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Mongo filter: the address at `field` lies in the area (its state or its city is listed). */
export function addressInArea(field: string, area: GeoArea): Record<string, unknown> {
  const or: Record<string, unknown>[] = [];
  if (area.stateIds.length) or.push({ [`${field}.stateId`]: { $in: idValues(area.stateIds) } });
  if (area.cityIds.length) or.push({ [`${field}.cityId`]: { $in: idValues(area.cityIds) } });
  // An area with no ids matches nothing (never "everything").
  return or.length ? { $or: or } : { _id: { $exists: false } };
}

/** Mongo filter: any of the address fields lies in every area. */
export function addressInAreas(fields: string[], areas: GeoAreas): Record<string, unknown> {
  if (areas.length === 0) return {};
  const perArea = areas.map((a) =>
    fields.length === 1 ? addressInArea(fields[0]!, a) : { $or: fields.map((f) => addressInArea(f, a)) },
  );
  return perArea.length === 1 ? perArea[0]! : { $and: perArea };
}

/**
 * Location scoping for admin lists, details and reports (FR-DEP-02, ARCHITECTURE §6.1). Records are
 * placed by address:
 *  - technicians by their permanent or current address, vendors by their registered address;
 *  - sites by their address, and everything that belongs to a site (enquiries, quotations, jobs,
 *    work orders, assignments, attendance) by its site;
 *  - clients by their billing address or any of their sites.
 */
@Injectable()
export class GeoScopeService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  /** The caller's location limit for a permission, as an AND-list (empty = unrestricted). */
  areasFor(user: AuthUser, permission: Permission, extra?: { stateId?: string; cityId?: string }): GeoAreas {
    const areas: GeoAreas = [];
    const own = geoAreaOf(user, permission);
    if (own) areas.push(own);
    if (extra?.cityId) areas.push({ stateIds: [], cityIds: [extra.cityId] });
    else if (extra?.stateId) areas.push({ stateIds: [extra.stateId], cityIds: [] });
    return areas;
  }

  isLimited(user: AuthUser, permission: Permission): boolean {
    return geoAreaOf(user, permission) !== null;
  }

  async siteIds(areas: GeoAreas): Promise<Types.ObjectId[]> {
    const rows = await this.connection
      .collection('company_sites')
      .find(addressInAreas(['address'], areas), { projection: { _id: 1 } })
      .toArray();
    return rows.map((r) => r._id as Types.ObjectId);
  }

  async companyIds(areas: GeoAreas): Promise<Types.ObjectId[]> {
    const [billing, sites] = await Promise.all([
      this.connection
        .collection('companies')
        .find(addressInAreas(['billingAddress'], areas), { projection: { _id: 1 } })
        .toArray(),
      this.connection.collection('company_sites').distinct('companyId', addressInAreas(['address'], areas)),
    ]);
    const ids = new Map<string, Types.ObjectId>();
    for (const r of billing) ids.set(String(r._id), r._id as Types.ObjectId);
    for (const id of sites as Types.ObjectId[]) ids.set(String(id), id);
    return [...ids.values()];
  }

  /** Filter for records that carry a `siteId` (or another site field). Empty object = no limit. */
  async siteFilter(areas: GeoAreas, field = 'siteId'): Promise<Record<string, unknown>> {
    if (areas.length === 0) return {};
    return { [field]: { $in: await this.siteIds(areas) } };
  }

  /** Filter for records that carry a `companyId`. Empty object = no limit. */
  async companyFilter(areas: GeoAreas, field = 'companyId'): Promise<Record<string, unknown>> {
    if (areas.length === 0) return {};
    return { [field]: { $in: await this.companyIds(areas) } };
  }

  /**
   * Filter for enquiries: by site, and public leads (no site yet) by the city name they typed,
   * matched case-insensitively against the city master.
   */
  async enquiryFilter(areas: GeoAreas): Promise<Record<string, unknown>> {
    if (areas.length === 0) return {};
    const cityClauses = areas.map((a) => {
      const or: Record<string, unknown>[] = [];
      if (a.stateIds.length) or.push({ stateId: { $in: idValues(a.stateIds) } });
      if (a.cityIds.length) or.push({ _id: { $in: idValues(a.cityIds) } });
      return or.length ? { $or: or } : { _id: { $exists: false } };
    });
    const [siteIds, cities] = await Promise.all([
      this.siteIds(areas),
      this.connection
        .collection('cities')
        .find({ $and: cityClauses }, { projection: { name: 1 } })
        .toArray(),
    ]);
    const names = cities.map((c) => new RegExp(`^\\s*${escapeRegex(String(c.name))}\\s*$`, 'i'));
    return {
      $or: [
        { siteId: { $in: siteIds } },
        ...(names.length ? [{ siteId: { $exists: false }, 'lead.city': { $in: names } }] : []),
      ],
    };
  }

  professionalFilter(areas: GeoAreas): Record<string, unknown> {
    return addressInAreas(['address', 'currentAddress'], areas);
  }

  vendorFilter(areas: GeoAreas): Record<string, unknown> {
    return addressInAreas(['registeredAddress'], areas);
  }

  /**
   * Detail routes: 404 (never 403, so existence does not leak) when the record does not match the
   * location filter. No-op for an empty filter.
   */
  async assertMatch(
    collection: string,
    id: string,
    filter: Record<string, unknown>,
    entity: string,
  ): Promise<void> {
    if (Object.keys(filter).length === 0) return;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError(entity, id);
    const found = await this.connection
      .collection(collection)
      .countDocuments({ $and: [{ _id: new Types.ObjectId(id) }, filter] }, { limit: 1 });
    if (found === 0) throw new NotFoundError(entity, id);
  }
}
