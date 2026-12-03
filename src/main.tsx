import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./pages.css";
import "./extras.css";

// The service worker only ships in the production build so dev stays uncached, and it is
// skipped inside the Android shell, which already ships its assets with the app.
const packagedApp = "LedgerAndroid" in window;
if (import.meta.env.PROD && !packagedApp && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
