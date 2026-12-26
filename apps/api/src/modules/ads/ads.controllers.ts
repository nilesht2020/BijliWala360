import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AD_PLACEMENT_IDS,
  adAnalyticsExportQuerySchema,
  adAnalyticsQuerySchema,
  adAssetUploadIntentSchema,
  adBulkStatusSchema,
  adCampaignAdsSchema,
  adCampaignInputSchema,
  adCampaignListQuerySchema,
  adCampaignStatusSchema,
  adPackageInputSchema,
  adPackageListQuerySchema,
  adPackageStatusSchema,
  adPlacementStatusSchema,
  adPlacementUpdateSchema,
  adServeQuerySchema,
  adImpressionSchema,
  adListQuerySchema,
  adStatusChangeSchema,
  advertisementInputSchema,
  isAdSettingKey,
  updateConfigSchema,
  type AdAnalyticsOverview,
  type AdAssetUploadIntentView,
  type AdAssetView,
  type AdBulkStatusResult,
  type AdCampaignView,
  type AdPackageView,
  type AdPlacementId,
  type AdPerformanceRow,
  type AdPlacementView,
  type AdPreviewView,
  type AdTrendPoint,
  type CampaignPerformanceRow,
  type PlacementPerformanceRow,
  type AdvertisementView,
  type ConfigEntryView,
  type ServedPlacementView,
} from '@bijliwala/contracts';
import { actorFromUser, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { RateLimit } from '../../core/auth/rate-limit';
import { CurrentUser, PlatformOnly, Public, RequirePermissions } from '../../core/auth/decorators';
import {
  BusinessConfigService,
  type BusinessConfigEntryView,
} from '../../core/business-config/business-config.service';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { parseIfMatch } from '../../core/http/if-match';
import { ReqContext } from '../../core/http/request-context';
import { PagedResult, RawResponse } from '../../core/http/response-envelope.interceptor';
import { ApiZodBody, ApiZodQuery, createZodDto } from '../../core/http/zod';
import { AdAnalyticsService } from './analytics.service';
import { AdsService } from './ads.service';
import { AdAssetsService } from './assets.service';
import { AdCampaignsService } from './campaigns.service';
import { AdPackagesService } from './packages.service';
import { AdServingService, CLICK_FALLBACK_URL } from './serving.service';
import { AdTrackingService } from './tracking.service';
import { AdPlacementsService } from './placements.service';

class UpdateAdSettingDto extends createZodDto(updateConfigSchema) {}
class AdInputDto extends createZodDto(advertisementInputSchema) {}
class AdListQueryDto extends createZodDto(adListQuerySchema) {}
class AdStatusChangeDto extends createZodDto(adStatusChangeSchema) {}
class AdBulkStatusDto extends createZodDto(adBulkStatusSchema) {}
class AdUploadIntentDto extends createZodDto(adAssetUploadIntentSchema) {}
class PlacementUpdateDto extends createZodDto(adPlacementUpdateSchema) {}
class PlacementStatusDto extends createZodDto(adPlacementStatusSchema) {}
class CampaignInputDto extends createZodDto(adCampaignInputSchema) {}
class CampaignListQueryDto extends createZodDto(adCampaignListQuerySchema) {}
class CampaignStatusDto extends createZodDto(adCampaignStatusSchema) {}
class CampaignAdsDto extends createZodDto(adCampaignAdsSchema) {}
class PackageInputDto extends createZodDto(adPackageInputSchema) {}
class PackageListQueryDto extends createZodDto(adPackageListQuerySchema) {}
class PackageStatusDto extends createZodDto(adPackageStatusSchema) {}
class ServeQueryDto extends createZodDto(adServeQuerySchema) {}
class ImpressionDto extends createZodDto(adImpressionSchema) {}
class AnalyticsQueryDto extends createZodDto(adAnalyticsQuerySchema) {}
class AnalyticsExportDto extends createZodDto(adAnalyticsExportQuerySchema) {}

function toConfigView(e: BusinessConfigEntryView): ConfigEntryView {
  return { ...e, ...(e.updatedAt ? { updatedAt: e.updatedAt.toISOString() } : {}) } as ConfigEntryView;
}

function placementIdOf(value: string): AdPlacementId {
  if (!(AD_PLACEMENT_IDS as readonly string[]).includes(value)) throw new NotFoundError('Placement', value);
  return value as AdPlacementId;
}

/**
 * Placements (docs/ad-management/api-specification.md). Fixed by the website's integration points:
 * they can be configured and switched on or off, never created or deleted.
 */
@ApiTags('Advertisements (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/ad-placements')
export class AdPlacementsAdminController {
  constructor(private readonly placements: AdPlacementsService) {}

  @Get()
  @RequirePermissions('ad.read')
  list(): Promise<AdPlacementView[]> {
    return this.placements.list();
  }

  @Get(':placementId')
  @RequirePermissions('ad.read')
  get(@Param('placementId') placementId: string): Promise<AdPlacementView> {
    return this.placements.getByPlacementId(placementIdOf(placementId));
  }

  @Put(':placementId')
  @RequirePermissions('ad.placement.manage')
  @ApiZodBody(PlacementUpdateDto)
  update(
    @Param('placementId') placementId: string,
    @Body() dto: PlacementUpdateDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdPlacementView> {
    return this.placements.update(placementIdOf(placementId), dto, parseIfMatch(ifMatch), user, ctx);
  }

  @Patch(':placementId/status')
  @RequirePermissions('ad.placement.manage')
  @ApiZodBody(PlacementStatusDto)
  setStatus(
    @Param('placementId') placementId: string,
    @Body() dto: PlacementStatusDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdPlacementView> {
    return this.placements.setStatus(placementIdOf(placementId), dto.status, user, ctx);
  }
}

/** Campaigns: optional grouping of ads with dates and an on/off switch. */
@ApiTags('Advertisements (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/ad-campaigns')
export class AdCampaignsAdminController {
  constructor(private readonly campaigns: AdCampaignsService) {}

  @Get()
  @RequirePermissions('ad.read')
  @ApiZodQuery(CampaignListQueryDto)
  async list(@Query() q: CampaignListQueryDto): Promise<PagedResult<AdCampaignView>> {
    const { items, meta } = await this.campaigns.list(q);
    return new PagedResult(items, meta);
  }

  @Post()
  @RequirePermissions('ad.campaign.manage')
  @ApiZodBody(CampaignInputDto)
  create(
    @Body() dto: CampaignInputDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdCampaignView> {
    return this.campaigns.create(dto, user, ctx);
  }

  @Get(':id')
  @RequirePermissions('ad.read')
  get(@Param('id') id: string): Promise<AdCampaignView> {
    return this.campaigns.get(id);
  }

  @Put(':id')
  @RequirePermissions('ad.campaign.manage')
  @ApiZodBody(CampaignInputDto)
  update(
    @Param('id') id: string,
    @Body() dto: CampaignInputDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdCampaignView> {
    return this.campaigns.update(id, dto, parseIfMatch(ifMatch), user, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('ad.campaign.manage')
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<void> {
    await this.campaigns.remove(id, user, ctx);
  }

  @Patch(':id/status')
  @RequirePermissions('ad.campaign.manage')
  @ApiZodBody(CampaignStatusDto)
  changeStatus(
    @Param('id') id: string,
    @Body() dto: CampaignStatusDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdCampaignView> {
    return this.campaigns.changeStatus(id, dto.action, parseIfMatch(ifMatch), user, ctx);
  }

  @Post(':id/ads')
  @HttpCode(200)
  @RequirePermissions('ad.campaign.manage')
  @ApiZodBody(CampaignAdsDto)
  assign(
    @Param('id') id: string,
    @Body() dto: CampaignAdsDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdCampaignView> {
    return this.campaigns.assignAds(id, dto.adIds, user, ctx);
  }

  @Post(':id/ads/remove')
  @HttpCode(200)
  @RequirePermissions('ad.campaign.manage')
  @ApiZodBody(CampaignAdsDto)
  unassign(
    @Param('id') id: string,
    @Body() dto: CampaignAdsDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdCampaignView> {
    return this.campaigns.unassignAds(id, dto.adIds, user, ctx);
  }
}

/**
 * Ad packages (subscription plans): the advertising price list. Anyone with `ad.read` can see it
 * (campaign forms pick from it); only `ad.package.manage` (Super Admin by default) sets prices.
 */
@ApiTags('Advertisements (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/ad-packages')
export class AdPackagesAdminController {
  constructor(private readonly packages: AdPackagesService) {}

  @Get()
  @RequirePermissions('ad.read')
  @ApiZodQuery(PackageListQueryDto)
  async list(@Query() q: PackageListQueryDto): Promise<PagedResult<AdPackageView>> {
    const { items, meta } = await this.packages.list(q);
    return new PagedResult(items, meta);
  }

  @Post()
  @RequirePermissions('ad.package.manage')
  @ApiZodBody(PackageInputDto)
  create(
    @Body() dto: PackageInputDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdPackageView> {
    return this.packages.create(dto, user, ctx);
  }

  @Get(':id')
  @RequirePermissions('ad.read')
  get(@Param('id') id: string): Promise<AdPackageView> {
    return this.packages.get(id);
  }

  @Put(':id')
  @RequirePermissions('ad.package.manage')
  @ApiZodBody(PackageInputDto)
  update(
    @Param('id') id: string,
    @Body() dto: PackageInputDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdPackageView> {
    return this.packages.update(id, dto, parseIfMatch(ifMatch), user, ctx);
  }

  @Patch(':id/status')
  @RequirePermissions('ad.package.manage')
  @ApiZodBody(PackageStatusDto)
  setStatus(
    @Param('id') id: string,
    @Body() dto: PackageStatusDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdPackageView> {
    return this.packages.setStatus(id, dto.status, parseIfMatch(ifMatch), user, ctx);
  }
}

/**
 * Advertisement settings: the `ads.*` business-config keys. Writes go through the shared
 * BusinessConfigService (validated, versioned with If-Match, audited). Other keys are not reachable here.
 */
@ApiTags('Advertisements (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/ad-settings')
export class AdSettingsController {
  constructor(private readonly config: BusinessConfigService) {}

  @Get()
  @RequirePermissions('ad.read')
  async list(): Promise<ConfigEntryView[]> {
    return (await this.config.list()).filter((e) => isAdSettingKey(e.key)).map(toConfigView);
  }

  @Put(':key')
  @RequirePermissions('ad.settings.manage')
  @ApiZodBody(UpdateAdSettingDto)
  async set(
    @Param('key') key: string,
    @Body() dto: UpdateAdSettingDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<ConfigEntryView> {
    if (!isAdSettingKey(key))
      throw new DomainError('CONFIG_KEY_UNKNOWN', `Unknown advertisement setting ${key}.`);
    return toConfigView(await this.config.set(key, dto.value, actorFromUser(user), parseIfMatch(ifMatch)));
  }
}

/**
 * Advertisements. Status actions are checked per action inside the service
 * (AD_STATUS_ACTION_PERMISSIONS); the route itself needs at least `ad.read`.
 */
@ApiTags('Advertisements (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/ads')
export class AdsAdminController {
  constructor(private readonly ads: AdsService) {}

  @Get()
  @RequirePermissions('ad.read')
  @ApiZodQuery(AdListQueryDto)
  async list(@Query() q: AdListQueryDto): Promise<PagedResult<AdvertisementView>> {
    const { items, meta } = await this.ads.list(q);
    return new PagedResult(items, meta);
  }

  @Post()
  @RequirePermissions('ad.manage')
  @ApiZodBody(AdInputDto)
  create(
    @Body() dto: AdInputDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdvertisementView> {
    return this.ads.create(dto, user, ctx);
  }

  @Post('bulk-status')
  @HttpCode(200)
  @RequirePermissions('ad.publish')
  @ApiZodBody(AdBulkStatusDto)
  bulkStatus(
    @Body() dto: AdBulkStatusDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdBulkStatusResult> {
    return this.ads.bulkStatus(dto, user, ctx);
  }

  @Get(':id')
  @RequirePermissions('ad.read')
  get(@Param('id') id: string): Promise<AdvertisementView> {
    return this.ads.get(id);
  }

  @Put(':id')
  @RequirePermissions('ad.manage')
  @ApiZodBody(AdInputDto)
  update(
    @Param('id') id: string,
    @Body() dto: AdInputDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdvertisementView> {
    return this.ads.update(id, dto, parseIfMatch(ifMatch), user, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('ad.manage')
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<void> {
    await this.ads.remove(id, user, ctx);
  }

  @Patch(':id/status')
  @RequirePermissions('ad.read')
  @ApiZodBody(AdStatusChangeDto)
  changeStatus(
    @Param('id') id: string,
    @Body() dto: AdStatusChangeDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdvertisementView> {
    return this.ads.changeStatus(id, dto, parseIfMatch(ifMatch), user, ctx);
  }

  @Post(':id/preview')
  @HttpCode(200)
  @RequirePermissions('ad.read')
  preview(@Param('id') id: string): Promise<AdPreviewView> {
    return this.ads.preview(id);
  }
}

/** Creative image uploads (presigned PUT, then complete). */
@ApiTags('Advertisements (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/ad-assets')
export class AdAssetsAdminController {
  constructor(private readonly assets: AdAssetsService) {}

  @Post('upload-intent')
  @RequirePermissions('ad.manage')
  @ApiZodBody(AdUploadIntentDto)
  uploadIntent(
    @Body() dto: AdUploadIntentDto,
    @CurrentUser() user: AuthUser,
  ): Promise<AdAssetUploadIntentView> {
    return this.assets.uploadIntent(dto, user);
  }

  @Post(':id/complete')
  @HttpCode(200)
  @RequirePermissions('ad.manage')
  complete(@Param('id') id: string): Promise<AdAssetView> {
    return this.assets.complete(id);
  }

  @Get(':id')
  @RequirePermissions('ad.read')
  get(@Param('id') id: string): Promise<AdAssetView> {
    return this.assets.get(id);
  }
}

/**
 * Published creative images, served from the same origin as the site so the page's CSP
 * (img-src 'self') allows them and the storage bucket stays private. Asset ids are immutable,
 * so the response is cacheable for a year.
 */
@ApiTags('Advertisements (public)')
@Public()
@Controller('public/ads/creatives')
export class AdCreativesPublicController {
  constructor(private readonly assets: AdAssetsService) {}

  @Get(':assetId')
  @RawResponse()
  async image(@Param('assetId') assetId: string, @Res() res: Response): Promise<void> {
    const { body, mimeType } = await this.assets.readPublic(assetId);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(body);
  }
}

/**
 * Public ad serving for the website's <Advertisement> slots, and the click redirect.
 * Responses are never cached: each one carries fresh single-use tracking tokens.
 */
@ApiTags('Advertisements (public)')
@Public()
@Controller('public/ads')
export class AdServingPublicController {
  constructor(
    private readonly serving: AdServingService,
    private readonly tracking: AdTrackingService,
  ) {}

  /** Sent by the browser once an ad has really been seen. Always 204, so it reveals nothing. */
  @Post('impression')
  @HttpCode(204)
  @RateLimit({ name: 'ad-impression', limit: 120, windowSeconds: 60, by: 'ip' })
  @ApiZodBody(ImpressionDto)
  async impression(@Body() dto: ImpressionDto, @Req() req: Request): Promise<void> {
    await this.tracking.quietly(() => this.tracking.recordImpression(dto.token, req));
  }

  /** Counts the click when it is valid; always redirects, never errors. */
  @Get('click/:token')
  @RawResponse()
  async click(@Param('token') token: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    let url = CLICK_FALLBACK_URL;
    try {
      const click = await this.serving.resolveClick(token);
      url = click.url;
      const { payload } = click;
      if (click.valid && payload) await this.tracking.quietly(() => this.tracking.recordClick(payload, req));
    } catch {
      // A visitor who clicked an ad must always land somewhere.
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.redirect(302, url);
  }

  @Get(':placementId')
  @Header('Cache-Control', 'no-store')
  @ApiZodQuery(ServeQueryDto)
  serve(@Param('placementId') placementId: string, @Query() q: ServeQueryDto): Promise<ServedPlacementView> {
    return this.serving.serve(placementId, q);
  }
}

/** Reports built from recorded impressions and clicks (docs/ad-management/analytics.md). */
@ApiTags('Advertisements (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/ad-analytics')
export class AdAnalyticsAdminController {
  constructor(private readonly analytics: AdAnalyticsService) {}

  @Get('overview')
  @RequirePermissions('ad.analytics.read')
  @ApiZodQuery(AnalyticsQueryDto)
  overview(@Query() q: AnalyticsQueryDto): Promise<AdAnalyticsOverview> {
    return this.analytics.overview(q);
  }

  @Get('trends')
  @RequirePermissions('ad.analytics.read')
  @ApiZodQuery(AnalyticsQueryDto)
  trends(@Query() q: AnalyticsQueryDto): Promise<AdTrendPoint[]> {
    return this.analytics.trends(q);
  }

  @Get('ads')
  @RequirePermissions('ad.analytics.read')
  @ApiZodQuery(AnalyticsQueryDto)
  ads(@Query() q: AnalyticsQueryDto): Promise<AdPerformanceRow[]> {
    return this.analytics.byAd(q);
  }

  @Get('placements')
  @RequirePermissions('ad.analytics.read')
  @ApiZodQuery(AnalyticsQueryDto)
  placements(@Query() q: AnalyticsQueryDto): Promise<PlacementPerformanceRow[]> {
    return this.analytics.byPlacement(q);
  }

  @Get('campaigns')
  @RequirePermissions('ad.analytics.read')
  @ApiZodQuery(AnalyticsQueryDto)
  campaigns(@Query() q: AnalyticsQueryDto): Promise<CampaignPerformanceRow[]> {
    return this.analytics.byCampaign(q);
  }

  @Get('export')
  @RequirePermissions('ad.analytics.export')
  @ApiZodQuery(AnalyticsExportDto)
  @RawResponse()
  async export(@Query() q: AnalyticsExportDto, @Res() res: Response): Promise<void> {
    const file = await this.analytics.export(q);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file.body);
  }
}

/** Every staff-facing ad controller. The RBAC unit test checks each route carries an ad permission. */
export const AD_ADMIN_CONTROLLERS = [
  AdsAdminController,
  AdAssetsAdminController,
  AdPlacementsAdminController,
  AdCampaignsAdminController,
  AdPackagesAdminController,
  AdAnalyticsAdminController,
  AdSettingsController,
];

/** Unauthenticated controllers (rate-limited by the global guard). */
export const AD_PUBLIC_CONTROLLERS = [AdCreativesPublicController, AdServingPublicController];
