import { type Blob, type Blobs } from "../ports";

/** An R2 stand-in for tests: a Map of key to bytes and content type. */
export const memoryBlobs = (): Blobs & { readonly keys: () => string[] } => {
  const store = new Map<string, Blob>();
  return {
    get: async (key) => store.get(key) ?? null,
    put: async (key, body, type) => {
      store.set(key, { body: body.slice(0), type });
    },
    has: async (key) => store.has(key),
    keys: () => [...store.keys()],
  };
};
