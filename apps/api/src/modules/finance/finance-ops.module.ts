import { Injectable, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AllocationModule } from '../allocation/allocation.module';
import { CompaniesModule } from '../companies/companies.module';
import { DocumentsModule } from '../documents/documents.module';
import { ExecutionModule } from '../execution/execution.module';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { QuotationsModule } from '../quotations/quotations.module';
import { UsersModule } from '../users/users.module';
import {
  AdminInvoicesController,
  AdminPaymentsController,
  CompanyInvoicesController,
  CompanyPaymentsController,
  ReconciliationController,
} from './finance.controllers';
import { InvoicesService } from './invoices.service';
import { BusinessPaymentsService } from './payments.service';
import { ReconciliationService } from './reconciliation.service';
import { FINANCE_OPS_SCHEMAS } from './schemas';

/** Scheduled finance work, run by the background worker. */
@Injectable()
export class FinanceJobs {
  constructor(
    private readonly invoices: InvoicesService,
    private readonly recon: ReconciliationService,
  ) {}

  /** FR-INVC-04, FR-BIL-03 */
  overdueAndReminders() {
    return this.invoices.markOverdueAndRemind();
  }

  /** FR-REC-01 */
  dailyReconciliation() {
    return this.recon.dailyGatewayRun();
  }
}

/**
 * Business finance (DEVELOPMENT_PLAN Phase 7.1–7.3, 7.5): invoices and credit notes, client
 * billing from approved attendance, business payments with allocations and refunds, and
 * reconciliation. The shared gateway, webhooks and ledger come from the global FinanceModule.
 */
@Module({
  imports: [
    MongooseModule.forFeature(FINANCE_OPS_SCHEMAS),
    UsersModule,
    DocumentsModule,
    CompaniesModule,
    JobsModule,
    QuotationsModule,
    NotificationsModule,
    AllocationModule,
    ExecutionModule,
  ],
  controllers: [
    AdminInvoicesController,
    AdminPaymentsController,
    ReconciliationController,
    CompanyInvoicesController,
    CompanyPaymentsController,
  ],
  providers: [InvoicesService, BusinessPaymentsService, ReconciliationService, FinanceJobs],
  exports: [InvoicesService, BusinessPaymentsService, FinanceJobs],
})
export class FinanceOpsModule {}
