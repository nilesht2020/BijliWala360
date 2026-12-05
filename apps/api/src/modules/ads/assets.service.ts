import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { createHash } from 'node:crypto';
import {
  adCreativeUrl,
  type AdAssetUploadIntentInput,
  type AdAssetUploadIntentView,
  type AdAssetView,
} from '@bijliwala/contracts';
import type { AuthUser } from '../../core/auth/auth.types';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { VIRUS_SCANNER, type VirusScanner } from '../../core/scanning/clamav.client';
import { StorageService } from '../../core/storage/storage.service';
import { probeImage } from './domain/image-probe';
import { AD_ASSET_MODEL, AD_MODEL, type AdAssetDoc, type AdDoc } from './schemas';

/** Smallest creative accepted on either side; anything smaller is a tracking pixel, not an ad. */
const MIN_DIMENSION = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

export function toAssetView(a: AdAssetDoc): AdAssetView {
  return {
    id: a._id.toHexString(),
    status: a.status,
    url: a.status === 'READY' ? adCreativeUrl(a._id.toHexString()) : null,
    mimeType: a.mimeType,
    fileSize: a.fileSize,
    width: a.width,
    height: a.height,
    ...(a.rejectionReason ? { rejectionReason: a.rejectionReason } : {}),
  };
}

/**
 * Creative images (docs/ad-management/architecture-analysis.md §9 `ad_assets`).
 * Upload: presigned PUT to `quarantine/<id>` -> complete(): size check, real type from the bytes,
 * dimensions from the header, virus scan -> moved to `public/<id>` and served same-origin by
 * GET /public/ads/creatives/:id. Image bytes never enter MongoDB.
 */
@Injectable()
export class AdAssetsService {
  private readonly logger = new Logger(AdAssetsService.name);

  constructor(
    @InjectModel(AD_ASSET_MODEL) private readonly assets: Model<AdAssetDoc>,
    @InjectModel(AD_MODEL) private readonly ads: Model<AdDoc>,
    private readonly storage: StorageService,
    private readonly config: BusinessConfigService,
    @Inject(VIRUS_SCANNER) private readonly scanner: VirusScanner,
  ) {}

