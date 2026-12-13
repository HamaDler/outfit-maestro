import sharp from 'sharp';

/**
 * A compact JPEG to send to an AI model: transparency flattened onto white
 * (models handle a plain background better than "nothing"), at most 768 px.
 * Smaller images cost fewer input tokens and upload faster.
 */
export function toModelJpeg(image: Buffer, maxSide = 768): Promise<Buffer> {
  return sharp(image)
    .rotate()
    .resize(maxSide, maxSide, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer();
}
