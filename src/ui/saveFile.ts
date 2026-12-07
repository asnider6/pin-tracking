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
