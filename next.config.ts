import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// `npm run tunnel` serves the dev server on a random https://….trycloudflare.com address so an
// iPhone can open the camera. Allowed in development only: anyone can create such an address.
const tunnel = process.env.NODE_ENV === "development" ? ["*.trycloudflare.com"] : [];

// `npm run dev` gets a local D1 and R2 (.wrangler/), described by wrangler.jsonc.
if (process.env.NODE_ENV === "development") initOpenNextCloudflareForDev();

const nextConfig: NextConfig = {
  allowedDevOrigins: tunnel,
  // Inspection photos travel through a server action (compressed on the phone to about 200 KB each).
  experimental: { serverActions: { bodySizeLimit: "4mb", allowedOrigins: tunnel } },
};

export default createNextIntlPlugin()(nextConfig);
