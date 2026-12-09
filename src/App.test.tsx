// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./App";
import { APP_VERSION } from "./changelog";
import { buildBundle } from "./domain/bundle";
import { newPin } from "./domain/pin";
import { openRepo } from "./storage/repo";

afterEach(cleanup);

const freshRepo = () => openRepo(`app-${crypto.randomUUID()}`);

describe("App", () => {
  it("keeps the form open and says so when a pin can't be saved", async () => {
    const repo = await freshRepo();
    render(
      <App
        repo={{
          ...repo,
          putPins: async () => {
            throw new Error("quota exceeded");
          },
        }}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "+ Add pin" }));
    await userEvent.type(screen.getByLabelText("Name"), "Stitch");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't save/);
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Stitch");
  });

  it("names the browser's error in the failure message so it can be diagnosed", async () => {
    const repo = await freshRepo();
    render(
      <App
        repo={{
          ...repo,
          putPins: async () => {
            throw new DOMException("Error preparing Blob/File data to be stored in object store", "UnknownError");
          },
        }}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "+ Add pin" }));
    await userEvent.type(screen.getByLabelText("Name"), "Stitch");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/UnknownError/);
  });

  it("says so, with a way to retry, when her pins can't be opened", async () => {
    const repo = await freshRepo();
    render(
      <App
        repo={{
          ...repo,
          listPins: async () => {
            throw new Error("connection lost");
          },
        }}
      />,
    );
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't open your pins/);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("splits owned pins and wanted pins between the Collection and Wishlist tabs", async () => {
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Mickey" }), newPin({ name: "Ariel", isOwned: false })]);
    render(<App repo={repo} />);
    expect(await screen.findByText("Mickey")).toBeTruthy();
    expect(screen.queryByText("Ariel")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Wishlist" }));
    expect(screen.getByText("Ariel")).toBeTruthy();
    expect(screen.queryByText("Mickey")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Collection" }));
    expect(screen.getByText("Mickey")).toBeTruthy();
  });

  it("starts a new pin as Want when adding from the Wishlist tab, and lands back on the Wishlist with a fitting message", async () => {
    const repo = await freshRepo();
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: "Wishlist" }));
    await userEvent.click(screen.getByRole("button", { name: "+ Add pin" }));
    expect(screen.getByRole("button", { name: "Want" }).getAttribute("aria-pressed")).toBe("true");
    await userEvent.type(screen.getByLabelText("Name"), "Ariel");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Ariel")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Added to your wishlist");
    expect(screen.getByRole("button", { name: "Wishlist" }).getAttribute("aria-current")).toBe("page");
  });

  it("follows a pin to the other tab when it is changed from Want to Own", async () => {
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Ariel", isOwned: false })]);
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: "Wishlist" }));
    await userEvent.click(await screen.findByText("Ariel"));
    await userEvent.click(screen.getByRole("button", { name: "Own" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Ariel")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Collection" }).getAttribute("aria-current")).toBe("page");
  });

  it("shows set progress on the Sets tab and keeps it current as pins change", async () => {
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Ghost host", series: "Haunted Mansion", setSize: 3 })]);
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: "Sets" }));
    expect(await screen.findByText("1 of 3 owned")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Collection" }));
    await userEvent.click(screen.getByRole("button", { name: "+ Add pin" }));
    await userEvent.type(screen.getByLabelText("Name"), "Leota");
    await userEvent.type(screen.getByLabelText("Series"), "haunted mansion");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.click(await screen.findByRole("button", { name: "Sets" }));
    expect(screen.getByText("2 of 3 owned")).toBeTruthy();
  });

  it("moves a wanted pin to the collection when she taps Got it!, recording what she paid", async () => {
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Ariel", isOwned: false })]);
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: "Wishlist" }));
    await userEvent.click(await screen.findByRole("button", { name: "Got it! Ariel" }));
    await userEvent.type(screen.getByLabelText("Price paid"), "18");
    await userEvent.type(screen.getByLabelText("Where you got it"), "Epcot");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Moved to your collection")).toBeTruthy();
    expect(screen.queryByText("Ariel")).toBeNull();
    const [stored] = await repo.listPins();
    expect(stored).toMatchObject({ name: "Ariel", isOwned: true, pricePaid: { cents: 1800, currency: "CAD" }, source: "Epcot" });
    await userEvent.click(screen.getByRole("button", { name: "Collection" }));
    expect(screen.getByText("Ariel")).toBeTruthy();
  });

  it("leaves a wanted pin alone when she cancels Got it!", async () => {
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Ariel", isOwned: false })]);
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: "Wishlist" }));
    await userEvent.click(await screen.findByRole("button", { name: "Got it! Ariel" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Ariel")).toBeTruthy();
    expect((await repo.listPins())[0]?.isOwned).toBe(false);
  });

  it("keeps the sheet open and says so when Got it! can't be saved", async () => {
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Ariel", isOwned: false })]);
    render(
      <App
        repo={{
          ...repo,
          putPins: async () => {
            throw new Error("quota");
          },
        }}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Wishlist" }));
    await userEvent.click(await screen.findByRole("button", { name: "Got it! Ariel" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't save/);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("remembers whether she likes the list or the grid", async () => {
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Mickey" })]);
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: "Grid" }));
    expect(document.querySelector(".pin-grid")).not.toBeNull();
    cleanup();
    render(<App repo={repo} />);
    await screen.findByText("Mickey");
    expect(document.querySelector(".pin-grid")).not.toBeNull();
  });

  describe("duplicate check", () => {
    it("warns while adding a pin she already has, and opens that pin when she taps it", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Stitch Pirate" })]);
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByRole("button", { name: "+ Add pin" }));
      await userEvent.type(screen.getByLabelText("Name"), "stitch pirate");
      expect(screen.getByText("You already have this one")).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Stitch Pirate" }));
      expect(screen.getByRole("heading", { name: "Edit pin" })).toBeTruthy();
      expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Stitch Pirate");
    });

    it("turns a wishlist match into Got it! without adding a second pin", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Ariel", isOwned: false })]);
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByRole("button", { name: "+ Add pin" }));
      await userEvent.type(screen.getByLabelText("Name"), "Ariel");
      await userEvent.click(screen.getByRole("button", { name: "Mark as got it" }));
      expect(screen.getByRole("dialog", { name: /Got it/ })).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Moved to your collection");
      const pins = await repo.listPins();
      expect(pins).toHaveLength(1);
      expect(pins[0]?.isOwned).toBe(true);
    });

    it("does not nag when editing a pin or making a deliberate duplicate", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Stitch Pirate" })]);
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByText("Stitch Pirate"));
      expect(screen.queryByText("You already have this one")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Duplicate" }));
      expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Stitch Pirate");
      expect(screen.queryByText("You already have this one")).toBeNull();
    });
  });

  describe("deleting", () => {
    const openAndDelete = async (name: string) => {
      await userEvent.click(await screen.findByText(name));
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    };

    it("asks first, then deletes and offers Undo", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Mickey" })]);
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByText("Mickey"));
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
      expect((await repo.listPins()).length).toBe(1);
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
      const status = await screen.findByRole("status");
      expect(status.textContent).toContain("Deleted “Mickey”");
      expect(within(status).getByRole("button", { name: "Undo" })).toBeTruthy();
      expect(await repo.listPins()).toEqual([]);
    });

    it("brings the pin back with the same id and photo when she taps Undo", async () => {
      const repo = await freshRepo();
      const pin = newPin({ name: "Mickey", photo: new Blob(["picture"], { type: "image/jpeg" }), setSize: 4 });
      await repo.putPins([pin]);
      render(<App repo={repo} />);
      await openAndDelete("Mickey");
      await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
      expect(await screen.findByText("Mickey")).toBeTruthy();
      const [back] = await repo.listPins();
      expect(back?.id).toBe(pin.id);
      expect(back?.setSize).toBe(4);
      expect(await back?.photo?.text()).toBe("picture");
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    });

    it("puts a deleted pin back from Backup, Recently deleted, with its photo, on its tab", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Mickey", photo: new Blob(["picture"], { type: "image/jpeg" }) })]);
      render(<App repo={repo} undoMs={50} />);
      await openAndDelete("Mickey");
      await userEvent.click(await screen.findByRole("button", { name: "Backup" }));
      await userEvent.click(await screen.findByRole("button", { name: "Recently deleted (1)" }));
      await userEvent.click(screen.getByRole("button", { name: "Put back" }));
      expect(await screen.findByText("Mickey")).toBeTruthy();
      await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Put back “Mickey”"));
      const [back] = await repo.listPins();
      expect(await back?.photo?.text()).toBe("picture");
      expect(await repo.listDeleted()).toEqual([]);
    });

    it("Undo puts the pin back with a newer timestamp than the delete", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Mickey" })]);
      render(<App repo={repo} />);
      await openAndDelete("Mickey");
      const [{ deletedAt } = { deletedAt: "" }] = await repo.listDeleted();
      await new Promise((resolve) => setTimeout(resolve, 5));
      await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
      await screen.findByText("Mickey");
      const [back] = await repo.listPins();
      expect((back?.updatedAt ?? "") > deletedAt).toBe(true);
      expect(await repo.listDeleted()).toEqual([]);
    });

    it("stops offering Undo after the time is up, and the delete stays", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Mickey" })]);
      render(<App repo={repo} undoMs={120} />);
      await openAndDelete("Mickey");
      expect(await screen.findByRole("button", { name: "Undo" })).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).toBeNull());
      expect(await repo.listPins()).toEqual([]);
    });

    it("only offers Undo for the most recent delete", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Mickey" }), newPin({ name: "Minnie" })]);
      render(<App repo={repo} />);
      await openAndDelete("Mickey");
      await openAndDelete("Minnie");
      expect((await screen.findByRole("status")).textContent).toContain("Minnie");
      await userEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(await screen.findByText("Minnie")).toBeTruthy();
      expect(screen.queryByText("Mickey")).toBeNull();
      expect((await repo.listPins()).map((p) => p.name)).toEqual(["Minnie"]);
    });

    it("says so and keeps the pin when it can't be deleted", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Mickey" })]);
      render(
        <App
          repo={{
            ...repo,
            deletePins: async () => {
              throw new Error("nope");
            },
          }}
        />,
      );
      await openAndDelete("Mickey");
      expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't delete/);
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
      expect((await repo.listPins()).length).toBe(1);
    });
  });

  it("shows stats that follow her pins", async () => {
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Mickey" })]);
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: "Stats" }));
    expect(screen.getByText("1 pin collected")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Collection" }));
    await userEvent.click(screen.getByRole("button", { name: "+ Add pin" }));
    await userEvent.type(screen.getByLabelText("Name"), "Minnie");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.click(await screen.findByRole("button", { name: "Stats" }));
    expect(screen.getByText("2 pins collected")).toBeTruthy();
  });

  it("lists only for-trade pins on the Trade tab and can copy them", async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void written.push(t) }, configurable: true });
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Swap me", forTrade: true }), newPin({ name: "Keeper" })]);
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: "Trade" }));
    expect(screen.getByText("Swap me")).toBeTruthy();
    expect(screen.queryByText("Keeper")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Copy as text" }));
    expect(await screen.findByText(/Copied/)).toBeTruthy();
    expect(written).toEqual(["Swap me"]);
  });

  it("offers Share on a saved pin but not on a new one", async () => {
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Mickey" })]);
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: /Mickey/ }));
    expect(screen.getByRole("button", { name: "Share" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "+ Add pin" }));
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
  });

  describe("forms opened from the other tabs", () => {
    it("offers Undo after a delete made from the Trade tab", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Swap me", forTrade: true })]);
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByRole("button", { name: "Trade" }));
      await userEvent.click(screen.getByText("Swap me"));
      await userEvent.click(screen.getByRole("button", { name: "Delete" }));
      await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
      expect(within(await screen.findByRole("status")).getByRole("button", { name: "Undo" })).toBeTruthy();
    });

    it("returns to the Trade tab after saving a pin opened from it", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Swap me", forTrade: true })]);
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByRole("button", { name: "Trade" }));
      await userEvent.click(screen.getByText("Swap me"));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByRole("heading", { name: "For trade" })).toBeTruthy();
    });

    it("returns to the same open set after cancelling or saving a pin opened from it", async () => {
      const repo = await freshRepo();
      await repo.putPins([newPin({ name: "Door", series: "Mansion", setSize: 3 })]);
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByRole("button", { name: "Sets" }));
      await userEvent.click(screen.getByRole("button", { name: /Mansion/ }));
      await userEvent.click(screen.getByText("Door"));
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(await screen.findByRole("heading", { name: "Mansion" })).toBeTruthy();
      await userEvent.click(screen.getByText("Door"));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByRole("heading", { name: "Mansion" })).toBeTruthy();
    });
  });

  describe("safety notice", () => {
    const named = (name: string) => `app-${name}-${crypto.randomUUID()}`;

    it("shows once for someone with pins who has never backed up", async () => {
      const repo = await openRepo(named("a"));
      await repo.putPins([newPin({ name: "Mickey" })]);
      render(<App repo={repo} />);
      expect((await screen.findByRole("alertdialog")).textContent).toMatch(/Home Screen/);
    });

    it("does not show when online backup is on", async () => {
      const repo = await openRepo(named("online"));
      await repo.putPins([newPin({ name: "Mickey" })]);
      await repo.setMeta("syncToken", "token");
      await repo.setMeta("syncCode", "code");
      render(<App repo={repo} fetcher={async () => new Response("{}", { status: 500 })} />);
      await screen.findByText("Mickey");
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("does not show with no pins, or after a backup", async () => {
      const empty = await openRepo(named("b"));
      render(<App repo={empty} />);
      await screen.findByRole("button", { name: "+ Add pin" });
      expect(screen.queryByRole("alertdialog")).toBeNull();
      cleanup();
      const backedUp = await openRepo(named("c"));
      await backedUp.putPins([newPin({ name: "Mickey" })]);
      await backedUp.setMeta("lastExportedAt", new Date().toISOString());
      render(<App repo={backedUp} />);
      await screen.findByText("Mickey");
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("closes with Got it and stays gone after the app is opened again", async () => {
      const name = named("d");
      const repo = await openRepo(name);
      await repo.putPins([newPin({ name: "Mickey" })]);
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByRole("button", { name: "Got it" }));
      expect(screen.queryByRole("alertdialog")).toBeNull();
      cleanup();
      render(<App repo={await openRepo(name)} />);
      await screen.findByText("Mickey");
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("opens Backup from Back up now and stays gone after the app is opened again", async () => {
      const name = named("e");
      const repo = await openRepo(name);
      await repo.putPins([newPin({ name: "Mickey" })]);
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByRole("button", { name: "Back up now" }));
      expect(screen.getByRole("heading", { name: "Backup" })).toBeTruthy();
      expect(screen.queryByRole("alertdialog")).toBeNull();
      cleanup();
      render(<App repo={await openRepo(name)} />);
      await screen.findByText("Mickey");
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("never shows over the Backup screen, even when an import gives her pins there, and appears once she is back on the list", async () => {
      const repo = await openRepo(named("h"));
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByRole("button", { name: "Backup" }));
      const bytes = await buildBundle([newPin({ name: "Imported" })]);
      await userEvent.upload(
        screen.getByLabelText("Choose a backup file"),
        new File([new Uint8Array(bytes)], "backup.zip", { type: "application/zip" }),
      );
      await userEvent.click(await screen.findByRole("button", { name: /apply/i }));
      expect(await screen.findByText("Import applied.")).toBeTruthy();
      expect(screen.queryByRole("alertdialog")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Done" }));
      expect(await screen.findByRole("alertdialog")).toBeTruthy();
    });

    it("never shows over the form", async () => {
      const repo = await openRepo(named("f"));
      render(<App repo={repo} />);
      await userEvent.click(await screen.findByRole("button", { name: "+ Add pin" }));
      await userEvent.type(screen.getByLabelText("Name"), "Mickey");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      // Saving her first pin puts her back on the list, where the notice belongs.
      expect(await screen.findByRole("alertdialog")).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Got it" }));
      await userEvent.click(screen.getByText("Mickey"));
      expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("still closes, with no error screen, when remembering that it was seen fails", async () => {
      const repo = await openRepo(named("g"));
      await repo.putPins([newPin({ name: "Mickey" })]);
      const failing = {
        ...repo,
        setMeta: async (key: Parameters<typeof repo.setMeta>[0], value: string) => {
          if (key === "safetyNoticeSeen") throw new Error("write failed");
          await repo.setMeta(key, value);
        },
      };
      render(<App repo={failing} />);
      await userEvent.click(await screen.findByRole("button", { name: "Got it" }));
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByText("Mickey")).toBeTruthy();
    });
  });

  it("shows the tab bar on the lists but not on the form", async () => {
    const repo = await freshRepo();
    render(<App repo={repo} />);
    expect(await screen.findByRole("navigation")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "+ Add pin" }));
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("reminds her to back up when the last backup is over a month old", async () => {
    const repo = await freshRepo();
    await repo.putPins([newPin({ name: "Stitch" }, new Date("2020-01-01T00:00:00Z"))]);
    await repo.setMeta("lastExportedAt", "2020-01-02T00:00:00.000Z");
    render(<App repo={repo} />);
    expect(await screen.findByText(/been a while since your last backup/)).toBeTruthy();
  });

  it("saves a pin and shows it in the list", async () => {
    const repo = await freshRepo();
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: "+ Add pin" }));
    await userEvent.type(screen.getByLabelText("Name"), "Stitch");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Stitch")).toBeTruthy();
  });

  it("says nothing on first install, then announces an update once and marks it seen", async () => {
    const first = await freshRepo();
    render(<App repo={first} />);
    await screen.findByRole("button", { name: "+ Add pin" });
    expect(screen.queryByRole("button", { name: /Updated to version/ })).toBeNull();
    expect(await first.getMeta("lastSeenVersion")).toBe(APP_VERSION);
    cleanup();

    const updated = await freshRepo();
    await updated.setMeta("lastSeenVersion", "0.0.1");
    render(<App repo={updated} />);
    await userEvent.click(await screen.findByRole("button", { name: new RegExp(`Updated to version ${APP_VERSION}`) }));
    expect(await screen.findByText(new RegExp(`You have version ${APP_VERSION}`))).toBeTruthy();
    expect(await updated.getMeta("lastSeenVersion")).toBe(APP_VERSION);
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("button", { name: /Updated to version/ })).toBeNull();
  });

  it("celebrates a newly added pin, but not an edit to an existing one", async () => {
    const repo = await freshRepo();
    render(<App repo={repo} />);
    await userEvent.click(await screen.findByRole("button", { name: "+ Add pin" }));
    await userEvent.type(screen.getByLabelText("Name"), "Stitch");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("status")).textContent).toBe("Added to your collection");

    await userEvent.click(screen.getByText("Stitch"));
    await userEvent.type(screen.getByLabelText("Notes"), "Gift");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("button", { name: "+ Add pin" });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
