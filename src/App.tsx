import { useEffect, useState } from "react";
import { APP_VERSION, changelog } from "./changelog";
import { facetValues } from "./domain/collection";
import { markGotIt, newPin, type Pin } from "./domain/pin";
import type { Repo } from "./storage/repo";
import { CollectionScreen } from "./ui/CollectionScreen";
import { backupNudge } from "./domain/backup";
import { BackupScreen } from "./ui/BackupScreen";
import { RecentlyDeletedScreen } from "./ui/RecentlyDeletedScreen";
import { SetsScreen } from "./ui/SetsScreen";
import { StatsScreen } from "./ui/StatsScreen";
import { TradeScreen } from "./ui/TradeScreen";
import { progressFor } from "./domain/sets";
import { drawPinCard, drawTradeCards } from "./ui/renderScene";
import { saveFile, saveFiles } from "./ui/saveFile";
import { CurrencyScreen } from "./ui/CurrencyScreen";
import { ErrorNotice } from "./ui/ErrorNotice";
import { shouldShowSafetyNotice } from "./domain/safetyNotice";
import { SafetyNotice } from "./ui/SafetyNotice";
import { GotItSheet, type GotItDetails } from "./ui/GotItSheet";
import { PinForm } from "./ui/PinForm";
import { TabBar, type Tab } from "./ui/TabBar";
import { WhatsNewScreen } from "./ui/WhatsNewScreen";
import { UNDO_MS } from "./ui/undo";
import { useCollection } from "./ui/useCollection";
import { useSync } from "./sync/useSync";

/** `stored` tells the form whether the pin already exists (edit) or is new, e.g. a fresh duplicate. `fresh` marks a brand-new pin from Add pin. */
type View =
  | { readonly name: "list" }
  | { readonly name: "backup" }
  | { readonly name: "deleted" }
  | { readonly name: "currency" }
  | { readonly name: "whatsnew" }
  | { readonly name: "form"; readonly pin: Pin | null; readonly stored: boolean; readonly fresh?: boolean };

/** The browser's name for what went wrong, e.g. "QuotaExceededError", so a failure can be diagnosed from a screenshot. */
const errorName = (error: unknown): string =>
  typeof error === "object" && error !== null && "name" in error && typeof error.name === "string" ? error.name : "unknown error";

/** Today as yyyy-mm-dd in her own time zone (not UTC, which can already be tomorrow in the evening). */
const localDate = (now: Date): string =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");

/** The short celebration after saving, only for a brand-new pin. */
const addedMessage = (pin: Pin, stored: boolean): string | null => {
  if (stored) return null;
  return pin.isOwned ? "Added to your collection" : "Added to your wishlist";
};

