import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/tiro-devanagari-hindi/400.css";
import "@fontsource-variable/anek-devanagari";
import "@fontsource-variable/noto-sans-devanagari";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "@fontsource/baloo-2/800.css";
import "@fontsource/kalam/400.css";
import "./landing.css";
import Landing from "./Landing";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
