import type { ManifestOptions } from "vite-plugin-pwa";

// Web app manifest: name and icons for "add to home screen".
export const manifest: Partial<ManifestOptions> = {
  name: "Jausi",
  short_name: "Jausi",
  lang: "de",
  start_url: "/",
  display: "standalone",
  theme_color: "#613881",
  background_color: "#613881",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    {
      src: "/icon-maskable-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ],
};
