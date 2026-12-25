import { Schema, type Types } from 'mongoose';
import {
  CMS_MEDIA_STATUSES,
  CMS_MENU_KEYS,
  CMS_PAGE_STATUSES,
  CMS_PAGE_TYPES,
  type CmsBlock,
  type CmsMediaStatus,
  type CmsMenuItem,
  type CmsMenuKey,
  type CmsPageStatus,
  type CmsPageType,
  type CmsSeo,
  SITE_CONTENT_KEYS,
  SITE_PAGE_TEMPLATES,
  type SiteContentKey,
  type SitePageTemplate,
  type SiteScripts,
} from '@bijliwala/contracts';

export const CMS_PAGE_MODEL = 'CmsPage';
export const CMS_PAGE_VERSION_MODEL = 'CmsPageVersion';
export const CMS_MENU_MODEL = 'CmsMenu';
export const CMS_MEDIA_MODEL = 'CmsMedia';
export const CMS_SITE_CONTENT_MODEL = 'CmsSiteContent';

const base = { timestamps: true, versionKey: false } as const;

export interface CmsContent {
  title: string;
  seo: CmsSeo;
  blocks: CmsBlock[];
}

/**
 * `cms_pages` (DATABASE §15.6). `draft` is what editors save; `published` is what visitors see and
 * only changes on publish. `draftRev` counts saves; `publishedDraftRev` is the draft revision that
 * was last published, so "unpublished changes" is `draftRev !== publishedDraftRev`.
 */
export interface CmsPageDoc {
  _id: Types.ObjectId;
  slug: string;
  type: CmsPageType;
  status: CmsPageStatus;
  draft: CmsContent;
  published?: (CmsContent & { publishNo: number }) | null;
  publishedAt?: Date | null;
  publishedBy?: Types.ObjectId | null;
  publishNo: number;
  draftRev: number;
  publishedDraftRev?: number | null;
  cityId?: Types.ObjectId | null;
  categoryId?: Types.ObjectId | null;
  showInSitemap: boolean;
  /** Seeded pages the site links to: the slug cannot change and the page cannot be deleted. */
  isSystem: boolean;
  version: number;
  createdBy?: Types.ObjectId | null;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const contentSchema = new Schema(
  {
    title: { type: String, required: true },
    seo: { type: Schema.Types.Mixed, default: () => ({}) },
    blocks: { type: Schema.Types.Mixed, default: () => [] },
    publishNo: Number,
  },
  { _id: false, minimize: false },
);

export const cmsPageSchema = new Schema<CmsPageDoc>(
  {
    slug: { type: String, required: true },
    type: { type: String, enum: CMS_PAGE_TYPES, required: true },
    status: { type: String, enum: CMS_PAGE_STATUSES, default: 'DRAFT' },
    draft: { type: contentSchema, required: true },
    published: { type: contentSchema, default: null },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: Schema.Types.ObjectId, default: null },
    publishNo: { type: Number, default: 0 },
    draftRev: { type: Number, default: 1 },
    publishedDraftRev: { type: Number, default: null },
    cityId: { type: Schema.Types.ObjectId, default: null },
    categoryId: { type: Schema.Types.ObjectId, default: null },
    showInSitemap: { type: Boolean, default: true },
    isSystem: { type: Boolean, default: false },
    version: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, default: null },
    updatedBy: { type: Schema.Types.ObjectId, default: null },
  },
  { ...base, collection: 'cms_pages', minimize: false },
);
cmsPageSchema.index({ slug: 1 }, { unique: true });
cmsPageSchema.index({ type: 1, status: 1 });
cmsPageSchema.index({ cityId: 1 }, { sparse: true });

/** `cms_page_versions`: an immutable copy of every publish, for history and restore. */
export interface CmsPageVersionDoc extends CmsContent {
  _id: Types.ObjectId;
  pageId: Types.ObjectId;
  publishNo: number;
  publishedAt: Date;
  publishedBy: Types.ObjectId;
}

export const cmsPageVersionSchema = new Schema<CmsPageVersionDoc>(
  {
    pageId: { type: Schema.Types.ObjectId, required: true },
    publishNo: { type: Number, required: true },
    title: { type: String, required: true },
    seo: { type: Schema.Types.Mixed, default: () => ({}) },
    blocks: { type: Schema.Types.Mixed, default: () => [] },
    publishedAt: { type: Date, required: true },
    publishedBy: { type: Schema.Types.ObjectId, required: true },
  },
  { ...base, collection: 'cms_page_versions', minimize: false },
);
cmsPageVersionSchema.index({ pageId: 1, publishNo: -1 }, { unique: true });

