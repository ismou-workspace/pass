import { browser } from 'wxt/browser';

/** What the toolbar's icon says at its bottom right: nothing, the site's logins, or locked. */
export type IconMark = { kind: 'none' } | { kind: 'count'; count: number } | { kind: 'locked' };

/** The neutral ink of the mark, its ring the tile's white: it reads on light and dark toolbars. */
const INK = '#18181b';
const RING = '#ffffff';
const SIZES = [16, 32] as const;
type Size = (typeof SIZES)[number];

/** A count as the mark shows it: one character, two past nine. */
export function countLabel(count: number): string {
  return count > 9 ? '9+' : String(count);
}

const bitmaps = new Map<Size, Promise<ImageBitmap>>();

function iconBitmap(size: Size): Promise<ImageBitmap> {
  let bitmap = bitmaps.get(size);
  if (!bitmap) {
    bitmap = fetch(browser.runtime.getURL(`/icon/${size}.png` as const))
      .then((response) => response.blob())
      .then((blob) => createImageBitmap(blob));
    bitmaps.set(size, bitmap);
  }
  return bitmap;
}

/** A padlock in white, centred on (x, y), `size` tall. */
function drawLock(context: OffscreenCanvasRenderingContext2D, x: number, y: number, size: number) {
  const width = size * 0.8;
  const bodyHeight = size * 0.55;
  const bodyTop = y + size / 2 - bodyHeight;
  context.fillStyle = RING;
  context.beginPath();
  context.roundRect(x - width / 2, bodyTop, width, bodyHeight, size * 0.12);
  context.fill();
  context.strokeStyle = RING;
  context.lineWidth = size * 0.16;
  const radius = width / 2 - size * 0.16;
  context.beginPath();
  context.arc(x, bodyTop, radius, Math.PI, 0);
  context.stroke();
}

async function drawIcon(size: Size, mark: IconMark): Promise<ImageData> {
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas.');
  context.drawImage(await iconBitmap(size), 0, 0, size, size);
  if (mark.kind === 'none') return context.getImageData(0, 0, size, size);

  // The mark: a disc (a pill for two characters) flush with the bottom right corner, ringed.
  const ring = size / 16;
  const height = size * 0.6;
  const label = mark.kind === 'count' ? countLabel(mark.count) : '';
  const width = label.length > 1 ? size * 0.85 : height;
  const left = size - width;
  const top = size - height;
  context.fillStyle = RING;
  context.beginPath();
  context.roundRect(
    left - ring,
    top - ring,
    width + ring * 2,
    height + ring * 2,
    height / 2 + ring,
  );
  context.fill();
  context.fillStyle = INK;
  context.beginPath();
  context.roundRect(left, top, width, height, height / 2);
  context.fill();

  const centreX = left + width / 2;
  const centreY = top + height / 2;
  if (mark.kind === 'locked') {
    drawLock(context, centreX, centreY, height * 0.6);
  } else {
    context.fillStyle = RING;
    context.font = `700 ${Math.round(height * 0.78)}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, centreX, centreY + size / 32);
  }
  return context.getImageData(0, 0, size, size);
}

/** Draws the toolbar's icon with its mark: for one tab, or every tab without one of its own. */
export async function showIconMark(mark: IconMark, tabId?: number): Promise<void> {
  const [small, large] = await Promise.all(SIZES.map((size) => drawIcon(size, mark)));
  const imageData: Record<number, ImageData> = {};
  if (small && large) {
    imageData[16] = small;
    imageData[32] = large;
  }
  await browser.action.setIcon({ ...(tabId === undefined ? {} : { tabId }), imageData });
}
