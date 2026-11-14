import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { OffcutSearch } from "@/components/offcut-search";
import { Card, PageHeader, Progress } from "@/components/ui";
import { ITEMS, num } from "@/lib/data";

const STOCK: { group: "glass" | "wood" | "rolls"; rows: [string, number, string][] }[] = [
  { group: "glass", rows: [["Verre clair 4 mm", 18.4, "m²"], ["Verre clair 5 mm", 26.1, "m²"], ["Verre clair 8 mm", 9.7, "m²"], ["Miroir 5 mm", 14.2, "m²"]] },
  { group: "wood", rows: [["Chêne 18 mm", 32.5, "m²"], ["MDF 10 mm", 41, "m²"], ["Contreplaqué 15 mm", 12.8, "m²"]] },
  { group: "rolls", rows: [[ITEMS.tablecloth.fr, 220, "m"], [ITEMS.organza.fr, 12, "m"], [ITEMS.kraft.fr, 8, "m"]] },
];

const WASTE: [string, number][] = [["06", 9.2], ["07", 7.8], ["08", 8.5], ["09", 6.1], ["10", 5.4], ["11", 4.9]];

export default function MaterialsPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("materials");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <OffcutSearch />
        <div className="grid content-start gap-4">
          <Card title={t("stockTitle")}>
            {STOCK.map(({ group, rows }) => (
              <div key={group} className="mb-4 last:mb-0">
                <div className="label mb-1.5">{t(`g.${group}`)}</div>
                <ul className="space-y-1.5">
                  {rows.map(([name, qty, unit]) => (
                    <li key={name} className="flex justify-between gap-2">
                      <span className="truncate text-muted">{name}</span>
                      <span className="font-semibold tabular-nums">{num(qty, unit === "m²" ? 1 : 0)} {unit}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Card>
          <Card title={t("wasteTitle")} action={<span className="text-[12.5px] text-faint">2026</span>}>
            <ul className="space-y-2.5">
              {WASTE.map(([m, pct]) => (
                <li key={m} className="grid grid-cols-[2rem_1fr_3rem] items-center gap-3">
                  <span className="tabular-nums text-faint">{m}</span>
                  <Progress value={pct} max={10} />
                  <span className="text-end font-semibold tabular-nums">{num(pct, 1)} %</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[12.5px] text-faint">{t("wasteHint")}</p>
          </Card>
        </div>
      </div>
    </>
  );
}
