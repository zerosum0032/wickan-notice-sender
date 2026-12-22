/**
 * "0"과 "모름"을 구분하기 위한 값 타입.
 * 조회에 실패한 값은 절대 0으로 바꾸지 않는다.
 */
export type Metric =
  | { status: "ok"; value: number; missing?: string[] }
  | { status: "failed"; reason: string }
  | { status: "forbidden"; reason: string }
  | { status: "unavailable"; reason: string };

export const ok = (value: number, missing?: string[]): Metric =>
  missing && missing.length ? { status: "ok", value, missing } : { status: "ok", value };
export const failed = (reason: string): Metric => ({ status: "failed", reason });
export const forbidden = (reason: string): Metric => ({ status: "forbidden", reason });
export const unavailable = (reason: string): Metric => ({ status: "unavailable", reason });

export const METRIC_LABEL: Record<Exclude<Metric["status"], "ok">, string> = {
  failed: "조회 실패",
  forbidden: "권한 없음",
  unavailable: "제공 안 됨",
};

/** 값이 온전할 때만 숫자를 돌려준다(일부 누락이면 null). */
export function completeValue(m: Metric): number | null {
  return m.status === "ok" && !m.missing ? m.value : null;
}

/** 증감률(비율). 비교할 수 없으면 null */
export function changeRate(current: Metric, previous: Metric): number | null {
  const c = completeValue(current);
  const p = completeValue(previous);
  if (c === null || p === null || p === 0) return null;
  return c / p - 1;
}
