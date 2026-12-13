// Downloads the background-removal model (BiRefNet_lite, MIT license) into
// apps/api/models/. The file is ~115-225 MB, so it isn't committed to git.
//
// Pinned to one exact repository revision and checked against its published
// SHA-256: if the file on the server ever changed (or the download got
// corrupted), this refuses to save it rather than load unknown weights.
//
// Usage: pnpm --filter @wardrobe/api model:download [fp32|fp16]
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const REPO = 'onnx-community/BiRefNet_lite-ONNX';
const REVISION = 'de15b22ba131738a16dff04aab8bdf8dc32e3ac1';
const VARIANTS = {
  fp32: { file: 'onnx/model.onnx', sha256: '5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333' },
  fp16: { file: 'onnx/model_fp16.onnx', sha256: 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402' },
};

const variant = process.argv[2] ?? 'fp32';
const spec = VARIANTS[variant];
if (!spec) {
  console.error(`Unknown variant "${variant}". Use one of: ${Object.keys(VARIANTS).join(', ')}`);
  process.exit(1);
}

const modelsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'models');
const target = join(modelsDir, `birefnet_lite_${variant}.onnx`);
mkdirSync(modelsDir, { recursive: true });

const sha256Of = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

if (existsSync(target) && sha256Of(target) === spec.sha256) {
  console.log(`Already downloaded and verified: ${target}`);
  process.exit(0);
}

const url = `https://huggingface.co/${REPO}/resolve/${REVISION}/${spec.file}`;
console.log(`Downloading ${url}`);
const res = await fetch(url);
if (!res.ok || !res.body) {
  console.error(`Download failed: HTTP ${res.status}`);
  process.exit(1);
}

// Download to a temp name first, so a half-finished file never looks valid.
const partial = `${target}.partial`;
await pipeline(Readable.fromWeb(res.body), createWriteStream(partial));

const actual = sha256Of(partial);
if (actual !== spec.sha256) {
  rmSync(partial);
  console.error(`Checksum mismatch, file deleted.\n expected ${spec.sha256}\n got      ${actual}`);
  process.exit(1);
}
renameSync(partial, target);
console.log(`Saved and verified: ${target}`);
