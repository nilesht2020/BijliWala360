import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ADV_CAMPAIGN_REVIEW_ACTIONS,
  adAssetUploadIntentSchema,
  adInventoryQuerySchema,
  adPaymentListQuerySchema,
  adProductCategoryInputSchema,
  adRefundListQuerySchema,
  adRefundRejectSchema,
  adRefundRequestSchema,
  advCampaignAdminActionSchema,
  advCampaignInputSchema,
  advCampaignListQuerySchema,
  advCampaignOwnerActionSchema,
  advertiserActionSchema,
  advertiserListQuerySchema,
  advertiserProfileSchema,
  checkoutVerifySchema,
  type AdAssetUploadIntentView,
  type AdAssetView,
  type AdInventoryView,
  type AdInvoiceView,
  type AdPackageView,
  type AdPaymentCheckView,
  type AdPaymentView,
  type AdProductCategoryView,
  type AdRefundView,
  type AdvCampaignStatsView,
  type AdvCampaignView,
  type AdvertiserDashboardView,
  type AdvertiserView,
  type OnlineOrderResponse,
} from '@bijliwala/contracts';
import type { AuditContext } from '../../../core/audit/audit.service';
import type { AuthUser } from '../../../core/auth/auth.types';
import { CurrentUser, PlatformOnly, Public, RequirePermissions } from '../../../core/auth/decorators';
import { hasPermission } from '../../../core/auth/guards';
import { todayIn } from '../../../core/database/query';
import { ForbiddenError } from '../../../core/errors/domain-error';
import { ReqContext } from '../../../core/http/request-context';
import { PagedResult } from '../../../core/http/response-envelope.interceptor';
import { ApiZodBody, ApiZodQuery, createZodDto } from '../../../core/http/zod';
import { Idempotent, IdempotencyInterceptor } from '../../../core/idempotency/idempotency.interceptor';
import { AdAssetsService } from '../assets.service';
import { AdPackagesService } from '../packages.service';
import { AdvertisersService } from './advertisers.service';
import { AdvCampaignsService } from './campaigns.service';
import { AdInventoryService } from './inventory.service';
import { AdPaymentsService } from './payments.service';

class ProfileDto extends createZodDto(advertiserProfileSchema) {}
class AdvertiserActionDto extends createZodDto(advertiserActionSchema) {}
class AdvertiserListDto extends createZodDto(advertiserListQuerySchema) {}
class CategoryDto extends createZodDto(adProductCategoryInputSchema) {}
class CampaignDto extends createZodDto(advCampaignInputSchema) {}
class CampaignListDto extends createZodDto(advCampaignListQuerySchema) {}
class OwnerActionDto extends createZodDto(advCampaignOwnerActionSchema) {}
class AdminActionDto extends createZodDto(advCampaignAdminActionSchema) {}
class InventoryDto extends createZodDto(adInventoryQuerySchema) {}
class UploadIntentDto extends createZodDto(adAssetUploadIntentSchema) {}
class VerifyDto extends createZodDto(checkoutVerifySchema) {}
class PaymentListDto extends createZodDto(adPaymentListQuerySchema) {}
class RefundDto extends createZodDto(adRefundRequestSchema) {}
class RefundRejectDto extends createZodDto(adRefundRejectSchema) {}
class RefundListDto extends createZodDto(adRefundListQuerySchema) {}

