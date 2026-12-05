import { Injectable, Logger, Module, type OnModuleInit } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { AuditService } from '../../core/audit/audit.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainEventBus } from '../../core/outbox/event-bus';
import { CatalogModule } from '../catalog/catalog.module';
import { CompaniesModule } from '../companies/companies.module';
import { DocumentsModule } from '../documents/documents.module';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PersonsModule } from '../persons/persons.module';
import { ProfessionalsModule } from '../professionals/professionals.module';
import { UsersModule } from '../users/users.module';
import { VendorsModule } from '../vendors/vendors.module';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import {
  AdminAssignmentsController,
  AdminMatchingController,
  AdminProposalsController,
  AssignmentsController,
  InvitationLinkController,
  InvitationsController,
} from './allocation.controllers';
import { AssignmentsService } from './assignments.service';
import { CommitmentsService } from './commitments.service';
import { InvitationsService } from './invitations.service';
import { JobContextLoader } from './job-context';
import { MatchingService } from './matching.service';
import { AllocationProposalsService } from './proposals.service';
import { ProviderDirectory } from './providers.service';
import {
  ASSIGNMENT_MODEL,
  assignmentSchema,
  CHANGE_REQUEST_MODEL,
  changeRequestSchema,
  COMMITMENT_MODEL,
  commitmentSchema,
  INVITATION_MODEL,
  invitationSchema,
  MATCH_RUN_MODEL,
  matchRunSchema,
  PROPOSAL_MODEL,
  proposalSchema,
} from './schemas';

/**
 * Reactions to job events (FR-JOB-06) and the invitation expiry job (FR-INV-09). A cancelled job
 * withdraws open invitations, cancels open proposals (releasing their holds) and cancels live
 * assignments, in one transaction.
 */
@Injectable()
export class AllocationLifecycle implements OnModuleInit {
  private readonly logger = new Logger(AllocationLifecycle.name);

  constructor(
    private readonly bus: DomainEventBus,
    private readonly invitations: InvitationsService,
    private readonly proposals: AllocationProposalsService,
    private readonly assignments: AssignmentsService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe('job.cancelled', 'allocation.job-cancelled', async (event) => {
      const p = event.payload as { jobId?: string; reason?: string | null };
      if (p.jobId) await this.onJobCancelled(p.jobId, p.reason ?? 'Job cancelled');
    });
  }

  async onJobCancelled(jobId: string, reason: string): Promise<void> {
    const id = new Types.ObjectId(jobId);
    const counts = await this.txn.run(async (session) => {
      const invitations = await this.invitations.withdrawAllForJob(id, `Job cancelled: ${reason}`, session);
      const proposals = await this.proposals.cancelAllForJob(id, session);
      const assignments = await this.assignments.cancelAllForJob(id, `Job cancelled: ${reason}`, session);
      await this.audit.record(
        {
          actor: { system: 'allocation:job-cancelled' },
          action: 'job.cancel_cascade',
          entityType: 'Job',
          entityId: jobId,
          after: { invitations, proposals, assignments },
          context: {},
        },
        session,
      );
      return { invitations, proposals, assignments };
    });
    this.logger.log({ jobId, ...counts }, 'Job cancellation cascaded');
  }

  expireInvitations(): Promise<number> {
    return this.invitations.expireDue();
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: COMMITMENT_MODEL, schema: commitmentSchema },
      { name: ASSIGNMENT_MODEL, schema: assignmentSchema },
      { name: CHANGE_REQUEST_MODEL, schema: changeRequestSchema },
      { name: MATCH_RUN_MODEL, schema: matchRunSchema },
      { name: INVITATION_MODEL, schema: invitationSchema },
      { name: PROPOSAL_MODEL, schema: proposalSchema },
    ]),
    UsersModule,
    CatalogModule,
    DocumentsModule,
    CompaniesModule,
    JobsModule,
    PersonsModule,
    ProfessionalsModule,
    VendorsModule,
    WorkOrdersModule,
    NotificationsModule,
  ],
  controllers: [
    AdminMatchingController,
    AdminProposalsController,
    AdminAssignmentsController,
    InvitationsController,
    InvitationLinkController,
    AssignmentsController,
  ],
  providers: [
    ProviderDirectory,
    JobContextLoader,
    CommitmentsService,
    MatchingService,
    InvitationsService,
    AllocationProposalsService,
    AssignmentsService,
    AllocationLifecycle,
  ],
  exports: [AssignmentsService, AllocationLifecycle, ProviderDirectory, JobContextLoader],
})
export class AllocationModule {}
