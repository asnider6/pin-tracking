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
        name: "My Pins",
        short_name: "My Pins",
        description: "A personal ledger for a Disney pin collection.",
        display: "standalone",
        start_url: "/",
        scope: "/",
        background_color: "#14173a",
        theme_color: "#14173a",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,png,svg,webmanifest}"],
        // The backup API is never the app shell and is never cached: it always goes to the network.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  test: { include: ["src/**/*.test.{ts,tsx}", "worker/**/*.test.ts"], environment: "node" },
});
