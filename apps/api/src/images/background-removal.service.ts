import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as ort from 'onnxruntime-node';
import sharp from 'sharp';
import type { Env } from '../config/env';

// BiRefNet_lite works on a 1024x1024 image, normalized with the ImageNet
// mean/std it was trained with (from the model's preprocessor_config.json).
const SIZE = 1024;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
// Cutouts are stored at most this tall/wide; plenty for a phone screen.
const MAX_OUTPUT_SIDE = 1600;

/**
 * Removes the background from clothing photos, locally, with no third-party
 * API: BiRefNet_lite (MIT license) running on ONNX Runtime, on the CPU.
 * About 5 s per photo, which is why it runs in a background job.
 *
 * How a segmentation model "removes a background": it outputs one number per
 * pixel saying how likely that pixel belongs to the main object. Turned into
 * 0-255, that's an alpha (transparency) channel: object stays, rest vanishes.
 */
@Injectable()
export class BackgroundRemovalService {
  private readonly logger = new Logger(BackgroundRemovalService.name);
  private readonly modelPath: string;
  private session: Promise<ort.InferenceSession> | null = null;

  constructor(config: ConfigService<Env, true>) {
    this.modelPath = resolve(process.cwd(), config.get('BG_REMOVAL_MODEL_PATH', { infer: true }));
  }

  /** False until the model file has been downloaded (model:download). */
  isAvailable(): boolean {
    return existsSync(this.modelPath);
  }

  /** Returns a transparent PNG of the item, trimmed to its edges. */
  async removeBackground(photo: Buffer): Promise<Buffer> {
    // .rotate() with no argument applies the EXIF orientation: phone photos
    // are often stored sideways with a "rotate me" flag.
    const { data: rgb, info } = await sharp(photo)
      .rotate()
      .resize(MAX_OUTPUT_SIDE, MAX_OUTPUT_SIDE, { fit: 'inside', withoutEnlargement: true })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width, height } = info;

    const input = await this.toModelInput(rgb, width, height);
    const session = await this.getSession();
    const output = await session.run({ [session.inputNames[0]]: input });
    const logits = output[session.outputNames[0]].data as Float32Array;

    // Logits -> 0..255 alpha via the sigmoid function.
    const mask = Buffer.alloc(SIZE * SIZE);
    for (let i = 0; i < mask.length; i++) mask[i] = Math.round(255 / (1 + Math.exp(-logits[i])));

    // Scale the 1024x1024 mask back to the photo's size. extractChannel(0):
    // sharp would otherwise turn the single channel into RGB while resizing.
    const alpha = await sharp(mask, { raw: { width: SIZE, height: SIZE, channels: 1 } })
      .resize(width, height, { fit: 'fill' })
      .extractChannel(0)
      .raw()
      .toBuffer();

    const cutout = await sharp(rgb, { raw: { width, height, channels: 3 } })
      .joinChannel(alpha, { raw: { width, height, channels: 1 } })
      .png()
      .toBuffer();
    // Trim the transparent border so the item fills its tile in the grid.
    return sharp(cutout).trim({ threshold: 10 }).png().toBuffer();
  }

  /** Resized, normalized pixels in the layout the model expects: [1, 3, H, W]. */
  private async toModelInput(rgb: Buffer, width: number, height: number): Promise<ort.Tensor> {
    const resized = await sharp(rgb, { raw: { width, height, channels: 3 } })
      .resize(SIZE, SIZE, { fit: 'fill' })
      .raw()
      .toBuffer();
    const pixels = SIZE * SIZE;
    const tensor = new Float32Array(3 * pixels);
    // sharp gives RGBRGBRGB...; the model wants all R, then all G, then all B.
    for (let i = 0; i < pixels; i++) {
      for (let c = 0; c < 3; c++) {
        tensor[c * pixels + i] = (resized[i * 3 + c] / 255 - MEAN[c]) / STD[c];
      }
    }
    return new ort.Tensor('float32', tensor, [1, 3, SIZE, SIZE]);
  }

  /** Loads the model on first use (~4 s) and keeps it in memory after that. */
  private getSession(): Promise<ort.InferenceSession> {
    if (!this.session) {
      this.logger.log(`Loading background removal model from ${this.modelPath}`);
      this.session = ort.InferenceSession.create(this.modelPath, {
        executionProviders: ['cpu'],
        logSeverityLevel: 3, // errors only
      });
      // If loading fails, allow a later attempt instead of caching the failure.
      this.session.catch(() => (this.session = null));
    }
    return this.session;
  }
}
