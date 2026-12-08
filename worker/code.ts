import { generateMnemonic, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

/** Sign-in codes: 12 BIP39 English words (128 random bits and a checksum). Only their SHA-256 is ever stored. */

const CODE_WORDS = 12;

export const newCode = (): string => generateMnemonic(wordlist, 128);

/** Lowercase, trimmed, single spaces. The client normalizes the same way, so typed codes hash the same. */
export const normalizeCode = (text: string): string => text.trim().toLowerCase().split(/\s+/).join(" ");

export const isValidCode = (text: string): boolean => {
  const code = normalizeCode(text);
  return code.split(" ").length === CODE_WORDS && validateMnemonic(code, wordlist);
};

const toHex = (bytes: ArrayBuffer): string => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

export const sha256Hex = async (data: string | ArrayBuffer): Promise<string> =>
  toHex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? new TextEncoder().encode(data) : data));

/** A device token: 32 random bytes, base64url without padding. */
export const newToken = (): string =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
