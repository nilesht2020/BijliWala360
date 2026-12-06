import {
  Body,
  Controller,
  Get,
  Header,
  Injectable,
  Logger,
  Module,
  Param,
  Patch,
  Post,
  Query,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { Schema, Types, type AnyBulkWriteOperation, type Model } from 'mongoose';
import {
  geoCityPatchSchema,
  geoCitySchema,
  geoDistrictPatchSchema,
  geoDistrictSchema,
  geoImportSchema,
  geoListQuerySchema,
  geoPinCodeSchema,
  geoStatePatchSchema,
  geoStateSchema,
  pinCodeSchema,
  slugifyName,
  type GeoCityInput,
  type GeoCityView,
  type GeoDistrictInput,
  type GeoDistrictView,
  type GeoImportInput,
  type GeoImportResult,
  type GeoListQuery,
  type GeoPinCodeInput,
  type GeoPinCodeView,
  type GeoStateInput,
  type GeoStateView,
} from '@bijliwala/contracts';
import { z } from 'zod';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { CurrentUser, Public, RequirePermissions } from '../../core/auth/decorators';
import { escapeRegex } from '../../core/database/query';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { ReqContext } from '../../core/http/request-context';
import { ApiZodBody, createZodDto } from '../../core/http/zod';
import { nameKey, parseGeoCsv, type GeoCsvRow } from './geo-csv';
import { GEO_SEED_CSV, GEO_SEED_STATES, GEO_SEED_VERSION } from './seed-data';

export const GEO_STATE_MODEL = 'GeoState';
export const GEO_DISTRICT_MODEL = 'GeoDistrict';
export const GEO_CITY_MODEL = 'GeoCity';
export const GEO_PIN_MODEL = 'GeoPinCode';

/* ================================================================ schemas (DATABASE §15.2) */

interface Point {
  type: 'Point';
  coordinates: [number, number];
}

export interface GeoStateDoc {
  _id: Types.ObjectId;
  code: string;
  name: string;
  gstStateCode: string;
  isUT: boolean;
  isActive: boolean;
  version: number;
}
export interface GeoDistrictDoc {
  _id: Types.ObjectId;
  stateId: Types.ObjectId;
  name: string;
  nameKey: string;
  isActive: boolean;
  version: number;
}
export interface GeoCityDoc {
  _id: Types.ObjectId;
  stateId: Types.ObjectId;
  districtId: Types.ObjectId;
  name: string;
  nameKey: string;
  slug: string;
  location?: Point;
  isActive: boolean;
  version: number;
}
export interface GeoPinDoc {
  _id: Types.ObjectId;
  pinCode: string;
  stateId: Types.ObjectId;
  districtId: Types.ObjectId;
  cityId?: Types.ObjectId | null;
  location?: Point;
}

const opts = { timestamps: true, versionKey: false } as const;
const pointSchema = new Schema<Point>(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: { type: [Number], required: true },
  },
  { _id: false },
);

const stateSchema = new Schema<GeoStateDoc>(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    gstStateCode: { type: String, required: true },
    isUT: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    version: { type: Number, default: 0 },
  },
  { ...opts, collection: 'states' },
);
stateSchema.index({ code: 1 }, { unique: true });
stateSchema.index({ gstStateCode: 1 }, { unique: true });

const districtSchema = new Schema<GeoDistrictDoc>(
  {
    stateId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    nameKey: { type: String, required: true },
    isActive: { type: Boolean, default: true },
    version: { type: Number, default: 0 },
  },
  { ...opts, collection: 'districts' },
);
districtSchema.index({ stateId: 1, nameKey: 1 }, { unique: true });

const citySchema = new Schema<GeoCityDoc>(
  {
    stateId: { type: Schema.Types.ObjectId, required: true },
    districtId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    nameKey: { type: String, required: true },
    slug: { type: String, required: true },
    location: { type: pointSchema, default: undefined },
    isActive: { type: Boolean, default: true },
    version: { type: Number, default: 0 },
  },
  { ...opts, collection: 'cities' },
);
citySchema.index({ stateId: 1, slug: 1 }, { unique: true });
citySchema.index({ districtId: 1, nameKey: 1 });
citySchema.index({ location: '2dsphere' }, { sparse: true });

