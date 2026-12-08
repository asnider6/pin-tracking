const toHex = (digest: ArrayBuffer): string => Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** Lowercase hex SHA-256 of the bytes. */
export const sha256Hex = async (bytes: ArrayBuffer | Uint8Array): Promise<string> =>
  toHex(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
