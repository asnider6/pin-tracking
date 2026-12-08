import { describe, expect, it } from "vitest";
import { isValidCode, newCode, normalizeCode, sha256Hex } from "./code";

describe("sign-in codes", () => {
  it("makes 12 words that pass the checksum", () => {
    const code = newCode();
    expect(code.split(" ")).toHaveLength(12);
    expect(isValidCode(code)).toBe(true);
  });

  it("makes a different code each time", () => {
    expect(newCode()).not.toBe(newCode());
  });

  it("rejects a code with one word changed", () => {
    const valid = `${"abandon ".repeat(11)}about`;
    expect(isValidCode(valid)).toBe(true);
    expect(isValidCode(`${"abandon ".repeat(11)}abandon`)).toBe(false);
  });

  it("rejects words outside the list and the wrong number of words", () => {
    const words = newCode().split(" ");
    expect(isValidCode(["mickeymouse", ...words.slice(1)].join(" "))).toBe(false);
    expect(isValidCode(words.slice(0, 11).join(" "))).toBe(false);
    expect(isValidCode("")).toBe(false);
  });

  it("accepts the code in any case and spacing", () => {
    const code = newCode();
    expect(isValidCode(`  ${code.toUpperCase().split(" ").join("   ")}\n`)).toBe(true);
  });

  it("normalizes to lowercase single-spaced words", () => {
    expect(normalizeCode("  Apple   BANANA ")).toBe("apple banana");
  });

  it("hashes text to SHA-256 hex", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