  async uploadIntent(input: AdAssetUploadIntentInput, user: AuthUser): Promise<AdAssetUploadIntentView> {
    const maxBytes = await this.config.get('ads.maxCreativeBytes');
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
    const doc = await this.assets.create({
      _id,
      storageKey,
      status: 'PENDING_UPLOAD',
      fileName: input.fileName.replace(/[\\/:*?"<>|]+/g, '_'),
      mimeType: input.mimeType,
      fileSize: input.sizeBytes,
      uploadedBy: new Types.ObjectId(user.id),
    });
    return {
      asset: toAssetView(doc.toObject<AdAssetDoc>()),
      uploadUrl: presigned.url,
      method: 'PUT',
      headers: presigned.headers,
      expiresAt: presigned.expiresAt.toISOString(),
    };
  }

  /** Checks the uploaded bytes and publishes the image, or rejects it with a reason. */
  async complete(id: string): Promise<AdAssetView> {
    const asset = await this.getDoc(id);
    const claimed = await this.assets
      .findOneAndUpdate({ _id: asset._id, status: 'PENDING_UPLOAD' }, { $set: { status: 'CHECKING' } })
      .lean<AdAssetDoc>()
      .exec();
    if (!claimed) {
      if (asset.status === 'CHECKING')
        throw new DomainError('STATE_CONFLICT', 'This upload is already being checked.');
      return toAssetView(asset); // already READY or REJECTED: idempotent
    }

    const head = await this.storage.head(asset.storageKey);
    if (!head) {
      await this.assets.updateOne({ _id: asset._id }, { $set: { status: 'PENDING_UPLOAD' } });
      throw new DomainError('UPLOAD_NOT_FOUND', 'The image has not finished uploading. Try again.');
    }

    let problem: string | null = null;
    let info: ReturnType<typeof probeImage> = null;
    let content: Buffer | null = null;
    try {
      const [maxBytes, maxDim] = await Promise.all([
        this.config.get('ads.maxCreativeBytes'),
        this.config.get('ads.maxCreativeDimension'),
      ]);
      if (head.sizeBytes !== asset.fileSize || head.sizeBytes > maxBytes) {
        problem = 'The uploaded file size does not match.';
      } else {
        content = await this.storage.getBuffer(asset.storageKey, maxBytes);
        info = probeImage(content);
        if (!info) problem = 'The file is not a JPEG, PNG, WebP or GIF image.';
        else if (info.mimeType !== asset.mimeType)
          problem = 'The file content does not match its type. Save it again as JPEG, PNG, WebP or GIF.';
        else if (info.width < MIN_DIMENSION || info.height < MIN_DIMENSION)
          problem = `The image must be at least ${MIN_DIMENSION} × ${MIN_DIMENSION} pixels.`;
        else if (info.width > maxDim || info.height > maxDim)
          problem = `The image must be at most ${maxDim} pixels wide and high.`;
        else {
          const scan = await this.scanner.scan(content);
          if (!scan.clean) {
            problem = 'The file failed the security scan.';
            this.logger.warn({ assetId: id, signature: scan.signature }, 'Malware detected in ad creative');
          }
        }
      }
    } catch (err) {
      await this.assets.updateOne({ _id: asset._id }, { $set: { status: 'PENDING_UPLOAD' } });
      throw err;
    }

    if (problem || !info || !content) {
      await this.storage.delete(asset.storageKey).catch(() => undefined);
      await this.assets.updateOne(
        { _id: asset._id },
        { $set: { status: 'REJECTED', rejectionReason: problem ?? 'The image could not be read.' } },
      );
      throw new DomainError('AD_INVALID_CREATIVE', problem ?? 'The image could not be read.');
    }

    const publicKey = `public/${asset._id.toHexString()}`;
    await this.storage.move(asset.storageKey, publicKey);
    await this.assets.updateOne(
      { _id: asset._id },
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
    return toAssetView(await this.getDoc(id));
  }

  async get(id: string): Promise<AdAssetView> {
    return toAssetView(await this.getDoc(id));
  }

  /** A READY asset, for attaching to an ad. */
  async requireReady(id: string): Promise<AdAssetDoc> {
    const asset = await this.assets.findById(id).lean<AdAssetDoc>().exec();
    if (!asset || asset.status !== 'READY')
      throw new DomainError('AD_INVALID_CREATIVE', 'Upload the image again; this one is not ready.', [
        { field: 'creative.assetId' },
      ]);
    return asset;
  }

  /** Bytes of a published creative for the public image route. Unknown or unpublished → 404. */
  async readPublic(id: string): Promise<{ body: Buffer; mimeType: string }> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Image');
    const asset = await this.assets.findById(id).lean<AdAssetDoc>().exec();
    if (!asset || asset.status !== 'READY') throw new NotFoundError('Image');
    const maxBytes = Math.max(asset.fileSize, 1);
    return { body: await this.storage.getBuffer(asset.storageKey, maxBytes), mimeType: asset.mimeType };
  }

  /**
   * Daily cleanup: deletes uploads that were never completed, rejected files, and READY images no
   * live (non-deleted) ad has referenced for a day. Images of soft-deleted ads become orphans too.
   */
  async cleanup(now = new Date()): Promise<{ deleted: number }> {
    const cutoff = new Date(now.getTime() - DAY_MS);
    let deleted = 0;

    const stale = await this.assets
      .find({ status: { $in: ['PENDING_UPLOAD', 'REJECTED'] }, createdAt: { $lt: cutoff } })
      .lean<AdAssetDoc[]>()
      .exec();
    for (const a of stale) {
      await this.storage.delete(a.storageKey).catch(() => undefined);
      await this.assets.deleteOne({ _id: a._id, status: a.status });
      deleted += 1;
    }

    const ready = await this.assets
      .find({ status: 'READY', createdAt: { $lt: cutoff } }, { _id: 1, orphanedAt: 1, storageKey: 1 })
      .lean<AdAssetDoc[]>()
      .exec();
    for (const a of ready) {
      const used =
        (await this.ads.exists({ 'creative.assetId': a._id, deletedAt: null })) ||
        (await this.usedByMarketplace(a._id));
      if (used) {
        if (a.orphanedAt) await this.assets.updateOne({ _id: a._id }, { $set: { orphanedAt: null } });
        continue;
      }
      if (!a.orphanedAt) {
        await this.assets.updateOne({ _id: a._id }, { $set: { orphanedAt: now } });
      } else if (a.orphanedAt.getTime() < cutoff.getTime()) {
        await this.storage.delete(a.storageKey).catch(() => undefined);
        await this.assets.updateOne({ _id: a._id }, { $set: { status: 'ORPHANED' } });
        deleted += 1;
      }
    }
    if (deleted > 0) this.logger.log(`Ad creative cleanup removed ${deleted} file(s)`);
    return { deleted };
  }

  /** Advertiser campaign creatives and advertiser logos (marketplace collections, Phase 8b). */
  private async usedByMarketplace(id: Types.ObjectId): Promise<boolean> {
    const db = this.assets.db;
    const [campaign, logo] = await Promise.all([
      db
        .collection('advertiser_campaigns')
        .findOne(
          { $or: [{ 'creative.desktopAssetId': id }, { 'creative.mobileAssetId': id }], deletedAt: null },
          { projection: { _id: 1 } },
        ),
      db.collection('advertisers').findOne({ logoAssetId: id }, { projection: { _id: 1 } }),
    ]);
    return !!campaign || !!logo;
  }

  private async getDoc(id: string): Promise<AdAssetDoc> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Image', id);
    const doc = await this.assets.findById(id).lean<AdAssetDoc>().exec();
    if (!doc) throw new NotFoundError('Image', id);
    return doc;
  }
}
