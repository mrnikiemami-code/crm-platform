import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { generateCoverImage } from '@/cli/utilities/build/cover/generate-cover-image';

const createLogoBuffer = () =>
  sharp({
    create: {
      width: 200,
      height: 200,
      channels: 4,
      background: { r: 108, g: 92, b: 224, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

describe('generateCoverImage', () => {
  it('produces a 1388x858 png from a logo buffer', async () => {
    const logoBuffer = await createLogoBuffer();

    const cover = await generateCoverImage({ logoBuffer });

    const metadata = await sharp(cover).metadata();
    expect(metadata.format).toBe('png');
    expect(metadata.width).toBe(1388);
    expect(metadata.height).toBe(858);
  });

  it('renders the approved CRM mark and preserves the app-provided logo', async () => {
    const cover = await generateCoverImage({ logoBuffer: await createLogoBuffer() });
    const { data, info } = await sharp(cover).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)];
    const crmPixel = (x: number, y: number) => pixel(Math.round(798 + x * 3.9), Math.round(351 + y * 3.9));
    const expectColor = (actual: number[], expected: number[]) => {
      actual.forEach((channel, index) => expect(Math.abs(channel - expected[index])).toBeLessThanOrEqual(3));
    };
    expectColor(crmPixel(18, 12), [255, 255, 255]);
    expectColor(crmPixel(18, 20), [15, 118, 110]);
    expectColor(crmPixel(25, 28), [255, 255, 255]);
    expectColor(crmPixel(27, 20), [15, 118, 110]);
    expectColor(pixel(500, 420), [108, 92, 224]);
  });

  it('renders deterministically for the same logo', async () => {
    const logoBuffer = await createLogoBuffer();

    const first = await generateCoverImage({ logoBuffer });
    const second = await generateCoverImage({ logoBuffer });

    expect(first.equals(second)).toBe(true);
  });
});
