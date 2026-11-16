import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  // Inspection photos travel through a server action (compressed on the phone to about 200 KB each).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};

export default createNextIntlPlugin()(nextConfig);