export interface CmsMenuDoc {
  _id: Types.ObjectId;
  key: CmsMenuKey;
  items: CmsMenuItem[];
  version: number;
  updatedBy?: Types.ObjectId | null;
  updatedAt?: Date;
}

export const cmsMenuSchema = new Schema<CmsMenuDoc>(
  {
    key: { type: String, enum: CMS_MENU_KEYS, required: true },
    items: { type: Schema.Types.Mixed, default: () => [] },
    version: { type: Number, default: 0 },
    updatedBy: { type: Schema.Types.ObjectId, default: null },
  },
  { ...base, collection: 'cms_menus' },
);
cmsMenuSchema.index({ key: 1 }, { unique: true });

/** `cms_media`: images for pages. Bytes live in storage (`quarantine/<id>` then `public/<id>`). */
export interface CmsMediaDoc {
  _id: Types.ObjectId;
  storageKey: string;
  status: CmsMediaStatus;
  fileName: string;
  mimeType: string;
  fileSize: number;
  width?: number;
  height?: number;
  sha256?: string;
  alt?: string;
  tags: string[];
  rejectionReason?: string;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export const cmsMediaSchema = new Schema<CmsMediaDoc>(
  {
    storageKey: { type: String, required: true },
    status: { type: String, enum: CMS_MEDIA_STATUSES, required: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    fileSize: { type: Number, required: true },
    width: Number,
    height: Number,
    sha256: String,
    alt: String,
    tags: { type: [String], default: () => [] },
    rejectionReason: String,
    uploadedBy: { type: Schema.Types.ObjectId, required: true },
  },
  { ...base, collection: 'cms_media' },
);
cmsMediaSchema.index({ tags: 1 });
cmsMediaSchema.index({ status: 1, createdAt: -1 });

/**
 * `cms_site_content`: saved text of a coded page or the header/footer (one row per key). No row means
 * the site shows the starting text built into the web app.
 */
export interface CmsSiteContentDoc {
  _id: Types.ObjectId;
  key: SiteContentKey;
  data: Record<string, unknown>;
  version: number;
  updatedBy?: Types.ObjectId | null;
  updatedAt?: Date;
}

export const cmsSiteContentSchema = new Schema<CmsSiteContentDoc>(
  {
    key: { type: String, enum: SITE_CONTENT_KEYS, required: true },
    data: { type: Schema.Types.Mixed, required: true },
    version: { type: Number, default: 1 },
    updatedBy: { type: Schema.Types.ObjectId, default: null },
  },
  { ...base, collection: 'cms_site_content', minimize: false },
);
cmsSiteContentSchema.index({ key: 1 }, { unique: true });

/** `cms_site_pages`: pages duplicated from Site content, each with its own address (FR-CMS-06). */
export const CMS_SITE_PAGE_MODEL = 'CmsSitePage';
export interface CmsSitePageDoc {
  _id: Types.ObjectId;
  template: SitePageTemplate;
  name: string;
  slug: string;
  data: Record<string, unknown>;
  published: boolean;
  version: number;
  updatedBy?: Types.ObjectId | null;
  updatedAt: Date;
}

export const cmsSitePageSchema = new Schema<CmsSitePageDoc>(
  {
    template: { type: String, enum: SITE_PAGE_TEMPLATES, required: true },
    name: { type: String, required: true },
    slug: { type: String, required: true },
    data: { type: Schema.Types.Mixed, required: true },
    published: { type: Boolean, default: false },
    version: { type: Number, default: 1 },
    updatedBy: { type: Schema.Types.ObjectId, default: null },
  },
  { ...base, collection: 'cms_site_pages', minimize: false },
);
cmsSitePageSchema.index({ slug: 1 }, { unique: true });

/** `cms_site_scripts`: the header, body and footer scripts of the public site (a single row). */
export const CMS_SITE_SCRIPTS_MODEL = 'CmsSiteScripts';
export interface CmsSiteScriptsDoc {
  _id: Types.ObjectId;
  key: string;
  scripts: SiteScripts;
  version: number;
  updatedBy?: Types.ObjectId | null;
  updatedAt?: Date;
}

export const cmsSiteScriptsSchema = new Schema<CmsSiteScriptsDoc>(
  {
    key: { type: String, required: true },
    scripts: { type: Schema.Types.Mixed, required: true },
    version: { type: Number, default: 1 },
    updatedBy: { type: Schema.Types.ObjectId, default: null },
  },
  { ...base, collection: 'cms_site_scripts', minimize: false },
);
cmsSiteScriptsSchema.index({ key: 1 }, { unique: true });
