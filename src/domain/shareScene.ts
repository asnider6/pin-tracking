import type { Pin } from "./pin";
import type { SetProgress } from "./sets";
import { cardLines } from "./shareText";

/** One thing to draw. A picture is a list of these, so what it says can be checked without a canvas. */
export type Op =
  | { readonly kind: "rect"; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly fill: string }
  | {
      readonly kind: "text";
      readonly text: string;
      readonly x: number;
      readonly y: number;
      readonly size: number;
      readonly weight: number;
      readonly color: string;
      readonly align: "left" | "center";
    }
  | { readonly kind: "photo"; readonly pinId: string; readonly x: number; readonly y: number; readonly size: number };

export type Scene = { readonly width: number; readonly height: number; readonly ops: readonly Op[] };

const NIGHT = "#14173a";
const NIGHT_2 = "#2a2f78";
const GOLD = "#e8c15a";
const IVORY = "#f3eee0";
const MUTED = "#b8bce8";

/** Greedy word wrap by character count. Overlong words are split, and extra lines are cut with an ellipsis. */
export const wrapText = (text: string, maxChars: number, maxLines = Number.POSITIVE_INFINITY): readonly string[] => {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((word) => word !== "")
    .flatMap((word) => Array.from({ length: Math.ceil(word.length / maxChars) }, (_, i) => word.slice(i * maxChars, (i + 1) * maxChars)));
  const lines = words.reduce<readonly string[]>((acc, word) => {
    const last = acc[acc.length - 1];
    return last !== undefined && `${last} ${word}`.length <= maxChars ? [...acc.slice(0, -1), `${last} ${word}`] : [...acc, word];
  }, []);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const last = kept[maxLines - 1] ?? "";
  return [...kept.slice(0, -1), `${last.slice(0, Math.max(0, maxChars - 1))}…`];
};

type TextOp = Extract<Op, { kind: "text" }>;

const text = (op: Omit<TextOp, "kind" | "align"> & { readonly align?: TextOp["align"] }): Op => ({ kind: "text", align: "center", ...op });

const background = (width: number, height: number): readonly Op[] => [{ kind: "rect", x: 0, y: 0, w: width, h: height, fill: NIGHT }];

const WIDTH = 1080;

/** One pin as a 1080 by 1350 card: photo, name, and the few facts from `cardLines`. Nothing private is read. */
export const cardScene = (pin: Pin, progress: SetProgress | null): Scene => {
  const lines = cardLines(pin, progress);
  const photoSize = 600;
  const title = wrapText(lines.title, 22, 3);
  const titleOps = title.map((line, i) => text({ text: line, x: WIDTH / 2, y: 790 + i * 78, size: 68, weight: 700, color: IVORY }));
  const subtitleTop = 790 + title.length * 78 + 20;
  return {
    width: WIDTH,
    height: 1350,
    ops: [
      ...background(WIDTH, 1350),
      { kind: "rect", x: 220, y: 70, w: 640, h: 640, fill: GOLD },
      { kind: "rect", x: 230, y: 80, w: 620, h: 620, fill: NIGHT },
      ...(pin.photo === null ? [] : [{ kind: "photo", pinId: pin.id, x: 240, y: 90, size: photoSize } as const]),
      ...titleOps,
      ...lines.subtitle.map((line, i) => text({ text: line, x: WIDTH / 2, y: subtitleTop + i * 46, size: 36, weight: 500, color: MUTED })),
      text({ text: lines.status, x: WIDTH / 2, y: 1310, size: 44, weight: 700, color: GOLD }),
    ],
  };
};

const COLUMNS = 3;
const CELL = 300;

/** One page of the trade list: up to twelve pins, three across, each with its photo and name. */
export const tradeScene = (pins: readonly Pin[], page: number, pages: number): Scene => {
  const cells = pins.flatMap((pin, index) => {
    const x = 60 + (index % COLUMNS) * 340;
    const y = 250 + Math.floor(index / COLUMNS) * 275;
    const name = wrapText(pin.name, 18, 2);
    return [
      { kind: "rect", x, y, w: CELL, h: 190, fill: NIGHT_2 } as const,
      ...(pin.photo === null ? [] : [{ kind: "photo", pinId: pin.id, x: x + 55, y: y + 5, size: 180 } as const]),
      ...name.map((line, i) => text({ text: line, x: x + CELL / 2, y: y + 222 + i * 30, size: 26, weight: 600, color: IVORY })),
    ];
  });
  return {
    width: WIDTH,
    height: 1350,
    ops: [
      ...background(WIDTH, 1350),
      text({ text: "For trade", x: WIDTH / 2, y: 150, size: 84, weight: 700, color: GOLD }),
      ...(pages > 1 ? [text({ text: `Page ${page} of ${pages}`, x: WIDTH / 2, y: 205, size: 36, weight: 500, color: MUTED })] : []),
      ...cells,
    ],
  };
};
