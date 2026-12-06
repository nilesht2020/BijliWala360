import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Injectable,
  Logger,
  Param,
  Patch,
  Post,
  Put,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Types, type Model } from 'mongoose';
import {
  applyDepartmentTemplateSchema,
  DEPARTMENT_SEEDS,
  departmentCreateSchema,
  departmentUpdateSchema,
  setUserDepartmentsSchema,
  type ApplyDepartmentTemplateInput,
  type DepartmentCreateInput,
  type DepartmentUpdateInput,
  type DepartmentView,
  type RoleAssignmentView,
  type UserDetailView,
} from '@bijliwala/contracts';
import {
  actorFromUser,
  AuditService,
  type AuditActor,
  type AuditContext,
} from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { CurrentUser, PlatformOnly, RequirePermissions } from '../../core/auth/decorators';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { parseIfMatch } from '../../core/http/if-match';
import { ReqContext } from '../../core/http/request-context';
import { ApiZodBody, createZodDto } from '../../core/http/zod';
import { roleAllowedForUserType, scopeAllowedForRole } from './domain/access';
import { RolesService, toAssignmentView } from './roles.service';
import { DEPARTMENT_MODEL, USER_MODEL, type DepartmentDoc, type UserDoc } from './schemas';
import { UserAdminService } from './user-admin.service';
import { isObjectId } from './users.service';

function toView(d: DepartmentDoc, memberCount: number): DepartmentView {
  return {
    id: d._id.toHexString(),
    code: d.code,
    name: d.name,
    ...(d.description ? { description: d.description } : {}),
    roleCodes: d.roleCodes,
    isActive: d.isActive,
    isSystem: d.isSystem,
    memberCount,
    version: d.version,
  };
}

/**
 * Departments (FR-DEP-01): the seeded ten plus any an admin adds. Admin users belong to one or more
 * departments; a department's role template grants its usual roles in one step, platform-wide or
 * limited to a state or city (FR-DEP-02). Membership itself grants nothing.
 */
