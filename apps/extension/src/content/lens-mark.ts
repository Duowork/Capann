/**
 * lens-mark.ts
 *
 * How a zoom lens looks (shadow, picture, rim), shared by the lens that
 * follows the cursor (zoom-lens.ts) and the ones placed on the page as marks.
 *
 * A placed lens keeps its picture as a data URL, so it survives a reload and
 * stays as it was when it was placed. Data URLs decode asynchronously: the
 * first draw after a reload shows the dark glass, `onLensDecoded` says when to
 * draw again, and exports wait for `lensesReady`.
 */

import type { AnnotationObject, LensAnnotation, Point } from "../shared/types";

/** Radii a placed lens can be resized between. */
export const LENS_RADIUS = { min: 40, max: 320 } as const;

/** Shown until a picture arrives, and wherever it doesn't reach. */
const LENS_GLASS = "#1C1C20";

const pictures = new Map<string, CanvasImageSource>();
const decoding = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

/** Called whenever a placed lens's picture becomes drawable. */
export function onLensDecoded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Keeps a picture that is already drawable, so a new lens never blinks. */
export function keepLensPicture(src: string, picture: CanvasImageSource): void {
  pictures.set(src, picture);
}

function decode(src: string): Promise<void> {
  const running = decoding.get(src);
  if (running) return running;
  const image = new Image();
  image.src = src;
  const done = image.decode().then(
    () => {
      pictures.set(src, image);
      for (const listener of listeners) listener();
    },
    // Unreadable: the lens keeps its glass. The entry stays, so it isn't
    // tried again on every redraw.
    () => undefined,
  );
  decoding.set(src, done);
  return done;
}

/** Resolves once every placed lens in `objects` can be drawn. */
export async function lensesReady(objects: AnnotationObject[]): Promise<void> {
  await Promise.all(
    objects.map((object) =>
      object.type === "lens" && !pictures.has(object.image)
        ? decode(object.image)
        : undefined,
    ),
  );
}

/** Shadow and glass, then `content` clipped to the circle, then the rim. */
export function drawLensFrame(
  ctx: CanvasRenderingContext2D,
  center: Point,
  radius: number,
  content: () => void,
): void {
  const { x, y } = center;
  const dpr = window.devicePixelRatio || 1;
  const circle = (r: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
  };

  ctx.save();
  ctx.save();
  circle(radius);
  // Canvas shadows ignore the transform, so they are scaled by hand.
  ctx.shadowColor = "rgba(0,0,0,0.38)";
  ctx.shadowBlur = 22 * dpr;
  ctx.shadowOffsetY = 6 * dpr;
  ctx.fillStyle = LENS_GLASS;
  ctx.fill();
  ctx.restore();

  ctx.save();
  circle(radius);
  ctx.clip();
  content();
  ctx.restore();

  // Rim: white with a dark hairline inside, so it reads on any page.
  circle(radius);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.stroke();
  circle(radius - 1.75);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(10,10,12,0.28)";
  ctx.stroke();
  ctx.restore();
}

export function drawLensMark(ctx: CanvasRenderingContext2D, ann: LensAnnotation): void {
  const { position, radius } = ann;
  const picture = pictures.get(ann.image);
  if (!picture) void decode(ann.image);
  drawLensFrame(ctx, position, radius, () => {
    if (!picture) return;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      picture,
      position.x - radius,
      position.y - radius,
      radius * 2,
      radius * 2,
    );
  });
}
