import { describe, expect, it } from "vitest";
import { newPin } from "../domain/pin";
import { fromDraft, toDraft } from "./draft";

const save = (setSize: string, base = newPin({ name: "A" })) => fromDraft({ ...toDraft(base, "CAD"), setSize }, base, new Date());

describe("set size in the draft", () => {
  it("round-trips a set size and treats blank as not recorded", () => {
    const base = newPin({ name: "A", setSize: 5 });
    expect(toDraft(base, "CAD").setSize).toBe("5");
    expect(save("5", base)).toMatchObject({ ok: true, pin: { setSize: 5 } });
    expect(save("")).toMatchObject({ ok: true, pin: { setSize: null } });
  });
  it.each(["abc", "0", "1000", "2.5", "-3"])("rejects %s", (bad) => {
    expect(save(bad)).toEqual({ ok: false, errors: { setSize: "Enter a whole number from 1 to 999." } });
  });
});

describe("category is kept even though the form no longer shows it", () => {
  it("preserves an existing category when a pin is saved", () => {
    const result = save("", newPin({ name: "A", category: "Mystery" }));
    expect(result).toMatchObject({ ok: true, pin: { category: "Mystery" } });
  });
});
