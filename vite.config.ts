import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["apple-touch-icon.png"],
      manifest: {
        name: "Pin Ledger",
        short_name: "Pin Ledger",
        description: "A personal ledger for a Disney pin collection.",
        display: "standalone",
        start_url: "/",
        scope: "/",
        background_color: "#eef0f6",
        theme_color: "#2b4fd8",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: { globPatterns: ["**/*.{js,css,html,woff2,png,svg,webmanifest}"] },
    }),
  ],
  test: { include: ["src/**/*.test.{ts,tsx}"], environment: "node" },
});
