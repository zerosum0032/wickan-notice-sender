const nf = (d: number) => new Intl.NumberFormat("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });
const n0 = nf(0);
const n1 = nf(1);
const n2 = nf(2);

export const count = (v: number) => n0.format(v);
export const money = (v: number) => n2.format(v);
export const volume = (v: number) => n0.format(v);
export const percent = (ratio: number, d = 1) => `${nf(d).format(ratio * 100)}%`;
export const signedPercent = (ratio: number) => `${ratio > 0 ? "+" : ""}${n1.format(ratio * 100)}%`;

/** 1,234만 / 5.6억 처럼 읽기 쉬운 단위 */
export function compact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e12) return `${n2.format(v / 1e12)}조`;
  if (a >= 1e8) return `${n2.format(v / 1e8)}억`;
  if (a >= 1e4) return `${n0.format(v / 1e4)}만`;
  return n0.format(v);
}
export const krw = (v: number) => `₩${compact(v)}`;
export const shortDate = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
export const monthLabel = (m: string) => `${m.slice(0, 4)}년 ${Number(m.slice(5))}월`;
export const levelLabel = (level: number) => (level === 2 ? "직속(2단계)" : level === 3 ? "간접(3단계)" : `${level}단계`);
