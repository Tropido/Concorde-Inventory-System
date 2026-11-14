import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "./routing";
import fr from "@/messages/fr.json";

type Tree = { [key: string]: string | Tree };

// Any key missing from a translation falls back to French (the blueprint's fallback language).
function withFallback(base: Tree, over: Tree): Tree {
  const out: Tree = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = base[k];
    out[k] = typeof v === "object" && typeof b === "object" ? withFallback(b, v) : v;
  }
  return out;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const messages = locale === "fr" ? fr : withFallback(fr, (await import(`@/messages/${locale}.json`)).default);
  return { locale, messages };
});
