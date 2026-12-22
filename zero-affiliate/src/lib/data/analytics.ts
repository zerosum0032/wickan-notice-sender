import type { DateRange } from "@/lib/domain/period";
import { failed, forbidden, ok, unavailable, type Metric } from "@/lib/domain/metric";
import { eachDay, okxBusinessDate } from "@/lib/domain/time";
import { CATEGORIES, type Category, type Coverage, type Dataset, type Member, type Totals } from "@/lib/domain/types";

const NO_HISTORY = "일별 저장 데이터가 없는 기간입니다";
const FORBIDDEN = "OKX가 이 API 권한을 거부했습니다";
const FAILED = "거래소에서 받아오지 못했습니다";

/** 기간 중 못 받은 날을 찾는다. 하루도 없으면 Metric 오류를 돌려준다. */
function coverage(ds: Dataset, map: Record<string, Coverage>, r: DateRange): { missing: string[] } | { error: Metric } {
  if (r.from < ds.historyFrom) return { error: unavailable(`${NO_HISTORY} (${ds.historyFrom}부터 보유)`) };
  const days = eachDay(r.from, r.to);
  const missing = days.filter((d) => map[d] !== "ok");
  return missing.length === days.length ? { error: failed(FAILED) } : { missing };
}

export function memberState(ds: Dataset): Metric | null {
  if (ds.memberAccess === "forbidden") return forbidden(FORBIDDEN);
  if (ds.memberAccess === "failed") return failed(FAILED);
  return null;
}

/** 회원별 데이터를 기간으로 보기 전에 상태를 확인한다. ok이면 missing 목록을 준다. */
export function memberCoverage(ds: Dataset, r: DateRange) {
  const s = memberState(ds);
  return s ? { error: s } : coverage(ds, ds.memberCoverage, r);
}

/** 전체 실적(performance/summary 일별 저장분)의 기간 합계 */
export function summaryMetric(ds: Dataset, r: DateRange, field: "vol" | "commission", cat?: Category): Metric {
  const c = coverage(ds, ds.summaryCoverage, r);
  if ("error" in c) return c.error;
  let v = 0;
  for (const d of eachDay(r.from, r.to)) {
    const s = ds.summaryDaily[d];
    if (s) for (const k of cat ? [cat] : CATEGORIES) v += s.byCategory[k][field];
  }
  return ok(v, c.missing);
}

export function lifetimeMetric(ds: Dataset, field: "vol" | "commission"): Metric {
  if (!ds.summaryTotal) return failed(FAILED);
  return ok(CATEGORIES.reduce((a, c) => a + ds.summaryTotal!.byCategory[c][field], 0));
}

export const zero = (): Totals => ({ vol: 0, fee: 0, commission: 0, dep: 0 });

export function totalsByMember(ds: Dataset, r: DateRange): Map<string, Totals> {
  const out = new Map<string, Totals>();
  for (const f of ds.facts) {
    if (f.date < r.from || f.date > r.to) continue;
    const t = out.get(f.uid) ?? zero();
    t.vol += f.vol;
    t.fee += f.fee;
    t.commission += f.commission;
    t.dep += f.dep;
    out.set(f.uid, t);
  }
  return out;
}

/** 활성 거래자 = 기간 중 거래량이 있는 고유 UID. 상품별 traderCnt를 더하면 같은 사람이 중복된다. */
export function activeTraders(ds: Dataset, r: DateRange): Metric {
  const c = memberCoverage(ds, r);
  if ("error" in c) return c.error;
  let n = 0;
  for (const t of totalsByMember(ds, r).values()) if (t.vol > 0) n++;
  return ok(n, c.missing);
}

/** 가입일은 회원 목록의 joinTime으로 세므로 일별 저장 여부와 무관하다. */
export function newMembers(ds: Dataset, r: DateRange, partnerUid?: string): Metric {
  const s = memberState(ds);
  if (s) return s;
  return ok(
    ds.members.filter((m) => {
      const d = okxBusinessDate(m.joinTime);
      return d >= r.from && d <= r.to && (partnerUid === undefined || m.partnerUid === partnerUid);
    }).length,
  );
}

