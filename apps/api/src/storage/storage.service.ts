import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

/**
 * Wraps S3-compatible object storage. Photos never pass through the API:
 * - Upload: the API signs a short-lived PUT URL; the app sends the bytes
 *   straight to storage. The API only signs, so a 5 MB photo costs it nothing.
 * - Download: the API signs a short-lived GET URL per photo. The bucket stays
 *   private; a leaked URL stops working after it expires.
 * A signed URL is the request already authorized: the signature (made with the
 * secret key, which never leaves the server) covers the method, bucket, key,
 * expiry and (for uploads) Content-Type, so changing any of them makes storage
 * reject it. It can't cover the file size, which ItemsService checks afterwards.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly bucket: string;
  /** For the API's own calls (bucket setup, checking uploads). */
  private readonly client: S3Client;
  /** Only signs URLs, for the address the phone can reach. Makes no network calls. */
  private readonly publicClient: S3Client;

  constructor(config: ConfigService<Env, true>) {
    this.bucket = config.get('S3_BUCKET', { infer: true });
    const base: S3ClientConfig = {
      region: config.get('S3_REGION', { infer: true }),
      credentials: {
        accessKeyId: config.get('S3_ACCESS_KEY', { infer: true }),
        secretAccessKey: config.get('S3_SECRET_KEY', { infer: true }),
      },
      // http://host/bucket/key instead of http://bucket.host/key: self-hosted
      // storage on an IP address can't do per-bucket subdomains.
      forcePathStyle: true,
      // Recent AWS SDKs add checksum parameters to every request by default,
      // which would make presigned PUTs from the phone require a checksum
      // header. Only send checksums where S3 requires them.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    };
    this.client = new S3Client({ ...base, endpoint: config.get('S3_ENDPOINT', { infer: true }) });
    this.publicClient = new S3Client({ ...base, endpoint: config.get('S3_PUBLIC_ENDPOINT', { infer: true }) });
  }

  /** Creates the bucket on first run. Logs instead of crashing if storage is down, like the DB. */
  async onModuleInit(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      if (!(error instanceof NotFound)) {
        this.logger.warn(`Storage not reachable, uploads will fail until it is: ${String(error)}`);
        return;
      }
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      this.logger.log(`Created bucket "${this.bucket}"`);
    }
  }

  createUploadUrl(key: string, contentType: string, expiresInSeconds = 300): Promise<string> {
    return getSignedUrl(
      this.publicClient,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
      {
        expiresIn: expiresInSeconds,
        // By default only the host is signed. Signing content-type too means the
        // upload must send exactly this Content-Type, or storage rejects it.
        signableHeaders: new Set(['content-type']),
      },
    );
  }

  createDownloadUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    return getSignedUrl(this.publicClient, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: expiresInSeconds,
    });
  }

  /** Size and type of a stored object, or null if nothing was uploaded under that key. */
  async stat(key: string): Promise<{ size: number; contentType: string | undefined } | null> {
    try {
      const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: head.ContentLength ?? 0, contentType: head.ContentType };
    } catch (error) {
      if (error instanceof NotFound) return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  /** Reads a whole object into memory. Fine for photos (a few MB). */
  async getObject(key: string): Promise<Buffer> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!res.Body) throw new Error(`Empty object: ${key}`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  /** Reads only the first bytes of an object (an HTTP Range request), e.g. to check its file type. */
  async readHead(key: string, bytes = 16): Promise<Buffer> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
    return res.Body ? Buffer.from(await res.Body.transformToByteArray()) : Buffer.alloc(0);
  }

  /** Writes an object the API produced itself (cutouts, try-on results). */
  async putObject(key: string, body: Buffer | Uint8Array, contentType: string): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
  }
}
