import { addDays, addMonths, diffDays, eachDay, monthEnd, monthOf, monthStart, okxBusinessDate } from "@/lib/domain/time";
import type { Dataset } from "@/lib/domain/types";
import { lastTradeDates, partnerPerformance, totalsByMember } from "./analytics";
import type { Settings } from "./state-types";

export const ALERT_TYPES = {
  new_member: "신규 가입",
  large_volume: "대량 거래",
  inactive: "비활성 회원",
  partner_drop: "파트너 실적 하락",
  no_commission: "커미션 미발생 의심",
  link_risk: "하부 자격 미달 위험",
  data: "데이터 이상",
} as const;
export type AlertType = keyof typeof ALERT_TYPES;

export interface Alert {
  /** 같은 사건이면 항상 같은 값 → 다시 계산해도 확인 여부가 유지되고, 외부 발송 중복도 막는다. */
  id: string;
  type: AlertType;
  level: "info" | "warn" | "critical";
  date: string;
  subject: { kind: "member" | "partner"; uid: string } | null;
  title: string;
  detail: string;
}

const n = (v: number, d = 0) => v.toLocaleString("ko-KR", { maximumFractionDigits: d });

export function partnerQualification(ds: Dataset, minTraders: number) {
  // OKX 규정: 매월 1일, 직전 2개월 활성 거래자 5명 이상. 다음 평가 기준으로 지난달+이번 달을 센다.
  const month = monthOf(ds.today);
  const from = monthStart(addMonths(month, -1));
  const perf = partnerPerformance(ds, { from, to: ds.today });
  return {
    from,
    nextCheck: addDays(monthEnd(month), 1),
    rows: ds.partners.map((p) => {
      const active = perf.get(p.uid)?.active ?? 0;
      return { uid: p.uid, active, need: Math.max(0, minTraders - active), pass: active >= minTraders };
    }),
  };
}

export function buildAlerts(ds: Dataset, settings: Settings): Alert[] {
  const a = settings.alerts;
  const out: Alert[] = [];
  const yesterday = addDays(ds.today, -1);

  const bad = eachDay(ds.historyFrom, ds.today).filter((d) => ds.summaryCoverage[d] !== "ok");
  if (bad.length)
    out.push({
      id: `data:${bad.join(",").slice(0, 60)}:${bad.length}`,
      type: "data",
      level: "critical",
      date: bad[bad.length - 1],
      subject: null,
      title: `데이터를 받지 못한 날이 ${bad.length}일 있습니다`,
      detail: `${bad.slice(0, 3).join(", ")}${bad.length > 3 ? " 외" : ""} · 이 날짜가 들어간 합계는 실제보다 작습니다.`,
    });
  if (ds.memberAccess !== "ok") {
    out.push({
      id: `data:member:${ds.memberAccess}:${ds.today}`,
      type: "data",
      level: "critical",
      date: ds.today,
      subject: null,
      title: "회원 목록을 조회할 수 없습니다",
      detail: "회원·파트너별 수치와 관련 알림이 계산되지 않습니다. 데이터 상태 화면에서 원인을 확인하세요.",
    });
    return out;
  }

  if (a.newMember)
    for (const m of ds.members) {
      const d = okxBusinessDate(m.joinTime);
      if (diffDays(d, ds.today) <= 7)
        out.push({
          id: `new:${m.uid}`,
          type: "new_member",
          level: "info",
          date: d,
          subject: { kind: "member", uid: m.uid },
          title: "새 회원이 가입했습니다",
          detail: `가입 채널 ${m.channelName}`,
        });
    }

  for (const f of ds.facts)
    if (f.vol >= a.largeVolume && diffDays(f.date, ds.today) <= 7)
      out.push({
        id: `vol:${f.uid}:${f.date}`,
        type: "large_volume",
        level: "info",
        date: f.date,
        subject: { kind: "member", uid: f.uid },
        title: `하루 거래량 ${n(f.vol)} USDT`,
        detail: `기준 ${n(a.largeVolume)} USDT 이상`,
      });

  const last = lastTradeDates(ds);
  for (const m of ds.members) {
    const l = last.get(m.uid);
    if (!l) continue; // 거래 이력이 없는 회원은 "비활성 전환"이 아니다
    const idle = diffDays(l, ds.today);
    if (idle >= a.inactiveDays)
      out.push({
        id: `idle:${m.uid}:${l}`,
        type: "inactive",
        level: "warn",
        date: addDays(l, a.inactiveDays),
        subject: { kind: "member", uid: m.uid },
        title: `${idle}일째 거래가 없습니다`,
        detail: `마지막 거래일 ${l}`,
      });
  }

  // 전월 같은 기간과 비교(어제까지). 1일에는 비교하지 않는다.
  const month = monthOf(ds.today);
  const curFrom = monthStart(month);
  if (yesterday >= curFrom) {
    const prevFrom = monthStart(addMonths(month, -1));
    let prevTo = addDays(prevFrom, diffDays(curFrom, yesterday));
    if (prevTo > monthEnd(monthOf(prevFrom))) prevTo = monthEnd(monthOf(prevFrom));
    const cur = partnerPerformance(ds, { from: curFrom, to: yesterday });
    const prev = partnerPerformance(ds, { from: prevFrom, to: prevTo });
    for (const p of ds.partners) {
      const before = prev.get(p.uid)!.vol;
      if (before <= 0) continue;
      const drop = (1 - cur.get(p.uid)!.vol / before) * 100;
      if (drop >= a.partnerDropPct)
        out.push({
          id: `drop:${p.uid}:${month}`,
          type: "partner_drop",
          level: "warn",
          date: yesterday,
          subject: { kind: "partner", uid: p.uid },
          title: `거래량이 전월 같은 기간보다 ${n(drop, 1)}% 줄었습니다`,
          detail: `${n(before)} → ${n(cur.get(p.uid)!.vol)} USDT`,
        });
    }
  }

  // 오늘은 커미션 반영이 늦을 수 있어 제외하고 최근 7일을 본다.
  for (const [uid, t] of totalsByMember(ds, { from: addDays(yesterday, -6), to: yesterday }))
    if (t.vol >= a.noCommissionVolume && t.commission === 0)
      out.push({
        id: `nocom:${uid}:${monthOf(yesterday)}`,
        type: "no_commission",
        level: "warn",
        date: yesterday,
        subject: { kind: "member", uid },
        title: "거래는 있는데 커미션이 0입니다",
        detail: `최근 7일 거래량 ${n(t.vol)} USDT · 특별 수수료, VIP7 이상, 수수료 없는 상품, 제외 국가 여부를 확인하세요.`,
      });

  const q = partnerQualification(ds, settings.qualification.linkMinTraders);
  for (const r of q.rows)
    if (!r.pass)
      out.push({
        id: `link:${r.uid}:${month}`,
        type: "link_risk",
        level: "critical",
        date: ds.today,
        subject: { kind: "partner", uid: r.uid },
        title: `활성 거래자 ${r.active}명, ${r.need}명 부족합니다`,
        detail: `${q.nextCheck} 평가에서 기준 미달이면 해당 링크의 커미션이 0%가 됩니다.`,
      });

  const rank = { critical: 0, warn: 1, info: 2 };
  const first = (x: Alert) => (x.type === "data" ? 0 : 1); // 데이터 이상은 다른 알림의 전제라 맨 위
  return out.sort(
    (x, y) => first(x) - first(y) || rank[x.level] - rank[y.level] || y.date.localeCompare(x.date) || x.id.localeCompare(y.id),
  );
}
