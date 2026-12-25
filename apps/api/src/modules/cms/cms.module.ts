import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Module,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MongooseModule } from '@nestjs/mongoose';
import type { Response } from 'express';
import { z } from 'zod';
import {
  CMS_MENU_KEYS,
  cmsMediaPatchSchema,
  cmsMediaUploadIntentSchema,
  cmsMenuSchema,
  cmsPageCreateSchema,
  cmsPageListQuerySchema,
  cmsPageUpdateSchema,
  objectIdSchema,
  SITE_SCRIPTS_ROLE,
  siteScriptsSchema,
  updateConfigSchema,
  type CmsMediaUploadIntentView,
  type CmsMediaView,
  type CmsMenuKey,
  type CmsMenuView,
  type CmsPageSummaryView,
  type CmsPageVersionView,
  type CmsPageView,
  type ConfigEntryView,
  type PublicCmsPageView,
  type PublicSiteView,
  type SiteContentSummaryView,
  type SiteContentView,
  sitePageCreateSchema,
  sitePageUpdateSchema,
  type PublicSitePage,
  type SitePageSummaryView,
  type SitePageView,
  type SiteScriptsView,
} from '@bijliwala/contracts';
import { actorFromUser, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { CurrentUser, Public, RequirePermissions } from '../../core/auth/decorators';
import {
  BusinessConfigService,
  type BusinessConfigEntryView,
} from '../../core/business-config/business-config.service';
import { ForbiddenError, NotFoundError } from '../../core/errors/domain-error';
import { parseIfMatch } from '../../core/http/if-match';
import { ReqContext } from '../../core/http/request-context';
import { PagedResult, RawResponse } from '../../core/http/response-envelope.interceptor';
import { ApiZodBody, createZodDto } from '../../core/http/zod';
import { GeographyModule } from '../geography/geography.module';
import { CmsService } from './cms.service';
import { CmsMediaService } from './media.service';
import {
  CMS_MEDIA_MODEL,
  CMS_MENU_MODEL,
  CMS_PAGE_MODEL,
  CMS_PAGE_VERSION_MODEL,
  CMS_SITE_CONTENT_MODEL,
  CMS_SITE_SCRIPTS_MODEL,
  cmsMediaSchema,
  cmsMenuSchema as cmsMenuMongooseSchema,
  cmsPageSchema,
  cmsPageVersionSchema,
  cmsSiteContentSchema,
  CMS_SITE_PAGE_MODEL,
  cmsSitePageSchema,
  cmsSiteScriptsSchema,
} from './schemas';
import { SiteContentService } from './site-content.service';
import { SitePagesService } from './site-pages.service';
import { SiteScriptsService } from './site-scripts.service';

class PageCreateDto extends createZodDto(cmsPageCreateSchema) {}
class PageUpdateDto extends createZodDto(cmsPageUpdateSchema) {}
class PageListDto extends createZodDto(cmsPageListQuerySchema) {}
class SitePageCreateDto extends createZodDto(sitePageCreateSchema) {}
class SitePageUpdateDto extends createZodDto(sitePageUpdateSchema) {}
class MenuDto extends createZodDto(cmsMenuSchema) {}
class MediaIntentDto extends createZodDto(cmsMediaUploadIntentSchema) {}
class MediaPatchDto extends createZodDto(cmsMediaPatchSchema) {}
class MediaListDto extends createZodDto(
  z
    .object({
      q: z.string().trim().max(60).optional(),
      tag: z.string().trim().max(40).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(48),
    })
    .strict(),
) {}
class SiteScriptsDto extends createZodDto(siteScriptsSchema) {}
class SiteLinksDto extends createZodDto(updateConfigSchema) {}
class PathQueryDto extends createZodDto(z.object({ path: z.string().min(1).max(200) }).strict()) {}
class CityPagesQueryDto extends createZodDto(z.object({ stateId: objectIdSchema.optional() }).strict()) {}

const menuKey = (key: string): CmsMenuKey => {
  const upper = key.toUpperCase().replace(/-/g, '_');
  if (!(CMS_MENU_KEYS as readonly string[]).includes(upper)) throw new NotFoundError('Menu', key);
  return upper as CmsMenuKey;
};

/**
 * The footer's social media and app download links: the only business settings website staff edit
 * (Website › Footer links). Other keys stay on the Settings page.
 */
const SITE_LINK_KEYS = { social: 'site.social', apps: 'site.appLinks' } as const;
const siteLinksKey = (name: string) => {
  const key = SITE_LINK_KEYS[name as keyof typeof SITE_LINK_KEYS];
  if (!key) throw new NotFoundError('Footer links', name);
  return key;
};

function requireScriptsRole(user: AuthUser): void {
  if (!user.roleCodes.includes(SITE_SCRIPTS_ROLE))
    throw new ForbiddenError('Only a Super Admin can manage website scripts.');
}

function toConfigView(e: BusinessConfigEntryView): ConfigEntryView {
  return { ...e, ...(e.updatedAt ? { updatedAt: e.updatedAt.toISOString() } : {}) } as ConfigEntryView;
}

/** Short shared cache: publishing shows up within a minute; Express adds an ETag (304 on revalidate). */
const PUBLIC_CACHE = 'public, max-age=60';

@ApiTags('CMS (public)')
@Public()
@Controller('public')
export class CmsPublicController {
  constructor(
    private readonly cms: CmsService,
    private readonly media: CmsMediaService,
    private readonly content: SiteContentService,
    private readonly sitePages: SitePagesService,
  ) {}

  /** Saved text of a coded page (`data` is null while it shows its starting text). */
  @Get('site-content/:key')
  @Header('Cache-Control', PUBLIC_CACHE)
  siteContent(@Param('key') key: string): Promise<SiteContentView> {
    return this.content.get(this.content.key(key));
  }

  /** A page duplicated from Site content at a site path; `page` is null when there is none. */
  @Get('site-page')
  @Header('Cache-Control', PUBLIC_CACHE)
  async sitePage(@Query() q: PathQueryDto): Promise<{ page: PublicSitePage | null }> {
    const slug = this.cms.slugForPath(q.path);
    return { page: slug ? await this.sitePages.publicAt(slug) : null };
  }

  /** The published page at a site path (`/`, `/about`, `/locations/pune`). */
  @Get('cms/page')
  @Header('Cache-Control', PUBLIC_CACHE)
  byPath(@Query() q: PathQueryDto): Promise<PublicCmsPageView> {
    return this.cms.publicByPath(q.path);
  }

  /** Single-segment slugs, as designed in API.md §4.34. */
  @Get('cms/pages/:slug')
  @Header('Cache-Control', PUBLIC_CACHE)
  bySlug(@Param('slug') slug: string): Promise<PublicCmsPageView> {
    return this.cms.publicByPath(`/${slug === 'home' ? '' : slug}`);
  }

  @Get('cms/menus/:key')
  @Header('Cache-Control', PUBLIC_CACHE)
  menu(@Param('key') key: string): Promise<CmsMenuView> {
    return this.cms.getMenu(menuKey(key));
  }

  @Get('cms/city-pages')
  @Header('Cache-Control', PUBLIC_CACHE)
  cityPages(@Query() q: CityPagesQueryDto): Promise<Array<{ name: string; path: string; stateId: string }>> {
    return this.cms.cityPages(q.stateId);
  }

  @Get('site')
  @Header('Cache-Control', PUBLIC_CACHE)
  site(): Promise<PublicSiteView> {
    return this.cms.site();
  }

  /** Published CMS images, same-origin (CSP img-src 'self'). Ids are immutable: cached for a year. */
  @Get('cms/media/:id')
  @RawResponse()
  async image(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const { body, mimeType } = await this.media.readPublic(id);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(body);
  }

  @Get('cms/sitemap.xml')
  @RawResponse()
  async sitemap(@Res() res: Response): Promise<void> {
    res.type('application/xml').setHeader('Cache-Control', 'public, max-age=3600');
    res.send(await this.cms.sitemapXml());
  }

  @Get('cms/robots.txt')
  @RawResponse()
  async robots(@Res() res: Response): Promise<void> {
    res.type('text/plain').setHeader('Cache-Control', 'public, max-age=3600');
    res.send(await this.cms.robotsTxt());
  }
}

@ApiTags('CMS (admin)')
@ApiBearerAuth()
@Controller('admin/cms')
export class CmsAdminController {
  constructor(
    private readonly cms: CmsService,
    private readonly media: CmsMediaService,
    private readonly content: SiteContentService,
    private readonly sitePages: SitePagesService,
    private readonly config: BusinessConfigService,
    private readonly scripts: SiteScriptsService,
  ) {}

  /* ---------------------------------------------------------------- header, body and footer scripts */

  // Super Admin only, checked by role: pasted code runs in every visitor's browser, so it must not be
  // something another role can be given on the Roles page.
  @Get('site-scripts')
  @RequirePermissions('cms.publish')
  getSiteScripts(@CurrentUser() user: AuthUser): Promise<SiteScriptsView> {
    requireScriptsRole(user);
    return this.scripts.get();
  }

  @Put('site-scripts')
  @RequirePermissions('cms.publish')
  @ApiZodBody(SiteScriptsDto)
  putSiteScripts(
    @Body() dto: SiteScriptsDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<SiteScriptsView> {
    requireScriptsRole(user);
    return this.scripts.put(dto, parseIfMatch(ifMatch), user, ctx);
  }

  /* ---------------------------------------------------------------- footer social and app links */

  @Get('site-links/:name')
  @RequirePermissions('cms.manage')
  async getSiteLinks(@Param('name') name: string): Promise<ConfigEntryView> {
    const key = siteLinksKey(name);
    const entry = (await this.config.list()).find((e) => e.key === key);
    if (!entry) throw new NotFoundError('Setting', key);
    return toConfigView(entry);
  }

  /** Goes live at once (like site content), so it needs the publish permission. Validated, versioned, audited. */
  @Put('site-links/:name')
  @RequirePermissions('cms.publish')
  @ApiZodBody(SiteLinksDto)
  async putSiteLinks(
    @Param('name') name: string,
    @Body() dto: SiteLinksDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<ConfigEntryView> {
    return toConfigView(
      await this.config.set(siteLinksKey(name), dto.value, actorFromUser(user), parseIfMatch(ifMatch)),
    );
  }

  /* ---------------------------------------------------------------- site content (FR-CMS-04) */

  @Get('site-content')
  @RequirePermissions('cms.manage')
  listSiteContent(): Promise<SiteContentSummaryView[]> {
    return this.content.list();
  }

  @Get('site-content/:key')
  @RequirePermissions('cms.manage')
  getSiteContent(@Param('key') key: string): Promise<SiteContentView> {
    return this.content.get(this.content.key(key));
  }

  /** Saving goes live at once, so it needs the publish permission. Body: the key's whole content. */
  @Put('site-content/:key')
  @RequirePermissions('cms.publish')
  putSiteContent(
    @Param('key') key: string,
    @Body() body: unknown,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<SiteContentView> {
    return this.content.put(this.content.key(key), body, parseIfMatch(ifMatch), user, ctx);
  }

  /** Back to the starting text built into the site. */
  @Delete('site-content/:key')
  @RequirePermissions('cms.publish')
  resetSiteContent(
    @Param('key') key: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<SiteContentView> {
    return this.content.reset(this.content.key(key), user, ctx);
  }

  /* Pages duplicated from Site content (FR-CMS-06). */
  @Get('site-pages')
  @RequirePermissions('cms.manage')
  listSitePages(): Promise<SitePageSummaryView[]> {
    return this.sitePages.list();
  }

  @Get('site-pages/:id')
  @RequirePermissions('cms.manage')
  getSitePage(@Param('id') id: string): Promise<SitePageView> {
    return this.sitePages.get(id);
  }

  @Post('site-pages')
  @RequirePermissions('cms.publish')
  @ApiZodBody(SitePageCreateDto)
  createSitePage(
    @Body() dto: SitePageCreateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<SitePageView> {
    return this.sitePages.create(dto, user, ctx);
  }

  @Put('site-pages/:id')
  @RequirePermissions('cms.publish')
  @ApiZodBody(SitePageUpdateDto)
  updateSitePage(
    @Param('id') id: string,
    @Body() dto: SitePageUpdateDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<SitePageView> {
    return this.sitePages.update(id, dto, parseIfMatch(ifMatch), user, ctx);
  }

  @Delete('site-pages/:id')
  @HttpCode(204)
  @RequirePermissions('cms.publish')
  deleteSitePage(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<void> {
    return this.sitePages.remove(id, user, ctx);
  }

  @Get('pages')
  @RequirePermissions('cms.manage')
  async list(@Query() q: PageListDto): Promise<PagedResult<CmsPageSummaryView>> {
    const { items, meta } = await this.cms.list(q);
    return new PagedResult(items, meta);
  }

  @Post('pages')
  @RequirePermissions('cms.manage')
  @ApiZodBody(PageCreateDto)
  create(
    @Body() dto: PageCreateDto,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<CmsPageView> {
    return this.cms.create(dto, user, ctx);
  }

  @Get('pages/:id')
  @RequirePermissions('cms.manage')
  get(@Param('id') id: string): Promise<CmsPageView> {
    return this.cms.get(id);
  }

  @Patch('pages/:id')
  @RequirePermissions('cms.manage')
  @ApiZodBody(PageUpdateDto)
  update(
    @Param('id') id: string,
    @Body() dto: PageUpdateDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<CmsPageView> {
    return this.cms.update(id, dto, parseIfMatch(ifMatch), user, ctx);
  }

  @Delete('pages/:id')
  @HttpCode(204)
  @RequirePermissions('cms.manage')
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<void> {
    await this.cms.remove(id, user, ctx);
  }

  @Post('pages/:id/publish')
  @HttpCode(200)
  @RequirePermissions('cms.publish')
  publish(
    @Param('id') id: string,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<CmsPageView> {
    return this.cms.publish(id, parseIfMatch(ifMatch), user, ctx);
  }

  @Post('pages/:id/unpublish')
  @HttpCode(200)
  @RequirePermissions('cms.publish')
  unpublish(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<CmsPageView> {
    return this.cms.unpublish(id, user, ctx);
  }

  @Get('pages/:id/versions')
  @RequirePermissions('cms.manage')
  versions(@Param('id') id: string): Promise<CmsPageVersionView[]> {
    return this.cms.listVersions(id);
  }

  @Post('pages/:id/versions/:publishNo/restore')
  @HttpCode(200)
  @RequirePermissions('cms.manage')
  restore(
    @Param('id') id: string,
    @Param('publishNo', ParseIntPipe) publishNo: number,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<CmsPageView> {
    return this.cms.restore(id, publishNo, user, ctx);
  }

  @Get('menus/:key')
  @RequirePermissions('cms.manage')
  menu(@Param('key') key: string): Promise<CmsMenuView> {
    return this.cms.getMenu(menuKey(key));
  }

  @Put('menus/:key')
  @RequirePermissions('cms.manage')
  @ApiZodBody(MenuDto)
  putMenu(
    @Param('key') key: string,
    @Body() dto: MenuDto,
    @Headers('if-match') ifMatch: string | undefined,
    @CurrentUser() user: AuthUser,
    @ReqContext() ctx: AuditContext,
  ): Promise<CmsMenuView> {
    return this.cms.putMenu(menuKey(key), dto, parseIfMatch(ifMatch), user, ctx);
  }

  @Get('media')
  @RequirePermissions('cms.manage')
  async listMedia(@Query() q: MediaListDto): Promise<PagedResult<CmsMediaView>> {
    const { items, meta } = await this.media.list(q);
    return new PagedResult(items, meta);
  }

  @Post('media/upload-intent')
  @RequirePermissions('cms.manage')
  @ApiZodBody(MediaIntentDto)
  uploadIntent(
    @Body() dto: MediaIntentDto,
    @CurrentUser() user: AuthUser,
  ): Promise<CmsMediaUploadIntentView> {
    return this.media.uploadIntent(dto, user);
  }

  @Post('media/:id/complete')
  @HttpCode(200)
  @RequirePermissions('cms.manage')
  complete(@Param('id') id: string): Promise<CmsMediaView> {
    return this.media.complete(id);
  }

  @Patch('media/:id')
  @RequirePermissions('cms.manage')
  @ApiZodBody(MediaPatchDto)
  patchMedia(@Param('id') id: string, @Body() dto: MediaPatchDto): Promise<CmsMediaView> {
    return this.media.update(id, dto);
  }
}

@Module({
  imports: [
    GeographyModule,
    MongooseModule.forFeature([
      { name: CMS_PAGE_MODEL, schema: cmsPageSchema },
      { name: CMS_PAGE_VERSION_MODEL, schema: cmsPageVersionSchema },
      { name: CMS_MENU_MODEL, schema: cmsMenuMongooseSchema },
      { name: CMS_MEDIA_MODEL, schema: cmsMediaSchema },
      { name: CMS_SITE_CONTENT_MODEL, schema: cmsSiteContentSchema },
      { name: CMS_SITE_PAGE_MODEL, schema: cmsSitePageSchema },
      { name: CMS_SITE_SCRIPTS_MODEL, schema: cmsSiteScriptsSchema },
    ]),
  ],
  controllers: [CmsPublicController, CmsAdminController],
  providers: [CmsService, CmsMediaService, SiteContentService, SitePagesService, SiteScriptsService],
  exports: [CmsService, CmsMediaService, SiteScriptsService],
})
export class CmsModule {}
