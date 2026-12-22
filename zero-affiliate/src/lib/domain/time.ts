/**
 * 날짜 규칙
 * - 화면 표시는 한국 시간(UTC+9)
 * - OKX 일별 집계는 UTC+8 (공식 문서: "Business-day aggregation ... remain based on UTC+8")
 *   → OKX의 "오늘"은 한국 시간 01:00에 시작한다.
 * 날짜는 모두 'YYYY-MM-DD' 문자열(집계일 라벨)로 다룬다.
 */
export const DAY_MS = 86_400_000;
export const OKX_OFFSET_MS = 8 * 3_600_000;
export const KST_OFFSET_MS = 9 * 3_600_000;

export function okxBusinessDate(ts: number): string {
  return new Date(ts + OKX_OFFSET_MS).toISOString().slice(0, 10);
}

/** 집계일이 시작되는 실제 시각(UTC ms) */
export function okxBusinessDayStart(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) - OKX_OFFSET_MS;
}

/** begin/end 파라미터용: 서버가 UTC 달력 날짜만 뽑아 쓰므로 원하는 라벨의 UTC 자정을 보낸다. */
export function okxDateParam(date: string): string {
  return String(Date.parse(`${date}T00:00:00Z`));
}

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

export function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function isDateLabel(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

export const monthOf = (date: string) => date.slice(0, 7);
export const monthStart = (month: string) => `${month}-01`;

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export function monthEnd(month: string): string {
  return addDays(monthStart(addMonths(month, 1)), -1);
}

/** 월요일 시작 */
export function weekStart(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((dow + 6) % 7));
}

export function formatKst(ts: number, opts: { seconds?: boolean; dateOnly?: boolean } = {}): string {
  const s = new Date(ts + KST_OFFSET_MS).toISOString();
  if (opts.dateOnly) return s.slice(0, 10);
  return `${s.slice(0, 10)} ${s.slice(11, opts.seconds ? 19 : 16)}`;
}
