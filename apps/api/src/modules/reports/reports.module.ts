import { Body, Controller, Get, Injectable, Logger, Module, Param, Post, Query } from '@nestjs/common';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Schema, Types, type Model } from 'mongoose';
import {
  REPORT_EXPORT_FORMATS,
  REPORT_EXPORT_STATUSES,
  REPORT_KEYS,
  reportDefinition,
  reportExportCreateSchema,
  reportFilterSchema,
  type AdminKpisView,
  type ReportColumnView,
  type ReportDefinition,
  type ReportExportCreateInput,
  type ReportExportFormat,
  type ReportExportStatus,
  type ReportExportView,
  type ReportFilter,
  type ReportKey,
  type ReportResult,
} from '@bijliwala/contracts';
import { AuditService, actorFromUser, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { CurrentUser, GeoScoped, PlatformOnly, RequirePermissions } from '../../core/auth/decorators';
import { hasPermission } from '../../core/auth/guards';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { DomainError, ForbiddenError, NotFoundError } from '../../core/errors/domain-error';
import { ReqContext } from '../../core/http/request-context';
import { ApiZodBody, ApiZodQuery, createZodDto } from '../../core/http/zod';
import { QUEUES, QueueRegistry } from '../../core/queue/queue.registry';
import { StorageService } from '../../core/storage/storage.service';
import { toCsv, toXlsx, type ReportColumn } from '../ads/domain/report-export';
import { RolesService } from '../users/roles.service';
import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';
import { ReportsService } from './reports.service';

/* ================================================================ report_exports */

export const REPORT_EXPORT_MODEL = 'ReportExport';

export interface ReportExportDoc {
  _id: Types.ObjectId;
  reportKey: ReportKey;
  format: ReportExportFormat;
  filters: ReportFilter;
  status: ReportExportStatus;
  requestedBy: Types.ObjectId;
  rowCount?: number;
  truncated?: boolean;
  storageKey?: string;
  fileName?: string;
  error?: string;
  attempts: number;
  startedAt?: Date;
  completedAt?: Date;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const reportExportSchema = new Schema<ReportExportDoc>(
  {
    reportKey: { type: String, enum: REPORT_KEYS, required: true },
    format: { type: String, enum: REPORT_EXPORT_FORMATS, required: true },
    filters: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: REPORT_EXPORT_STATUSES, required: true, default: 'QUEUED' },
    requestedBy: { type: Schema.Types.ObjectId, required: true },
    rowCount: Number,
    truncated: Boolean,
    storageKey: String,
    fileName: String,
    error: String,
    attempts: { type: Number, default: 0 },
    startedAt: Date,
    completedAt: Date,
    expiresAt: Date,
  },
  { collection: 'report_exports', timestamps: true, versionKey: false },
);
reportExportSchema.index({ requestedBy: 1, createdAt: -1 });
reportExportSchema.index({ status: 1, createdAt: 1 });
reportExportSchema.index({ status: 1, expiresAt: 1 });

const STUCK_AFTER_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;

function toExportView(d: ReportExportDoc): ReportExportView {
  return {
    id: d._id.toHexString(),
    reportKey: d.reportKey,
    title: reportDefinition(d.reportKey)?.title ?? d.reportKey,
    format: d.format,
    filters: d.filters ?? {},
    status: d.status,
    ...(d.rowCount !== undefined ? { rowCount: d.rowCount } : {}),
    ...(d.fileName ? { fileName: d.fileName } : {}),
    ...(d.error ? { error: d.error } : {}),
    createdAt: d.createdAt.toISOString(),
    ...(d.completedAt ? { completedAt: d.completedAt.toISOString() } : {}),
    ...(d.expiresAt ? { expiresAt: d.expiresAt.toISOString() } : {}),
  };
}

/** Spreadsheet columns: money in rupees with two decimals, empty cells for missing values. */
export function exportColumns(columns: ReportColumnView[]): ReportColumn<Record<string, unknown>>[] {
  return columns.map((c) => ({
    header: c.kind === 'money' ? `${c.label} (₹)` : c.kind === 'percent' ? `${c.label} (%)` : c.label,
    value: (row) => {
      const v = row[c.key];
      if (v === null || v === undefined) return '';
      if (c.kind === 'money' && typeof v === 'number') return Math.round(v) / 100;
      return typeof v === 'number' ? v : String(v);
    },
    ...(c.kind === 'money' ? { numFmt: '#,##0.00' } : {}),
    width: Math.max(12, c.label.length + 4),
  }));
}

function filterLines(def: ReportDefinition, f: ReportFilter): Array<[string, string]> {
  const lines: Array<[string, string]> = [['Report', def.title]];
  for (const [k, v] of Object.entries(f)) if (v !== undefined) lines.push([k, String(v)]);
  return lines;
}

/**
 * Asynchronous CSV / XLSX exports (SRS §8.4). The request is stored, a job builds the file under
 * the requester's access at run time (a revoked permission or location stops the export), and the
 * requester downloads it through a short-lived signed link. Files are deleted after the retention
 * period. Every export is audited.
 */
@Injectable()
export class ReportExportsService {
  private readonly logger = new Logger(ReportExportsService.name);

  constructor(
    @InjectModel(REPORT_EXPORT_MODEL) private readonly exports: Model<ReportExportDoc>,
    private readonly reports: ReportsService,
    private readonly roles: RolesService,
    private readonly users: UsersService,
    private readonly storage: StorageService,
    private readonly queues: QueueRegistry,
    private readonly config: BusinessConfigService,
    private readonly audit: AuditService,
  ) {}

  async create(
    user: AuthUser,
    input: ReportExportCreateInput,
    ctx?: AuditContext,
  ): Promise<ReportExportView> {
    this.reports.assertAllowed(user, input.reportKey);
    const [doc] = await this.exports.create([
      {
        reportKey: input.reportKey,
        format: input.format,
        filters: input.filters,
        status: 'QUEUED',
        requestedBy: new Types.ObjectId(user.id),
        attempts: 0,
      },
    ]);
    const created = (doc as unknown as { toObject(): ReportExportDoc }).toObject();
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'report.export.request',
      entityType: 'ReportExport',
      entityId: created._id.toHexString(),
      after: { reportKey: input.reportKey, format: input.format, filters: input.filters },
      context: ctx,
    });
    await this.enqueue(created._id);
    return toExportView(created);
  }

  private async enqueue(id: Types.ObjectId): Promise<void> {
    await this.queues.add(
      QUEUES.SCHEDULED,
      'reports.export',
      { exportId: id.toHexString() },
      { jobId: `report-export-${id.toHexString()}-${Date.now()}` },
    );
  }

  async listMine(user: AuthUser): Promise<ReportExportView[]> {
    const docs = await this.exports
      .find({ requestedBy: new Types.ObjectId(user.id) })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean<ReportExportDoc[]>()
      .exec();
    return docs.map(toExportView);
  }

  /** Signed link to the file; only for the requester, and only while it is ready. */
  async downloadUrl(user: AuthUser, id: string): Promise<{ url: string }> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.exports
          .findOne({ _id: new Types.ObjectId(id), requestedBy: new Types.ObjectId(user.id) })
          .lean<ReportExportDoc>()
          .exec()
      : null;
    if (!doc) throw new NotFoundError('Export', id);
    if (doc.status !== 'READY' || !doc.storageKey)
      throw new DomainError('EXPORT_NOT_READY', 'This export is not ready to download.');
    const ttl = await this.config.get('documents.downloadUrlTtlSeconds');
    return {
      url: await this.storage.presignDownload(doc.storageKey, ttl, { fileName: doc.fileName }),
    };
  }

  /** The requester's current access (never a snapshot from request time). */
  private async principal(userId: Types.ObjectId): Promise<AuthUser | null> {
    const u = await this.users.findAuthState(userId.toHexString());
    if (!u || u.status !== 'ACTIVE') return null;
    const access = await this.roles.accessFor(userId);
    return { id: userId.toHexString(), userType: 'ADMIN', permVersion: u.permVersion, ...access };
  }

  /** Builds one export. Safe to call twice: only a QUEUED export is claimed. */
  async run(exportId: string): Promise<void> {
    if (!Types.ObjectId.isValid(exportId)) return;
    const doc = await this.exports
      .findOneAndUpdate(
        { _id: new Types.ObjectId(exportId), status: 'QUEUED' },
        { $set: { status: 'RUNNING', startedAt: new Date() }, $inc: { attempts: 1 } },
        { new: true },
      )
      .lean<ReportExportDoc>()
      .exec();
    if (!doc) return;
    try {
      const user = await this.principal(doc.requestedBy);
      if (!user || !hasPermission(user, 'report.export') || !hasPermission(user, 'report.read'))
        throw new ForbiddenError();
      const def = this.reports.assertAllowed(user, doc.reportKey);
      const maxRows = await this.config.get('report.exportMaxRows');
      const result: ReportResult = await this.reports.run(user, doc.reportKey, doc.filters ?? {}, maxRows);
      const columns = exportColumns(result.columns);
      const rows = result.totals
        ? [...result.rows, { ...result.totals, [result.columns[0]!.key]: 'Total' }]
        : result.rows;
      const stamp = new Date().toISOString().slice(0, 10);
      const base = `${doc.reportKey}-${stamp}`;
      const lines = filterLines(def, result.filters);
      if (result.truncated) lines.push(['Note', `Limited to the first ${maxRows} rows`]);
      if (result.locationLimited) lines.push(['Note', 'Limited to your assigned states or cities']);
      const body =
        doc.format === 'CSV' ? toCsv(rows, columns) : await toXlsx(def.title, rows, columns, lines);
      const storageKey = `exports/${new Types.ObjectId().toHexString()}`;
      await this.storage.putBuffer(
        storageKey,
        body,
        doc.format === 'CSV'
          ? 'text/csv; charset=utf-8'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      const days = await this.config.get('report.exportRetentionDays');
      await this.exports.updateOne(
        { _id: doc._id, status: 'RUNNING' },
        {
          $set: {
            status: 'READY',
            storageKey,
            fileName: `${base}.${doc.format === 'CSV' ? 'csv' : 'xlsx'}`,
            rowCount: result.rows.length,
            truncated: result.truncated,
            completedAt: new Date(),
            expiresAt: new Date(Date.now() + days * 86_400_000),
          },
          $unset: { error: 1 },
        },
      );
      await this.audit.record({
        actor: { userId: doc.requestedBy.toHexString(), userType: 'ADMIN' },
        action: 'report.export.ready',
        entityType: 'ReportExport',
        entityId: exportId,
        after: { rowCount: result.rows.length, truncated: result.truncated },
      });
    } catch (err) {
      const forbidden = err instanceof ForbiddenError || (err as DomainError).code === 'FORBIDDEN';
      const retry = !forbidden && doc.attempts < MAX_ATTEMPTS;
      this.logger.warn({ exportId, err: (err as Error).message }, 'Report export failed');
      await this.exports.updateOne(
        { _id: doc._id, status: 'RUNNING' },
        {
          $set: {
            status: retry ? 'QUEUED' : 'FAILED',
            error: forbidden
              ? 'You no longer have permission to export this report.'
              : 'The export could not be built. Try again later.',
            ...(retry ? {} : { completedAt: new Date() }),
          },
        },
      );
      if (retry) await this.enqueue(doc._id);
    }
  }

  /**
   * Periodic upkeep: re-queues exports stuck in RUNNING or never picked up (lost job), and deletes
   * files past their retention period.
   */
  async tick(now = new Date()): Promise<{ requeued: number; expired: number }> {
    const stuck = await this.exports
      .find({
        $or: [
          { status: 'RUNNING', startedAt: { $lt: new Date(now.getTime() - STUCK_AFTER_MS) } },
          { status: 'QUEUED', updatedAt: { $lt: new Date(now.getTime() - STUCK_AFTER_MS) } },
        ],
      })
      .lean<ReportExportDoc[]>()
      .exec();
    let requeued = 0;
    for (const d of stuck) {
      const giveUp = d.attempts >= MAX_ATTEMPTS;
      const res = await this.exports.updateOne(
        { _id: d._id, status: d.status },
        giveUp
          ? {
              $set: {
                status: 'FAILED',
                error: 'The export could not be built. Try again later.',
                completedAt: now,
              },
            }
          : { $set: { status: 'QUEUED' } },
      );
      if (res.modifiedCount && !giveUp) {
        await this.enqueue(d._id);
        requeued += 1;
      }
    }
    const old = await this.exports
      .find({ status: 'READY', expiresAt: { $lte: now } })
      .lean<ReportExportDoc[]>()
      .exec();
    for (const d of old) {
      if (d.storageKey) await this.storage.delete(d.storageKey).catch(() => undefined);
      await this.exports.updateOne(
        { _id: d._id, status: 'READY' },
        { $set: { status: 'EXPIRED' }, $unset: { storageKey: 1 } },
      );
    }
    return { requeued, expired: old.length };
  }
}

