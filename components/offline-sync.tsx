"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "@/i18n/routing";
import { OfflineBanner, btn } from "@/components/ui";
import { PAGES_CACHE, clearRefused, queueState, setUser, sync } from "@/lib/offline";

const online = {
  subscribe: (cb: () => void) => {
    window.addEventListener("online", cb);
    window.addEventListener("offline", cb);
    return () => {
      window.removeEventListener("online", cb);
      window.removeEventListener("offline", cb);
    };
  },
  get: () => navigator.onLine,
};
const EMPTY = { pending: 0, refused: 0 };

/** Worker app: sends the queued scans whenever the network is back and says what is waiting. */
export function OfflineSync({ user }: { user: string }) {
  const t = useTranslations("common");
  const router = useRouter();
  const isOnline = useSyncExternalStore(online.subscribe, online.get, () => true);
  const { pending, refused } = useSyncExternalStore(queueState.subscribe, queueState.get, () => EMPTY);

  useEffect(() => {
    // Development rebuilds files under the same names, which a file cache would freeze.
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {});
    const run = async () => {
      const before = queueState.get().pending;
      await sync();
      if (before > 0 && queueState.get().pending === 0) router.refresh();
    };
    setUser(user).then(run, (err) => console.error("offline queue", err));
    const timer = setInterval(() => queueState.get().pending > 0 && run(), 20_000);
    window.addEventListener("online", run);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", run);
    };
  }, [user, router]);

  if (isOnline && !pending && !refused) return null;
  return (
    <div className="space-y-2 px-4 pt-3" role="status">
      {(!isOnline || pending > 0) && <OfflineBanner count={pending} online={isOnline} />}
      {refused > 0 && (
        <div className="flex items-center gap-3 rounded-mcard bg-grade-e-bg px-4 py-3 font-semibold text-grade-e-fg">
          <span className="flex-1">{t("syncRefused", { count: refused })}</span>
          <button type="button" onClick={clearRefused} className={btn("secondary", "sm")}>{t("understood")}</button>
        </div>
      )}
    </div>
  );
}

/** Worker home: saves the pages needed without a signal (at most every 20 minutes), with the files they load. */
export function SavePages({ events }: { events: string[] }) {
  const locale = useLocale();
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("caches" in window)) return;
    const KEY = `offline-pages-${locale}`;
    const list = events.join();
    const [at, saved] = (sessionStorage.getItem(KEY) ?? "0|").split("|");
    if (saved === list && Date.now() - Number(at) < 20 * 60_000) return;
    let stop = false;
    (async () => {
      const cache = await caches.open(PAGES_CACHE);
      const paths = ["", "/scan", "/scan?mode=return", "/pick", ...events.flatMap((e) => [`/pick?event=${e}`, `/scan?mode=pick&event=${e}`, `/scan?mode=dispatch&event=${e}`])];
      const files = new Set<string>();
      for (const p of paths) {
        if (stop) return;
        const url = `/${locale}/w${p}`;
        const page = await fetch(url);
        if (!page.ok || page.redirected) return; // signed out meanwhile
        (await page.clone().text()).match(/static\/(?:chunks|css|media)\/[^"'\\\s)]+/g)?.forEach((f) => files.add(f));
        await cache.put(url, page);
      }
      // Fetched through the service worker, which keeps a copy.
      await navigator.serviceWorker?.ready;
      await Promise.all([...files].map((f) => fetch(`/_next/${f}`)));
      await fetch("/zxing/zxing_reader.wasm");
      sessionStorage.setItem(KEY, `${Date.now()}|${list}`);
    })().catch(() => {}); // the network went away: the next visit tries again
    return () => {
      stop = true;
    };
  }, [locale, events]);
  return null;
}

/** Login page: the saved pages belong to whoever signed out. Queued scans stay, under their worker's name. */
export function ForgetPages() {
  useEffect(() => {
    if ("caches" in window) caches.delete(PAGES_CACHE).catch(() => {});
    sessionStorage.clear();
  }, []);
  return null;
}
