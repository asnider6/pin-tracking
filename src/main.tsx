import { createRoot } from "react-dom/client";
import "./styles.css";
import { App } from "./App";
import { openRepo } from "./storage/repo";

const root = document.getElementById("root");
if (root) {
  const mount = createRoot(root);
  void openRepo().then((repo) => mount.render(<App repo={repo} />));
}