@Injectable()
export class DepartmentsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DepartmentsService.name);

  constructor(
    @InjectModel(DEPARTMENT_MODEL) private readonly departments: Model<DepartmentDoc>,
    @InjectModel(USER_MODEL) private readonly users: Model<UserDoc>,
    private readonly roles: RolesService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.seed();
  }

  /** Inserts missing seeded departments; never changes ones an admin has edited. */
  async seed(): Promise<void> {
    await this.departments.bulkWrite(
      DEPARTMENT_SEEDS.map((d) => ({
        updateOne: {
          filter: { code: d.code },
          update: { $setOnInsert: { ...d, isActive: true, isSystem: true, version: 0 } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    this.logger.log(`Departments ensured (${DEPARTMENT_SEEDS.length})`);
  }

  async list(): Promise<DepartmentView[]> {
    const [docs, counts] = await Promise.all([
      this.departments.find().sort({ name: 1 }).lean<DepartmentDoc[]>().exec(),
      this.users.aggregate<{ _id: Types.ObjectId; n: number }>([
        { $match: { departmentIds: { $exists: true, $ne: [] } } },
        { $unwind: '$departmentIds' },
        { $group: { _id: '$departmentIds', n: { $sum: 1 } } },
      ]),
    ]);
    const byId = new Map(counts.map((c) => [c._id.toHexString(), c.n]));
    return docs.map((d) => toView(d, byId.get(d._id.toHexString()) ?? 0));
  }

  async get(id: string): Promise<DepartmentDoc> {
    const doc = isObjectId(id) ? await this.departments.findById(id).lean<DepartmentDoc>().exec() : null;
    if (!doc) throw new NotFoundError('Department', id);
    return doc;
  }

  private async view(id: Types.ObjectId): Promise<DepartmentView> {
    const doc = await this.departments.findById(id).lean<DepartmentDoc>().exec();
    if (!doc) throw new NotFoundError('Department', id.toHexString());
    return toView(doc, await this.users.countDocuments({ departmentIds: id }));
  }

  /** Template roles must exist and be administration roles. */
  private async checkTemplate(codes: string[]): Promise<void> {
    if (codes.length === 0) return;
    const roles = await this.roles.findByCodes(codes);
    const missing = codes.filter((c) => !roles.some((r) => r.code === c));
    if (missing.length)
      throw new DomainError('VALIDATION_FAILED', `Unknown role(s): ${missing.join(', ')}`, [
        { field: 'roleCodes' },
      ]);
    const invalid = roles.filter((r) => !roleAllowedForUserType(r, 'ADMIN'));
    if (invalid.length)
      throw new DomainError(
        'ROLE_SCOPE_MISMATCH',
        `Not an administration role: ${invalid.map((r) => r.code).join(', ')}`,
        [{ field: 'roleCodes' }],
      );
  }

  async create(input: DepartmentCreateInput, actor: AuditActor, ctx?: AuditContext): Promise<DepartmentView> {
    await this.checkTemplate(input.roleCodes);
    try {
      const [doc] = await this.departments.create([
        { ...input, isActive: true, isSystem: false, version: 0, createdBy: actor.userId },
      ]);
      const id = (doc as unknown as { _id: Types.ObjectId })._id;
      await this.audit.record({
        actor,
        action: 'department.create',
        entityType: 'Department',
        entityId: id.toHexString(),
        after: input,
        context: ctx,
      });
      return this.view(id);
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError('STATE_CONFLICT', `A department with code ${input.code} already exists.`, [
          { field: 'code' },
        ]);
      throw err;
    }
  }

  async update(
    id: string,
    input: DepartmentUpdateInput,
    expectedVersion: number | undefined,
    actor: AuditActor,
    ctx?: AuditContext,
  ): Promise<DepartmentView> {
    const before = await this.get(id);
    if (expectedVersion !== undefined && expectedVersion !== before.version)
      throw new DomainError(
        'VERSION_MISMATCH',
        'This department was changed by someone else. Reload and retry.',
      );
    if (input.roleCodes) await this.checkTemplate(input.roleCodes);
    const res = await this.departments.updateOne(
      { _id: before._id, version: before.version },
      { $set: { ...input, updatedBy: actor.userId }, $inc: { version: 1 } },
    );
    if (res.matchedCount === 0)
      throw new DomainError(
        'VERSION_MISMATCH',
        'This department was changed by someone else. Reload and retry.',
      );
    await this.audit.record({
      actor,
      action: 'department.update',
      entityType: 'Department',
      entityId: id,
      before: { name: before.name, roleCodes: before.roleCodes, isActive: before.isActive },
      after: input,
      context: ctx,
    });
    return this.view(before._id);
  }

  async remove(id: string, actor: AuditActor, ctx?: AuditContext): Promise<void> {
    const doc = await this.get(id);
    if (doc.isSystem)
      throw new DomainError(
        'SYSTEM_ROLE_PROTECTED',
        'Seeded departments cannot be deleted; deactivate it instead.',
      );
    if (await this.users.exists({ departmentIds: doc._id }))
      throw new DomainError(
        'DEPARTMENT_IN_USE',
        'Remove every member from this department before deleting it.',
      );
    await this.departments.deleteOne({ _id: doc._id });
    await this.audit.record({
      actor,
      action: 'department.delete',
      entityType: 'Department',
      entityId: id,
      before: { code: doc.code },
      context: ctx,
    });
  }

  /** Replaces an admin user's department membership. */
  async setUserDepartments(
    userId: string,
    departmentIds: string[],
    actor: AuditActor,
    ctx?: AuditContext,
  ): Promise<void> {
    const user = isObjectId(userId) ? await this.users.findById(userId).lean<UserDoc>().exec() : null;
    if (!user) throw new NotFoundError('User', userId);
    if (user.userType !== 'ADMIN')
      throw new DomainError('VALIDATION_FAILED', 'Only administration users belong to departments.');
    const ids = [...new Set(departmentIds)].map((d) => new Types.ObjectId(d));
    const found = await this.departments.countDocuments({ _id: { $in: ids } });
    if (found !== ids.length)
      throw new DomainError('VALIDATION_FAILED', 'Unknown department.', [{ field: 'departmentIds' }]);
    await this.users.updateOne({ _id: user._id }, { $set: { departmentIds: ids }, $inc: { version: 1 } });
    await this.audit.record({
      actor,
      action: 'user.departments.set',
      entityType: 'User',
      entityId: userId,
      before: { departmentIds: (user.departmentIds ?? []).map((d) => d.toHexString()) },
      after: { departmentIds: ids.map((d) => d.toHexString()) },
      context: ctx,
    });
  }

  /**
   * Grants every role of the department template to the user in one scope, and adds the user to the
   * department. Grants are idempotent, so applying twice changes nothing.
   */
  async applyTemplate(
    userId: string,
    input: ApplyDepartmentTemplateInput,
    actor: AuditActor,
    ctx?: AuditContext,
  ): Promise<RoleAssignmentView[]> {
    const dept = await this.get(input.departmentId);
    if (!dept.isActive) throw new DomainError('INVALID_STATE_TRANSITION', 'This department is inactive.');
    if (dept.roleCodes.length === 0)
      throw new DomainError('VALIDATION_FAILED', 'This department has no role template.');
    const roles = await this.roles.findByCodes(dept.roleCodes);
    const notScopable = roles.filter((r) => !scopeAllowedForRole(r, input.scope.type));
    if (notScopable.length)
      throw new DomainError(
        'ROLE_SCOPE_MISMATCH',
        `Cannot be limited to a state or city: ${notScopable.map((r) => r.code).join(', ')}`,
        [{ field: 'scope.type' }],
      );
    return this.txn.run(async (session) => {
      const out: RoleAssignmentView[] = [];
      for (const r of roles) {
        const a = await this.roles.grant(
          userId,
          { roleCode: r.code, scope: input.scope },
          actor,
          ctx,
          session,
        );
        out.push(toAssignmentView(a, r.name));
      }
      await this.users.updateOne(
        { _id: new Types.ObjectId(userId) },
        { $addToSet: { departmentIds: dept._id } },
        { session },
      );
      return out;
    });
  }
}

class DepartmentCreateDto extends createZodDto(departmentCreateSchema) {}
class DepartmentUpdateDto extends createZodDto(departmentUpdateSchema) {}
class SetUserDepartmentsDto extends createZodDto(setUserDepartmentsSchema) {}
class ApplyTemplateDto extends createZodDto(applyDepartmentTemplateSchema) {}

@ApiTags('Departments (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin')
export class AdminDepartmentsController {
  constructor(
    private readonly departments: DepartmentsService,
    private readonly admin: UserAdminService,
  ) {}

  @Get('departments')
  @RequirePermissions('user.read')
  list(): Promise<DepartmentView[]> {
    return this.departments.list();
  }

  @Post('departments')
  @RequirePermissions('department.manage')
  @ApiZodBody(DepartmentCreateDto)
  create(
    @Body() dto: DepartmentCreateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<DepartmentView> {
    return this.departments.create(dto, actorFromUser(user), ctx);
  }

  @Patch('departments/:id')
  @RequirePermissions('department.manage')
  @ApiZodBody(DepartmentUpdateDto)
  update(
    @Param('id') id: string,
    @Body() dto: DepartmentUpdateDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<DepartmentView> {
    return this.departments.update(id, dto, parseIfMatch(ifMatch), actorFromUser(user), ctx);
  }

  @Delete('departments/:id')
  @RequirePermissions('department.manage')
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<{ deleted: true }> {
    await this.departments.remove(id, actorFromUser(user), ctx);
    return { deleted: true };
  }

  @Put('users/:id/departments')
  @RequirePermissions('user.manage')
  @ApiZodBody(SetUserDepartmentsDto)
  async setUserDepartments(
    @Param('id') id: string,
    @Body() dto: SetUserDepartmentsDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<UserDetailView> {
    await this.departments.setUserDepartments(id, dto.departmentIds, actorFromUser(user), ctx);
    return this.admin.detail(id);
  }

  @Post('users/:id/department-template')
  @HttpCode(200)
  @RequirePermissions('role.manage')
  @ApiZodBody(ApplyTemplateDto)
  async applyTemplate(
    @Param('id') id: string,
    @Body() dto: ApplyTemplateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<UserDetailView> {
    await this.departments.applyTemplate(id, dto, actorFromUser(user), ctx);
    return this.admin.detail(id);
  }
}
