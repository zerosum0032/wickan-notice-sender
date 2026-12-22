import Decimal from "decimal.js";
import type { DateRange } from "@/lib/domain/period";
import { eachDay, monthEnd, monthStart } from "@/lib/domain/time";
import type { Dataset } from "@/lib/domain/types";
import { summaryMetric, totalsByMember } from "./analytics";
import type { AppState, Closing, PaybackRule, SettlementLine, Share } from "./state-types";

export const monthRange = (month: string): DateRange => ({ from: monthStart(month), to: monthEnd(month) });
/** 지급액은 0.01 USDT 단위로 내림한다(초과 지급 방지). */
const cents = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_DOWN);

export type LineStatus = "none" | "unpaid" | "partial" | "paid";
export interface SettlementRow extends SettlementLine {
  paid: string;
  unpaid: string;
  status: LineStatus;
}
export interface MonthSettlement {
  month: string;
  /** open=진행 중이거나 확정 전, closed=금액 고정 */
  state: "open" | "closed";
  closedAt: number | null;
  gross: string;
  due: string;
  paid: string;
  unpaid: string;
  net: string;
  shares: (Share & { amount: string })[];
  rows: SettlementRow[];
  missingDays: string[];
  /** 확정할 수 없는 이유. null이면 확정 가능 */
  closeBlock: string | null;
  /** 회원 규칙과 소속 파트너 규칙이 동시에 걸린 회원 */
  overlaps: string[];
}

export function computeLines(ds: Dataset, rules: PaybackRule[], month: string): SettlementLine[] {
  const byMember = totalsByMember(ds, monthRange(month));
  const owner = new Map(ds.members.map((m) => [m.uid, m.partnerUid]));
  const partner = new Map<string, { commission: Decimal; fee: Decimal }>();
  for (const [uid, t] of byMember) {
    const p = owner.get(uid);
    if (!p) continue;
    const a = partner.get(p) ?? { commission: new Decimal(0), fee: new Decimal(0) };
    partner.set(p, { commission: a.commission.plus(t.commission), fee: a.fee.plus(t.fee) });
  }
  return rules.map((r) => {
    const base = new Decimal((r.target === "member" ? byMember.get(r.uid) : partner.get(r.uid))?.[r.basis] ?? 0);
    return { ...r, base: base.toFixed(8), due: cents(base.times(r.rate).div(100)).toFixed(2) };
  });
}

/** 순수익을 비율대로 나누고, 반올림 잔돈은 첫 번째 사람에게 붙여 합계를 정확히 맞춘다. */
export function splitNet(net: string, shares: Share[]): (Share & { amount: string })[] {
  const total = new Decimal(net);
  const parts = shares.map((s) => total.times(s.pct).div(100).toDecimalPlaces(2, Decimal.ROUND_DOWN));
  const rest = total.minus(parts.reduce((a, b) => a.plus(b), new Decimal(0)));
  return shares.map((s, i) => ({ ...s, amount: (i === 0 ? parts[i].plus(rest) : parts[i]).toFixed(2) }));
}

export function settleMonth(ds: Dataset, state: AppState, month: string): MonthSettlement {
  const range = monthRange(month);
  const closing: Closing | undefined = state.closings[month];
  const end = range.to > ds.today ? ds.today : range.to;
  const missingDays = eachDay(range.from, end).filter((d) => ds.summaryCoverage[d] !== "ok" || ds.memberCoverage[d] !== "ok");

  let closeBlock: string | null = null;
  if (range.to >= ds.today) closeBlock = "아직 끝나지 않은 달입니다";
  else if (range.from < ds.historyFrom) closeBlock = "이 달 전체의 일별 데이터가 없습니다";
  else if (missingDays.length) closeBlock = `받지 못한 날이 ${missingDays.length}일 있습니다`;

  const grossMetric = summaryMetric(ds, { from: range.from, to: end }, "commission");
  const gross = closing?.gross ?? cents(new Decimal(grossMetric.status === "ok" ? grossMetric.value : 0)).toFixed(2);
  const lines = closing?.lines ?? computeLines(ds, state.rules, month);

  const paidBy = new Map<string, Decimal>();
  for (const p of state.payouts)
    if (p.month === month) {
      const k = `${p.target}:${p.uid}`;
      paidBy.set(k, (paidBy.get(k) ?? new Decimal(0)).plus(p.amount));
    }
  let due = new Decimal(0);
  let paid = new Decimal(0);
  const rows = lines.map((l): SettlementRow => {
    const p = paidBy.get(`${l.target}:${l.uid}`) ?? new Decimal(0);
    const u = Decimal.max(0, new Decimal(l.due).minus(p));
    due = due.plus(l.due);
    paid = paid.plus(p);
    const status: LineStatus = Number(l.due) === 0 ? "none" : u.isZero() ? "paid" : p.isZero() ? "unpaid" : "partial";
    return { ...l, paid: p.toFixed(2), unpaid: u.toFixed(2), status };
  });
  const net = new Decimal(gross).minus(due).toFixed(2);

  const owner = new Map(ds.members.map((m) => [m.uid, m.partnerUid]));
  const partnerRules = new Set(lines.filter((l) => l.target === "partner").map((l) => l.uid));
  const overlaps = lines.filter((l) => l.target === "member" && partnerRules.has(owner.get(l.uid) ?? "")).map((l) => l.uid);

  return {
    month,
    state: closing ? "closed" : "open",
    closedAt: closing?.closedAt ?? null,
    gross,
    due: due.toFixed(2),
    paid: paid.toFixed(2),
    unpaid: Decimal.max(0, due.minus(paid)).toFixed(2),
    net,
    shares: splitNet(net, closing?.shares ?? state.settings.shares),
    rows,
    missingDays,
    closeBlock,
    overlaps,
  };
}

/** 0도 권한 문제도 아닌 실제 확정값만 저장한다. */
export function closeMonth(ds: Dataset, state: AppState, month: string, now: number): Closing {
  if (state.closings[month]) throw new Error("이미 확정된 달입니다");
  const s = settleMonth(ds, state, month);
  if (s.closeBlock) throw new Error(s.closeBlock);
  return {
    month,
    closedAt: now,
    gross: s.gross,
    lines: s.rows.map(({ target, uid, basis, rate, base, due }) => ({ target, uid, basis, rate, base, due })),
    shares: state.settings.shares.map((x) => ({ ...x })),
  };
}

/** 지급 기록 검증: 확정된 달에만, 미지급액 이하로만 허용 */
export function checkPayout(s: MonthSettlement, target: string, uid: string, amount: string): string | null {
  if (s.state !== "closed") return "정산을 확정한 달에만 지급 기록을 남길 수 있습니다";
  const row = s.rows.find((r) => r.target === target && r.uid === uid);
  if (!row) return "이 달의 정산 대상이 아닙니다";
  const a = new Decimal(amount);
  if (a.lte(0)) return "0보다 큰 금액을 입력하세요";
  if (a.gt(row.unpaid)) return `미지급액 ${row.unpaid} USDT를 넘을 수 없습니다`;
  return null;
}
