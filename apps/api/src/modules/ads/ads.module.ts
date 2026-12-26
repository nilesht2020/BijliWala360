import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AD_ADMIN_CONTROLLERS, AD_PUBLIC_CONTROLLERS } from './ads.controllers';
import { AdsService } from './ads.service';
import { AdAssetsService } from './assets.service';
import { AdAnalyticsService } from './analytics.service';
import { AdCampaignsService } from './campaigns.service';
import { AdPackagesService } from './packages.service';
import { AdServingCache } from './serving-cache';
import { AdServingService } from './serving.service';
import { AdPlacementsService } from './placements.service';
import { AdTrackingService } from './tracking.service';
import { AD_MODELS } from './schemas';

/**
 * Advertisement Management Module (docs/ad-management). Admin-managed ads on the public site:
 * advertisements, creatives, placements, campaigns, serving, tracking and analytics.
 *
 * Every admin route is @PlatformOnly() and carries an `ad.*` permission (see
 * docs/ad-management/api-specification.md for the matrix). Public routes serve ads and count
 * views and clicks without signing in.
 */
@Module({
  imports: [MongooseModule.forFeature(AD_MODELS)],
  controllers: [...AD_ADMIN_CONTROLLERS, ...AD_PUBLIC_CONTROLLERS],
  providers: [
    AdServingCache,
    AdServingService,
    AdTrackingService,
    AdPlacementsService,
    AdAssetsService,
    AdsService,
    AdCampaignsService,
    AdPackagesService,
    AdAnalyticsService,
  ],
  exports: [
    MongooseModule,
    AdServingCache,
    AdServingService,
    AdPlacementsService,
    AdAssetsService,
    AdsService,
    AdCampaignsService,
    AdPackagesService,
    AdAnalyticsService,
  ],
})
export class AdsModule {}
