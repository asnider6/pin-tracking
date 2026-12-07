import { useState } from "react";
import type { Pin } from "./domain/pin";
import type { Repo } from "./storage/repo";
import { CollectionScreen } from "./ui/CollectionScreen";
import { needsBackup } from "./domain/backup";
import { BackupScreen } from "./ui/BackupScreen";
import { CurrencyScreen } from "./ui/CurrencyScreen";
import { PinForm } from "./ui/PinForm";
import { useCollection } from "./ui/useCollection";

/** `stored` tells the form whether the pin already exists (edit) or is new, e.g. a fresh duplicate. */
type View =
  | { readonly name: "list" }
  | { readonly name: "backup" }
  | { readonly name: "currency" }
  | { readonly name: "form"; readonly pin: Pin | null; readonly stored: boolean };

export const App = ({ repo }: { repo: Repo }) => {
  const collection = useCollection(repo);
  const [view, setView] = useState<View>({ name: "list" });
  const toList = () => setView({ name: "list" });

  if (!collection.loaded) return null;

  if (view.name === "backup") {
    return (
      <BackupScreen
        pins={collection.pins}
        lastExportedAt={collection.lastExportedAt}
        onImport={collection.replaceAll}
        onExported={collection.setLastExportedAt}
        onBack={toList}
      />
    );
  }

  if (view.name === "currency") {
    return <CurrencyScreen rate={collection.display.rate} onSaveRate={collection.setRate} onBack={toList} />;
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
        onSave={(saved) => void collection.save(saved).then(toList)}
        onDelete={stored && pin !== null ? (id) => void collection.remove(id).then(toList) : undefined}
        onDuplicate={stored ? (copy) => setView({ name: "form", pin: copy, stored: false }) : undefined}
        onCancel={toList}
      />
    );
  }

  return (
    <CollectionScreen
      pins={collection.pins}
      display={collection.display}
      onDisplayCurrency={(currency) => void collection.setDisplayCurrency(currency)}
      onOpen={(id) => setView({ name: "form", pin: collection.pins.find((p) => p.id === id) ?? null, stored: true })}
      onAdd={() => setView({ name: "form", pin: null, stored: false })}
      onBackup={() => setView({ name: "backup" })}
      backupNudge={needsBackup(collection.pins, collection.lastExportedAt) ? "You've changed things since your last backup." : null}
      onCurrency={() => setView({ name: "currency" })}
    />
  );
};
