import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { NotificationsModule } from '../../notifications/notifications.module';
import { UsersModule } from '../../users/users.module';
import { AdsModule } from '../ads.module';
import { AdvertisersService } from './advertisers.service';
import { AdvCampaignsService } from './campaigns.service';
import { AdInventoryService } from './inventory.service';
import { MARKETPLACE_CONTROLLERS } from './marketplace.controllers';
import { AdPaymentsService } from './payments.service';
import { MARKETPLACE_MODELS } from './schemas';

/**
 * Advertiser marketplace (DEVELOPMENT_PLAN Phase 8b, SRS §17.1–17.3): advertiser accounts and
 * product categories, inventory, the campaign workflow, ADVERTISING payments, invoices and refunds.
 * Builds on AdsModule: paid campaigns become ad-engine campaigns and ads.
 */
@Module({
  imports: [MongooseModule.forFeature(MARKETPLACE_MODELS), AdsModule, UsersModule, NotificationsModule],
  controllers: MARKETPLACE_CONTROLLERS,
  providers: [AdvertisersService, AdInventoryService, AdvCampaignsService, AdPaymentsService],
  exports: [AdvertisersService, AdvCampaignsService, AdPaymentsService, AdInventoryService],
})
export class AdMarketplaceModule {}
