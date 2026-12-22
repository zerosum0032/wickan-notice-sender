import { addDays, addMonths, diffDays, isDateLabel, monthEnd, monthOf, monthStart } from "./time";

export const PERIODS = [
  { key: "today", label: "오늘" },
  { key: "yesterday", label: "어제" },
  { key: "7d", label: "7일" },
  { key: "30d", label: "30일" },
  { key: "this_month", label: "이번 달" },
  { key: "last_month", label: "지난달" },
  { key: "custom", label: "직접 설정" },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

export interface DateRange {
  from: string;
  to: string;
}
export interface Period extends DateRange {
  key: PeriodKey;
  label: string;
  /** 진행 중인 오늘이 포함되는가 */
  includesToday: boolean;
  /** 증감률 계산에 쓰는 두 구간. 하루가 끝나지 않은 날은 제외한다. null이면 비교하지 않는다. */
  compare: { current: DateRange; previous: DateRange; label: string } | null;
}

type Params = { period?: string | string[]; from?: string | string[]; to?: string | string[] };
const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);

export function resolvePeriod(params: Params, today: string, fallback: PeriodKey = "30d"): Period {
  const raw = one(params.period);
  let key: PeriodKey = PERIODS.some((p) => p.key === raw) ? (raw as PeriodKey) : fallback;
  const yesterday = addDays(today, -1);
  let from = today;
  let to = today;

  if (key === "custom") {
    const f = one(params.from);
    const t = one(params.to);
    if (isDateLabel(f) && isDateLabel(t)) {
      [from, to] = f <= t ? [f, t] : [t, f];
      if (to > today) to = today;
      if (from > to) from = to;
    } else key = fallback;
  }
  // 7일·30일은 OKX last_7d / last_30d와 같게 "어제까지"로 끝난다.
  if (key === "yesterday") [from, to] = [yesterday, yesterday];
  if (key === "7d") [from, to] = [addDays(yesterday, -6), yesterday];
  if (key === "30d") [from, to] = [addDays(yesterday, -29), yesterday];
  if (key === "this_month") [from, to] = [monthStart(monthOf(today)), today];
  if (key === "last_month") {
    const m = addMonths(monthOf(today), -1);
    [from, to] = [monthStart(m), monthEnd(m)];
  }

  return {
    key,
    from,
    to,
    label: PERIODS.find((p) => p.key === key)!.label,
    includesToday: to >= today,
    compare: compareRange(key, from, to, today),
  };
}

function compareRange(key: PeriodKey, from: string, to: string, today: string): Period["compare"] {
  const end = to >= today ? addDays(today, -1) : to;
  if (end < from) return null; // 오늘만 선택했거나 이번 달 1일
  const current = { from, to: end };
  if (key === "this_month" || key === "last_month") {
    const prevMonth = addMonths(monthOf(from), -1);
    const prevFrom = monthStart(prevMonth);
    let prevTo = key === "last_month" ? monthEnd(prevMonth) : addDays(prevFrom, diffDays(from, end));
    if (prevTo > monthEnd(prevMonth)) prevTo = monthEnd(prevMonth);
    return {
      current,
      previous: { from: prevFrom, to: prevTo },
      label: key === "last_month" ? "전월 대비" : "전월 같은 기간 대비",
    };
  }
  const len = diffDays(from, end) + 1;
  return {
    current,
    previous: { from: addDays(from, -len), to: addDays(from, -1) },
    label: len === 1 ? "전일 대비" : `직전 ${len}일 대비`,
  };
}
