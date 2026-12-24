import { getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader, Progress, btn, field } from "@/components/ui";
import { Link } from "@/i18n/routing";
import { addRack, setCapacity } from "@/lib/actions";
import { shortLoc } from "@/lib/format";
import { createClient, getStaff } from "@/lib/supabase/server";

/** Racks and slots: add a rack with its slots, change what a slot holds, print slot labels. */
export default async function LocationsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ rack?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { rack: open } = await searchParams;
  const supabase = await createClient();
  const staff = await getStaff();
  const [{ data: locs }, { data: fill }] = await Promise.all([
    supabase.from("location").select("id, code, kind, name, capacity, parent_id, sort").in("kind", ["zone", "rack", "level", "slot", "floor"]).order("sort").order("code").limit(5000),
    supabase.from("location_fill").select("location_id, units").limit(5000),
  ]);
  const t = await getTranslations("locations");
  const canManage = ["admin", "manager"].includes(staff?.role ?? "");
  const used = new Map((fill ?? []).map((f) => [f.location_id, f.units ?? 0]));
  const children = new Map<string, NonNullable<typeof locs>>();
  for (const l of locs ?? []) if (l.parent_id) children.set(l.parent_id, [...(children.get(l.parent_id) ?? []), l]);
  const under = (id: string) => children.get(id) ?? [];

  const place = (s: NonNullable<typeof locs>[number]) => (
    <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="code w-32 font-semibold">{shortLoc(s.code)}</span>
      <span className="min-w-20 flex-1"><Progress value={used.get(s.id) ?? 0} max={s.capacity ?? 0} /></span>
      <span className="tabular-nums text-muted">{used.get(s.id) ?? 0}/{s.capacity ?? "—"}</span>
      {canManage && (
        <ActionForm key={s.capacity} action={setCapacity} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="location" value={s.id} />
          <input name="capacity" type="number" min={1} max={10000} required defaultValue={s.capacity ?? ""} aria-label={t("capacityOf", { code: shortLoc(s.code) })} className={field("md", "w-20 tabular-nums")} />
          <button type="submit" className={btn("ghost")}>{t("save")}</button>
        </ActionForm>
      )}
    </li>
  );
  const labels = (slots: { code: string }[]) => <Link href={`/labels?codes=${slots.map((s) => s.code).join(",")}`} className="font-semibold text-primary hover:underline">{t("print")}</Link>;

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {(locs ?? []).filter((z) => z.kind === "zone").map((zone) => {
          const racks = under(zone.id).filter((l) => l.kind === "rack");
          const floor = under(zone.id).filter((l) => l.kind === "floor");
          return (
            <Card key={zone.id} title={`${shortLoc(zone.code)} · ${zone.name ?? ""}`} action={floor.length > 0 && labels(floor)}>
              {racks.map((rack) => {
                const slots = under(rack.id).flatMap((l) => under(l.id));
                return (
                  <details key={rack.id} open={open === rack.code} className="border-t border-border py-2">
                    <summary className="flex cursor-pointer items-center gap-3">
                      <span className="code font-semibold">{shortLoc(rack.code)}</span>
                      <span className="flex-1 text-muted">{t("slots", { n: slots.length })}</span>
                      <span className="tabular-nums text-muted">{slots.reduce((a, s) => a + (used.get(s.id) ?? 0), 0)}/{slots.reduce((a, s) => a + (s.capacity ?? 0), 0)}</span>
                    </summary>
                    <div className="my-3 flex gap-4"><Link href={`/racks?rack=${rack.code}`} className="font-semibold text-primary hover:underline">{t("view")}</Link>{labels(slots)}</div>
                    <ul className="space-y-2">{slots.map(place)}</ul>
                  </details>
                );
              })}
              {floor.length > 0 && <ul className="space-y-2">{floor.map(place)}</ul>}
              {canManage && racks.length > 0 && (
                <ActionForm action={addRack} className="mt-2 flex flex-wrap items-end gap-3 border-t border-border pt-4" done={t("added")}>
                  <input type="hidden" name="zone" value={zone.id} />
                  {([["levels", 3, 10], ["slots", 4, 20], ["capacity", 24, 10000]] as const).map(([k, v, max]) => (
                    <label key={k} className="grid gap-1.5"><span className="label">{t(`f.${k}`)}</span><input name={k} type="number" min={1} max={max} required defaultValue={v} className={field("md", "w-24 tabular-nums")} /></label>
                  ))}
                  <button type="submit" className={btn("secondary")}>{t("addRack")}</button>
                </ActionForm>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