function ifMatch(header: string | undefined): number | undefined {
  if (!header) return undefined;
  const n = Number(header.replace(/"/g, ''));
  return Number.isInteger(n) ? n : undefined;
}

/** Packages an advertiser can buy today (active and inside their sale window). */
async function onSalePackages(packages: AdPackagesService): Promise<AdPackageView[]> {
  const today = todayIn();
  const { items } = await packages.list({ page: 1, pageSize: 100, status: 'ACTIVE' });
  return items.filter((p) => !p.effectiveTo || p.effectiveTo >= today);
}

/* ================================================================ public */

@ApiTags('Advertising (public)')
@Public()
@Controller('public/advertising')
export class PublicAdvertisingController {
  constructor(
    private readonly packages: AdPackagesService,
    private readonly advertisers: AdvertisersService,
  ) {}

  /** "Advertise With Us": the price list (FR-ADV-01, FR-ADS-04). */
  @Get('packages')
  async packageList(): Promise<AdPackageView[]> {
    return (await onSalePackages(this.packages)).map((p) => ({ ...p, campaignCount: 0 }));
  }

  @Get('categories')
  categories(): Promise<AdProductCategoryView[]> {
    return this.advertisers.listCategories(true);
  }
}

/* ================================================================ advertiser portal */

@ApiTags('Advertiser portal')
@ApiBearerAuth()
@Controller('advertiser')
export class AdvertiserPortalController {
  constructor(
    private readonly advertisers: AdvertisersService,
    private readonly campaigns: AdvCampaignsService,
    private readonly inventory: AdInventoryService,
    private readonly packages: AdPackagesService,
    private readonly assets: AdAssetsService,
    private readonly payments: AdPaymentsService,
  ) {}

  /** Registration after OTP sign-up (FR-ADV-01); grants ADVERTISER_ADMIN for the new advertiser. */
  @Post('profile')
  @ApiZodBody(ProfileDto)
  register(
    @Body() dto: ProfileDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdvertiserView> {
    return this.advertisers.register(user, dto, ctx);
  }

  @Get('profile')
  async profile(@CurrentUser() user: AuthUser): Promise<AdvertiserView> {
    return this.advertisers.view(await this.advertisers.getMine(user));
  }

  @Put('profile')
  @RequirePermissions('advertiser.manage')
  @ApiZodBody(ProfileDto)
  updateProfile(
    @Body() dto: ProfileDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdvertiserView> {
    return this.advertisers.updateMine(user, dto, ctx);
  }

  @Get('dashboard')
  dashboard(@CurrentUser() user: AuthUser): Promise<AdvertiserDashboardView> {
    return this.campaigns.dashboard(user);
  }

  @Get('categories')
  categories(): Promise<AdProductCategoryView[]> {
    return this.advertisers.listCategories(true);
  }

  @Get('packages')
  onSale(): Promise<AdPackageView[]> {
    return onSalePackages(this.packages);
  }

  /** Available inventory (FR-ADV-04, AC-13). */
  @Get('inventory')
  @ApiZodQuery(InventoryDto)
  available(@Query() q: InventoryDto): Promise<AdInventoryView[]> {
    return this.inventory.availability(q);
  }

  /** Creative and logo uploads: the same checked pipeline as staff uploads (type, size, scan). */
  @Post('assets/upload-intent')
  @ApiZodBody(UploadIntentDto)
  uploadIntent(
    @Body() dto: UploadIntentDto,
    @CurrentUser() user: AuthUser,
  ): Promise<AdAssetUploadIntentView> {
    if (user.userType !== 'ADVERTISER') throw new ForbiddenError();
    return this.assets.uploadIntent(dto, user);
  }

  @Post('assets/:id/complete')
  @HttpCode(200)
  async completeUpload(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<AdAssetView> {
    await this.advertisers.assertOwnUpload(id, user);
    return this.assets.complete(id);
  }

  @Get('campaigns')
  @ApiZodQuery(CampaignListDto)
  async list(
    @Query() q: CampaignListDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PagedResult<AdvCampaignView>> {
    const { items, meta } = await this.campaigns.listMine(user, q);
    return new PagedResult(items, meta);
  }

  @Post('campaigns')
  @RequirePermissions('advertiser.campaign.manage')
  @ApiZodBody(CampaignDto)
  create(
    @Body() dto: CampaignDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdvCampaignView> {
    return this.campaigns.create(user, dto, ctx);
  }

  @Get('campaigns/:id')
  async get(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<AdvCampaignView> {
    return this.campaigns.view(await this.campaigns.getMine(user, id));
  }

  @Put('campaigns/:id')
  @RequirePermissions('advertiser.campaign.manage')
  @ApiZodBody(CampaignDto)
  update(
    @Param('id') id: string,
    @Body() dto: CampaignDto,
    @Headers('if-match') match: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdvCampaignView> {
    return this.campaigns.update(user, id, dto, ifMatch(match), ctx);
  }

  @Delete('campaigns/:id')
  @HttpCode(204)
  @RequirePermissions('advertiser.campaign.manage')
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<void> {
    await this.campaigns.remove(user, id, ctx);
  }

  @Post('campaigns/:id/actions')
  @HttpCode(200)
  @RequirePermissions('advertiser.campaign.manage')
  @ApiZodBody(OwnerActionDto)
  act(
    @Param('id') id: string,
    @Body() dto: OwnerActionDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdvCampaignView> {
    return this.campaigns.ownerAction(user, id, dto.action, ctx);
  }

  @Get('campaigns/:id/stats')
  async stats(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<AdvCampaignStatsView> {
    return this.campaigns.statsFor(await this.campaigns.getMine(user, id));
  }

  @Get('campaigns/:id/payments')
  @RequirePermissions('advertiser.billing')
  async campaignPayments(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<AdPaymentView[]> {
    return this.payments.forCampaign((await this.campaigns.getMine(user, id))._id);
  }

  /** FR-CAMP-05: the amount comes from the frozen price; only the webhook marks it paid. */
  @Post('campaigns/:id/pay')
  @RequirePermissions('advertiser.billing')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  pay(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<OnlineOrderResponse> {
    return this.payments.startOnline(user, id);
  }

  @Post('payments/:id/verify')
  @HttpCode(200)
  @RequirePermissions('advertiser.billing')
  @ApiZodBody(VerifyDto)
  verify(
    @Param('id') id: string,
    @Body() dto: VerifyDto,
    @CurrentUser() user: AuthUser,
  ): Promise<AdPaymentView> {
    return this.payments.verifyCheckout(user, id, dto);
  }

  @Get('payments')
  @RequirePermissions('advertiser.billing')
  @ApiZodQuery(PaymentListDto)
  async paymentList(
    @Query() q: PaymentListDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PagedResult<AdPaymentView>> {
    const { items, meta } = await this.payments.listMine(user, q);
    return new PagedResult(items, meta);
  }

  @Get('invoices')
  @RequirePermissions('advertiser.billing')
  invoices(@CurrentUser() user: AuthUser): Promise<AdInvoiceView[]> {
    return this.payments.myInvoices(user);
  }

  @Get('invoices/:id/pdf-url')
  @RequirePermissions('advertiser.billing')
  invoicePdf(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<{ url: string }> {
    return this.payments.invoicePdfUrl(id, user);
  }
}

/* ================================================================ staff */

@ApiTags('Advertisers (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/advertisers')
export class AdminAdvertisersController {
  constructor(private readonly advertisers: AdvertisersService) {}

  @Get()
  @RequirePermissions('advertiser.read')
  @ApiZodQuery(AdvertiserListDto)
  async list(@Query() q: AdvertiserListDto): Promise<PagedResult<AdvertiserView>> {
    const { items, meta } = await this.advertisers.list(q);
    return new PagedResult(items, meta);
  }

  @Get(':id')
  @RequirePermissions('advertiser.read')
  async get(@Param('id') id: string): Promise<AdvertiserView> {
    return this.advertisers.view(await this.advertisers.getDoc(id));
  }

  @Post(':id/actions')
  @HttpCode(200)
  @RequirePermissions('advertiser.review')
  @ApiZodBody(AdvertiserActionDto)
  act(
    @Param('id') id: string,
    @Body() dto: AdvertiserActionDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdvertiserView> {
    return this.advertisers.act(id, dto.action, dto.reason, user, ctx);
  }
}

@ApiTags('Advertisers (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/ad-product-categories')
export class AdminAdCategoriesController {
  constructor(private readonly advertisers: AdvertisersService) {}

  @Get()
  @RequirePermissions('advertiser.read')
  list(): Promise<AdProductCategoryView[]> {
    return this.advertisers.listCategories(false);
  }

  @Post()
  @RequirePermissions('advertiser.review')
  @ApiZodBody(CategoryDto)
  create(
    @Body() dto: CategoryDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdProductCategoryView> {
    return this.advertisers.createCategory(dto, user, ctx);
  }

  @Put(':id')
  @RequirePermissions('advertiser.review')
  @ApiZodBody(CategoryDto)
  update(
    @Param('id') id: string,
    @Body() dto: CategoryDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdProductCategoryView> {
    return this.advertisers.updateCategory(id, dto, user, ctx);
  }
}

@ApiTags('Advertisers (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/advertiser-campaigns')
export class AdminAdvCampaignsController {
  constructor(
    private readonly campaigns: AdvCampaignsService,
    private readonly payments: AdPaymentsService,
  ) {}

  @Get()
  @RequirePermissions('ad.read')
  @ApiZodQuery(CampaignListDto)
  async list(@Query() q: CampaignListDto): Promise<PagedResult<AdvCampaignView>> {
    const { items, meta } = await this.campaigns.list(q);
    return new PagedResult(items, meta);
  }

  @Get(':id')
  @RequirePermissions('ad.read')
  async get(@Param('id') id: string): Promise<AdvCampaignView> {
    return this.campaigns.view(await this.campaigns.getDoc(id));
  }

  @Get(':id/stats')
  @RequirePermissions('ad.read')
  async stats(@Param('id') id: string): Promise<AdvCampaignStatsView> {
    return this.campaigns.statsFor(await this.campaigns.getDoc(id));
  }

  @Get(':id/payments')
  @RequirePermissions('ad.read')
  async campaignPayments(@Param('id') id: string): Promise<AdPaymentView[]> {
    return this.payments.forCampaign((await this.campaigns.getDoc(id))._id);
  }

  /** Review (approve, request changes, reject) needs `ad.approve`; pause, resume and stop need `ad.publish`. */
  @Post(':id/actions')
  @HttpCode(200)
  @RequirePermissions('ad.read')
  @ApiZodBody(AdminActionDto)
  act(
    @Param('id') id: string,
    @Body() dto: AdminActionDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdvCampaignView> {
    const review = (ADV_CAMPAIGN_REVIEW_ACTIONS as readonly string[]).includes(dto.action);
    if (!hasPermission(user, review ? 'ad.approve' : 'ad.publish')) throw new ForbiddenError();
    return this.campaigns.adminAction(user, id, dto, ctx);
  }
}

@ApiTags('Advertisers (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin')
export class AdminAdPaymentsController {
  constructor(
    private readonly payments: AdPaymentsService,
    private readonly inventory: AdInventoryService,
  ) {}

  @Get('ad-inventory')
  @RequirePermissions('ad.read')
  @ApiZodQuery(InventoryDto)
  inventoryList(@Query() q: InventoryDto): Promise<AdInventoryView[]> {
    return this.inventory.availability(q);
  }

  @Get('ad-payments')
  @RequirePermissions('payment.read')
  @ApiZodQuery(PaymentListDto)
  async list(@Query() q: PaymentListDto): Promise<PagedResult<AdPaymentView>> {
    const { items, meta } = await this.payments.list(q);
    return new PagedResult(items, meta);
  }

  @Get('ad-payments/:id')
  @RequirePermissions('payment.read')
  async get(@Param('id') id: string): Promise<AdPaymentView> {
    return this.payments.view(await this.payments.getDoc(id));
  }

  /** Asks Razorpay about an unsettled payment and settles it if captured (missing or late webhook). */
  @Post('ad-payments/:id/check-gateway')
  @HttpCode(200)
  @RequirePermissions('payment.verify')
  checkGateway(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdPaymentCheckView> {
    return this.payments.checkWithGateway(id, user, ctx);
  }

  @Get('ad-payments/:id/refunds')
  @RequirePermissions('payment.read')
  refunds(@Param('id') id: string): Promise<AdRefundView[]> {
    return this.payments.refundsOf(id);
  }

  @Post('ad-payments/:id/refunds')
  @RequirePermissions('refund.request')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(RefundDto)
  requestRefund(
    @Param('id') id: string,
    @Body() dto: RefundDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdRefundView> {
    return this.payments.requestRefund(id, dto, user, ctx);
  }

  @Get('ad-refunds')
  @RequirePermissions('payment.read')
  @ApiZodQuery(RefundListDto)
  async refundList(@Query() q: RefundListDto): Promise<PagedResult<AdRefundView>> {
    const { items, meta } = await this.payments.listRefunds(q);
    return new PagedResult(items, meta);
  }

  @Post('ad-refunds/:id/approve')
  @HttpCode(200)
  @RequirePermissions('refund.approve')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  approve(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdRefundView> {
    return this.payments.approveRefund(id, user, ctx);
  }

  @Post('ad-refunds/:id/reject')
  @HttpCode(200)
  @RequirePermissions('refund.approve')
  @ApiZodBody(RefundRejectDto)
  reject(
    @Param('id') id: string,
    @Body() dto: RefundRejectDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<AdRefundView> {
    return this.payments.rejectRefund(id, dto.reason, user, ctx);
  }

  @Get('ad-invoices/:id/pdf-url')
  @RequirePermissions('payment.read')
  invoicePdf(@Param('id') id: string): Promise<{ url: string }> {
    return this.payments.invoicePdfUrl(id);
  }

  @Get('ad-invoices')
  @RequirePermissions('payment.read')
  invoices(@Query('campaignId') campaignId?: string): Promise<AdInvoiceView[]> {
    return this.payments.invoicesFor(
      campaignId && /^[a-f0-9]{24}$/i.test(campaignId) ? { campaignId: { $eq: campaignId } } : {},
    );
  }
}

export const MARKETPLACE_CONTROLLERS = [
  PublicAdvertisingController,
  AdvertiserPortalController,
  AdminAdvertisersController,
  AdminAdCategoriesController,
  AdminAdvCampaignsController,
  AdminAdPaymentsController,
];
