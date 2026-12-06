import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { createHash } from 'node:crypto';
import {
  cmsMediaUrl,
  type CmsMediaUploadIntentInput,
  type CmsMediaUploadIntentView,
  type CmsMediaView,
  type PageMeta,
} from '@bijliwala/contracts';
import type { AuthUser } from '../../core/auth/auth.types';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { escapeRegex } from '../../core/database/query';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { VIRUS_SCANNER, type VirusScanner } from '../../core/scanning/clamav.client';
import { StorageService } from '../../core/storage/storage.service';
import { probeImage } from '../ads/domain/image-probe';
import { CMS_MEDIA_MODEL, type CmsMediaDoc } from './schemas';

const DAY_MS = 24 * 60 * 60 * 1000;

export function toMediaView(m: CmsMediaDoc): CmsMediaView {
  return {
    id: m._id.toHexString(),
    status: m.status,
    url: m.status === 'READY' ? cmsMediaUrl(m._id.toHexString()) : null,
    fileName: m.fileName,
    mimeType: m.mimeType,
    fileSize: m.fileSize,
    ...(m.width ? { width: m.width } : {}),
    ...(m.height ? { height: m.height } : {}),
    ...(m.alt ? { alt: m.alt } : {}),
    tags: m.tags ?? [],
    ...(m.rejectionReason ? { rejectionReason: m.rejectionReason } : {}),
    createdAt: m.createdAt.toISOString(),
  };
}

/**
 * CMS images (FR-CMS-01/03). Same pipeline as ad creatives (ARCHITECTURE §6.7): presigned PUT to
 * `quarantine/<id>`, then complete(): size, real type from the bytes, dimensions, virus scan, and
 * a move to `public/<id>`. Served same-origin by GET /public/cms/media/:id.
 */
@Injectable()
export class CmsMediaService {
  private readonly logger = new Logger(CmsMediaService.name);

  constructor(
    @InjectModel(CMS_MEDIA_MODEL) private readonly media: Model<CmsMediaDoc>,
    private readonly storage: StorageService,
    private readonly config: BusinessConfigService,
    @Inject(VIRUS_SCANNER) private readonly scanner: VirusScanner,
  ) {}

