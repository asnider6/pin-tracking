// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveFile } from "./saveFile";

const blob = new Blob(["x"], { type: "application/zip" });
let click: ReturnType<typeof vi.spyOn>;
const downloads = (): string[] => click.mock.contexts.map((anchor: unknown) => (anchor as HTMLAnchorElement).download);

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("saveFile", () => {
  it("hands the file to the share sheet when the browser can, and reports it saved", async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    vi.stubGlobal("navigator", { canShare: () => true, share });
    expect(await saveFile(blob, "backup.zip")).toBe(true);
    expect(share.mock.calls[0]![0].files?.[0]?.name).toBe("backup.zip");
    expect(downloads()).toEqual([]);
  });

  it("reports not saved, with no fallback download, when she cancels the share sheet", async () => {
    vi.stubGlobal("navigator", {
      canShare: () => true,
      share: async () => {
        throw new DOMException("cancelled", "AbortError");
      },
    });
    expect(await saveFile(blob, "backup.zip")).toBe(false);
    expect(downloads()).toEqual([]);
  });

  it("downloads instead when sharing isn't available", async () => {
    vi.stubGlobal("navigator", {});
    expect(await saveFile(blob, "backup.zip")).toBe(true);
    expect(downloads()).toEqual(["backup.zip"]);
  });

  it("downloads instead when sharing fails for another reason", async () => {
    vi.stubGlobal("navigator", {
      canShare: () => true,
      share: async () => {
        throw new DOMException("not allowed", "NotAllowedError");
      },
    });
    expect(await saveFile(blob, "backup.zip")).toBe(true);
    expect(downloads()).toEqual(["backup.zip"]);
  });
});