const pinSchema = new Schema<GeoPinDoc>(
  {
    pinCode: { type: String, required: true },
    stateId: { type: Schema.Types.ObjectId, required: true },
    districtId: { type: Schema.Types.ObjectId, required: true },
    cityId: { type: Schema.Types.ObjectId, default: null },
    location: { type: pointSchema, default: undefined },
  },
  { ...opts, collection: 'pin_codes' },
);
pinSchema.index({ pinCode: 1 }, { unique: true });
pinSchema.index({ cityId: 1 });

/* ================================================================ views */

const toPoint = (l?: { lat: number; lng: number }): Point | undefined =>
  l ? { type: 'Point', coordinates: [l.lng, l.lat] } : undefined;
const fromPoint = (p?: Point | null) =>
  p?.coordinates ? { lat: p.coordinates[1], lng: p.coordinates[0] } : undefined;

export const toStateView = (s: GeoStateDoc): GeoStateView => ({
  id: s._id.toHexString(),
  code: s.code,
  name: s.name,
  gstStateCode: s.gstStateCode,
  isUT: s.isUT,
  isActive: s.isActive,
  version: s.version,
});
export const toDistrictView = (d: GeoDistrictDoc): GeoDistrictView => ({
  id: d._id.toHexString(),
  stateId: d.stateId.toHexString(),
  name: d.name,
  isActive: d.isActive,
  version: d.version,
});
export const toCityView = (c: GeoCityDoc): GeoCityView => {
  const location = fromPoint(c.location);
  return {
    id: c._id.toHexString(),
    stateId: c.stateId.toHexString(),
    districtId: c.districtId.toHexString(),
    name: c.name,
    slug: c.slug,
    ...(location ? { location } : {}),
    isActive: c.isActive,
    version: c.version,
  };
};

const oid = (id: string, entity: string): Types.ObjectId => {
  if (!Types.ObjectId.isValid(id)) throw new NotFoundError(entity, id);
  return new Types.ObjectId(id);
};
const isDup = (err: unknown) => (err as { code?: number }).code === 11000;

/** Address fields the resolver understands (contracts `addressSchema`). */
export interface AddressLike {
  city?: string;
  state?: string;
  stateCode?: string;
  pincode?: string;
  stateId?: string;
  districtId?: string;
  cityId?: string;
}

/* ================================================================ service */

@Injectable()
export class GeographyService implements OnApplicationBootstrap {
  private readonly logger = new Logger(GeographyService.name);

  constructor(
    @InjectModel(GEO_STATE_MODEL) private readonly states: Model<GeoStateDoc>,
    @InjectModel(GEO_DISTRICT_MODEL) private readonly districts: Model<GeoDistrictDoc>,
    @InjectModel(GEO_CITY_MODEL) private readonly cities: Model<GeoCityDoc>,
    @InjectModel(GEO_PIN_MODEL) private readonly pins: Model<GeoPinDoc>,
    private readonly audit: AuditService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    await this.seed();
  }

  /** Upserts the seed states and, on an empty database, the seed cities. Safe to run repeatedly. */
  async seed(): Promise<void> {
    await this.ensureStates();
    if ((await this.cities.estimatedDocumentCount()) > 0) return;
    const result = await this.importRows(parseGeoCsv(GEO_SEED_CSV).rows, false);
    this.logger.log(
      `Seeded geography ${GEO_SEED_VERSION}: ${result.districtsCreated} districts, ${result.citiesCreated} cities, ${result.pinCodesCreated} PIN codes`,
    );
  }

