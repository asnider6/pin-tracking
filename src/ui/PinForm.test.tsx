// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { duplicatePin, newPin, type Currency, type Pin } from "../domain/pin";
import { PinForm } from "./PinForm";

vi.mock("../storage/photo", () => ({
  downscalePhoto: vi.fn((file: Blob) =>
    file.type === "image/slow"
      ? new Promise<Blob>((resolve) => {
          (globalThis as any).__releasePhoto = () => resolve(new Blob(["slow"], { type: "image/jpeg" }));
        })
      : Promise.resolve(file.type === "image/heic" ? null : new Blob(["small"], { type: "image/jpeg" })),
  ),
}));

afterEach(cleanup);

const setup = (initial: Pin | null = null, extra: Partial<Parameters<typeof PinForm>[0]> = {}) => {
  const onSave = vi.fn<(pin: Pin) => void>();
  const onCurrencyUsed = vi.fn<(currency: Currency) => void>();
  const onCancel = vi.fn();
  render(
    <PinForm
      initial={initial}
      pins={[newPin({ name: "Old", category: "Anniversary", manufacturer: "PALM" })]}
      defaultCurrency="CAD"
      onCurrencyUsed={onCurrencyUsed}
      onSave={onSave}
      onCancel={onCancel}
      {...extra}
    />,
  );
  return { onSave, onCurrencyUsed, onCancel };
};
const saved = (onSave: Mock<(pin: Pin) => void>): Pin => onSave.mock.calls[0]![0];

