import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the packaged renderer loads from file:// correctly.
  base: "./",
  build: { outDir: "dist" },
});