/** `undoMs` is how long a delete can be undone; only tests change it. */
/** A name that is safe as a file name. */
const fileSafe = (name: string): string =>
  name
    .trim()
    .replace(/[^\w-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "pin";

export const App = ({ repo, undoMs = UNDO_MS, fetcher }: { repo: Repo; undoMs?: number; fetcher?: typeof fetch }) => {
  const collection = useCollection(repo);
  const sync = useSync(repo, collection, { fetcher });
  const [view, setView] = useState<View>({ name: "list" });
  const [problem, setProblem] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("collection");
  const [openSet, setOpenSet] = useState<string | null>(null);
  const [gotIt, setGotIt] = useState<Pin | null>(null);
  /** The pin she just deleted, kept in memory so it can be put back. Only the latest one. */
  const [undo, setUndo] = useState<Pin | null>(null);

  useEffect(() => {
    if (undo === null) return undefined;
    const timer = setTimeout(() => setUndo(null), undoMs);
    return () => clearTimeout(timer);
  }, [undo, undoMs]);
  const go = (next: View) => {
    setProblem(null);
    setJustAdded(null);
    setView(next);
  };
  const toList = () => go({ name: "list" });

  /** Runs a write; on failure keeps her where she is (with her edits) and says what happened. */
  const attempt = async (write: () => Promise<void>, message: string): Promise<boolean> => {
    try {
      await write();
      return true;
    } catch (error) {
      setProblem(`${message} (${errorName(error)})`);
      return false;
    }
  };

  /** After saving, Collection and Wishlist follow the pin to the tab it belongs on; the other tabs stay put. */
  const followTab = (pin: Pin) => {
    const home: Tab = pin.isOwned ? "collection" : "wishlist";
    setTab((current) => (current === "collection" || current === "wishlist" ? home : current));
  };

  const putBack = (pin: Pin) =>
    void attempt(() => collection.restore(pin), "Couldn't bring that pin back. Try again.").then((ok) => {
      if (!ok) return;
      setUndo(null);
      followTab(pin);
    });

  const saveGotIt = (pin: Pin, details: GotItDetails) =>
    void attempt(() => collection.save(markGotIt(pin, details)), "Couldn't save that pin. Try again.").then((ok) => {
      if (!ok) return;
      if (details.pricePaid !== null) void collection.setLastEntryCurrency(details.pricePaid.currency);
      setGotIt(null);
      setJustAdded("Moved to your collection");
    });

  if (collection.loadError) {
    return <ErrorNotice message="Couldn't open your pins. They're still on this device." onRetry={() => window.location.reload()} />;
  }
  if (!collection.loaded) return null;

  const renderScreen = () => {
    if (view.name === "backup") {
      return (
        <BackupScreen
          pins={collection.pins}
          lastExportedAt={collection.lastExportedAt}
          onImport={collection.replaceAll}
          onExported={collection.setLastExportedAt}
          onBack={toList}
          deletedCount={collection.deleted.length}
          onRecentlyDeleted={() => go({ name: "deleted" })}
          sync={sync}
        />
      );
    }

    if (view.name === "deleted") {
      return (
        <RecentlyDeletedScreen
          deleted={collection.deleted}
          now={new Date()}
          onPutBack={(pin) =>
            void attempt(() => collection.restore(pin), "Couldn't put that pin back. Try again.").then((ok) => {
              if (!ok) return;
              toList();
              followTab(pin);
              setJustAdded(`Put back “${pin.name}”`);
            })
          }
          onBack={() => go({ name: "backup" })}
        />
      );
    }

    if (view.name === "whatsnew") {
      return <WhatsNewScreen entries={changelog} currentVersion={APP_VERSION} onBack={toList} />;
    }

    if (view.name === "currency") {
      return (
        <CurrencyScreen
          rate={collection.display.rate}
          onSaveRate={async (rate) => void (await attempt(() => collection.setRate(rate), "Couldn't save the rate. Try again."))}
          onBack={toList}
        />
      );
    }

    if (view.name === "form") {
      const { pin, stored } = view;
      return (
        <PinForm
          key={pin?.id ?? "new"}
          initial={pin}
          pins={collection.pins}
          defaultCurrency={collection.lastEntryCurrency}
          onCurrencyUsed={(currency) => void collection.setLastEntryCurrency(currency)}
          onSave={(saved) =>
            void attempt(() => collection.save(saved), "Couldn't save that pin. What you typed is still here, so try again.").then((ok) => {
              if (!ok) return;
              toList();
              followTab(saved);
              setJustAdded(addedMessage(saved, stored));
            })
          }
          onDelete={
            stored && pin !== null
              ? (id) =>
                  void attempt(() => collection.remove(id), "Couldn't delete that pin. Try again.").then((ok) => {
                    if (!ok) return;
                    toList();
                    setUndo(pin);
                  })
              : undefined
          }
          onDuplicate={stored ? (copy) => go({ name: "form", pin: copy, stored: false }) : undefined}
          onShare={(shared) =>
            drawPinCard(shared, progressFor(collection.pins, shared.series)).then(async (card) => {
              await saveFile(card, `${fileSafe(shared.name)}.png`);
            })
          }
          onCancel={toList}
          checkDuplicates={view.fresh === true}
          onOpenPin={(id) => go({ name: "form", pin: collection.pins.find((p) => p.id === id) ?? null, stored: true })}
          onMarkGotIt={(wanted) => {
            toList();
            setTab("wishlist");
            setGotIt(wanted);
          }}
        />
      );
    }

    if (tab === "trade") {
      return (
        <>
          <TradeScreen
            pins={collection.pins}
            view={collection.view}
            onView={(next) => void attempt(() => collection.setView(next), "Couldn't change the view. Try again.")}
            onOpen={(id) => go({ name: "form", pin: collection.pins.find((p) => p.id === id) ?? null, stored: true })}
            onCopy={(text) => navigator.clipboard.writeText(text)}
            onShare={async (shared) => {
              const cards = await drawTradeCards(shared);
              await saveFiles(cards.map((card, index) => ({ blob: card, filename: `for-trade-${index + 1}.png` })));
            }}
          />
          <TabBar active={tab} onChange={setTab} />
        </>
      );
    }

    if (tab === "stats") {
      return (
        <>
          <StatsScreen
            pins={collection.pins}
            display={collection.display}
            onDisplayCurrency={(currency) =>
              void attempt(() => collection.setDisplayCurrency(currency), "Couldn't change the currency. Try again.")
            }
            onOpen={(id) => go({ name: "form", pin: collection.pins.find((p) => p.id === id) ?? null, stored: true })}
          />
          <TabBar active={tab} onChange={setTab} />
        </>
      );
    }

    if (tab === "sets") {
      return (
        <>
          <SetsScreen
            pins={collection.pins}
            openName={openSet}
            onOpenName={setOpenSet}
            onOpen={(id) => go({ name: "form", pin: collection.pins.find((p) => p.id === id) ?? null, stored: true })}
          />
          <TabBar active={tab} onChange={setTab} />
        </>
      );
    }

    return (
      <>
        <CollectionScreen
          scope={tab === "wishlist" ? "want" : "own"}
          pins={collection.pins}
          display={collection.display}
          onDisplayCurrency={(currency) =>
            void attempt(() => collection.setDisplayCurrency(currency), "Couldn't change the currency. Try again.")
          }
          onOpen={(id) => go({ name: "form", pin: collection.pins.find((p) => p.id === id) ?? null, stored: true })}
          onAdd={() => go({ name: "form", pin: tab === "wishlist" ? newPin({ isOwned: false }) : null, stored: false, fresh: true })}
          onBackup={() => go({ name: "backup" })}
          backupNudge={backupNudge(collection.pins, collection.lastExportedAt, new Date(), sync)}
          onCurrency={() => go({ name: "currency" })}
          onGotIt={(pin) => {
            setProblem(null);
            setJustAdded(null);
            setGotIt(pin);
          }}
          view={collection.view}
          onView={(view) => void attempt(() => collection.setView(view), "Couldn't change the view. Try again.")}
          onWhatsNew={() => {
            void collection.markVersionSeen().catch(() => undefined);
            go({ name: "whatsnew" });
          }}
          toast={undo === null ? justAdded : `Deleted “${undo.name}”`}
          toastAction={undo === null ? undefined : { label: "Undo", onAction: () => putBack(undo) }}
          version={APP_VERSION}
          updateNote={collection.lastSeenVersion === APP_VERSION ? null : `Updated to version ${APP_VERSION}. See what's new`}
        />
        <TabBar active={tab} onChange={setTab} />
        {gotIt !== null && (
          <GotItSheet
            pin={gotIt}
            defaultCurrency={collection.lastEntryCurrency}
            sources={facetValues(collection.pins, "source")}
            today={localDate(new Date())}
            onSave={(details) => saveGotIt(gotIt, details)}
            onCancel={() => setGotIt(null)}
          />
        )}
      </>
    );
  };

  return (
    <>
      {problem !== null && <ErrorNotice message={problem} />}
      {renderScreen()}
      {view.name === "list" &&
        sync.status === "off" &&
        shouldShowSafetyNotice({
          pinCount: collection.pins.length,
          lastExportedAt: collection.lastExportedAt,
          seen: collection.safetyNoticeSeen,
        }) && (
          <SafetyNotice
            onBackup={() => {
              void collection.markSafetyNoticeSeen().catch(() => undefined);
              go({ name: "backup" });
            }}
            onDismiss={() => void collection.markSafetyNoticeSeen().catch(() => undefined)}
          />
        )}
      {undo !== null && view.name === "list" && tab !== "collection" && tab !== "wishlist" && (
        <p role="status" className="toast undo">
          {`Deleted “${undo.name}”`}
          <button type="button" onClick={() => putBack(undo)}>
            Undo
          </button>
        </p>
      )}
    </>
  );
};