export function countMembers(ds: Dataset, pred: (m: Member) => boolean = () => true): Metric {
  return memberState(ds) ?? ok(ds.members.filter(pred).length);
}

export interface PartnerPerformance extends Totals {
  uid: string;
  members: number;
  active: number;
  newMembers: number;
}

/** 파트너 기간 실적 = 소속 회원의 일별 데이터 합. (하부 목록 API는 누적만 제공) */
export function partnerPerformance(ds: Dataset, r: DateRange): Map<string, PartnerPerformance> {
  const byMember = totalsByMember(ds, r);
  const out = new Map<string, PartnerPerformance>(
    ds.partners.map((p) => [p.uid, { uid: p.uid, members: 0, active: 0, newMembers: 0, ...zero() }]),
  );
  for (const m of ds.members) {
    if (!m.partnerUid) continue;
    const p = out.get(m.partnerUid);
    if (!p) continue;
    p.members++;
    const joined = okxBusinessDate(m.joinTime);
    if (joined >= r.from && joined <= r.to) p.newMembers++;
    const t = byMember.get(m.uid);
    if (!t) continue;
    p.vol += t.vol;
    p.fee += t.fee;
    p.commission += t.commission;
    p.dep += t.dep;
    if (t.vol > 0) p.active++;
  }
  return out;
}

export function lastTradeDates(ds: Dataset): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of ds.facts) if (f.vol > 0 && f.date > (out.get(f.uid) ?? "")) out.set(f.uid, f.date);
  return out;
}

export interface SeriesPoint {
  date: string;
  /** null = 받지 못한 날. 0으로 그리지 않는다. */
  vol: number | null;
  commission: number | null;
  joined: number | null;
  partial: boolean;
}

export function dailySeries(ds: Dataset, r: DateRange, uids?: Set<string>): SeriesPoint[] {
  const joined = new Map<string, number>();
  const st = memberState(ds);
  for (const m of ds.members)
    if (!uids || uids.has(m.uid)) {
      const d = okxBusinessDate(m.joinTime);
      joined.set(d, (joined.get(d) ?? 0) + 1);
    }
  const own = new Map<string, { vol: number; commission: number }>();
  if (uids)
    for (const f of ds.facts)
      if (uids.has(f.uid)) {
        const t = own.get(f.date) ?? { vol: 0, commission: 0 };
        t.vol += f.vol;
        t.commission += f.commission;
        own.set(f.date, t);
      }
  return eachDay(r.from < ds.historyFrom ? ds.historyFrom : r.from, r.to).map((date) => {
    const has = (uids ? ds.memberCoverage : ds.summaryCoverage)[date] === "ok";
    const s = ds.summaryDaily[date];
    const sum = (k: "vol" | "commission") =>
      !has ? null : uids ? (own.get(date)?.[k] ?? 0) : CATEGORIES.reduce((a, c) => a + s.byCategory[c][k], 0);
    return {
      date,
      vol: sum("vol"),
      commission: sum("commission"),
      joined: st ? null : (joined.get(date) ?? 0),
      partial: date === ds.today,
    };
  });
}

/** 전체 실적 API와 회원별 합계가 맞는지 대조한다. 어긋나면 누락·중복을 의심한다. */
export function reconcile(ds: Dataset, r: DateRange) {
  const days = eachDay(r.from, r.to).filter((d) => ds.summaryCoverage[d] === "ok" && ds.memberCoverage[d] === "ok");
  const set = new Set(days);
  let sVol = 0;
  let sCom = 0;
  let mVol = 0;
  let mCom = 0;
  for (const d of days)
    for (const c of CATEGORIES) {
      sVol += ds.summaryDaily[d].byCategory[c].vol;
      sCom += ds.summaryDaily[d].byCategory[c].commission;
    }
  for (const f of ds.facts) {
    if (!set.has(f.date)) continue;
    mVol += f.vol;
    mCom += f.commission;
  }
  const gap = (a: number, b: number) => (a === 0 && b === 0 ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b)));
  return { days: days.length, sVol, sCom, mVol, mCom, volGap: gap(sVol, mVol), comGap: gap(sCom, mCom) };
}
