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
      // Its own file, so returning visitors keep it cached when our code changes.
      output: { manualChunks: { mapbox: ["mapbox-gl"] } },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
