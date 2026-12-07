import { describe, expect, it } from "vitest";
import { downscalePhoto, fitWithin } from "./photo";

describe("fitWithin", () => {
  it("scales the long edge down to the limit, keeping the aspect ratio", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });
  it("never upscales", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});

describe("downscalePhoto", () => {
  it("returns null, without throwing, when the image cannot be decoded", async () => {
    expect(await downscalePhoto(new Blob(["not an image"], { type: "image/heic" }))).toBeNull();
  });
});
