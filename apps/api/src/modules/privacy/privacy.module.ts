import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Module } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MongooseModule } from '@nestjs/mongoose';
import {
  erasureRequestSchema,
  privacyDecisionSchema,
  privacyRequestListQuerySchema,
  staffErasureRequestSchema,
  type MyPrivacyView,
  type PrivacyRequestView,
} from '@bijliwala/contracts';
import type { AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { CurrentUser, PlatformOnly, RequirePermissions } from '../../core/auth/decorators';
import { RateLimit } from '../../core/auth/rate-limit';
import { ReqContext } from '../../core/http/request-context';
import { PagedResult } from '../../core/http/response-envelope.interceptor';
import { ApiZodBody, createZodDto } from '../../core/http/zod';
import { UsersModule } from '../users/users.module';
import { PRIVACY_REQUEST_MODEL, privacyRequestSchema } from './schemas';
import { PrivacyService } from './privacy.service';

class ErasureRequestDto extends createZodDto(erasureRequestSchema) {}
class StaffErasureRequestDto extends createZodDto(staffErasureRequestSchema) {}
class DecisionDto extends createZodDto(privacyDecisionSchema) {}
class ListQuery extends createZodDto(privacyRequestListQuerySchema) {}

/** The person's own DPDP rights: consent history, data export and erasure (SRS §10.4). */
@ApiTags('Privacy')
@ApiBearerAuth()
@Controller('me/privacy')
export class MyPrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get()
  overview(@CurrentUser() user: AuthUser): Promise<MyPrivacyView> {
    return this.privacy.myOverview(user);
  }

  /** Everything held about the caller, as one JSON document (right of access). */
  @Get('export')
  @RateLimit({ name: 'privacy-export', limit: 10, windowSeconds: 3600, by: 'ip' })
  export(@CurrentUser() user: AuthUser, @ReqContext() ctx: AuditContext): Promise<Record<string, unknown>> {
    return this.privacy.exportFor(user, ctx);
  }

  @Post('erasure-requests')
  @RateLimit({ name: 'privacy-erasure', limit: 5, windowSeconds: 3600, by: 'ip' })
  @ApiZodBody(ErasureRequestDto)
  requestErasure(
    @Body() dto: ErasureRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<PrivacyRequestView> {
    return this.privacy.requestErasure(user, dto, ctx);
  }

  @Delete('erasure-requests/:id')
  cancel(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<PrivacyRequestView> {
    return this.privacy.cancel(user, id, ctx);
  }
}

/** Staff queue for erasure requests (grievance officer / Super Admin). */
@ApiTags('Privacy')
@ApiBearerAuth()
@PlatformOnly()
@Controller('admin/privacy-requests')
@RequirePermissions('privacy.manage')
export class AdminPrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get()
  async list(@Query() q: ListQuery): Promise<PagedResult<PrivacyRequestView>> {
    const { items, meta } = await this.privacy.list(q);
    return new PagedResult(items, meta);
  }

  @Post()
  @ApiZodBody(StaffErasureRequestDto)
  create(
    @Body() dto: StaffErasureRequestDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<PrivacyRequestView> {
    return this.privacy.recordForUser(user, dto, ctx);
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<PrivacyRequestView> {
    return this.privacy.get(id);
  }

  @Post(':id/complete')
  @HttpCode(200)
  @ApiZodBody(DecisionDto)
  complete(
    @Param('id') id: string,
    @Body() dto: DecisionDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<PrivacyRequestView> {
    return this.privacy.complete(user, id, dto, ctx);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiZodBody(DecisionDto)
  reject(
    @Param('id') id: string,
    @Body() dto: DecisionDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<PrivacyRequestView> {
    return this.privacy.reject(user, id, dto, ctx);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([{ name: PRIVACY_REQUEST_MODEL, schema: privacyRequestSchema }]),
    UsersModule,
  ],
  controllers: [MyPrivacyController, AdminPrivacyController],
  providers: [PrivacyService],
  exports: [PrivacyService],
})
export class PrivacyModule {}
