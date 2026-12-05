import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  adminOfflinePaymentSchema,
  allocationsSchema,
  bankStatementSchema,
  billingRunSchema,
  businessOfflinePaymentSchema,
  businessOfflineRefundCompleteSchema,
  businessPaymentListQuerySchema,
  businessRefundListQuerySchema,
  businessRefundSchema,
  checkoutVerifySchema,
  chequeStatusSchema,
  companyInvoiceListQuerySchema,
  creditNoteCreateSchema,
  gatewayReconSchema,
  invoiceGenerateSchema,
  invoiceListQuerySchema,
  invoiceReasonSchema,
  invoiceUpdateSchema,
  onlinePaymentSchema,
  paginationQuerySchema,
  paymentReasonSchema,
  paymentVerifySchema,
  reconItemListQuerySchema,
  reconMatchSchema,
  reconResolveSchema,
  type AgeingRow,
  type BusinessPaymentView,
  type BusinessRefundView,
  type InvoiceView,
  type OnlineOrderResponse,
  type ReconItemView,
  type ReconRunView,
  type UnappliedPaymentView,
} from '@bijliwala/contracts';
import type { AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { CurrentUser, PlatformOnly, RequirePermissions } from '../../core/auth/decorators';
import { hasPermission } from '../../core/auth/guards';
import { ForbiddenError } from '../../core/errors/domain-error';
import { ReqContext } from '../../core/http/request-context';
import { PagedResult } from '../../core/http/response-envelope.interceptor';
import { ApiZodBody, ApiZodQuery, createZodDto } from '../../core/http/zod';
import { Idempotent, IdempotencyInterceptor } from '../../core/idempotency/idempotency.interceptor';
import { InvoicesService } from './invoices.service';
import { BusinessPaymentsService } from './payments.service';
import { ReconciliationService, runView } from './reconciliation.service';

class GenerateDto extends createZodDto(invoiceGenerateSchema) {}
class BillingRunDto extends createZodDto(billingRunSchema) {}
class InvoiceUpdateDto extends createZodDto(invoiceUpdateSchema) {}
class ReasonDto extends createZodDto(invoiceReasonSchema) {}
class CreditNoteDto extends createZodDto(creditNoteCreateSchema) {}
class InvoiceListDto extends createZodDto(invoiceListQuerySchema) {}
class CompanyInvoiceListDto extends createZodDto(companyInvoiceListQuerySchema) {}
class OnlineDto extends createZodDto(onlinePaymentSchema) {}
class VerifyCheckoutDto extends createZodDto(checkoutVerifySchema) {}
class OfflineDto extends createZodDto(businessOfflinePaymentSchema) {}
class AdminOfflineDto extends createZodDto(adminOfflinePaymentSchema) {}
class PaymentVerifyDto extends createZodDto(paymentVerifySchema) {}
class PaymentReasonDto extends createZodDto(paymentReasonSchema) {}
class ChequeDto extends createZodDto(chequeStatusSchema) {}
class AllocationsDto extends createZodDto(allocationsSchema) {}
class PaymentListDto extends createZodDto(businessPaymentListQuerySchema) {}
class RefundDto extends createZodDto(businessRefundSchema) {}
class RefundCompleteDto extends createZodDto(businessOfflineRefundCompleteSchema) {}
class RefundListDto extends createZodDto(businessRefundListQuerySchema) {}
class GatewayReconDto extends createZodDto(gatewayReconSchema) {}
class BankStatementDto extends createZodDto(bankStatementSchema) {}
class MatchDto extends createZodDto(reconMatchSchema) {}
class ResolveDto extends createZodDto(reconResolveSchema) {}
class ItemListDto extends createZodDto(reconItemListQuerySchema) {}
class PageDto extends createZodDto(paginationQuerySchema.strict()) {}

/* ================================================================ admin: invoices */

@ApiTags('Invoices (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin')
export class AdminInvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Post('jobs/:jobId/invoices')
  @RequirePermissions('invoice.manage')
  @ApiZodBody(GenerateDto)
  async generate(
    @Param('jobId') jobId: string,
    @Body() dto: GenerateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<InvoiceView> {
    return this.invoices.toView(await this.invoices.generate(jobId, dto, user, ctx));
  }

  @Post('billing/run')
  @HttpCode(200)
  @RequirePermissions('invoice.manage')
  @ApiZodBody(BillingRunDto)
  billingRun(@Body() dto: BillingRunDto, @CurrentUser() user: AuthUser, @ReqContext() ctx: AuditContext) {
    return this.invoices.billingRun(dto.from, dto.to, dto.companyId, user, ctx);
  }

  @Get('invoices')
  @RequirePermissions('invoice.read')
  @ApiZodQuery(InvoiceListDto)
  async list(@Query() q: InvoiceListDto): Promise<PagedResult<InvoiceView>> {
    const { items, meta } = await this.invoices.adminList(q);
    return new PagedResult(items, meta);
  }

  @Get('invoices/:id')
  @RequirePermissions('invoice.read')
  async get(@Param('id') id: string): Promise<InvoiceView> {
    return this.invoices.toView(await this.invoices.getDoc(id));
  }

  @Patch('invoices/:id')
  @RequirePermissions('invoice.manage')
  @ApiZodBody(InvoiceUpdateDto)
  async update(
    @Param('id') id: string,
    @Body() dto: InvoiceUpdateDto,
    @CurrentUser() user: AuthUser,
  ): Promise<InvoiceView> {
    return this.invoices.toView(await this.invoices.updateDraft(id, dto, user));
  }

  @Post('invoices/:id/issue')
  @HttpCode(200)
  @RequirePermissions('invoice.manage')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  async issue(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<InvoiceView> {
    return this.invoices.toView(await this.invoices.issue(id, user, ctx));
  }

  @Post('invoices/:id/cancel')
  @HttpCode(200)
  @RequirePermissions('invoice.manage')
  @ApiZodBody(ReasonDto)
  async cancel(
    @Param('id') id: string,
    @Body() dto: ReasonDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<InvoiceView> {
    return this.invoices.toView(await this.invoices.cancel(id, dto.reason, user, ctx));
  }

  @Post('invoices/:id/credit-notes')
  @RequirePermissions('invoice.manage')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(CreditNoteDto)
  async creditNote(
    @Param('id') id: string,
    @Body() dto: CreditNoteDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<InvoiceView> {
    await this.invoices.creditNote(id, dto, user, ctx);
    return this.invoices.toView(await this.invoices.getDoc(id));
  }

  @Get('invoices/:id/pdf-url')
  @RequirePermissions('invoice.read')
  async pdf(@Param('id') id: string): Promise<{ url: string }> {
    return this.invoices.pdfUrl(await this.invoices.getDoc(id));
  }

  @Get('receivables/ageing')
  @RequirePermissions('invoice.read')
  ageing(@Query('asOf') asOf: string | undefined): Promise<AgeingRow[]> {
    return this.invoices.ageing(asOf && /^\d{4}-\d{2}-\d{2}$/.test(asOf) ? asOf : undefined);
  }
}

/* ================================================================ admin: payments and refunds */

@ApiTags('Payments (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin')
export class AdminPaymentsController {
  constructor(private readonly payments: BusinessPaymentsService) {}

  @Get('payments')
  @RequirePermissions('payment.read')
  @ApiZodQuery(PaymentListDto)
  async list(@Query() q: PaymentListDto): Promise<PagedResult<BusinessPaymentView>> {
    const { items, meta } = await this.payments.adminList(q);
    return new PagedResult(items, meta);
  }

  @Get('payments/unapplied')
  @RequirePermissions('payment.read')
  unapplied(): Promise<UnappliedPaymentView[]> {
    return this.payments.unapplied();
  }

  @Get('payments/:id')
  @RequirePermissions('payment.read')
  async get(@Param('id') id: string): Promise<BusinessPaymentView> {
    return this.payments.toView(await this.payments.getDoc(id));
  }

  @Post('payments/offline')
  @RequirePermissions('payment.record_offline')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(AdminOfflineDto)
  async recordOffline(
    @Body() dto: AdminOfflineDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessPaymentView> {
    return this.payments.toView(await this.payments.recordOffline(user, dto, 'ADMIN', ctx));
  }

  @Post('payments/:id/verify')
  @HttpCode(200)
  @RequirePermissions('payment.verify')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(PaymentVerifyDto)
  async verify(
    @Param('id') id: string,
    @Body() dto: PaymentVerifyDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessPaymentView> {
    return this.payments.toView(await this.payments.verify(id, dto.allocations, user, ctx));
  }

  @Post('payments/:id/reject')
  @HttpCode(200)
  @RequirePermissions('payment.verify')
  @ApiZodBody(PaymentReasonDto)
  async reject(
    @Param('id') id: string,
    @Body() dto: PaymentReasonDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessPaymentView> {
    return this.payments.toView(await this.payments.reject(id, dto.reason, user, ctx));
  }

  @Post('payments/:id/cheque-status')
  @HttpCode(200)
  @RequirePermissions('payment.verify')
  @ApiZodBody(ChequeDto)
  async cheque(
    @Param('id') id: string,
    @Body() dto: ChequeDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessPaymentView> {
    return this.payments.toView(await this.payments.chequeStatus(id, dto.status, dto.note, user, ctx));
  }

  @Post('payments/:id/allocations')
  @HttpCode(200)
  @RequirePermissions('payment.verify')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(AllocationsDto)
  async allocate(
    @Param('id') id: string,
    @Body() dto: AllocationsDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessPaymentView> {
    return this.payments.toView(await this.payments.allocate(id, dto.allocations, user, ctx));
  }

  @Post('payment-allocations/:id/reverse')
  @HttpCode(200)
  @RequirePermissions('payment.verify')
  @ApiZodBody(PaymentReasonDto)
  async reverse(
    @Param('id') id: string,
    @Body() dto: PaymentReasonDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessPaymentView> {
    return this.payments.toView(await this.payments.reverseAllocation(id, dto.reason, user, ctx));
  }

  @Post('payments/:id/refunds')
  @RequirePermissions('refund.request')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(RefundDto)
  async refund(
    @Param('id') id: string,
    @Body() dto: RefundDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessRefundView> {
    return this.payments.refundView(await this.payments.requestRefund(id, dto, user, ctx));
  }

  @Get('business-refunds')
  @ApiZodQuery(RefundListDto)
  async refunds(
    @Query() q: RefundListDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PagedResult<BusinessRefundView>> {
    if (!hasPermission(user, 'refund.request') && !hasPermission(user, 'refund.approve'))
      throw new ForbiddenError();
    const { items, meta } = await this.payments.listRefunds(q);
    return new PagedResult(items, meta);
  }

  @Post('business-refunds/:id/approve')
  @HttpCode(200)
  @RequirePermissions('refund.approve')
  async approveRefund(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessRefundView> {
    return this.payments.refundView(await this.payments.approveRefund(id, user, ctx));
  }

  @Post('business-refunds/:id/reject')
  @HttpCode(200)
  @RequirePermissions('refund.approve')
  @ApiZodBody(PaymentReasonDto)
  async rejectRefund(
    @Param('id') id: string,
    @Body() dto: PaymentReasonDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessRefundView> {
    return this.payments.refundView(await this.payments.rejectRefund(id, dto.reason, user, ctx));
  }

  @Post('business-refunds/:id/offline-complete')
  @HttpCode(200)
  @RequirePermissions('payment.verify')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(RefundCompleteDto)
  async completeRefund(
    @Param('id') id: string,
    @Body() dto: RefundCompleteDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessRefundView> {
    return this.payments.refundView(await this.payments.completeOfflineRefund(id, dto.reference, user, ctx));
  }
}

/* ================================================================ admin: reconciliation */

@ApiTags('Reconciliation (admin)')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/reconciliation')
@RequirePermissions('reconciliation.manage')
export class ReconciliationController {
  constructor(private readonly recon: ReconciliationService) {}

  @Post('runs')
  @ApiZodBody(GatewayReconDto)
  async gateway(
    @Body() dto: GatewayReconDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ReconRunView> {
    return runView(await this.recon.gatewayRun(dto.from, dto.to, user, ctx));
  }

  @Post('bank-statements')
  @ApiZodBody(BankStatementDto)
  async bank(
    @Body() dto: BankStatementDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<ReconRunView> {
    return runView(await this.recon.importStatement(dto, user, ctx));
  }

  @Get('runs')
  @ApiZodQuery(PageDto)
  async runs(@Query() q: PageDto): Promise<PagedResult<ReconRunView>> {
    const { items, meta } = await this.recon.listRuns(q);
    return new PagedResult(items, meta);
  }

  @Get('runs/:id')
  async run(@Param('id') id: string): Promise<ReconRunView> {
    return runView(await this.recon.getRun(id));
  }

  @Get('runs/:id/items')
  @ApiZodQuery(ItemListDto)
  async items(@Param('id') id: string, @Query() q: ItemListDto): Promise<PagedResult<ReconItemView>> {
    const { items, meta } = await this.recon.listItems(id, q);
    return new PagedResult(items, meta);
  }

  @Post('items/:id/match')
  @HttpCode(200)
  @ApiZodBody(MatchDto)
  async match(
    @Param('id') id: string,
    @Body() dto: MatchDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<{ id: string }> {
    await this.recon.match(id, dto, user, ctx);
    return { id };
  }

  @Post('items/:id/resolve')
  @HttpCode(200)
  @ApiZodBody(ResolveDto)
  async resolve(
    @Param('id') id: string,
    @Body() dto: ResolveDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<{ id: string }> {
    await this.recon.resolve(id, dto.note, user, ctx);
    return { id };
  }
}

/* ================================================================ company side */

@ApiTags('Invoices')
@ApiBearerAuth()
@Controller('invoices')
export class CompanyInvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  @RequirePermissions('invoice.read')
  @ApiZodQuery(CompanyInvoiceListDto)
  async list(
    @Query() q: CompanyInvoiceListDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PagedResult<InvoiceView>> {
    const { items, meta } = await this.invoices.listForCompany(user, q);
    return new PagedResult(items, meta);
  }

  @Get(':id')
  @RequirePermissions('invoice.read')
  async get(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<InvoiceView> {
    return this.invoices.toView(await this.invoices.getForCompany(user, id));
  }

  @Get(':id/pdf-url')
  @RequirePermissions('invoice.read')
  async pdf(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<{ url: string }> {
    return this.invoices.pdfUrl(await this.invoices.getForCompany(user, id));
  }
}

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
export class CompanyPaymentsController {
  constructor(private readonly payments: BusinessPaymentsService) {}

  @Post('online')
  @RequirePermissions('payment.create')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(OnlineDto)
  online(@Body() dto: OnlineDto, @CurrentUser() user: AuthUser): Promise<OnlineOrderResponse> {
    return this.payments.startOnline(user, dto);
  }

  @Post(':id/verify')
  @HttpCode(200)
  @RequirePermissions('payment.create')
  @ApiZodBody(VerifyCheckoutDto)
  async verify(
    @Param('id') id: string,
    @Body() dto: VerifyCheckoutDto,
    @CurrentUser() user: AuthUser,
  ): Promise<BusinessPaymentView> {
    return this.payments.toView(await this.payments.verifyCheckout(user, id, dto));
  }

  @Post('offline')
  @RequirePermissions('payment.record_offline')
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  @ApiZodBody(OfflineDto)
  async offline(
    @Body() dto: OfflineDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<BusinessPaymentView> {
    return this.payments.toView(await this.payments.recordOffline(user, dto, 'COMPANY', ctx));
  }

  @Get()
  @RequirePermissions('payment.read')
  @ApiZodQuery(PageDto)
  async list(@Query() q: PageDto, @CurrentUser() user: AuthUser): Promise<PagedResult<BusinessPaymentView>> {
    const { items, meta } = await this.payments.listMine(user, q);
    return new PagedResult(items, meta);
  }

  @Get(':id')
  @RequirePermissions('payment.read')
  async get(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<BusinessPaymentView> {
    return this.payments.toView(await this.payments.getMine(user, id));
  }
}
