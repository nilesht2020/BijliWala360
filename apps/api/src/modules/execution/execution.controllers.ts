import { Body, Controller, Get, HttpCode, Param, Post, Query, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Types } from 'mongoose';
import {
  adminAttendanceListQuerySchema,
  adminComplaintListQuerySchema,
  attendanceBulkConfirmSchema,
  attendanceCorrectionSchema,
  attendanceListQuerySchema,
  attendanceReviewSchema,
  attendanceSummaryQuerySchema,
  checkInSchema,
  checkOutSchema,
  complaintAssignSchema,
  complaintCommentSchema,
  complaintCreateSchema,
  complaintListQuerySchema,
  complaintReopenSchema,
  complaintResolveSchema,
  correctionRequestSchema,
  dailyOpsQuerySchema,
  leaveCreateSchema,
  leaveDecisionSchema,
  leaveListQuerySchema,
  PERFORMANCE_SUBJECTS,
  proxyAttendanceSchema,
  ratingCreateSchema,
  type AttendanceSummary,
  type AttendanceView,
  type ComplaintView,
  type DailyOpsView,
  type LeaveView,
  type PerformanceSubject,
  type PerformanceView,
  type RatingView,
  type SiteCodeView,
} from '@bijliwala/contracts';
import type { AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { CurrentUser, PlatformOnly, RequirePermissions } from '../../core/auth/decorators';
import { hasPermission } from '../../core/auth/guards';
import { DomainError, ForbiddenError } from '../../core/errors/domain-error';
import { ReqContext } from '../../core/http/request-context';
import { PagedResult } from '../../core/http/response-envelope.interceptor';
import { ApiZodBody, ApiZodQuery, createZodDto } from '../../core/http/zod';
import { Idempotent, IdempotencyInterceptor } from '../../core/idempotency/idempotency.interceptor';
import { AttendanceService } from './attendance.service';
import { ComplaintsService } from './complaints.service';
import { LeaveService } from './leave.service';
import { OperationsService } from './operations.service';
import { PerformanceService } from './performance.service';
import type { RatingDoc } from './schemas';

class CheckInDto extends createZodDto(checkInSchema) {}
class CheckOutDto extends createZodDto(checkOutSchema) {}
class ProxyDto extends createZodDto(proxyAttendanceSchema) {}
class ReviewDto extends createZodDto(attendanceReviewSchema) {}
class BulkConfirmDto extends createZodDto(attendanceBulkConfirmSchema) {}
class CorrectionDto extends createZodDto(attendanceCorrectionSchema) {}
class CorrectionRequestDto extends createZodDto(correctionRequestSchema) {}
class AttendanceListDto extends createZodDto(attendanceListQuerySchema) {}
class AdminAttendanceListDto extends createZodDto(adminAttendanceListQuerySchema) {}
class SummaryDto extends createZodDto(attendanceSummaryQuerySchema) {}
class DailyDto extends createZodDto(dailyOpsQuerySchema) {}
class ComplaintCreateDto extends createZodDto(complaintCreateSchema) {}
class ComplaintCommentDto extends createZodDto(complaintCommentSchema) {}
class ComplaintAssignDto extends createZodDto(complaintAssignSchema) {}
class ComplaintResolveDto extends createZodDto(complaintResolveSchema) {}
class ComplaintReopenDto extends createZodDto(complaintReopenSchema) {}
class ComplaintListDto extends createZodDto(complaintListQuerySchema) {}
class AdminComplaintListDto extends createZodDto(adminComplaintListQuerySchema) {}
class RatingDto extends createZodDto(ratingCreateSchema) {}
class LeaveCreateDto extends createZodDto(leaveCreateSchema) {}
class LeaveDecisionDto extends createZodDto(leaveDecisionSchema) {}
class LeaveListDto extends createZodDto(leaveListQuerySchema) {}

const ratingView = (r: RatingDoc): RatingView => ({
  id: r._id.toHexString(),
  assignmentId: r.assignmentId.toHexString(),
  stars: r.stars,
  ...(r.comment ? { comment: r.comment } : {}),
  createdAt: r.createdAt.toISOString(),
});

/** Self-service leave and corrections are for providers: professionals mark, vendor admins proxy. */
function requireProviderAttendance(user: AuthUser): void {
  if (!hasPermission(user, 'attendance.mark') && !hasPermission(user, 'attendance.proxy'))
    throw new ForbiddenError();
}

/* ================================================================ provider, vendor and company side */

@ApiTags('Attendance')
@ApiBearerAuth()
@Controller()
export class AttendanceController {
  constructor(
    private readonly attendance: AttendanceService,
    private readonly operations: OperationsService,
    private readonly performance: PerformanceService,
  ) {}

  @Post('assignments/:id/attendance/check-in')
  @RequirePermissions('attendance.mark')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(CheckInDto)
  async checkIn(
    @Param('id') id: string,
    @Body() dto: CheckInDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AttendanceView> {
    return this.attendance.toView(await this.attendance.checkIn(user, id, dto, ctx), false);
  }

  @Post('assignments/:id/attendance/check-out')
  @HttpCode(200)
  @RequirePermissions('attendance.mark')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(CheckOutDto)
  async checkOut(
    @Param('id') id: string,
    @Body() dto: CheckOutDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AttendanceView> {
    return this.attendance.toView(await this.attendance.checkOut(user, id, dto, ctx), false);
  }

  @Post('vendors/me/attendance/proxy')
  @RequirePermissions('attendance.proxy')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(ProxyDto)
  async proxy(
    @Body() dto: ProxyDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AttendanceView> {
    return this.attendance.toView(await this.attendance.proxy(user, dto, ctx), false);
  }

  @Get('attendance')
  @RequirePermissions('assignment.read')
  @ApiZodQuery(AttendanceListDto)
  async list(
    @Query() q: AttendanceListDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PagedResult<AttendanceView>> {
    const { items, meta } = await this.attendance.list(user, q);
    return new PagedResult(items, meta);
  }

  @Post('attendance/:id/review')
  @HttpCode(200)
  @RequirePermissions('attendance.review')
  @ApiZodBody(ReviewDto)
  async review(
    @Param('id') id: string,
    @Body() dto: ReviewDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AttendanceView> {
    return this.attendance.toView(await this.attendance.review(user, id, dto, ctx), false);
  }

  @Post('attendance/confirm')
  @HttpCode(200)
  @RequirePermissions('attendance.review')
  @ApiZodBody(BulkConfirmDto)
  confirmMany(
    @Body() dto: BulkConfirmDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<{ confirmed: number }> {
    return this.attendance.confirmMany(user, dto.ids, ctx);
  }

  @Post('attendance/:id/correction-request')
  @HttpCode(200)
  @ApiZodBody(CorrectionRequestDto)
  async correctionRequest(
    @Param('id') id: string,
    @Body() dto: CorrectionRequestDto,
    @CurrentUser() user: AuthUser,
  ): Promise<AttendanceView> {
    requireProviderAttendance(user);
    return this.attendance.toView(await this.attendance.requestCorrection(user, id, dto), false);
  }

  @Get('attendance/site-code')
  @RequirePermissions('attendance.review')
  siteCode(@Query('siteId') siteId: string, @CurrentUser() user: AuthUser): Promise<SiteCodeView> {
    return this.attendance.siteCodeFor(user, siteId);
  }

  @Get('operations/daily')
  @RequirePermissions('attendance.review')
  @ApiZodQuery(DailyDto)
  daily(@Query() q: DailyDto, @CurrentUser() user: AuthUser): Promise<DailyOpsView> {
    return this.operations.daily(user, q);
  }

  @Post('assignments/:id/rating')
  @RequirePermissions('rating.create')
  @ApiZodBody(RatingDto)
  async rate(
    @Param('id') id: string,
    @Body() dto: RatingDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<RatingView> {
    return ratingView(await this.performance.rate(user, id, dto, ctx));
  }

  /** Which of these assignments the company already rated (drives the "Rate" prompt). */
  @Get('ratings/rated')
  @RequirePermissions('rating.create')
  async rated(@Query('assignmentIds') ids: string | undefined): Promise<string[]> {
    const list = (ids ?? '')
      .split(',')
      .filter((x) => /^[a-f0-9]{24}$/i.test(x))
      .slice(0, 200);
    return [...(await this.performance.ratedAssignmentIds(list.map((x) => new Types.ObjectId(x))))];
  }

  @Get('performance/me')
  @RequirePermissions('invitation.respond')
  myPerformance(@CurrentUser() user: AuthUser): Promise<PerformanceView> {
    return this.performance.mine(user);
  }
}

@ApiTags('Complaints')
@ApiBearerAuth()
@Controller('complaints')
export class ComplaintsController {
  constructor(private readonly complaints: ComplaintsService) {}

  @Post()
  @RequirePermissions('complaint.create')
  @ApiZodBody(ComplaintCreateDto)
  async raise(
    @Body() dto: ComplaintCreateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ComplaintView> {
    return this.complaints.toView(await this.complaints.raise(user, dto, ctx), false);
  }

  @Get()
  @RequirePermissions('complaint.create')
  @ApiZodQuery(ComplaintListDto)
  async list(
    @Query() q: ComplaintListDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PagedResult<ComplaintView>> {
    const { items, meta } = await this.complaints.listMine(user, q);
    return new PagedResult(items, meta);
  }

  @Get(':id')
  @RequirePermissions('complaint.create')
  async get(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<ComplaintView> {
    return this.complaints.toView(await this.complaints.getMine(user, id), false);
  }

  @Post(':id/comments')
  @RequirePermissions('complaint.create')
  @ApiZodBody(ComplaintCommentDto)
  async comment(
    @Param('id') id: string,
    @Body() dto: ComplaintCommentDto,
    @CurrentUser() user: AuthUser,
  ): Promise<ComplaintView> {
    const c = await this.complaints.getMine(user, id);
    return this.complaints.toView(await this.complaints.comment(c, user, 'RAISER', dto.text, false), false);
  }

  @Post(':id/reopen')
  @HttpCode(200)
  @RequirePermissions('complaint.create')
  @ApiZodBody(ComplaintReopenDto)
  async reopen(
    @Param('id') id: string,
    @Body() dto: ComplaintReopenDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ComplaintView> {
    return this.complaints.toView(await this.complaints.reopen(user, id, dto.reason, ctx), false);
  }
}

@ApiTags('Leave')
@ApiBearerAuth()
@Controller('leave-requests')
export class LeaveController {
  constructor(private readonly leave: LeaveService) {}

  @Post()
  @ApiZodBody(LeaveCreateDto)
  async create(
    @Body() dto: LeaveCreateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<LeaveView> {
    requireProviderAttendance(user);
    const [v] = await this.leave.toViews([await this.leave.create(user, dto, ctx)], false);
    return v as LeaveView;
  }

  @Get('mine')
  @ApiZodQuery(LeaveListDto)
  async mine(@Query() q: LeaveListDto, @CurrentUser() user: AuthUser): Promise<PagedResult<LeaveView>> {
    requireProviderAttendance(user);
    const { items, meta } = await this.leave.listMine(user, q);
    return new PagedResult(items, meta);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<LeaveView> {
    requireProviderAttendance(user);
    const [v] = await this.leave.toViews([await this.leave.cancelMine(user, id, ctx)], false);
    return v as LeaveView;
  }
}

/* ================================================================ admin */

@ApiTags('Execution (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin')
export class AdminExecutionController {
  constructor(
    private readonly attendance: AttendanceService,
    private readonly operations: OperationsService,
    private readonly complaints: ComplaintsService,
    private readonly leave: LeaveService,
    private readonly performance: PerformanceService,
  ) {}

  /* attendance */

  @Get('attendance')
  @RequirePermissions('attendance.correct')
  @ApiZodQuery(AdminAttendanceListDto)
  async attendanceList(@Query() q: AdminAttendanceListDto): Promise<PagedResult<AttendanceView>> {
    const { items, meta } = await this.attendance.adminList(q);
    return new PagedResult(items, meta);
  }

  @Post('attendance/:id/correct')
  @HttpCode(200)
  @RequirePermissions('attendance.correct')
  @ApiZodBody(CorrectionDto)
  async correct(
    @Param('id') id: string,
    @Body() dto: CorrectionDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AttendanceView> {
    return this.attendance.toView(await this.attendance.correct(id, dto, user, ctx), true);
  }

  @Get('attendance/summary')
  @RequirePermissions('job.read')
  @ApiZodQuery(SummaryDto)
  summary(@Query() q: SummaryDto): Promise<AttendanceSummary> {
    return this.attendance.summary(q.jobId, q.from, q.to);
  }

  @Get('attendance/site-code')
  @RequirePermissions('attendance.correct')
  siteCode(@Query('siteId') siteId: string, @CurrentUser() user: AuthUser): Promise<SiteCodeView> {
    return this.attendance.siteCodeFor(user, siteId);
  }

  @Get('operations/daily')
  @RequirePermissions('job.read')
  @ApiZodQuery(DailyDto)
  daily(@Query() q: DailyDto, @CurrentUser() user: AuthUser): Promise<DailyOpsView> {
    return this.operations.daily(user, q);
  }

  /* complaints */

  @Post('complaints')
  @RequirePermissions('complaint.create')
  @ApiZodBody(ComplaintCreateDto)
  async raise(
    @Body() dto: ComplaintCreateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ComplaintView> {
    return this.complaints.toView(await this.complaints.raise(user, dto, ctx), true);
  }

  @Get('complaints')
  @RequirePermissions('complaint.manage')
  @ApiZodQuery(AdminComplaintListDto)
  async complaintList(
    @Query() q: AdminComplaintListDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PagedResult<ComplaintView>> {
    const { items, meta } = await this.complaints.adminList(user, q);
    return new PagedResult(items, meta);
  }

  @Get('complaints/:id')
  @RequirePermissions('complaint.manage')
  async complaint(@Param('id') id: string): Promise<ComplaintView> {
    return this.complaints.toView(await this.complaints.getDoc(id), true);
  }

  @Post('complaints/:id/assign')
  @HttpCode(200)
  @RequirePermissions('complaint.manage')
  @ApiZodBody(ComplaintAssignDto)
  async assign(
    @Param('id') id: string,
    @Body() dto: ComplaintAssignDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ComplaintView> {
    return this.complaints.toView(await this.complaints.assign(id, dto.userId, user, ctx), true);
  }

  @Post('complaints/:id/start')
  @HttpCode(200)
  @RequirePermissions('complaint.manage')
  async start(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ComplaintView> {
    return this.complaints.toView(await this.complaints.startWork(id, user, ctx), true);
  }

  @Post('complaints/:id/comments')
  @RequirePermissions('complaint.manage')
  @ApiZodBody(ComplaintCommentDto)
  async adminComment(
    @Param('id') id: string,
    @Body() dto: ComplaintCommentDto,
    @CurrentUser() user: AuthUser,
  ): Promise<ComplaintView> {
    const c = await this.complaints.getDoc(id);
    return this.complaints.toView(
      await this.complaints.comment(c, user, 'ADMIN', dto.text, dto.internal ?? false),
      true,
    );
  }

  @Post('complaints/:id/resolve')
  @HttpCode(200)
  @RequirePermissions('complaint.manage')
  @ApiZodBody(ComplaintResolveDto)
  async resolve(
    @Param('id') id: string,
    @Body() dto: ComplaintResolveDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ComplaintView> {
    return this.complaints.toView(await this.complaints.resolve(id, dto.outcome, dto.note, user, ctx), true);
  }

  @Post('complaints/:id/close')
  @HttpCode(200)
  @RequirePermissions('complaint.manage')
  async close(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ComplaintView> {
    return this.complaints.toView(await this.complaints.close(id, user, ctx), true);
  }

  /* leave */

  @Get('leave-requests')
  @RequirePermissions('attendance.correct')
  @ApiZodQuery(LeaveListDto)
  async leaveList(@Query() q: LeaveListDto): Promise<PagedResult<LeaveView>> {
    const { items, meta } = await this.leave.adminList(q);
    return new PagedResult(items, meta);
  }

  @Post('leave-requests/:id/approve')
  @HttpCode(200)
  @RequirePermissions('attendance.correct')
  @ApiZodBody(LeaveDecisionDto)
  async approveLeave(
    @Param('id') id: string,
    @Body() dto: LeaveDecisionDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<LeaveView> {
    const [v] = await this.leave.toViews(
      [await this.leave.decide(id, 'APPROVED', dto.note, user, ctx)],
      true,
    );
    return v as LeaveView;
  }

  @Post('leave-requests/:id/reject')
  @HttpCode(200)
  @RequirePermissions('attendance.correct')
  @ApiZodBody(LeaveDecisionDto)
  async rejectLeave(
    @Param('id') id: string,
    @Body() dto: LeaveDecisionDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<LeaveView> {
    const [v] = await this.leave.toViews(
      [await this.leave.decide(id, 'REJECTED', dto.note, user, ctx)],
      true,
    );
    return v as LeaveView;
  }

  /* performance */

  @Get('performance/:kind/:id')
  @RequirePermissions('provider.read')
  performanceOf(@Param('kind') kind: string, @Param('id') id: string): Promise<PerformanceView> {
    if (!(PERFORMANCE_SUBJECTS as readonly string[]).includes(kind))
      throw new DomainError('VALIDATION_FAILED', 'Unknown performance subject.');
    return this.performance.view(kind as PerformanceSubject, id);
  }

  @Post('performance/recompute')
  @HttpCode(200)
  @RequirePermissions('config.manage')
  async recompute(): Promise<{ subjects: number }> {
    return { subjects: await this.performance.recomputeAll() };
  }
}
