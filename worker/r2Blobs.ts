import { type Blobs } from "./ports";

/** Blobs in a private R2 bucket. The content type travels with each object as its HTTP metadata. */
export const r2Blobs = (bucket: R2Bucket): Blobs => ({
  get: async (key) => {
    const object = await bucket.get(key);
    return object ? { body: await object.arrayBuffer(), type: object.httpMetadata?.contentType ?? "application/octet-stream" } : null;
  },
  put: async (key, body, type) => {
    await bucket.put(key, body, { httpMetadata: { contentType: type } });
  },
  has: async (key) => (await bucket.head(key)) !== null,
  delete: async (key) => {
    await bucket.delete(key);
  },
});
