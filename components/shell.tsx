"use client";

import { useLocale, useTranslations } from "next-intl";
import { useLayoutEffect, useRef, useState } from "react";
import {
  Bell, Boxes, CalendarDays, ClipboardCheck, Languages, LayoutDashboard, LogOut, Map, MapPinned, Package,
  Palette, Ruler, Search, Settings, Smartphone, TriangleAlert, Warehouse, Wrench, type LucideIcon,
} from "lucide-react";
import { Link, usePathname, useRouter } from "@/i18n/routing";
import { LinkPending } from "@/components/motion";
import { Avatar, cn } from "@/components/ui";
import { signOut } from "@/lib/actions";
import type { Database } from "@/lib/supabase/database.types";
import type fr from "@/messages/fr.json";

type AppRole = Database["public"]["Enums"]["app_role"];

type NavKey = keyof typeof fr.nav;
type Item = { key: NavKey; icon: LucideIcon; href: string; match?: string; badge?: number };

const NAV: { group: NavKey; items: Item[] }[] = [
  { group: "overview", items: [{ key: "dashboard", icon: LayoutDashboard, href: "/dashboard" }] },
  {
    group: "warehouse",
    items: [
      { key: "map", icon: Map, href: "/map" },
      { key: "racks", icon: Warehouse, href: "/racks" },
      { key: "locations", icon: MapPinned, href: "/locations" },
      { key: "catalog", icon: Package, href: "/catalog", match: "/catalog" },
    ],
  },
  {
    group: "events",
    items: [
      { key: "events", icon: CalendarDays, href: "/events" },
      { key: "kits", icon: Boxes, href: "/kits" },
    ],
  },
  { group: "materials", items: [{ key: "materials", icon: Ruler, href: "/materials" }] },
  {
    group: "workshop",
    items: [
      { key: "inspections", icon: ClipboardCheck, href: "/inspections" },
      { key: "repairs", icon: Wrench, href: "/repairs" },
    ],
  },
  { group: "reports", items: [{ key: "exceptions", icon: TriangleAlert, href: "/exceptions" }] },
  { group: "settings", items: [{ key: "settings", icon: Settings, href: "/settings" }] },
];

/**
 * M02: one highlight slides between nav items. It moves on the click itself (the latest intent),
 * while aria-current stays on the page actually shown until the navigation lands. Before the first
 * measure (server render, no JS) the active link draws its own highlight, so nothing depends on it.
 */
function useNavIndicator(target: string | undefined) {
  const nav = useRef<HTMLElement>(null);
  const [box, setBox] = useState<{ top: number; height: number; animate: boolean } | null>(null);
  useLayoutEffect(() => {
    const measure = (animate: boolean) => {
      const el = target ? nav.current?.querySelector<HTMLElement>(`[data-nav="${target}"]`) : null;
      setBox((prev) => (el ? { top: el.offsetTop, height: el.offsetHeight, animate: animate && prev != null } : null));
    };
    measure(true);
    // Fonts and zoom change item heights: measure again without animating.
    const ro = new ResizeObserver(() => measure(false));
    if (nav.current) ro.observe(nav.current);
    return () => ro.disconnect();
  }, [target]);
  return { nav, box };
}

