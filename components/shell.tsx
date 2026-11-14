"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import {
  Bell, Boxes, CalendarDays, ClipboardCheck, FileText, Languages, LayoutDashboard, LogOut, Map, Package,
  Palette, Ruler, Search, Settings, Smartphone, TriangleAlert, Warehouse, Wrench, type LucideIcon,
} from "lucide-react";
import { Link, usePathname, useRouter } from "@/i18n/routing";
import { Avatar, cn } from "@/components/ui";
import { signOut } from "@/lib/actions";
import { EVENTS } from "@/lib/data";
import type { Database } from "@/lib/supabase/database.types";
import type fr from "@/messages/fr.json";

type AppRole = Database["public"]["Enums"]["app_role"];

type NavKey = keyof typeof fr.nav;
type Item = { key: NavKey; icon: LucideIcon; href?: string; match?: string; badge?: number };

const NAV: { group: NavKey; items: Item[] }[] = [
  { group: "overview", items: [{ key: "dashboard", icon: LayoutDashboard, href: "/dashboard" }] },
  {
    group: "warehouse",
    items: [
      { key: "map", icon: Map, href: "/map" },
      { key: "racks", icon: Warehouse, href: "/racks", match: "/racks" },
      { key: "units", icon: Package, href: "/units/CE-MIR-000198", match: "/units" },
    ],
  },
  {
    group: "events",
    items: [
      { key: "events", icon: CalendarDays, href: `/events/${EVENTS.benSalah.id}`, match: "/events" },
      { key: "kits", icon: Boxes },
    ],
  },
  { group: "materials", items: [{ key: "materials", icon: Ruler, href: "/materials" }] },
  {
    group: "workshop",
    items: [
      { key: "inspections", icon: ClipboardCheck, href: "/inspections", badge: 14 },
      { key: "repairs", icon: Wrench },
    ],
  },
  {
    group: "reports",
    items: [
      { key: "report", icon: FileText, href: `/events/${EVENTS.trabelsi.id}/report` },
      { key: "exceptions", icon: TriangleAlert },
    ],
  },
  { group: "settings", items: [{ key: "settings", icon: Settings }] },
];

export function Sidebar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  // The longest matching prefix is the active item.
  const active = NAV.flatMap((g) => g.items)
    .filter((i) => i.href && pathname.startsWith(i.match ?? i.href))
    .sort((a, b) => (b.match ?? b.href)!.length - (a.match ?? a.href)!.length)[0]?.key;

  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-border bg-surface lg:flex">
      <div className="flex items-center gap-3 px-5 py-5">
        <span className="grid size-9 place-items-center rounded-control bg-primary text-[13px] font-bold text-white">CS</span>
        <div className="leading-tight">
          <div className="font-bold">Concorde Stock</div>
          <div className="text-[12px] text-faint">Concorde Events</div>
        </div>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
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
                    {!href && <span className="text-[11px] text-faint">{t("soon")}</span>}
                  </>
                );
                const cls = "flex h-9 items-center gap-3 rounded-control px-3 font-medium";
                return (
                  <li key={key}>
                    {href ? (
                      <Link
                        href={href}
                        aria-current={active === key ? "page" : undefined}
                        className={cn(cls, active === key ? "bg-primary-soft text-primary" : "text-muted hover:bg-bg hover:text-text")}
                      >
                        {inner}
                      </Link>
                    ) : (
                      <span className={cn(cls, "cursor-default text-faint/80")} aria-disabled>
                        {inner}
                      </span>
                    )}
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

export function LanguageSwitch({ className }: { className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const t = useTranslations("common");
  const other = locale === "ar" ? "fr" : "ar";
  return (
    <Link href={pathname} locale={other} className={cn("inline-flex items-center gap-1.5 font-semibold", className)} aria-label={t("language")}>
      <Languages className="size-4" aria-hidden />
      {other === "ar" ? "العربية" : "Français"}
    </Link>
  );
}

export function TopBar({ user, today }: { user: { name: string; role: AppRole }; today: string }) {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-border bg-surface/95 px-6 backdrop-blur">
      <form
        role="search"
        className="relative w-full max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          const code = q.trim().toUpperCase();
          // ponytail: exact unit codes only; item and location search come with the catalogue screen.
          if (code.startsWith("CE-")) router.push(`/units/${code}`);
        }}
      >
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="h-10 w-full rounded-control border border-border bg-bg ps-9 pe-3 placeholder:text-faint focus:bg-surface focus:outline-2 focus:outline-primary"
        />
      </form>
      <div className="ms-auto flex items-center gap-5 text-muted">
        <span className="hidden items-center gap-1.5 md:inline-flex">
          <CalendarDays className="size-4" aria-hidden />
          <span className="tabular-nums">{today}</span>
        </span>
        <LanguageSwitch className="hover:text-text" />
        <button type="button" className="relative grid size-9 place-items-center rounded-control hover:bg-bg" aria-label={t("notifications")}>
          <Bell className="size-5" aria-hidden />
          <span className="absolute end-2 top-2 size-2 rounded-full bg-grade-e ring-2 ring-surface" />
        </button>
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
