import { defineRouting } from "next-intl/routing";
import { createNavigation } from "next-intl/navigation";

// ponytail: en is not drawn in the design yet; add "en" here + messages/en.json (missing keys fall back to fr).
export const routing = defineRouting({ locales: ["fr", "ar"], defaultLocale: "fr" });

export const { Link, redirect, usePathname, useRouter } = createNavigation(routing);
