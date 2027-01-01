import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { portableBank } from "./lib/skill-export.ts";
import { seedArtifacts } from "./lib/seed-artifacts.ts";

// A separate, client-only entry: no Worker bindings, auth or D1 endpoint.
export default defineConfig({
  plugins: [react(), {
    name: "agentvault-starter-bank",
    generateBundle() {
      const originals = seedArtifacts.filter(item => item.kind === "skill" && item.source === "built-in");
      this.emitFile({ type: "asset", fileName: "agentvault-skills.zip", source: portableBank(originals) });
    },
  }],
  build: { outDir: "dist-pwa", target: "es2022" },
});
