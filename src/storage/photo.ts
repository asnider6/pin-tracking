export const fitWithin = (width: number, height: number, maxPx: number): { readonly width: number; readonly height: number } => {
  const scale = Math.min(1, maxPx / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
};

/** A JPEG no larger than maxPx on its long edge, or null if the browser can't decode the image. Never throws. */
export const downscalePhoto = async (file: Blob, maxPx = 1600): Promise<Blob | null> => {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxPx);
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  } catch {
    return null;
  }
};
