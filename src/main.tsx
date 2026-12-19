import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { installExternalLinkGuard } from "./lib/external-links";
import { applyTheme, readCachedTheme } from "./lib/theme";
import "./styles/app.css";

applyTheme(readCachedTheme());
installExternalLinkGuard();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
