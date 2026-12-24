// Dates as dd/mm/yyyy with Western digits in every language, in the warehouse's time zone.
const TZ = "Africa/Tunis";
const tag = (locale: string) => (locale === "ar" ? "ar-TN-u-nu-latn" : locale === "en" ? "en-GB" : "fr-FR");

export function day(d: Date | string, locale: string, weekday = false) {
  const s = new Intl.DateTimeFormat(tag(locale), {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(weekday && { weekday: "long" }),
  }).format(new Date(d));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const time = (d: Date | string) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(d));

/** LOC-A-R03-L2-S4 → A-R03-L2-S4: the design shows slot codes without the label prefix. */
export const shortLoc = (code: string) => code.replace(/^LOC-/, "");
