import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import type {
  AdminInviteView,
  CreateAdminUserInput,
  PageMeta,
  UserDetailView,
  UserListQuery,
  UserStatus,
  UserView,
} from '@bijliwala/contracts';
import { AuditService, type AuditActor, type AuditContext } from '../../core/audit/audit.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError } from '../../core/errors/domain-error';
import { roleAllowedForUserType } from './domain/access';
import { RolesService, toAssignmentView } from './roles.service';
import { DEPARTMENT_MODEL, type DepartmentDoc, type UserDoc } from './schemas';
import { toUserView, UsersService, type InviteDelivery } from './users.service';

function inviteState(user: UserDoc): NonNullable<UserDetailView['invite']> {
  const expiresAt = user.passwordReset?.expiresAt;
  return {
    status: expiresAt && expiresAt > new Date() ? 'PENDING' : 'EXPIRED',
    ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}),
  };
}

/** Admin-facing user management use cases that span users and role assignments. */
@Injectable()
export class UserAdminService {
  constructor(
    private readonly users: UsersService,
    private readonly roles: RolesService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
    @InjectModel(DEPARTMENT_MODEL) private readonly departments: Model<DepartmentDoc>,
  ) {}

  async list(query: UserListQuery): Promise<{ items: UserView[]; meta: PageMeta }> {
    let ids = query.roleCode ? await this.roles.userIdsWithRole(query.roleCode) : undefined;
    if (query.stateId || query.cityId) {
      const located = await this.roles.userIdsInLocation(query.stateId, query.cityId);
      const keep = new Set(located.map((i) => i.toHexString()));
      ids = ids ? ids.filter((i) => keep.has(i.toHexString())) : located;
    }
    const { items, meta } = await this.users.list(query, ids);
    const codes = await this.roles.roleCodesByUser(items.map((u) => u._id));
    return { items: items.map((u) => toUserView(u, codes.get(u._id.toHexString()) ?? [])), meta };
  }

  async detail(id: string): Promise<UserDetailView> {
    const user = await this.users.getById(id);
    const assignments = await this.roles.activeAssignmentsFor(user._id);
    const roles = await this.roles.findByCodes(assignments.map((a) => a.roleCode));
    const names = new Map(roles.map((r) => [r.code, r.name]));
    const labels = await this.roles.scopeLabels(assignments);
    return {
      ...toUserView(user, [...new Set(assignments.map((a) => a.roleCode))].sort()),
      assignments: assignments.map((a) => {
        const view = toAssignmentView(a, names.get(a.roleCode));
        const label = labels.get(a._id.toHexString());
        return label ? { ...view, scopeLabel: label } : view;
      }),
      ...(user.lockedUntil && user.lockedUntil > new Date()
        ? { lockedUntil: user.lockedUntil.toISOString() }
        : {}),
      ...(user.userType === 'ADMIN' && !user.passwordHash ? { invite: inviteState(user) } : {}),
    };
  }

  /**
   * Creates an admin user with platform roles in one transaction, then emails a single-use link to
   * choose a password. The new admin must enrol in TOTP MFA on first sign-in (FR-AUTH-02). When the
   * email cannot be delivered the link is returned instead, so the account is never unreachable.
   */
  async createAdmin(
    input: CreateAdminUserInput,
    actor: AuditActor,
    ctx?: AuditContext,
  ): Promise<AdminInviteView> {
    const roles = await this.roles.findByCodes(input.roleCodes);
    const missing = input.roleCodes.filter((c) => !roles.some((r) => r.code === c));
    if (missing.length) {
      throw new DomainError('VALIDATION_FAILED', `Unknown role(s): ${missing.join(', ')}`, [
        { field: 'roleCodes' },
      ]);
    }
    const invalid = roles.filter((r) => !roleAllowedForUserType(r, 'ADMIN'));
    if (invalid.length) {
      throw new DomainError(
        'ROLE_SCOPE_MISMATCH',
        `Not an administration role: ${invalid.map((r) => r.code).join(', ')}`,
        [{ field: 'roleCodes' }],
      );
    }

    const departmentIds = [...new Set(input.departmentIds ?? [])].map((d) => new Types.ObjectId(d));
    if (departmentIds.length) {
      const found = await this.departments.countDocuments({ _id: { $in: departmentIds }, isActive: true });
      if (found !== departmentIds.length)
        throw new DomainError('VALIDATION_FAILED', 'Unknown or inactive department.', [
          { field: 'departmentIds' },
        ]);
    }

    const user = await this.txn.run(async (session) => {
      const created = await this.users.createAdmin({ ...input, departmentIds }, session);
      await this.audit.record(
        {
          actor,
          action: 'user.create',
          entityType: 'User',
          entityId: created._id.toHexString(),
          after: { ...input, userType: 'ADMIN' },
          context: ctx,
        },
        session,
      );
      for (const code of input.roleCodes) {
        await this.roles.grant(
          created._id.toHexString(),
          { roleCode: code, scope: { type: 'PLATFORM' } },
          actor,
          ctx,
          session,
        );
      }
      return created;
    });
    return this.inviteResult(user, await this.users.sendInvite(user));
  }

  /** Sends a pending administrator a new link; the earlier one stops working. */
  async resendInvite(id: string, actor: AuditActor, ctx?: AuditContext): Promise<AdminInviteView> {
    const user = await this.users.getById(id);
    const delivery = await this.users.sendInvite(user);
    await this.audit.record({
      actor,
      action: 'user.invite_resent',
      entityType: 'User',
      entityId: id,
      after: { emailed: delivery.emailed },
      context: ctx,
    });
    return this.inviteResult(user, delivery);
  }

  private async inviteResult(user: UserDoc, d: InviteDelivery): Promise<AdminInviteView> {
    return {
      ...(await this.detail(user._id.toHexString())),
      inviteDelivery: {
        emailed: d.emailed,
        expiresAt: d.expiresAt.toISOString(),
        ...(d.emailed ? {} : { link: d.link }),
      },
    };
  }

  async setStatus(
    id: string,
    status: UserStatus,
    reason: string,
    actor: AuditActor,
    ctx?: AuditContext,
  ): Promise<UserDetailView> {
    if (status !== 'ACTIVE' && (await this.roles.isLastSuperAdmin(id))) {
      throw new DomainError('LAST_SUPER_ADMIN', 'The last Super Admin cannot be suspended or deactivated.');
    }
    await this.users.setStatus(id, status, reason, actor, ctx);
    return this.detail(id);
  }
}
