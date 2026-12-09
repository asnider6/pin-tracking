import { type Blob, type Blobs } from "../ports";

/** An R2 stand-in for tests: a Map of key to bytes and content type. `putDelayMs` makes writes take a while, like R2's. */
export const memoryBlobs = (putDelayMs = 0): Blobs & { readonly keys: () => string[] } => {
  const store = new Map<string, Blob>();
  return {
    get: async (key) => store.get(key) ?? null,
    put: async (key, body, type) => {
      if (putDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, putDelayMs));
      store.set(key, { body: body.slice(0), type });
    },
    has: async (key) => store.has(key),
    delete: async (key) => {
      store.delete(key);
    },
    keys: () => [...store.keys()],
  };
};
