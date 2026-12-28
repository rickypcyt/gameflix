import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Página web: la interfaz de la app con datos de ejemplo. Se compila en docs/, que sirve GitHub Pages.
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [react()],
  build: { outDir: "../docs", emptyOutDir: true },
});
