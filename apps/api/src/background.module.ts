import { Injectable, Logger, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { DomainEventBus } from './core/outbox/event-bus';
import { OutboxRelay } from './core/outbox/outbox.relay';
import type { PublishedEvent } from './core/outbox/outbox.service';
import { QUEUES, QueueRegistry } from './core/queue/queue.registry';
import { AdsModule } from './modules/ads/ads.module';
import { AllocationLifecycle, AllocationModule } from './modules/allocation/allocation.module';
import { AdsService } from './modules/ads/ads.service';
import { AdAnalyticsService } from './modules/ads/analytics.service';
import { AdCampaignsService } from './modules/ads/campaigns.service';
import { AdAssetsService } from './modules/ads/assets.service';
import { AdvCampaignsService } from './modules/ads/marketplace/campaigns.service';
import { AdMarketplaceModule } from './modules/ads/marketplace/marketplace.module';
import { DocumentsModule, DocumentsService } from './modules/documents/documents.module';
import { ExecutionJobs, ExecutionModule } from './modules/execution/execution.module';
import { FinanceJobs, FinanceOpsModule } from './modules/finance/finance-ops.module';
import { CmsMediaService } from './modules/cms/media.service';
import { CmsModule } from './modules/cms/cms.module';
import { GeographyModule, GeographyService } from './modules/geography/geography.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { NotificationsService, type DeliveryJob } from './modules/notifications/notifications.service';
import { QuotationsModule, QuotationsService } from './modules/quotations/quotations.module';
import { RegistrationsModule } from './modules/registrations/registrations.module';
import { ReportExportsService, ReportsModule } from './modules/reports/reports.module';

const SIX_HOURS = 6 * 60 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
const ONE_MINUTE = 60 * 1000;
const ONE_DAY = 24 * ONE_HOUR;

/**
 * Background processing: the outbox relay, domain-event dispatch (event consumers subscribe in
 * their modules' onModuleInit), notification delivery and scheduled jobs. Runs in the worker
 * process; in QUEUE_MODE=inline (development without Redis) the API process runs it instead.
 */
@Injectable()
export class BackgroundService {
  private readonly logger = new Logger('Background');
  private started = false;

  constructor(
    private readonly relay: OutboxRelay,
    private readonly bus: DomainEventBus,
    private readonly queues: QueueRegistry,
    private readonly notifications: NotificationsService,
    private readonly documents: DocumentsService,
    private readonly quotations: QuotationsService,
    private readonly ads: AdsService,
    private readonly adAssets: AdAssetsService,
    private readonly adCampaigns: AdCampaignsService,
    private readonly adAnalytics: AdAnalyticsService,
    private readonly advCampaigns: AdvCampaignsService,
    private readonly allocation: AllocationLifecycle,
    private readonly execution: ExecutionJobs,
    private readonly finance: FinanceJobs,
    private readonly geo: GeographyService,
    private readonly cmsMedia: CmsMediaService,
    private readonly reportExports: ReportExportsService,
  ) {}

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.queues.registerWorker<PublishedEvent>(QUEUES.DOMAIN_EVENTS, async (job) =>
      this.bus.dispatch(job.data),
    );
    this.queues.registerWorker<DeliveryJob>(QUEUES.NOTIFICATIONS, async (job) => {
      await this.notifications.deliver(job.data);
    });
    this.queues.registerWorker<object>(
      QUEUES.SCHEDULED,
      async (job) => {
        if (job.name === 'documents.expire') await this.documents.expireDue();
        if (job.name === 'quotations.expire') await this.quotations.expireDue();
        if (job.name === 'ads.expire') {
          await this.ads.expireDue();
          await this.adCampaigns.endDue();
        }
        if (job.name === 'ads.assets.cleanup') await this.adAssets.cleanup();
        if (job.name === 'ads.rollup') await this.adAnalytics.rollup();
        if (job.name === 'ads.marketplace.tick') await this.advCampaigns.tick();
        if (job.name === 'invitations.expire') await this.allocation.expireInvitations();
        if (job.name === 'attendance.no_show') await this.execution.sweepNoShows();
        if (job.name === 'assignments.duty_reminder') await this.execution.sendDutyReminders();
        if (job.name === 'complaints.sla') await this.execution.escalateComplaints();
        if (job.name === 'performance.recompute') await this.execution.recomputePerformance();
        if (job.name === 'invoices.overdue') await this.finance.overdueAndReminders();
        if (job.name === 'reconciliation.daily') await this.finance.dailyReconciliation();
        if (job.name === 'geo.backfill') await this.geo.backfillAddresses();
        if (job.name === 'cms.media.cleanup') await this.cmsMedia.cleanup();
        if (job.name === 'reports.export')
          await this.reportExports.run((job.data as { exportId?: string }).exportId ?? '');
        if (job.name === 'reports.exports.tick') await this.reportExports.tick();
      },
      1,
    );
    await this.queues.schedule(QUEUES.SCHEDULED, 'documents.expire', SIX_HOURS);
    await this.queues.schedule(QUEUES.SCHEDULED, 'quotations.expire', ONE_HOUR);
    await this.queues.schedule(QUEUES.SCHEDULED, 'ads.expire', ONE_MINUTE);
    await this.queues.schedule(QUEUES.SCHEDULED, 'ads.assets.cleanup', ONE_DAY);
    await this.queues.schedule(QUEUES.SCHEDULED, 'ads.rollup', 5 * ONE_MINUTE);
    await this.queues.schedule(QUEUES.SCHEDULED, 'ads.marketplace.tick', ONE_MINUTE);
    await this.queues.schedule(QUEUES.SCHEDULED, 'invitations.expire', 5 * ONE_MINUTE);
    await this.queues.schedule(QUEUES.SCHEDULED, 'attendance.no_show', 5 * ONE_MINUTE);
    await this.queues.schedule(QUEUES.SCHEDULED, 'assignments.duty_reminder', ONE_HOUR);
    await this.queues.schedule(QUEUES.SCHEDULED, 'complaints.sla', 15 * ONE_MINUTE);
    await this.queues.schedule(QUEUES.SCHEDULED, 'performance.recompute', ONE_DAY);
    await this.queues.schedule(QUEUES.SCHEDULED, 'invoices.overdue', SIX_HOURS);
    await this.queues.schedule(QUEUES.SCHEDULED, 'reconciliation.daily', SIX_HOURS);
    await this.queues.schedule(QUEUES.SCHEDULED, 'geo.backfill', ONE_DAY);
    await this.queues.schedule(QUEUES.SCHEDULED, 'cms.media.cleanup', ONE_DAY);
    await this.queues.schedule(QUEUES.SCHEDULED, 'reports.exports.tick', 5 * ONE_MINUTE);
    this.relay.start();
    this.logger.log(`Background processing started (${this.queues.inline ? 'inline' : 'queue'} mode)`);
  }
}

/** Starts background processing inside the API process only when there is no Redis queue. */
@Injectable()
export class InlineBackgroundStarter implements OnApplicationBootstrap {
  constructor(
    private readonly background: BackgroundService,
    private readonly queues: QueueRegistry,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.queues.inline) await this.background.start();
  }
}

@Module({
  imports: [
    NotificationsModule,
    DocumentsModule,
    RegistrationsModule,
    QuotationsModule,
    AdsModule,
    AdMarketplaceModule,
    AllocationModule,
    ExecutionModule,
    FinanceOpsModule,
    GeographyModule,
    CmsModule,
    ReportsModule,
  ],
  providers: [BackgroundService],
  exports: [BackgroundService],
})
export class BackgroundModule {}
