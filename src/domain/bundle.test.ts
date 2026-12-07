import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildBundle, parseBundle } from "./bundle";
import { EPOCH_ISO, newPin } from "./pin";

const bytesOf = async (blob: Blob | null) => (blob === null ? null : Array.from(new Uint8Array(await blob.arrayBuffer())));
const photo = new Blob([new Uint8Array([1, 2, 3, 250])], { type: "image/jpeg" });
const withPhoto = newPin({ name: "Stitch", photo, pricePaid: { cents: 1250, currency: "USD" }, characters: ["Stitch"] });
const without = newPin({ name: "Plain" });

describe("buildBundle", () => {
  it("contains pins.csv and one photo per pin that has one", async () => {
    const files = unzipSync(await buildBundle([withPhoto, without]));
    expect(Object.keys(files).toSorted()).toEqual(["photos/" + withPhoto.id + ".jpg", "pins.csv"]);
    expect(Array.from(files["photos/" + withPhoto.id + ".jpg"] ?? [])).toEqual([1, 2, 3, 250]);
  });
});

describe("parseBundle", () => {
  it("restores pins and photo bytes from a bundle", async () => {
    const { pins, errors } = await parseBundle(await buildBundle([withPhoto, without]));
    expect(errors).toEqual([]);
    const restored = pins.find((p) => p.id === withPhoto.id);
    expect({ ...restored, photo: null }).toEqual({ ...withPhoto, photo: null });
    expect(restored?.photo?.type).toBe("image/jpeg");
    expect(await bytesOf(restored?.photo ?? null)).toEqual([1, 2, 3, 250]);
    expect(pins.find((p) => p.id === without.id)?.photo).toBeNull();
  });

  it("imports a row without its photo and reports it when the file is missing from the zip", async () => {
    const csv = "id,name,photo\nx1,Missing Mickey,gone.jpg\n";
    const zip = zipSync({ "pins.csv": strToU8(csv) });
    const { pins, errors } = await parseBundle(zip);
    expect(pins).toHaveLength(1);
    expect(pins[0]?.photo).toBeNull();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Missing Mickey");
  });

  it("accepts a bare CSV with no photos", async () => {
    const { pins, errors } = await parseBundle(strToU8("name,price_paid\nStitch,12\n"));
    expect(errors).toEqual([]);
    expect(pins).toHaveLength(1);
    expect(pins[0]?.photo).toBeNull();
    expect(pins[0]?.pricePaid).toEqual({ cents: 1200, currency: "CAD" });
  });

  it("dates a new pin now but never lets a row with no updated_at count as newer than the device", async () => {
    const { pins } = await parseBundle(strToU8("name\nA\n"));
    expect(pins[0]?.dateAdded).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(pins[0]?.updatedAt).toBe(EPOCH_ISO);
  });

  it("reports a zip with no pins.csv instead of throwing", async () => {
    const zip = zipSync({ "other.txt": strToU8("hi") });
    const { pins, errors } = await parseBundle(zip);
    expect(pins).toEqual([]);
    expect(errors[0]).toContain("pins.csv");
  });

  it("reports a corrupt zip instead of throwing", async () => {
    const { pins, errors } = await parseBundle(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 9, 9, 9]));
    expect(pins).toEqual([]);
    expect(errors).toHaveLength(1);
  });
});
