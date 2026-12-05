import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  adminInvitationListQuerySchema,
  assignmentListQuerySchema,
  assignmentReasonSchema,
  changeRequestCreateSchema,
  changeRequestDecisionSchema,
  changeRequestListQuerySchema,
  IDEMPOTENCY_HEADER,
  invitationListQuerySchema,
  invitationResponseSchema,
  invitationSendSchema,
  invitationWithdrawSchema,
  matchOverrideSchema,
  myAssignmentListQuerySchema,
  proposalCreateSchema,
  proposalListQuerySchema,
  proposalRejectSchema,
  proposalUpdateSchema,
  replacementProposalSchema,
  warningAckSchema,
  type AllocationCandidateView,
  type AssignmentView,
  type ChangeRequestView,
  type EligibleWorkerView,
  type InvitationSendResult,
  type InvitationView,
  type MatchRunSummary,
  type MatchRunView,
  type ProposalApproveResult,
  type ProposalView,
} from '@bijliwala/contracts';
import type { AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { CurrentUser, PlatformOnly, Public, RequirePermissions } from '../../core/auth/decorators';
import { hasPermission } from '../../core/auth/guards';
import { ForbiddenError } from '../../core/errors/domain-error';
import { parseIfMatch } from '../../core/http/if-match';
import { ReqContext } from '../../core/http/request-context';
import { PagedResult, RawResponse } from '../../core/http/response-envelope.interceptor';
import { ApiZodBody, ApiZodQuery, createZodDto } from '../../core/http/zod';
import { Idempotent, IdempotencyInterceptor } from '../../core/idempotency/idempotency.interceptor';
import { AssignmentsService, requestView } from './assignments.service';
import { InvitationsService } from './invitations.service';
import { MatchingService } from './matching.service';
import { AllocationProposalsService } from './proposals.service';

class OverrideDto extends createZodDto(matchOverrideSchema) {}
class SendDto extends createZodDto(invitationSendSchema) {}
class WithdrawDto extends createZodDto(invitationWithdrawSchema) {}
class AdminInvitationListDto extends createZodDto(adminInvitationListQuerySchema) {}
class InvitationListDto extends createZodDto(invitationListQuerySchema) {}
class ResponseDto extends createZodDto(invitationResponseSchema) {}
class ProposalCreateDto extends createZodDto(proposalCreateSchema) {}
class ProposalUpdateDto extends createZodDto(proposalUpdateSchema) {}
class ReplacementDto extends createZodDto(replacementProposalSchema) {}
class AckDto extends createZodDto(warningAckSchema) {}
class RejectDto extends createZodDto(proposalRejectSchema) {}
class ProposalListDto extends createZodDto(proposalListQuerySchema) {}
class AssignmentListDto extends createZodDto(assignmentListQuerySchema) {}
class MyAssignmentListDto extends createZodDto(myAssignmentListQuerySchema) {}
class AssignmentReasonDto extends createZodDto(assignmentReasonSchema) {}
class ChangeRequestDto extends createZodDto(changeRequestCreateSchema) {}
class DecisionDto extends createZodDto(changeRequestDecisionSchema) {}
class ChangeRequestListDto extends createZodDto(changeRequestListQuerySchema) {}

function requireProposalAccess(user: AuthUser): void {
  if (!hasPermission(user, 'allocation.propose') && !hasPermission(user, 'allocation.approve'))
    throw new ForbiddenError();
}

/* ================================================================ matching and invitations (admin) */

@ApiTags('Matching and invitations (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin')
export class AdminMatchingController {
  constructor(
    private readonly matching: MatchingService,
    private readonly invitations: InvitationsService,
  ) {}

  @Post('jobs/:jobId/positions/:positionId/match-runs')
  @RequirePermissions('matching.run')
  async run(
    @Param('jobId') jobId: string,
    @Param('positionId') positionId: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<MatchRunView> {
    return this.matching.toView(await this.matching.run(jobId, positionId, user, ctx));
  }

  @Get('jobs/:jobId/match-runs')
  @RequirePermissions('matching.run')
  list(@Param('jobId') jobId: string): Promise<MatchRunSummary[]> {
    return this.matching.listForJob(jobId);
  }

  @Get('match-runs/:id')
  @RequirePermissions('matching.run')
  async get(@Param('id') id: string): Promise<MatchRunView> {
    return this.matching.toView(await this.matching.getDoc(id));
  }

  @Post('match-runs/:id/overrides')
  @HttpCode(200)
  @RequirePermissions('matching.override')
  @ApiZodBody(OverrideDto)
  async override(
    @Param('id') id: string,
    @Body() dto: OverrideDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<MatchRunView> {
    return this.matching.toView(await this.matching.override(id, dto, user, ctx));
  }

  @Post('match-runs/:id/invitations')
  @HttpCode(200)
  @RequirePermissions('invitation.send')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(SendDto)
  send(
    @Param('id') id: string,
    @Body() dto: SendDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<InvitationSendResult> {
    return this.invitations.send(id, dto, user, ctx);
  }

  @Get('jobs/:jobId/invitations')
  @RequirePermissions('job.read')
  @ApiZodQuery(AdminInvitationListDto)
  async invitationsForJob(
    @Param('jobId') jobId: string,
    @Query() q: AdminInvitationListDto,
  ): Promise<PagedResult<InvitationView>> {
    const { items, meta } = await this.invitations.adminList(jobId, q);
    return new PagedResult(items, meta);
  }

  @Get('invitations/:id')
  @RequirePermissions('job.read')
  async invitation(@Param('id') id: string): Promise<InvitationView> {
    return this.invitations.toView(await this.invitations.getDoc(id), true);
  }

  @Post('invitations/:id/withdraw')
  @HttpCode(200)
  @RequirePermissions('invitation.send')
  @ApiZodBody(WithdrawDto)
  async withdraw(
    @Param('id') id: string,
    @Body() dto: WithdrawDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<InvitationView> {
    return this.invitations.toView(await this.invitations.withdraw(id, dto.reason, user, ctx), true);
  }
}

/* ================================================================ allocation proposals (admin) */

@ApiTags('Allocation proposals (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin')
export class AdminProposalsController {
  constructor(private readonly proposals: AllocationProposalsService) {}

  @Get('jobs/:jobId/allocation-candidates')
  @RequirePermissions('allocation.propose')
  candidates(
    @Param('jobId') jobId: string,
    @Query('positionId') positionId: string | undefined,
  ): Promise<AllocationCandidateView[]> {
    return this.proposals.candidates(jobId, positionId || undefined);
  }

  @Post('jobs/:jobId/allocation-proposals')
  @RequirePermissions('allocation.propose')
  @ApiZodBody(ProposalCreateDto)
  async create(
    @Param('jobId') jobId: string,
    @Body() dto: ProposalCreateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ProposalView> {
    return this.proposals.toView(await this.proposals.create(jobId, dto, user, ctx));
  }

  @Post('assignments/:id/replacement-proposal')
  @RequirePermissions('allocation.propose')
  @ApiZodBody(ReplacementDto)
  async replacement(
    @Param('id') id: string,
    @Body() dto: ReplacementDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ProposalView> {
    return this.proposals.toView(await this.proposals.createReplacement(id, dto, user, ctx));
  }

  @Get('allocation-proposals')
  @ApiZodQuery(ProposalListDto)
  async list(@Query() q: ProposalListDto, @CurrentUser() user: AuthUser): Promise<PagedResult<ProposalView>> {
    requireProposalAccess(user);
    const { items, meta } = await this.proposals.list(q);
    return new PagedResult(items, meta);
  }

  @Get('allocation-proposals/:id')
  async get(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<ProposalView> {
    requireProposalAccess(user);
    return this.proposals.toView(await this.proposals.getDoc(id));
  }

  @Patch('allocation-proposals/:id')
  @RequirePermissions('allocation.propose')
  @ApiZodBody(ProposalUpdateDto)
  async update(
    @Param('id') id: string,
    @Body() dto: ProposalUpdateDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ProposalView> {
    return this.proposals.toView(await this.proposals.update(id, dto, parseIfMatch(ifMatch), user, ctx));
  }

  @Post('allocation-proposals/:id/validate')
  @HttpCode(200)
  async validate(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<ProposalView> {
    requireProposalAccess(user);
    return this.proposals.toView(await this.proposals.revalidate(id));
  }

  @Post('allocation-proposals/:id/warnings/ack')
  @HttpCode(200)
  @RequirePermissions('allocation.propose')
  @ApiZodBody(AckDto)
  async ack(
    @Param('id') id: string,
    @Body() dto: AckDto,
    @CurrentUser() user: AuthUser,
  ): Promise<ProposalView> {
    return this.proposals.toView(await this.proposals.acknowledge(id, dto.lineId, dto.codes, user));
  }

  @Post('allocation-proposals/:id/submit')
  @HttpCode(200)
  @RequirePermissions('allocation.propose')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  async submit(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ProposalView> {
    return this.proposals.toView(await this.proposals.submit(id, user, ctx));
  }

  @Post('allocation-proposals/:id/approve')
  @HttpCode(200)
  @RequirePermissions('allocation.approve')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  approve(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ProposalApproveResult> {
    return this.proposals.approve(id, user, ctx);
  }

  @Post('allocation-proposals/:id/reject')
  @HttpCode(200)
  @RequirePermissions('allocation.approve')
  @ApiZodBody(RejectDto)
  async reject(
    @Param('id') id: string,
    @Body() dto: RejectDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ProposalView> {
    return this.proposals.toView(await this.proposals.reject(id, dto.reason, user, ctx));
  }

  @Post('allocation-proposals/:id/cancel')
  @HttpCode(200)
  @RequirePermissions('allocation.propose')
  async cancel(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ProposalView> {
    return this.proposals.toView(await this.proposals.cancel(id, user, ctx));
  }

  @Post('allocation-proposals/:id/clone')
  @RequirePermissions('allocation.propose')
  async clone(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ProposalView> {
    return this.proposals.toView(await this.proposals.clone(id, user, ctx));
  }
}

/* ================================================================ assignments (admin) */

@ApiTags('Assignments (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin')
export class AdminAssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get('assignments')
  @RequirePermissions('assignment.read')
  @ApiZodQuery(AssignmentListDto)
  async list(@Query() q: AssignmentListDto): Promise<PagedResult<AssignmentView>> {
    const { items, meta } = await this.assignments.adminList(q);
    return new PagedResult(items, meta);
  }

  @Get('assignments/:id')
  @RequirePermissions('assignment.read')
  async get(@Param('id') id: string): Promise<AssignmentView> {
    return this.assignments.toView(await this.assignments.getDoc(id), 'ADMIN');
  }

  @Post('assignments/:id/cancel')
  @HttpCode(200)
  @RequirePermissions('assignment.manage')
  @ApiZodBody(AssignmentReasonDto)
  async cancel(
    @Param('id') id: string,
    @Body() dto: AssignmentReasonDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AssignmentView> {
    return this.assignments.toView(await this.assignments.cancel(id, dto.reason, user, ctx), 'ADMIN');
  }

  @Post('assignments/:id/complete')
  @HttpCode(200)
  @RequirePermissions('assignment.manage')
  async complete(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AssignmentView> {
    return this.assignments.toView(await this.assignments.complete(id, user, ctx), 'ADMIN');
  }

  @Post('assignments/:id/mark-no-show')
  @HttpCode(200)
  @RequirePermissions('assignment.manage')
  async noShow(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AssignmentView> {
    return this.assignments.toView(await this.assignments.markNoShow(id, user, ctx), 'ADMIN');
  }

  @Get('assignment-change-requests')
  @RequirePermissions('assignment.manage')
  @ApiZodQuery(ChangeRequestListDto)
  async requests(@Query() q: ChangeRequestListDto): Promise<PagedResult<ChangeRequestView>> {
    const { items, meta } = await this.assignments.listRequests(q);
    return new PagedResult(items, meta);
  }

  @Post('assignment-change-requests/:id/approve')
  @HttpCode(200)
  @RequirePermissions('assignment.manage')
  @ApiZodBody(DecisionDto)
  async approveRequest(
    @Param('id') id: string,
    @Body() dto: DecisionDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ChangeRequestView> {
    return requestView(await this.assignments.decideRequest(id, 'APPROVED', dto.note, user, ctx));
  }

  @Post('assignment-change-requests/:id/reject')
  @HttpCode(200)
  @RequirePermissions('assignment.manage')
  @ApiZodBody(DecisionDto)
  async rejectRequest(
    @Param('id') id: string,
    @Body() dto: DecisionDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ChangeRequestView> {
    return requestView(await this.assignments.decideRequest(id, 'REJECTED', dto.note, user, ctx));
  }
}

/* ================================================================ provider and company side */

@ApiTags('Invitations')
@ApiBearerAuth()
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get()
  @RequirePermissions('invitation.respond')
  @ApiZodQuery(InvitationListDto)
  async list(
    @Query() q: InvitationListDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PagedResult<InvitationView>> {
    const { items, meta } = await this.invitations.listMine(user, q);
    return new PagedResult(items, meta);
  }

  @Get(':id')
  @RequirePermissions('invitation.respond')
  async get(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<InvitationView> {
    return this.invitations.toView(await this.invitations.getMine(user, id), false);
  }

  @Post(':id/viewed')
  @HttpCode(200)
  @RequirePermissions('invitation.respond')
  async viewed(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<InvitationView> {
    return this.invitations.toView(await this.invitations.markViewed(user, id), false);
  }

  @Get(':id/eligible-workers')
  @RequirePermissions('invitation.respond')
  workers(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<EligibleWorkerView[]> {
    return this.invitations.eligibleWorkersFor(user, id);
  }

  /** FR-INV-07: idempotent; never creates an assignment (FR-INV-08). */
  @Put(':id/response')
  @RequirePermissions('invitation.respond')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(ResponseDto)
  async respond(
    @Param('id') id: string,
    @Body() dto: ResponseDto,
    @Headers(IDEMPOTENCY_HEADER) key: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<InvitationView> {
    return this.invitations.toView(await this.invitations.respond(user, id, dto, key, ctx), false);
  }
}

/** Deep links in invitation messages (FR-INV-03): resolves to the app, which asks to sign in. */
@ApiTags('Invitations')
@Public()
@Controller('i')
export class InvitationLinkController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get(':token')
  @RawResponse()
  open(@Param('token') token: string, @Res() res: Response): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.redirect(302, this.invitations.resolveLink(token));
  }
}

@ApiTags('Assignments')
@ApiBearerAuth()
@Controller('assignments')
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get()
  @RequirePermissions('assignment.read')
  @ApiZodQuery(MyAssignmentListDto)
  async list(
    @Query() q: MyAssignmentListDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PagedResult<AssignmentView>> {
    const { items, meta } = await this.assignments.listMine(user, q);
    return new PagedResult(items, meta);
  }

  @Get(':id')
  @RequirePermissions('assignment.read')
  get(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<AssignmentView> {
    return this.assignments.getMine(user, id);
  }

  @Post(':id/change-requests')
  @RequirePermissions('assignment.request_change')
  @ApiZodBody(ChangeRequestDto)
  async requestChange(
    @Param('id') id: string,
    @Body() dto: ChangeRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ChangeRequestView> {
    return requestView(await this.assignments.requestCancellation(user, id, dto.reason, ctx));
  }
}