describe("PinForm", () => {
  it("saves a new pin with parsed cents in the default currency", async () => {
    const { onSave } = setup();
    await userEvent.type(screen.getByLabelText("Name"), "Stitch");
    await userEvent.type(screen.getByLabelText("Price paid"), "15");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(saved(onSave)).toMatchObject({
      name: "Stitch",
      pricePaid: { cents: 1500, currency: "CAD" },
      estimatedValue: null,
      isOwned: true,
    });
  });

  it("starts each currency at the default and saves USD when switched", async () => {
    const { onSave, onCurrencyUsed } = setup(null, { defaultCurrency: "USD" });
    expect((screen.getByLabelText("Price paid currency") as HTMLSelectElement).value).toBe("USD");
    await userEvent.type(screen.getByLabelText("Name"), "Mickey");
    await userEvent.selectOptions(screen.getByLabelText("Estimated value currency"), "CAD");
    await userEvent.type(screen.getByLabelText("Price paid"), "12.50");
    await userEvent.type(screen.getByLabelText("Estimated value"), "40");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(saved(onSave)).toMatchObject({ pricePaid: { cents: 1250, currency: "USD" }, estimatedValue: { cents: 4000, currency: "CAD" } });
    expect(onCurrencyUsed).toHaveBeenCalledWith("USD");
  });

  it("keeps id and date added when editing, and bumps updatedAt", async () => {
    const original = newPin({ name: "Before" }, new Date("2026-01-01T00:00:00Z"));
    const { onSave } = setup(original);
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "After");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const result = saved(onSave);
    expect(result).toMatchObject({ id: original.id, dateAdded: original.dateAdded, name: "After" });
    expect(result.updatedAt > original.updatedAt).toBe(true);
  });

  it("shows an inline error for a bad price and does not save", async () => {
    const { onSave } = setup();
    await userEvent.type(screen.getByLabelText("Name"), "Stitch");
    await userEvent.type(screen.getByLabelText("Price paid"), "lots");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/amount like 12\.50/)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("requires a name", async () => {
    const { onSave } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Enter a name.")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("suggests existing and ready-made makers", () => {
    setup();
    const option = (listId: string, value: string) => document.querySelector(`datalist#${listId} option[value="${value}"]`);
    expect(option("maker-options", "PALM")).not.toBeNull();
    expect(option("maker-options", "LoungeFly")).not.toBeNull();
  });

  it("collects characters as tags and never keeps a semicolon", async () => {
    const { onSave } = setup();
    await userEvent.type(screen.getByLabelText("Name"), "Pair");
    await userEvent.type(screen.getByLabelText("Characters"), "Mickey{Enter}Minnie{Enter}a;b{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const { characters } = saved(onSave);
    expect(characters).toEqual(["Mickey", "Minnie", "a", "b"]);
    expect(characters.some((c) => c.includes(";"))).toBe(false);
  });

  it("keeps the more-details section collapsed by default and saves its fields", async () => {
    const { onSave } = setup();
    expect((document.querySelector("details.more") as HTMLDetailsElement).open).toBe(false);
    await userEvent.type(screen.getByLabelText("Name"), "Detailed");
    await userEvent.selectOptions(screen.getByLabelText("Edition"), "limited");
    await userEvent.type(screen.getByLabelText("Edition detail"), "LE 500, #123");
    await userEvent.click(screen.getByLabelText("For trade"));
    await userEvent.type(screen.getByLabelText("Date acquired"), "2026-05-04");
    await userEvent.selectOptions(screen.getByLabelText("Condition"), "mint");
    await userEvent.type(screen.getByLabelText("Series"), "Fairy Tale Moments");
    await userEvent.type(screen.getByLabelText("Release year"), "2021");
    await userEvent.type(screen.getByLabelText("Maker"), "LoungeFly");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(saved(onSave)).toMatchObject({
      editionType: "limited",
      editionDetail: "LE 500, #123",
      forTrade: true,
      dateAcquired: "2026-05-04",
      condition: "mint",
      series: "Fairy Tale Moments",
      releaseYear: 2021,
      manufacturer: "LoungeFly",
    });
  });

  it("attaches a downscaled photo, and keeps the pin saveable when a photo can't be read", async () => {
    const { onSave } = setup();
    await userEvent.type(screen.getByLabelText("Name"), "Snap");
    await userEvent.upload(screen.getByLabelText("Photo"), new File(["raw"], "a.jpg", { type: "image/jpeg" }));
    await screen.findByText("Photo added");
    await userEvent.upload(screen.getByLabelText("Photo"), new File(["raw"], "b.heic", { type: "image/heic" }));
    expect(await screen.findByText("Couldn't use that photo")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("offers Duplicate for an existing pin and hands back a copy", async () => {
    const original = newPin({ name: "Twin", pricePaid: { cents: 500, currency: "CAD" } });
    const onDuplicate = vi.fn();
    setup(original, { onDuplicate });
    await userEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    const copy = onDuplicate.mock.calls[0]![0] as Pin;
    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe("Twin");
    expect(copy.pricePaid).toBeNull();
    expect(copy).toMatchObject({ source: duplicatePin(original).source });
  });

  it("asks by name before deleting, and does nothing until she confirms", async () => {
    const original = newPin({ name: "Gone" });
    const onDelete = vi.fn();
    setup(original, { onDelete });
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDelete).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("Gone");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledWith(original.id);
  });

  it("closes the delete question without deleting when she cancels", async () => {
    const onDelete = vi.fn();
    setup(newPin({ name: "Keep" }), { onDelete });
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("hides Duplicate and Delete when those handlers aren't given", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("keeps Save disabled while a photo is still being processed so the photo can't be dropped", async () => {
    const { onSave } = setup();
    await userEvent.type(screen.getByLabelText("Name"), "Slow");
    await userEvent.upload(screen.getByLabelText("Photo"), new File(["raw"], "big.jpg", { type: "image/slow" }));
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(screen.getByText("Processing photo…")).toBeTruthy();
    await act(async () => (globalThis as any).__releasePhoto());
    expect(await screen.findByText("Photo added")).toBeTruthy();
    expect(save.disabled).toBe(false);
    await userEvent.click(save);
    expect(saved(onSave).photo).toBeInstanceOf(Blob);
  });

  it("says that only the name is required", () => {
    setup();
    expect(screen.getByText(/Only the name is required/)).toBeTruthy();
  });

  it("says what is inside More details so it doesn't look like a footer", () => {
    setup();
    expect(screen.getByText(/Edition, characters, maker, series, condition/)).toBeTruthy();
  });

  it("explains every field with a short description", () => {
    setup();
    const labels = [
      "Photo",
      "Name",
      "Price paid",
      "Estimated value",
      "Where you got it",
      "Notes",
      "Edition",
      "Edition detail",
      "For trade",
      "Date acquired",
      "Condition",
      "Series",
      "Set size",
      "Release year",
      "Maker",
      "Characters",
    ];
    const missing = labels.filter((label) => {
      const control = screen.getByLabelText(label);
      return (control.closest(".field")?.querySelector(".hint") ?? null) === null;
    });
    expect(missing).toEqual([]);
    expect(screen.getByText(/Own means it's in your collection/)).toBeTruthy();
  });

  it("no longer asks for a category", () => {
    setup();
    expect(screen.queryByLabelText("Category")).toBeNull();
    expect(document.querySelector("#category-options")).toBeNull();
  });

  it("keeps a category that was already typed when the pin is edited and saved", async () => {
    const { onSave } = setup(newPin({ name: "Mystery pin", category: "Mystery" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(saved(onSave).category).toBe("Mystery");
  });

  it("saves a set size and rejects one that is not a whole number", async () => {
    const { onSave } = setup();
    await userEvent.type(screen.getByLabelText("Name"), "Ghost");
    await userEvent.type(screen.getByLabelText("Set size"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Enter a whole number from 1 to 999.")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText("Set size"));
    await userEvent.type(screen.getByLabelText("Set size"), "5");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(saved(onSave).setSize).toBe(5);
  });

  describe("sets and lookup", () => {
    const others = [
      newPin({ name: "Ghost host", series: "Haunted Mansion", setSize: 5, manufacturer: "PALM", releaseYear: 2024 }),
      newPin({ name: "Leota", series: "Haunted Mansion", manufacturer: "PALM", releaseYear: 2024 }),
    ];
    const fillButton = () => screen.queryByRole("button", { name: /Fill in from your other .* pins/ });

    it("offers to fill in a set's details from her other pins in that series", async () => {
      const { onSave } = setup(null, { pins: others });
      await userEvent.type(screen.getByLabelText("Name"), "Hitchhiker");
      await userEvent.type(screen.getByLabelText("Series"), "haunted mansion");
      await userEvent.click(screen.getByRole("button", { name: "Fill in from your other haunted mansion pins" }));
      expect((screen.getByLabelText("Set size") as HTMLInputElement).value).toBe("5");
      expect((screen.getByLabelText("Maker") as HTMLInputElement).value).toBe("PALM");
      expect((screen.getByLabelText("Release year") as HTMLInputElement).value).toBe("2024");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(saved(onSave)).toMatchObject({ setSize: 5, manufacturer: "PALM", releaseYear: 2024 });
    });

    it("only fills blanks and never overwrites what she typed", async () => {
      setup(null, { pins: others });
      await userEvent.type(screen.getByLabelText("Maker"), "LoungeFly");
      await userEvent.type(screen.getByLabelText("Series"), "Haunted Mansion");
      await userEvent.click(fillButton()!);
      expect((screen.getByLabelText("Maker") as HTMLInputElement).value).toBe("LoungeFly");
      expect((screen.getByLabelText("Set size") as HTMLInputElement).value).toBe("5");
    });

    it("does not offer when the series is new or everything is already filled in", async () => {
      setup(null, { pins: others });
      await userEvent.type(screen.getByLabelText("Series"), "Brand new set");
      expect(fillButton()).toBeNull();
      await userEvent.clear(screen.getByLabelText("Series"));
      await userEvent.type(screen.getByLabelText("Set size"), "5");
      await userEvent.type(screen.getByLabelText("Maker"), "PALM");
      await userEvent.type(screen.getByLabelText("Release year"), "2024");
      await userEvent.type(screen.getByLabelText("Series"), "Haunted Mansion");
      expect(fillButton()).toBeNull();
    });

    it("shows look-up links once there is a name, each opening in a new tab", async () => {
      setup();
      expect(screen.queryByRole("link", { name: "PinPics" })).toBeNull();
      await userEvent.type(screen.getByLabelText("Name"), "Dumbo");
      const links = ["PinPics", "Pin Trading Database", "eBay sold prices"].map(
        (name) => screen.getByRole("link", { name }) as HTMLAnchorElement,
      );
      links.forEach((link) => {
        expect(link.target).toBe("_blank");
        expect(link.rel).toContain("noopener");
      });
      expect(links[0]!.href).toBe("https://pinpics.com/pins/?filter_name=Dumbo");
      expect(links[1]!.href).toBe("https://www.pintradingdb.com/pinList.php?txtSearch=Dumbo");
      expect(links[2]!.href).toContain("LH_Sold=1");
    });
  });

  describe("duplicate check", () => {
    const have = newPin({ name: "Stitch Pirate" });
    const want = newPin({ name: "Ariel Wish", isOwned: false });
    const dupSetup = (extra: Partial<Parameters<typeof PinForm>[0]> = {}) => {
      const onOpenPin = vi.fn();
      const onMarkGotIt = vi.fn();
      const result = setup(null, { pins: [have, want], checkDuplicates: true, onOpenPin, onMarkGotIt, ...extra });
      return { ...result, onOpenPin, onMarkGotIt };
    };

    it("says she already has a pin with this name, and lets her open it", async () => {
      const { onOpenPin } = dupSetup();
      expect(screen.queryByText("You already have this one")).toBeNull();
      await userEvent.type(screen.getByLabelText("Name"), "stitch pirate");
      expect(screen.getByText("You already have this one")).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Stitch Pirate" }));
      expect(onOpenPin).toHaveBeenCalledWith(have.id);
    });

    it("says when the pin is on her wishlist and offers to mark it as got", async () => {
      const { onMarkGotIt } = dupSetup();
      await userEvent.type(screen.getByLabelText("Name"), "Ariel Wish");
      expect(screen.getByText("This is on your wishlist")).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Mark as got it" }));
      expect(onMarkGotIt).toHaveBeenCalledWith(want);
    });

    it("never blocks Save, and the note goes away when the name no longer matches", async () => {
      const { onSave } = dupSetup();
      await userEvent.type(screen.getByLabelText("Name"), "Stitch Pirate");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(saved(onSave).name).toBe("Stitch Pirate");
      await userEvent.type(screen.getByLabelText("Name"), " Two");
      expect(screen.queryByText("You already have this one")).toBeNull();
    });

    it("stays quiet unless it was asked to check", async () => {
      setup(null, { pins: [have, want] });
      await userEvent.type(screen.getByLabelText("Name"), "Stitch Pirate");
      expect(screen.queryByText("You already have this one")).toBeNull();
    });

    it("does not flag a pin against itself", () => {
      dupSetup({ initial: want });
      expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Ariel Wish");
      expect(screen.queryByText("This is on your wishlist")).toBeNull();
    });
  });

  describe("share", () => {
    it("shows Share only for a pin that already exists", () => {
      setup(newPin({ name: "Saved" }), { onDelete: vi.fn(), onShare: vi.fn(async () => {}) });
      expect(screen.getByRole("button", { name: "Share" })).toBeTruthy();
      cleanup();
      setup(null, { onShare: vi.fn(async () => {}) });
      expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    });

    it("shares the pin as it is in the form, including edits not yet saved", async () => {
      const onShare = vi.fn(async () => {});
      setup(newPin({ name: "Old name" }), { onDelete: vi.fn(), onShare });
      await userEvent.clear(screen.getByLabelText("Name"));
      await userEvent.type(screen.getByLabelText("Name"), "New name");
      await userEvent.click(screen.getByRole("button", { name: "Share" }));
      expect(onShare).toHaveBeenCalledWith(expect.objectContaining({ name: "New name" }));
    });

    it("says what went wrong and stays in the form when sharing fails", async () => {
      setup(newPin({ name: "Saved" }), {
        onDelete: vi.fn(),
        onShare: async () => Promise.reject(new Error("canvas")),
      });
      await userEvent.click(screen.getByRole("button", { name: "Share" }));
      expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't share that pin/);
      expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Saved");
    });

    it("shares the saved pin when the form has an error in it", async () => {
      const onShare = vi.fn(async () => {});
      const original = newPin({ name: "Saved" });
      setup(original, { onDelete: vi.fn(), onShare });
      await userEvent.type(screen.getByLabelText("Release year"), "abc");
      await userEvent.click(screen.getByRole("button", { name: "Share" }));
      expect(onShare).toHaveBeenCalledWith(original);
    });
  });

  describe("More details", () => {
    const isOpen = () => (document.querySelector("details.more") as HTMLDetailsElement).open;
    it("is closed for a new pin and for a pin with no details", () => {
      setup();
      expect(isOpen()).toBe(false);
      cleanup();
      setup(newPin({ name: "Plain", notes: "just a note" }));
      expect(isOpen()).toBe(false);
    });
    it("opens by itself when the pin already has details", () => {
      setup(newPin({ name: "Detailed", series: "Haunted Mansion" }));
      expect(isOpen()).toBe(true);
    });
    it("can still be toggled by hand", async () => {
      setup(newPin({ name: "Detailed", series: "Haunted Mansion" }));
      await userEvent.click(screen.getByText("More details"));
      expect(isOpen()).toBe(false);
    });
  });
});
