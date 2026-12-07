const downloadFile = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

const cancelled = (error: unknown): boolean => error instanceof DOMException && error.name === "AbortError";

/**
 * Gets a file off the device. On iPhone and iPad this opens the share sheet (Save to Files, AirDrop, Mail), which also tells us
 * whether she actually completed it. Elsewhere it falls back to a normal download.
 * Resolves true when the file was handed off, false when she cancelled the share sheet.
 */
export const saveFile = async (blob: Blob, filename: string): Promise<boolean> => {
  const file = new File([blob], filename, { type: blob.type });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return true;
    } catch (error) {
      if (cancelled(error)) return false;
    }
  }
  downloadFile(blob, filename);
  return true;
};

/**
 * Gets several files off the device with ONE share-sheet call, because Safari only allows a share right after a tap.
 * Where files can't be shared it downloads each one. Resolves false when she cancelled the share sheet.
 */
export const saveFiles = async (files: readonly { readonly blob: Blob; readonly filename: string }[]): Promise<boolean> => {
  const shareable = files.map(({ blob, filename }) => new File([blob], filename, { type: blob.type }));
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: shareable })) {
    try {
      await navigator.share({ files: shareable });
      return true;
    } catch (error) {
      if (cancelled(error)) return false;
    }
  }
  files.forEach(({ blob, filename }) => downloadFile(blob, filename));
  return true;
};