  async ensureStates(): Promise<void> {
    await this.states.bulkWrite(
      GEO_SEED_STATES.map((s) => ({
        updateOne: {
          filter: { gstStateCode: s.gstStateCode },
          update: { $setOnInsert: { ...s, isActive: true, version: 0 } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }

  /* ---------------------------------------------------------------- reads */

  async listStates(includeInactive = false): Promise<GeoStateView[]> {
    const docs = await this.states
      .find(includeInactive ? {} : { isActive: true })
      .sort({ name: 1 })
      .lean<GeoStateDoc[]>()
      .exec();
    return docs.map(toStateView);
  }

  private async stateIdFor(q: Pick<GeoListQuery, 'stateId' | 'stateCode'>): Promise<Types.ObjectId | null> {
    if (q.stateId) return oid(q.stateId, 'State');
    if (q.stateCode) {
      const s = await this.states
        .findOne({ gstStateCode: q.stateCode }, { _id: 1 })
        .lean<GeoStateDoc>()
        .exec();
      return s?._id ?? new Types.ObjectId(); // unknown code: an id that matches nothing
    }
    return null;
  }

  async listDistricts(q: GeoListQuery): Promise<GeoDistrictView[]> {
    const stateId = await this.stateIdFor(q);
    if (!stateId) throw new DomainError('VALIDATION_FAILED', 'Choose a state.', [{ field: 'stateId' }]);
    const filter: Record<string, unknown> = { stateId };
    if (q.includeInactive !== 'true') filter.isActive = true;
    if (q.q) filter.nameKey = { $regex: escapeRegex(nameKey(q.q)) };
    const docs = await this.districts.find(filter).sort({ name: 1 }).lean<GeoDistrictDoc[]>().exec();
    return docs.map(toDistrictView);
  }

  async listCities(q: GeoListQuery): Promise<GeoCityView[]> {
    const stateId = await this.stateIdFor(q);
    const filter: Record<string, unknown> = {};
    if (stateId) filter.stateId = stateId;
    if (q.districtId) filter.districtId = oid(q.districtId, 'District');
    if (!stateId && !q.districtId && !q.q)
      throw new DomainError('VALIDATION_FAILED', 'Choose a state or district, or search by name.', [
        { field: 'stateId' },
      ]);
    if (q.includeInactive !== 'true') filter.isActive = true;
    if (q.q) filter.nameKey = { $regex: `^${escapeRegex(nameKey(q.q))}` };
    const docs = await this.cities.find(filter).sort({ name: 1 }).limit(500).lean<GeoCityDoc[]>().exec();
    return docs.map(toCityView);
  }

  async getCity(id: string): Promise<GeoCityView> {
    const doc = await this.cities.findById(oid(id, 'City')).lean<GeoCityDoc>().exec();
    if (!doc) throw new NotFoundError('City', id);
    return toCityView(doc);
  }

  async citiesByIds(ids: string[]): Promise<GeoCityView[]> {
    const valid = ids.filter((i) => Types.ObjectId.isValid(i)).map((i) => new Types.ObjectId(i));
    if (!valid.length) return [];
    const docs = await this.cities
      .find({ _id: { $in: valid } })
      .lean<GeoCityDoc[]>()
      .exec();
    return docs.map(toCityView);
  }

  async lookupPin(pin: string): Promise<GeoPinCodeView> {
    if (!pinCodeSchema.safeParse(pin).success) throw new NotFoundError('PIN code', pin);
    const doc = await this.pins.findOne({ pinCode: pin }).lean<GeoPinDoc>().exec();
    if (!doc) throw new NotFoundError('PIN code', pin);
    const [state, district, city] = await Promise.all([
      this.states.findById(doc.stateId).lean<GeoStateDoc>().exec(),
      this.districts.findById(doc.districtId).lean<GeoDistrictDoc>().exec(),
      doc.cityId ? this.cities.findById(doc.cityId).lean<GeoCityDoc>().exec() : null,
    ]);
    if (!state || !district) throw new NotFoundError('PIN code', pin);
    const location = fromPoint(doc.location) ?? fromPoint(city?.location);
    return {
      pinCode: doc.pinCode,
      state: { id: state._id.toHexString(), name: state.name, gstStateCode: state.gstStateCode },
      district: { id: district._id.toHexString(), name: district.name },
      ...(city ? { city: { id: city._id.toHexString(), name: city.name } } : {}),
      ...(location ? { location } : {}),
    };
  }

  /**
   * Fills the geography ids of an address from its text fields (FR-GEO-03): state from the GST
   * state code or name, city by name within the state, district from the city or the PIN code.
   * Ids already present are kept. Returns only the ids it could resolve.
   */
  async resolveAddress(a: AddressLike): Promise<Pick<AddressLike, 'stateId' | 'districtId' | 'cityId'>> {
    const out: Pick<AddressLike, 'stateId' | 'districtId' | 'cityId'> = {};
    let state: GeoStateDoc | null = null;
    if (a.stateId && Types.ObjectId.isValid(a.stateId))
      state = await this.states.findById(a.stateId).lean<GeoStateDoc>().exec();
    if (!state && a.stateCode)
      state = await this.states.findOne({ gstStateCode: a.stateCode }).lean<GeoStateDoc>().exec();
    if (!state && a.state)
      state = await this.states
        .findOne({ name: { $regex: `^${escapeRegex(a.state.trim())}$`, $options: 'i' } })
        .lean<GeoStateDoc>()
        .exec();
    if (!state) return out;
    out.stateId = state._id.toHexString();
    let city: GeoCityDoc | null = null;
    if (a.cityId && Types.ObjectId.isValid(a.cityId))
      city = await this.cities.findOne({ _id: a.cityId, stateId: state._id }).lean<GeoCityDoc>().exec();
    if (!city && a.city)
      city = await this.cities
        .findOne({ stateId: state._id, nameKey: nameKey(a.city) })
        .lean<GeoCityDoc>()
        .exec();
    if (city) {
      out.cityId = city._id.toHexString();
      out.districtId = city.districtId.toHexString();
      return out;
    }
    if (a.pincode) {
      const pin = await this.pins
        .findOne({ pinCode: a.pincode, stateId: state._id })
        .lean<GeoPinDoc>()
        .exec();
      if (pin) {
        out.districtId = pin.districtId.toHexString();
        if (pin.cityId) out.cityId = pin.cityId.toHexString();
      }
    }
    return out;
  }

  /* ---------------------------------------------------------------- admin writes */

  private async record(
    user: AuthUser,
    ctx: AuditContext,
    action: string,
    entityType: string,
    entityId: string,
    after: unknown,
    before?: unknown,
  ): Promise<void> {
    await this.audit.record({
      actor: actorFromUser(user),
      action,
      entityType,
      entityId,
      ...(before !== undefined ? { before } : {}),
      after,
      context: ctx,
    });
  }

  async createState(input: GeoStateInput, user: AuthUser, ctx: AuditContext): Promise<GeoStateView> {
    try {
      const doc = await this.states.create({ ...input, version: 0 });
      await this.record(user, ctx, 'geo.state.create', 'State', doc._id.toHexString(), input);
      return toStateView(doc.toObject());
    } catch (err) {
      if (isDup(err))
        throw new DomainError('STATE_CONFLICT', 'A state with this code or GST state code already exists.', [
          { field: 'code' },
        ]);
      throw err;
    }
  }

  async updateState(
    id: string,
    patch: Partial<GeoStateInput>,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<GeoStateView> {
    const _id = oid(id, 'State');
    const before = await this.states.findById(_id).lean<GeoStateDoc>().exec();
    if (!before) throw new NotFoundError('State', id);
    try {
      const doc = await this.states
        .findOneAndUpdate({ _id }, { $set: patch, $inc: { version: 1 } }, { new: true })
        .lean<GeoStateDoc>()
        .exec();
      await this.record(user, ctx, 'geo.state.update', 'State', id, patch, toStateView(before));
      return toStateView(doc!);
    } catch (err) {
      if (isDup(err))
        throw new DomainError('STATE_CONFLICT', 'A state with this code or GST state code already exists.');
      throw err;
    }
  }

  async createDistrict(input: GeoDistrictInput, user: AuthUser, ctx: AuditContext): Promise<GeoDistrictView> {
    const stateId = oid(input.stateId, 'State');
    if (!(await this.states.exists({ _id: stateId }))) throw new NotFoundError('State', input.stateId);
    try {
      const doc = await this.districts.create({
        stateId,
        name: input.name,
        nameKey: nameKey(input.name),
        isActive: input.isActive,
        version: 0,
      });
      await this.record(user, ctx, 'geo.district.create', 'District', doc._id.toHexString(), input);
      return toDistrictView(doc.toObject());
    } catch (err) {
      if (isDup(err))
        throw new DomainError('STATE_CONFLICT', 'This state already has a district with this name.', [
          { field: 'name' },
        ]);
      throw err;
    }
  }

  async updateDistrict(
    id: string,
    patch: { name?: string; isActive?: boolean },
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<GeoDistrictView> {
    const _id = oid(id, 'District');
    const before = await this.districts.findById(_id).lean<GeoDistrictDoc>().exec();
    if (!before) throw new NotFoundError('District', id);
    const set: Record<string, unknown> = { ...patch };
    if (patch.name) set.nameKey = nameKey(patch.name);
    try {
      const doc = await this.districts
        .findOneAndUpdate({ _id }, { $set: set, $inc: { version: 1 } }, { new: true })
        .lean<GeoDistrictDoc>()
        .exec();
      await this.record(user, ctx, 'geo.district.update', 'District', id, patch, toDistrictView(before));
      return toDistrictView(doc!);
    } catch (err) {
      if (isDup(err))
        throw new DomainError('STATE_CONFLICT', 'This state already has a district with this name.');
      throw err;
    }
  }

  private async uniqueCitySlug(stateId: Types.ObjectId, name: string, districtName: string): Promise<string> {
    const base = slugifyName(name) || 'city';
    if (!(await this.cities.exists({ stateId, slug: base }))) return base;
    const withDistrict = `${base}-${slugifyName(districtName)}`.slice(0, 80);
    if (!(await this.cities.exists({ stateId, slug: withDistrict }))) return withDistrict;
    return `${base}-${new Types.ObjectId().toHexString().slice(-6)}`;
  }

  async createCity(input: GeoCityInput, user: AuthUser, ctx: AuditContext): Promise<GeoCityView> {
    const stateId = oid(input.stateId, 'State');
    const district = await this.districts
      .findOne({ _id: oid(input.districtId, 'District'), stateId })
      .lean<GeoDistrictDoc>()
      .exec();
    if (!district) throw new NotFoundError('District', input.districtId);
    const key = nameKey(input.name);
    if (await this.cities.exists({ districtId: district._id, nameKey: key }))
      throw new DomainError('STATE_CONFLICT', 'This district already has a city with this name.', [
        { field: 'name' },
      ]);
    const doc = await this.cities.create({
      stateId,
      districtId: district._id,
      name: input.name,
      nameKey: key,
      slug: await this.uniqueCitySlug(stateId, input.name, district.name),
      location: toPoint(input.location),
      isActive: input.isActive,
      version: 0,
    });
    await this.record(user, ctx, 'geo.city.create', 'City', doc._id.toHexString(), input);
    return toCityView(doc.toObject());
  }

  async updateCity(
    id: string,
    patch: Partial<Omit<GeoCityInput, 'stateId'>>,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<GeoCityView> {
    const _id = oid(id, 'City');
    const before = await this.cities.findById(_id).lean<GeoCityDoc>().exec();
    if (!before) throw new NotFoundError('City', id);
    const set: Record<string, unknown> = {};
    if (patch.name) {
      set.name = patch.name;
      set.nameKey = nameKey(patch.name);
    }
    if (patch.isActive !== undefined) set.isActive = patch.isActive;
    if (patch.location) set.location = toPoint(patch.location);
    if (patch.districtId) {
      const d = await this.districts
        .findOne({ _id: oid(patch.districtId, 'District'), stateId: before.stateId })
        .lean<GeoDistrictDoc>()
        .exec();
      if (!d) throw new NotFoundError('District', patch.districtId);
      set.districtId = d._id;
    }
    // The slug stays as it is: city pages and links already use it.
    const doc = await this.cities
      .findOneAndUpdate({ _id }, { $set: set, $inc: { version: 1 } }, { new: true })
      .lean<GeoCityDoc>()
      .exec();
    await this.record(user, ctx, 'geo.city.update', 'City', id, patch, toCityView(before));
    return toCityView(doc!);
  }

  async upsertPin(input: GeoPinCodeInput, user: AuthUser, ctx: AuditContext): Promise<GeoPinCodeView> {
    const stateId = oid(input.stateId, 'State');
    const district = await this.districts
      .findOne({ _id: oid(input.districtId, 'District'), stateId })
      .lean<GeoDistrictDoc>()
      .exec();
    if (!district) throw new NotFoundError('District', input.districtId);
    let cityId: Types.ObjectId | null = null;
    if (input.cityId) {
      const c = await this.cities
        .findOne({ _id: oid(input.cityId, 'City'), districtId: district._id })
        .lean<GeoCityDoc>()
        .exec();
      if (!c) throw new NotFoundError('City', input.cityId);
      cityId = c._id;
    }
    await this.pins.updateOne(
      { pinCode: input.pinCode },
      { $set: { stateId, districtId: district._id, cityId, location: toPoint(input.location) } },
      { upsert: true },
    );
    await this.record(user, ctx, 'geo.pincode.upsert', 'PinCode', input.pinCode, input);
    return this.lookupPin(input.pinCode);
  }

  /** CSV import (POST /admin/geo/import). Rows are upserted; invalid rows are reported and skipped. */
  async import(input: GeoImportInput, user: AuthUser, ctx: AuditContext): Promise<GeoImportResult> {
    const parsed = parseGeoCsv(input.csv);
    const result = await this.importRows(parsed.rows, input.dryRun);
    result.errors = [...parsed.errors, ...result.errors].sort((a, b) => a.row - b.row).slice(0, 500);
    result.rows = parsed.rows.length + parsed.errors.length;
    if (!input.dryRun) {
      const { errors, ...summary } = result;
      await this.record(user, ctx, 'geo.import', 'Geography', 'import', {
        ...summary,
        errorCount: errors.length,
      });
    }
    return result;
  }

  private async importRows(rows: GeoCsvRow[], dryRun: boolean): Promise<GeoImportResult> {
    const result: GeoImportResult = {
      dryRun,
      rows: rows.length,
      districtsCreated: 0,
      citiesCreated: 0,
      pinCodesCreated: 0,
      pinCodesUpdated: 0,
      errors: [],
    };
    const states = new Map(
      (await this.states.find({}).lean<GeoStateDoc[]>().exec()).map((s) => [s.gstStateCode, s]),
    );
    const stateIds = [...new Set(rows.map((r) => states.get(r.gstStateCode)?._id).filter(Boolean))];
    const districts = new Map<string, GeoDistrictDoc>(); // `${stateId}|${nameKey}`
    for (const d of await this.districts
      .find({ stateId: { $in: stateIds } })
      .lean<GeoDistrictDoc[]>()
      .exec())
      districts.set(`${d.stateId.toHexString()}|${d.nameKey}`, d);
    const cities = new Map<string, GeoCityDoc>(); // `${districtId}|${nameKey}`
    const slugs = new Set<string>(); // `${stateId}|${slug}`
    for (const c of await this.cities
      .find({ stateId: { $in: stateIds } })
      .lean<GeoCityDoc[]>()
      .exec()) {
      cities.set(`${c.districtId.toHexString()}|${c.nameKey}`, c);
      slugs.add(`${c.stateId.toHexString()}|${c.slug}`);
    }

    const newDistricts: GeoDistrictDoc[] = [];
    const newCities: GeoCityDoc[] = [];
    const pinOps = new Map<string, GeoPinDoc>();
    for (const row of rows) {
      const state = states.get(row.gstStateCode);
      if (!state) {
        result.errors.push({ row: row.line, message: `Unknown state_gst_code ${row.gstStateCode}` });
        continue;
      }
      const sid = state._id.toHexString();
      const dKey = `${sid}|${nameKey(row.district)}`;
      let district = districts.get(dKey);
      if (!district) {
        district = {
          _id: new Types.ObjectId(),
          stateId: state._id,
          name: row.district.replace(/\s+/g, ' '),
          nameKey: nameKey(row.district),
          isActive: true,
          version: 0,
        };
        districts.set(dKey, district);
        newDistricts.push(district);
      }
      let city: GeoCityDoc | undefined;
      if (row.city) {
        const cKey = `${district._id.toHexString()}|${nameKey(row.city)}`;
        city = cities.get(cKey);
        if (!city) {
          let slug = slugifyName(row.city) || 'city';
          if (slugs.has(`${sid}|${slug}`)) slug = `${slug}-${slugifyName(district.name)}`.slice(0, 80);
          if (slugs.has(`${sid}|${slug}`)) slug = `${slug}-${row.line}`;
          slugs.add(`${sid}|${slug}`);
          city = {
            _id: new Types.ObjectId(),
            stateId: state._id,
            districtId: district._id,
            name: row.city.replace(/\s+/g, ' '),
            nameKey: nameKey(row.city),
            slug,
            isActive: true,
            version: 0,
          };
          // A city's own coordinates: the first row that gives them.
          if (row.location) city.location = toPoint(row.location);
          cities.set(cKey, city);
          newCities.push(city);
        }
      }
      if (row.pinCode) {
        pinOps.set(row.pinCode, {
          _id: new Types.ObjectId(),
          pinCode: row.pinCode,
          stateId: state._id,
          districtId: district._id,
          cityId: city?._id ?? null,
          ...(row.location ? { location: toPoint(row.location) } : {}),
        });
      }
    }
    result.districtsCreated = newDistricts.length;
    result.citiesCreated = newCities.length;
    const existingPins = new Set(
      (
        await this.pins
          .find({ pinCode: { $in: [...pinOps.keys()] } }, { pinCode: 1 })
          .lean<GeoPinDoc[]>()
          .exec()
      ).map((p) => p.pinCode),
    );
    result.pinCodesUpdated = [...pinOps.keys()].filter((p) => existingPins.has(p)).length;
    result.pinCodesCreated = pinOps.size - result.pinCodesUpdated;
    if (dryRun) return result;

    if (newDistricts.length) await this.districts.insertMany(newDistricts, { ordered: false });
    if (newCities.length) await this.cities.insertMany(newCities, { ordered: false });
    const ops: AnyBulkWriteOperation<GeoPinDoc>[] = [...pinOps.values()].map((p) => ({
      updateOne: {
        filter: { pinCode: p.pinCode },
        update: {
          $set: {
            stateId: p.stateId,
            districtId: p.districtId,
            cityId: p.cityId ?? null,
            ...(p.location ? { location: p.location } : {}),
          },
        },
        upsert: true,
      },
    }));
    for (let i = 0; i < ops.length; i += 1000)
      await this.pins.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
    return result;
  }

  /**
   * Backfill (ARCHITECTURE §11.1): addresses saved before the masters existed, or typed by hand,
   * get state, district and city ids from their text. Runs daily in the worker; also on demand.
   */
  async backfillAddresses(limitPerField = 500): Promise<{ updated: number }> {
    const targets: Array<[string, string]> = [
      ['companies', 'address'],
      ['companies', 'billingAddress'],
      ['company_sites', 'address'],
      ['professionals', 'address'],
      ['professionals', 'currentAddress'],
      ['vendors', 'registeredAddress'],
      ['advertisers', 'address'],
    ];
    const db = this.states.db;
    let updated = 0;
    for (const [collection, field] of targets) {
      const docs = await db
        .collection(collection)
        .find(
          { [field]: { $type: 'object' }, [`${field}.stateId`]: { $exists: false } },
          { projection: { [field]: 1 } },
        )
        .limit(limitPerField)
        .toArray();
      for (const doc of docs) {
        const address = doc[field] as AddressLike;
        const ids = await this.resolveAddress(address);
        // Mark unresolvable addresses with stateId null so they are not retried every day.
        const set = Object.keys(ids).length
          ? Object.fromEntries(Object.entries(ids).map(([k, v]) => [`${field}.${k}`, v]))
          : { [`${field}.stateId`]: null };
        const res = await db
          .collection(collection)
          .updateOne({ _id: doc._id, [`${field}.stateId`]: { $exists: false } }, { $set: set });
        updated += res.modifiedCount;
      }
    }
    if (updated) this.logger.log(`Geography backfill linked ${updated} address(es)`);
    return { updated };
  }
}

/* ================================================================ controllers (API §4.30) */

class GeoListQueryDto extends createZodDto(geoListQuerySchema) {}
class StateDto extends createZodDto(geoStateSchema) {}
class StatePatchDto extends createZodDto(geoStatePatchSchema) {}
class DistrictDto extends createZodDto(geoDistrictSchema) {}
class DistrictPatchDto extends createZodDto(geoDistrictPatchSchema) {}
class CityDto extends createZodDto(geoCitySchema) {}
class CityPatchDto extends createZodDto(geoCityPatchSchema) {}
class PinDto extends createZodDto(geoPinCodeSchema) {}
class ImportDto extends createZodDto(geoImportSchema) {}
class IncludeInactiveDto extends createZodDto(
  z.object({ includeInactive: z.enum(['true', 'false']).optional() }).strict(),
) {}

const CACHE = 'public, max-age=3600';

@ApiTags('Geography (public)')
@Public()
@Controller('public/geo')
export class GeographyPublicController {
  constructor(private readonly geo: GeographyService) {}

  @Get('states')
  @Header('Cache-Control', CACHE)
  states(): Promise<GeoStateView[]> {
    return this.geo.listStates();
  }

  @Get('states/:id/districts')
  @Header('Cache-Control', CACHE)
  districts(@Param('id') id: string): Promise<GeoDistrictView[]> {
    return this.geo.listDistricts({ stateId: oid(id, 'State').toHexString() });
  }

  @Get('districts/:id/cities')
  @Header('Cache-Control', CACHE)
  districtCities(@Param('id') id: string): Promise<GeoCityView[]> {
    return this.geo.listCities({ districtId: oid(id, 'District').toHexString() });
  }

  /** Cities of a state (by id or GST state code), optionally by name prefix: address form pickers. */
  @Get('cities')
  @Header('Cache-Control', CACHE)
  cities(@Query() q: GeoListQueryDto): Promise<GeoCityView[]> {
    return this.geo.listCities({ ...q, includeInactive: 'false' });
  }

  @Get('pincodes/:pin')
  @Header('Cache-Control', CACHE)
  pin(@Param('pin') pin: string): Promise<GeoPinCodeView> {
    return this.geo.lookupPin(pin);
  }
}

@ApiTags('Geography (admin)')
@ApiBearerAuth()
@Controller('admin/geo')
export class GeographyAdminController {
  constructor(private readonly geo: GeographyService) {}

  @Get('states')
  @RequirePermissions('geo.manage')
  states(@Query() q: IncludeInactiveDto): Promise<GeoStateView[]> {
    return this.geo.listStates(q.includeInactive !== 'false');
  }

  @Post('states')
  @RequirePermissions('geo.manage')
  @ApiZodBody(StateDto)
  createState(
    @Body() dto: StateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<GeoStateView> {
    return this.geo.createState(dto, user, ctx);
  }

  @Patch('states/:id')
  @RequirePermissions('geo.manage')
  @ApiZodBody(StatePatchDto)
  updateState(
    @Param('id') id: string,
    @Body() dto: StatePatchDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<GeoStateView> {
    return this.geo.updateState(id, dto, user, ctx);
  }

  @Get('districts')
  @RequirePermissions('geo.manage')
  districts(@Query() q: GeoListQueryDto): Promise<GeoDistrictView[]> {
    return this.geo.listDistricts({ ...q, includeInactive: q.includeInactive ?? 'true' });
  }

  @Post('districts')
  @RequirePermissions('geo.manage')
  @ApiZodBody(DistrictDto)
  createDistrict(
    @Body() dto: DistrictDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<GeoDistrictView> {
    return this.geo.createDistrict(dto, user, ctx);
  }

  @Patch('districts/:id')
  @RequirePermissions('geo.manage')
  @ApiZodBody(DistrictPatchDto)
  updateDistrict(
    @Param('id') id: string,
    @Body() dto: DistrictPatchDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<GeoDistrictView> {
    return this.geo.updateDistrict(id, dto, user, ctx);
  }

  @Get('cities')
  @RequirePermissions('geo.manage')
  cities(@Query() q: GeoListQueryDto): Promise<GeoCityView[]> {
    return this.geo.listCities({ ...q, includeInactive: q.includeInactive ?? 'true' });
  }

  @Post('cities')
  @RequirePermissions('geo.manage')
  @ApiZodBody(CityDto)
  createCity(
    @Body() dto: CityDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<GeoCityView> {
    return this.geo.createCity(dto, user, ctx);
  }

  @Patch('cities/:id')
  @RequirePermissions('geo.manage')
  @ApiZodBody(CityPatchDto)
  updateCity(
    @Param('id') id: string,
    @Body() dto: CityPatchDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<GeoCityView> {
    return this.geo.updateCity(id, dto, user, ctx);
  }

  @Get('pincodes/:pin')
  @RequirePermissions('geo.manage')
  pin(@Param('pin') pin: string): Promise<GeoPinCodeView> {
    return this.geo.lookupPin(pin);
  }

  @Post('pincodes')
  @RequirePermissions('geo.manage')
  @ApiZodBody(PinDto)
  upsertPin(
    @Body() dto: PinDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<GeoPinCodeView> {
    return this.geo.upsertPin(dto, user, ctx);
  }

  @Post('import')
  @RequirePermissions('geo.manage')
  @ApiZodBody(ImportDto)
  import(
    @Body() dto: ImportDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<GeoImportResult> {
    return this.geo.import(dto, user, ctx);
  }

  @Post('backfill-addresses')
  @RequirePermissions('geo.manage')
  backfill(): Promise<{ updated: number }> {
    return this.geo.backfillAddresses();
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: GEO_STATE_MODEL, schema: stateSchema },
      { name: GEO_DISTRICT_MODEL, schema: districtSchema },
      { name: GEO_CITY_MODEL, schema: citySchema },
      { name: GEO_PIN_MODEL, schema: pinSchema },
    ]),
  ],
  controllers: [GeographyPublicController, GeographyAdminController],
  providers: [GeographyService],
  exports: [GeographyService],
})
export class GeographyModule {}
