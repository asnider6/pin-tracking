import { createRoot } from "react-dom/client";
import "./styles.css";
import { App } from "./App";
import { openRepo } from "./storage/repo";
import { ErrorNotice } from "./ui/ErrorNotice";

/** Ask the browser not to evict her data under storage pressure. A refusal is fine: the backup nudge covers it. */
const requestPersistentStorage = (): Promise<boolean> => navigator.storage?.persist?.().catch(() => false) ?? Promise.resolve(false);

const root = document.getElementById("root");
if (root) {
  const mount = createRoot(root);
  void openRepo()
    .then((repo) => {
      mount.render(<App repo={repo} />);
      return requestPersistentStorage();
    })
    .catch(() =>
      mount.render(
        <ErrorNotice
          message="Couldn't open storage on this device. Close the app and open it again."
          onRetry={() => window.location.reload()}
        />,
      ),
    );
}
