import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react()],
  build: {
    // Mapbox alone is about 1.6 MB before compression; nothing to act on.
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      // Separate files, so returning visitors keep them cached when our code
      // changes. React needs its own: otherwise code it shares with Mapbox ends
      // up in the Mapbox file and every page loads that (scripts/check-build.mjs).
      output: { manualChunks: { react: ["react", "react-dom"], mapbox: ["mapbox-gl"] } },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
