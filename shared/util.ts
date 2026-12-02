export const isTime = (s: unknown): s is string => typeof s === "string" && /^\d{2}:\d{2}$/.test(s);

export const num = (v: unknown): number | null => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Minutes between two (day, time) pairs. */
export const mins = (d1: string, t1: string, d2: string, t2: string) =>
  Math.round((Date.parse(d2 + "T" + t2 + ":00") - Date.parse(d1 + "T" + t1 + ":00")) / 60000);

export function fmtDur(m: number | null | undefined): string {
  if (m == null || !Number.isFinite(m) || m < 0) return "";
  const d = Math.floor(m / 1440),
    h = Math.floor((m % 1440) / 60),
    r = m % 60;
  return (
    (d ? d + " d " : "") +
    (h ? h + " h " : "") +
    (r || (!d && !h) ? String(r).padStart(h || d ? 2 : 1, "0") + " min" : "")
  ).trim();
}

export const money = (n: number) => "$ " + new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(n);

export const newId = (prefix = "a") => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export const safeUrl = (u: unknown): string | null => {
  try {
    const x = new URL(String(u));
    return x.protocol === "http:" || x.protocol === "https:" ? x.href : null;
  } catch {
    return null;
  }
};

export const validLatLng = (lat: unknown, lng: unknown) => {
  const a = num(lat),
    b = num(lng);
  return a != null && b != null && Math.abs(a) <= 90 && Math.abs(b) <= 180;
};