export function Sidebar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  // The longest matching prefix is the active item.
  const active = NAV.flatMap((g) => g.items)
    .filter((i) => pathname.startsWith(i.match ?? i.href))
    .sort((a, b) => (b.match ?? b.href).length - (a.match ?? a.href).length)[0]?.key;
  // The item just clicked, until the route changes (then `active` is the truth again).
  const [going, setGoing] = useState<{ key: NavKey; from: string } | null>(null);
  const target = going && going.from === pathname ? going.key : active;
  const { nav, box } = useNavIndicator(target);

  return (
    <aside className="sticky top-0 hidden h-dvh print:!hidden w-64 shrink-0 flex-col border-e border-border bg-surface lg:flex">
      <div className="flex items-center gap-3 px-5 py-5">
        <span className="grid size-9 place-items-center rounded-control bg-primary text-[13px] font-bold text-white">CS</span>
        <div className="leading-tight">
          <div className="font-bold">Concorde Stock</div>
          <div className="text-[12px] text-faint">Concorde Events</div>
        </div>
      </div>
      <nav ref={nav} className="relative isolate flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {box && (
          <span
            aria-hidden
            className={cn(
              "nav-indicator absolute inset-x-3 top-0 -z-10 rounded-control bg-primary-soft",
              box.animate && "transition-[translate,height] duration-[var(--t-ui)] ease-[var(--ease-out)]",
            )}
            style={{ translate: `0 ${box.top}px`, height: box.height }}
          />
        )}
        {NAV.map(({ group, items }) => (
          <div key={group}>
            <div className="label px-3 pb-1.5">{t(group)}</div>
            <ul className="space-y-0.5">
              {items.map(({ key, icon: Icon, href, badge }) => {
                const inner = (
                  <>
                    <Icon className="size-[18px] shrink-0" aria-hidden />
                    <span className="flex-1 truncate">{t(key)}</span>
                    {badge != null && (
                      <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-white">{badge}</span>
                    )}
                    <LinkPending />
                  </>
                );
                const cls = "flex h-9 items-center gap-3 rounded-control px-3 font-medium transition-colors duration-[var(--t-fast)]";
                const lit = target === key;
                return (
                  <li key={key}>
                    <Link
                        href={href}
                        data-nav={key}
                        aria-current={active === key ? "page" : undefined}
                        onClick={(ev) => {
                          if (!ev.metaKey && !ev.ctrlKey && !ev.shiftKey && ev.button === 0 && key !== active) setGoing({ key, from: pathname });
                        }}
                        className={cn(cls, lit ? cn("text-primary", !box && "bg-primary-soft") : "text-muted hover:bg-bg hover:text-text")}
                      >
                        {inner}
                      </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="space-y-0.5 border-t border-border p-3">
        <Link href="/w" className="flex h-9 items-center gap-3 rounded-control px-3 font-medium text-muted hover:bg-bg hover:text-text">
          <Smartphone className="size-[18px]" aria-hidden /> {t("workerApp")}
        </Link>
        <Link
          href="/design-system"
          className={cn(
            "flex h-9 items-center gap-3 rounded-control px-3 font-medium",
            pathname === "/design-system" ? "bg-primary-soft text-primary" : "text-muted hover:bg-bg hover:text-text",
          )}
        >
          <Palette className="size-[18px]" aria-hidden /> {t("designSystem")}
        </Link>
      </div>
    </aside>
  );
}

const LANGUAGES = { fr: "Français", ar: "العربية", en: "English" };

export function LanguageSwitch({ className }: { className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("common");
  return (
    <label className={cn("inline-flex items-center gap-1.5 font-semibold", className)}>
      <Languages className="size-4 shrink-0" aria-hidden />
      <select value={locale} aria-label={t("language")} onChange={(e) => router.replace(pathname + location.search, { locale: e.target.value as typeof locale })} className="cursor-pointer bg-transparent">
        {Object.entries(LANGUAGES).map(([code, name]) => <option key={code} value={code} className="text-text">{name}</option>)}
      </select>
    </label>
  );
}

export function TopBar({ user, today, alerts }: { user: { name: string; role: AppRole }; today: string; alerts: number }) {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <header className="sticky top-0 z-20 flex h-16 print:hidden items-center gap-4 border-b border-border bg-surface/95 px-6 backdrop-blur">
      <form
        role="search"
        className="relative w-full max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          const raw = q.trim();
          if (!raw) return;
          const upper = raw.toUpperCase();
          if (/^CE-[A-Z]{3}-\d{6}$/.test(upper)) router.push(`/units/${upper}`);
          else if (/^LOC-[A-Z0-9]+-R\d+$/i.test(upper)) router.push(`/racks?rack=${upper}`);
          else if (upper.startsWith("LOC-")) router.push("/map");
          else router.push(`/catalog?q=${encodeURIComponent(raw)}`);
        }}
      >
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="h-10 w-full rounded-control border border-control bg-bg ps-9 pe-3 placeholder:text-faint transition-colors focus:border-primary focus:bg-surface focus:outline-2 focus:outline-offset-0 focus:outline-primary"
        />
      </form>
      <div className="ms-auto flex items-center gap-5 text-muted">
        <span className="hidden items-center gap-1.5 md:inline-flex">
          <CalendarDays className="size-4" aria-hidden />
          <span className="tabular-nums">{today}</span>
        </span>
        <LanguageSwitch className="hover:text-text" />
        <Link href="/exceptions" className="relative grid size-9 place-items-center rounded-control hover:bg-bg" aria-label={t("notifications", { n: alerts })}>
          <Bell className="size-5" aria-hidden />
          {alerts > 0 && <span className="absolute end-2 top-2 size-2 rounded-full bg-grade-e ring-2 ring-surface" />}
        </Link>
        <div className="flex items-center gap-2.5">
          <Avatar name={user.name} />
          <div className="hidden leading-tight xl:block">
            <div className="font-semibold text-text">{user.name}</div>
            <div className="text-[12px] text-faint">{t(`role.${user.role}`)}</div>
          </div>
          <form action={signOut}>
            <input type="hidden" name="locale" value={locale} />
            <button type="submit" className="grid size-9 place-items-center rounded-control hover:bg-bg hover:text-text" aria-label={t("signOut")} title={t("signOut")}>
              <LogOut className="size-[18px] rtl:-scale-x-100" aria-hidden />
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
