import { createRoot } from "react-dom/client";
import AgentVault from "./AgentVault";
import { seedArtifacts } from "../lib/seed-artifacts";
import { registerPwa } from "./register-pwa";
import "./globals.css";

createRoot(document.getElementById("root")!).render(
  <AgentVault initialArtifacts={seedArtifacts} localOnly />
);
if (import.meta.env.PROD) registerPwa();
