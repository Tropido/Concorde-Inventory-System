import type { MetadataRoute } from "next";

/** Lets workers add the phone app to the Home Screen (iPhone: Share › Add to Home Screen) and open it full screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Concorde Stock",
    short_name: "Concorde Stock",
    start_url: "/w",
    scope: "/",
    display: "standalone",
    background_color: "#f4f5f2",
    theme_color: "#1f5c45",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