  async uploadIntent(input: CmsMediaUploadIntentInput, user: AuthUser): Promise<CmsMediaUploadIntentView> {
    const maxBytes = await this.config.get('cms.maxMediaBytes');
    if (input.sizeBytes > maxBytes)
      throw new DomainError(
        'UPLOAD_TOO_LARGE',
        `The image is larger than ${(maxBytes / (1024 * 1024)).toFixed(1)} MB.`,
        [{ field: 'sizeBytes' }],
      );
    const ttl = await this.config.get('documents.uploadUrlTtlSeconds');
    const _id = new Types.ObjectId();
    const storageKey = `quarantine/${_id.toHexString()}`;
    const presigned = await this.storage.presignUpload(storageKey, input.mimeType, input.sizeBytes, ttl);
    const doc = await this.media.create({
      _id,
      storageKey,
      status: 'PENDING_UPLOAD',
      fileName: input.fileName.replace(/[\\/:*?"<>|]+/g, '_'),
      mimeType: input.mimeType,
      fileSize: input.sizeBytes,
      ...(input.alt ? { alt: input.alt } : {}),
      tags: input.tags,
      uploadedBy: new Types.ObjectId(user.id),
    });
    return {
      media: toMediaView(doc.toObject<CmsMediaDoc>()),
      uploadUrl: presigned.url,
      method: 'PUT',
      headers: presigned.headers,
      expiresAt: presigned.expiresAt.toISOString(),
    };
  }

  async complete(id: string): Promise<CmsMediaView> {
    const item = await this.getDoc(id);
    const claimed = await this.media
      .findOneAndUpdate({ _id: item._id, status: 'PENDING_UPLOAD' }, { $set: { status: 'CHECKING' } })
      .lean<CmsMediaDoc>()
      .exec();
    if (!claimed) {
      if (item.status === 'CHECKING')
        throw new DomainError('STATE_CONFLICT', 'This upload is already being checked.');
      return toMediaView(item); // READY or REJECTED already: idempotent
    }
    const head = await this.storage.head(item.storageKey);
    if (!head) {
      await this.media.updateOne({ _id: item._id }, { $set: { status: 'PENDING_UPLOAD' } });
      throw new DomainError('UPLOAD_NOT_FOUND', 'The image has not finished uploading. Try again.');
    }
    let problem: string | null = null;
    let info: ReturnType<typeof probeImage> = null;
    let content: Buffer | null = null;
    try {
      const [maxBytes, maxDim] = await Promise.all([
        this.config.get('cms.maxMediaBytes'),
        this.config.get('cms.maxMediaDimension'),
      ]);
      if (head.sizeBytes !== item.fileSize || head.sizeBytes > maxBytes) {
        problem = 'The uploaded file size does not match.';
      } else {
        content = await this.storage.getBuffer(item.storageKey, maxBytes);
        info = probeImage(content);
        if (!info) problem = 'The file is not a JPEG, PNG, WebP or GIF image.';
        else if (info.mimeType !== item.mimeType)
          problem = 'The file content does not match its type. Save it again as JPEG, PNG, WebP or GIF.';
        else if (info.width > maxDim || info.height > maxDim)
          problem = `The image must be at most ${maxDim} pixels wide and high.`;
        else {
          const scan = await this.scanner.scan(content);
          if (!scan.clean) {
            problem = 'The file failed the security scan.';
            this.logger.warn({ mediaId: id, signature: scan.signature }, 'Malware detected in CMS image');
          }
        }
      }
    } catch (err) {
      await this.media.updateOne({ _id: item._id }, { $set: { status: 'PENDING_UPLOAD' } });
      throw err;
    }
    if (problem || !info || !content) {
      await this.storage.delete(item.storageKey).catch(() => undefined);
      await this.media.updateOne(
        { _id: item._id },
        { $set: { status: 'REJECTED', rejectionReason: problem ?? 'The image could not be read.' } },
      );
      throw new DomainError('VALIDATION_FAILED', problem ?? 'The image could not be read.');
    }
    const publicKey = `public/${item._id.toHexString()}`;
    await this.storage.move(item.storageKey, publicKey);
    await this.media.updateOne(
      { _id: item._id },
      {
        $set: {
          status: 'READY',
          storageKey: publicKey,
          width: info.width,
          height: info.height,
          sha256: createHash('sha256').update(content).digest('hex'),
        },
      },
    );
    return toMediaView(await this.getDoc(id));
  }

  async list(q: {
    q?: string;
    tag?: string;
    page: number;
    pageSize: number;
  }): Promise<{ items: CmsMediaView[]; meta: PageMeta }> {
    const filter: Record<string, unknown> = { status: 'READY' };
    if (q.tag) filter.tags = q.tag;
    if (q.q)
      filter.$or = [
        { fileName: { $regex: escapeRegex(q.q), $options: 'i' } },
        { alt: { $regex: escapeRegex(q.q), $options: 'i' } },
      ];
    const [docs, total] = await Promise.all([
      this.media
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((q.page - 1) * q.pageSize)
        .limit(q.pageSize)
        .lean<CmsMediaDoc[]>()
        .exec(),
      this.media.countDocuments(filter).exec(),
    ]);
    return { items: docs.map(toMediaView), meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  async update(id: string, patch: { alt?: string; tags?: string[] }): Promise<CmsMediaView> {
    const item = await this.getDoc(id);
    await this.media.updateOne({ _id: item._id }, { $set: patch });
    return toMediaView(await this.getDoc(id));
  }

  /** Ids among `ids` that are not READY images (a page cannot be published with them). */
  async missing(ids: string[]): Promise<string[]> {
    const valid = ids.filter((i) => Types.ObjectId.isValid(i));
    const ready = await this.media
      .find({ _id: { $in: valid.map((i) => new Types.ObjectId(i)) }, status: 'READY' }, { _id: 1 })
      .lean<CmsMediaDoc[]>()
      .exec();
    const ok = new Set(ready.map((r) => r._id.toHexString()));
    return ids.filter((i) => !ok.has(i));
  }

  async readPublic(id: string): Promise<{ body: Buffer; mimeType: string }> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Image');
    const item = await this.media.findById(id).lean<CmsMediaDoc>().exec();
    if (!item || item.status !== 'READY') throw new NotFoundError('Image');
    return {
      body: await this.storage.getBuffer(item.storageKey, Math.max(item.fileSize, 1)),
      mimeType: item.mimeType,
    };
  }

  /** Daily: removes uploads never completed and rejected files older than a day. Used images stay. */
  async cleanup(now = new Date()): Promise<{ deleted: number }> {
    const cutoff = new Date(now.getTime() - DAY_MS);
    const stale = await this.media
      .find({ status: { $in: ['PENDING_UPLOAD', 'REJECTED'] }, createdAt: { $lt: cutoff } })
      .lean<CmsMediaDoc[]>()
      .exec();
    for (const m of stale) {
      await this.storage.delete(m.storageKey).catch(() => undefined);
      await this.media.deleteOne({ _id: m._id, status: m.status });
    }
    return { deleted: stale.length };
  }

  private async getDoc(id: string): Promise<CmsMediaDoc> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Image', id);
    const doc = await this.media.findById(id).lean<CmsMediaDoc>().exec();
    if (!doc) throw new NotFoundError('Image', id);
    return doc;
  }
}
