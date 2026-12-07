import type { Repo } from "./storage/repo";
import { CollectionScreen } from "./ui/CollectionScreen";
import { useCollection } from "./ui/useCollection";

export const App = ({ repo }: { repo: Repo }) => {
  const collection = useCollection(repo);
  if (!collection.loaded) return null;
  return (
    <CollectionScreen
      pins={collection.pins}
      display={collection.display}
      onDisplayCurrency={(currency) => void collection.setDisplayCurrency(currency)}
      onOpen={() => {}}
      onAdd={() => {}}
      onBackup={() => {}}
      onCurrency={() => {}}
    />
  );
};
