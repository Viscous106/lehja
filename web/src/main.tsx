import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/anek-devanagari";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "@fontsource/baloo-2/800.css";
import "@fontsource/kalam/400.css";
import "./styles.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