/* ================================================================ controller (API §4.32) */

class ReportFilterDto extends createZodDto(reportFilterSchema) {}
class ReportExportDto extends createZodDto(reportExportCreateSchema) {}

@ApiTags('Reports (admin)')
@ApiBearerAuth()
@PlatformOnly()
@GeoScoped()
@Controller('admin')
export class AdminReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly exports: ReportExportsService,
    private readonly config: BusinessConfigService,
  ) {}

  @Get('reports')
  @RequirePermissions('report.read')
  catalogue(@CurrentUser() user: AuthUser): ReportDefinition[] {
    return this.reports.catalogue(user);
  }

  @Get('reports/exports')
  @RequirePermissions('report.export')
  myExports(@CurrentUser() user: AuthUser): Promise<ReportExportView[]> {
    return this.exports.listMine(user);
  }

  @Post('reports/exports')
  @RequirePermissions('report.read', 'report.export')
  @ApiZodBody(ReportExportDto)
  createExport(
    @Body() dto: ReportExportDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ReportExportView> {
    return this.exports.create(user, dto, ctx);
  }

  @Get('reports/exports/:id/download')
  @RequirePermissions('report.export')
  download(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<{ url: string }> {
    return this.exports.downloadUrl(user, id);
  }

  @Get('reports/:key')
  @RequirePermissions('report.read')
  @ApiZodQuery(ReportFilterDto)
  async run(
    @Param('key') key: string,
    @Query() q: ReportFilterDto,
    @CurrentUser() user: AuthUser,
  ): Promise<ReportResult> {
    const def = this.reports.assertAllowed(user, key);
    return this.reports.run(user, def.key, q, await this.config.get('report.maxRows'));
  }

  @Get('dashboard/kpis')
  @RequirePermissions('report.read')
  kpis(@CurrentUser() user: AuthUser): Promise<AdminKpisView> {
    return this.reports.adminKpis(user);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([{ name: REPORT_EXPORT_MODEL, schema: reportExportSchema }]),
    UsersModule,
  ],
  controllers: [AdminReportsController],
  providers: [ReportsService, ReportExportsService],
  exports: [ReportsService, ReportExportsService],
})
export class ReportsModule {}
