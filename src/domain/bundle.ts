import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { fromCSV, toCSV, type CsvRow } from "./csv";
import { EPOCH_ISO, type Pin } from "./pin";

const photoName = (pin: Pin): string => (pin.photo === null ? "" : `${pin.id}.jpg`);

/** One zip: pins.csv plus photos/<id>.jpg for each pin that has a photo. */
export const buildBundle = async (pins: readonly Pin[]): Promise<Uint8Array> => {
  const photoEntries = await Promise.all(
    pins.flatMap((pin) =>
      pin.photo === null
        ? []
        : [pin.photo.arrayBuffer().then((buffer) => [`photos/${pin.id}.jpg`, [new Uint8Array(buffer), { level: 0 }]] as const)],
    ),
  );
  const files: Zippable = { "pins.csv": strToU8(toCSV(pins, photoName)), ...Object.fromEntries(photoEntries) };
  return zipSync(files);
};

const isZip = (bytes: Uint8Array): boolean => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

const toPin = (row: CsvRow, photo: Blob | null, now: string): Pin => {
  const { photoFile: _photoFile, ...rest } = row;
  const dateAdded = row.dateAdded || now;
  return { ...rest, photo, dateAdded, updatedAt: row.updatedAt || EPOCH_ISO };
};

export type ParsedBundle = { readonly pins: readonly Pin[]; readonly errors: readonly string[] };

const withPhotos = (rows: readonly CsvRow[], errors: readonly string[], files: Record<string, Uint8Array>): ParsedBundle => {
  const now = new Date().toISOString();
  const resolved = rows.map((row) => {
    const bytes = row.photoFile === "" ? undefined : files[`photos/${row.photoFile}`];
    const missing = row.photoFile !== "" && bytes === undefined;
    return {
      pin: toPin(row, bytes === undefined ? null : new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }), now),
      error: missing ? `Imported "${row.name}" without its photo: ${row.photoFile} was not in the zip` : null,
    };
  });
  return {
    pins: resolved.map((r) => r.pin),
    errors: [...errors, ...resolved.flatMap((r) => (r.error === null ? [] : [r.error]))],
  };
};

/** Accepts a bundle zip, or (if the bytes are not a zip) a bare UTF-8 CSV. Never throws. */
export const parseBundle = async (bytes: Uint8Array): Promise<ParsedBundle> => {
  if (!isZip(bytes)) {
    const { rows, errors } = fromCSV(strFromU8(bytes));
    return withPhotos(rows, errors, {});
  }
  try {
    const files = unzipSync(bytes);
    const csv = files["pins.csv"];
    if (csv === undefined) return { pins: [], errors: ["This zip has no pins.csv, so there is nothing to import."] };
    const { rows, errors } = fromCSV(strFromU8(csv));
    return withPhotos(rows, errors, files);
  } catch {
    return { pins: [], errors: ["Couldn't read that file as a Pin Ledger backup."] };
  }
};
