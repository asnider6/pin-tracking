/* eslint-disable functional/immutable-data, max-params -- the canvas API is configured by assigning properties and has long signatures; this file is its one edge. */
import type { Op, Scene } from "../domain/shareScene";
import { cardScene, tradeScene } from "../domain/shareScene";
import type { Pin } from "../domain/pin";
import type { SetProgress } from "../domain/sets";
import { tradeChunks, tradePins } from "../domain/shareText";

type Image = { readonly width: number; readonly height: number; readonly close?: () => void };

type Ctx = {
  fillStyle: string;
  font: string;
  textAlign: "left" | "center";
  fillRect: (x: number, y: number, w: number, h: number) => void;
  fillText: (text: string, x: number, y: number) => void;
  drawImage: (image: never, sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number) => void;
  save: () => void;
  restore: () => void;
  beginPath: () => void;
  arc: (x: number, y: number, r: number, from: number, to: number) => void;
  clip: () => void;
};

/** What drawing needs from the browser, passed in so tests can use a stand-in. */
export type RenderDeps = {
  readonly createCanvas: (
    width: number,
    height: number,
  ) => {
    readonly getContext: (type: "2d") => Ctx | null;
    readonly convertToBlob: (options: { type: string }) => Promise<Blob>;
  };
  /** A decoded picture, or null when the browser can't read it. */
  readonly loadImage: (blob: Blob) => Promise<Image | null>;
};

export const browserDeps: RenderDeps = {
  createCanvas: (width, height) => new OffscreenCanvas(width, height) as unknown as ReturnType<RenderDeps["createCanvas"]>,
  loadImage: (blob) =>
    createImageBitmap(blob, { imageOrientation: "from-image", resizeWidth: 400 }).then(
      (bitmap) => bitmap,
      () => null,
    ),
};

const DISPLAY_FONT = "'Fraunces Variable', Georgia, serif";

const drawOp = (ctx: Ctx, op: Op, images: ReadonlyMap<string, Image>): void => {
  if (op.kind === "rect") {
    ctx.fillStyle = op.fill;
    ctx.fillRect(op.x, op.y, op.w, op.h);
    return;
  }
  if (op.kind === "text") {
    ctx.fillStyle = op.color;
    ctx.font = `${op.weight} ${op.size}px ${DISPLAY_FONT}`;
    ctx.textAlign = op.align;
    ctx.fillText(op.text, op.x, op.y);
    return;
  }
  const image = images.get(op.pinId);
  if (image === undefined) return;
  const side = Math.min(image.width, image.height);
  ctx.save();
  ctx.beginPath();
  ctx.arc(op.x + op.size / 2, op.y + op.size / 2, op.size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(image as never, (image.width - side) / 2, (image.height - side) / 2, side, side, op.x, op.y, op.size, op.size);
  ctx.restore();
};

/** Draws a scene to a PNG. Photos come from `photos` by pin id; one that can't be decoded is left out. */
export const renderScene = async (scene: Scene, photos: ReadonlyMap<string, Blob>, deps: RenderDeps = browserDeps): Promise<Blob> => {
  const canvas = deps.createCanvas(scene.width, scene.height);
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("Couldn't draw the picture on this device.");
  const loaded = await Promise.all(
    scene.ops.flatMap((op) => {
      const photo = op.kind === "photo" ? photos.get(op.pinId) : undefined;
      return op.kind === "photo" && photo !== undefined ? [deps.loadImage(photo).then((image) => [op.pinId, image] as const)] : [];
    }),
  );
  const images = new Map(loaded.flatMap(([id, image]) => (image === null ? [] : [[id, image] as const])));
  scene.ops.forEach((op) => drawOp(ctx, op, images));
  images.forEach((image) => image.close?.());
  return canvas.convertToBlob({ type: "image/png" });
};

const photosOf = (pins: readonly Pin[]): ReadonlyMap<string, Blob> =>
  new Map(pins.flatMap((pin) => (pin.photo === null ? [] : [[pin.id, pin.photo] as const])));

/** One pin as a shareable card. */
export const drawPinCard = (pin: Pin, progress: SetProgress | null, deps: RenderDeps = browserDeps): Promise<Blob> =>
  renderScene(cardScene(pin, progress), photosOf([pin]), deps);

/** The for-trade list as pictures, twelve pins to a picture. Empty when nothing is for trade. */
export const drawTradeCards = (pins: readonly Pin[], deps: RenderDeps = browserDeps): Promise<readonly Blob[]> => {
  const pages = tradeChunks(tradePins(pins));
  // One page at a time: every page's photos are decoded together, and a phone can't hold many pages' worth at once.
  return pages.reduce<Promise<readonly Blob[]>>(
    async (done, page, index) => [...(await done), await renderScene(tradeScene(page, index + 1, pages.length), photosOf(page), deps)],
    Promise.resolve([]),
  );
};
