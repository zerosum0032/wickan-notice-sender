/**
 * DEMO 전용 가상 OKX. 네트워크 호출이 없고 모든 값은 지어낸 것이다.
 * 공식 문서의 요청 규칙(허용 파라미터, begin/end 쌍, 90일/180일 제한, limit 상한)도 똑같이 검사한다.
 */
import { DAY_MS, addDays, addMonths, monthStart, okxBusinessDate, okxBusinessDayStart, weekStart, monthOf } from "@/lib/domain/time";
import { CATEGORIES, type Category } from "@/lib/domain/types";
import {
  OkxApiError,
  type Envelope,
  type InviteeListParams,
  type OkxAffiliateClient,
  type OkxCoInviterLink,
  type OkxInvitee,
  type OkxLink,
  type OkxSubAffiliate,
  type SummaryParams,
} from "./api-types";

export const DEMO_SCENARIOS = {
  normal: "정상",
  today_failed: "오늘 데이터 조회 실패",
  gap: "5일 전 하루치 누락",
  forbidden: "회원 목록 권한 없음",
} as const;
export type DemoScenario = keyof typeof DEMO_SCENARIOS;

const LIFE_DAYS = 540;
const MY_RATE = 0.3;

/** 문자열 → 0~1 고정 난수. 새로고침해도 같은 값이 나온다. */
function rnd(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const pick = <T>(arr: readonly T[], r: number) => arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];

interface SubSeed {
  uid: string;
  level: number;
  rate: number;
  share: number;
  joinedAgo: number;
  /** 최근 하락 파트너를 만들기 위한 배율 */
  recent: number;
}
const SUBS: SubSeed[] = [
  { uid: "990000000000000101", level: 2, rate: 0.2, share: 0.15, joinedAgo: 510, recent: 1.15 },
  { uid: "990000000000000102", level: 2, rate: 0.2, share: 0.12, joinedAgo: 470, recent: 0.45 },
  { uid: "990000000000000103", level: 2, rate: 0.15, share: 0.09, joinedAgo: 400, recent: 1.3 },
  { uid: "990000000000000104", level: 2, rate: 0.15, share: 0.07, joinedAgo: 330, recent: 1 },
  { uid: "990000000000000105", level: 2, rate: 0.1, share: 0.05, joinedAgo: 260, recent: 1.1 },
  { uid: "990000000000000106", level: 2, rate: 0.1, share: 0.02, joinedAgo: 190, recent: 0.8 },
  { uid: "990000000000000107", level: 3, rate: 0.1, share: 0.05, joinedAgo: 230, recent: 1.2 },
  { uid: "990000000000000108", level: 3, rate: 0.1, share: 0.015, joinedAgo: 95, recent: 1 },
];
export const DEMO_PARTNER_UIDS = SUBS.map((s) => s.uid);
export const demoMemberUid = (i: number) => `9900000000000${String(10001 + i)}`;
const MEMBER_COUNT = 260;

const LINKS = [
  { id: "DEMO0001", name: "DEMO_X", weight: 0.4, discount: 0.2 },
  { id: "DEMO0002", name: "DEMO_INSTA", weight: 0.3, discount: 0.2 },
  { id: "DEMO0003", name: "DEMO_TELEGRAM", weight: 0.2, discount: 0.15 },
  { id: "DEMO0004", name: "DEMO_BLOG", weight: 0.1, discount: 0.1 },
];

interface SeedMember {
  uid: string;
  sub: SubSeed | null;
  joinDate: string;
  joinTime: number;
  channel: string;
  rebate: number;
  country: string;
  verified: boolean;
  kycTime: number | null;
  tier: number;
  base: number;
  activeRate: number;
  start: string;
  stop: string;
  noCommission: boolean;
  spotShare: number;
}

interface Row {
  vol: Record<Category, number>;
  fee: Record<Category, number>;
  com: Record<Category, number>;
  dep: number;
}

function seedMembers(today: string): SeedMember[] {
  return Array.from({ length: MEMBER_COUNT }, (_, i) => {
    const uid = demoMemberUid(i);
    const r = (k: string) => rnd(`${uid}:${k}`);
    let acc = 0;
    const s = r("sub");
    const sub = SUBS.find((x) => (acc += x.share) > s) ?? null;
    const maxAgo = sub ? sub.joinedAgo - 2 : LIFE_DAYS - 2;
    const ago = Math.floor(Math.pow(r("join"), 1.35) * maxAgo);
    const joinDate = addDays(today, -ago);
    // 오늘 가입자는 하루가 시작된 직후로 두어 미래 시각이 되지 않게 한다.
    const joinTime = okxBusinessDayStart(joinDate) + Math.floor(r("joinT") * (ago === 0 ? 60_000 : DAY_MS - 1));
    let la = 0;
    const lr = r("link");
    const link = LINKS.find((x) => (la += x.weight) > lr) ?? LINKS[0];
    const size = r("size");
    const base = size > 0.97 ? 900_000 : size > 0.85 ? 120_000 : size > 0.55 ? 18_000 : size > 0.3 ? 2_500 : 0;
    const verified = base > 0 || r("kyc") > 0.45;
    const life = r("life");
    const stop = life > 0.42 ? "9999-12-31" : addDays(joinDate, 20 + Math.floor(r("stop") * 200));
    return {
      uid,
      sub,
      joinDate,
      joinTime,
      channel: sub ? `DEMO_SUB_${sub.uid.slice(-3)}` : link.name,
      rebate: sub ? 0.1 : link.discount,
      country: r("country") > 0.08 ? "KR" : pick(["VN", "JP", "TH"], r("country2")),
      verified,
      kycTime: verified ? joinTime + Math.floor(r("kycT") * Math.min(ago, 5) * DAY_MS) : null,
      tier: base >= 900_000 ? 7 : base >= 120_000 ? 3 : base ? 1 : 0,
      base,
      activeRate: 0.25 + r("active") * 0.65,
      start: addDays(joinDate, Math.floor(r("start") * 6)),
      stop,
      noCommission: base >= 18_000 && r("nocom") > 0.93,
      spotShare: r("spot") * 0.4,
    };
  });
}

function dayRow(m: SeedMember, date: string, today: string): Row | null {
  if (date < m.joinDate) return null;
  const r = (k: string) => rnd(`${m.uid}:${date}:${k}`);
  const dep = r("dep") > 0.965 ? Math.round((m.base / 90 + 60) * (0.4 + r("depA") * 2)) : 0;
  const trades = m.base > 0 && date >= m.start && date <= m.stop && r("on") < m.activeRate;
  if (!trades && !dep) return null;
  const t = Date.parse(date) / DAY_MS;
  const wave = 1 + 0.35 * Math.sin(t / 9) + 0.2 * Math.sin(t / 31);
  const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()) ? 0.62 : 1;
  const recent = m.sub && date > addDays(today, -50) ? m.sub.recent : 1;
  const spike = r("spike") > 0.985 ? 6 : 1;
  const total = trades ? m.base * wave * weekend * recent * spike * (0.25 + r("v") * 1.6) : 0;
  const bsc = r("bsc") > 0.97 ? total * 0.05 : 0;
  const vol = { SPOT: total * m.spotShare, DERIVATIVE: total * (1 - m.spotShare) - bsc, BSC: bsc };
  const feeRate = { SPOT: 0.0009, DERIVATIVE: 0.00042, BSC: 0.001 };
  const mine = m.noCommission ? 0 : m.sub ? MY_RATE - m.sub.rate : MY_RATE;
  const each = (f: (c: Category) => number) => ({ SPOT: f("SPOT"), DERIVATIVE: f("DERIVATIVE"), BSC: f("BSC") });
  const fee = each((c) => vol[c] * feeRate[c]);
  return { vol, fee, com: each((c) => fee[c] * mine), dep };
}

const ALLOWED = {
  summary: ["periodType", "begin", "end"],
  invitee: [
    "page",
    "limit",
    "periodType",
    "begin",
    "end",
    "commissionCategory",
    "orderBy",
    "orderDir",
    "kycStatus",
    "subAffiliateUid",
    "uid",
    "joinTimeBegin",
    "joinTimeEnd",
  ],
};
const checkParams = (p: object, allowed: string[]) => {
  for (const k of Object.keys(p)) if (!allowed.includes(k)) throw new OkxApiError("51000", `Parameter ${k} error`);
};

export class MockOkxClient implements OkxAffiliateClient {
  private readonly today: string;
  private readonly members: SeedMember[];
  private readonly byDate = new Map<string, Map<string, Row>>();
  private readonly elapsed: number;

  constructor(
    private readonly now: number,
    private readonly scenario: DemoScenario = "normal",
  ) {
    this.today = okxBusinessDate(now);
    this.members = seedMembers(this.today);
    this.elapsed = Math.max(0.02, (now - okxBusinessDayStart(this.today)) / DAY_MS);
  }

  private day(date: string): Map<string, Row> {
    let d = this.byDate.get(date);
    if (!d) {
      d = new Map();
      // 오늘은 하루 중 지난 시간만큼만 쌓인 것으로 만든다.
      const k = date === this.today ? this.elapsed : 1;
      for (const m of this.members) {
        const r = dayRow(m, date, this.today);
        if (!r) continue;
        if (k !== 1)
          for (const c of CATEGORIES) {
            r.vol[c] *= k;
            r.fee[c] *= k;
            r.com[c] *= k;
          }
        d.set(m.uid, r);
      }
      this.byDate.set(date, d);
    }
    return d;
  }

  /** 공식 문서의 기간 규칙 */
  private window(p: SummaryParams, limitCustom: boolean): { from: string; to: string } {
    const hasB = p.begin !== undefined;
    const hasE = p.end !== undefined;
    if (hasB !== hasE) throw new OkxApiError("50014", "Parameter begin/end can not be empty.");
    const type = p.periodType ?? (hasB ? "custom" : "total");
    if (type !== "custom" && hasB) throw new OkxApiError("51000", "Parameter begin error");
    if (type === "custom" && !hasB) throw new OkxApiError("50014", "Parameter begin can not be empty.");
    const t = this.today;
    const y = addDays(t, -1);
    switch (type) {
      case "custom": {
        const b = Number(p.begin);
        const e = Number(p.end);
        if (limitCustom && (e - b > 90 * DAY_MS || b < this.now - 180 * DAY_MS)) throw new OkxApiError("51000", "Parameter begin error");
        const from = new Date(b).toISOString().slice(0, 10);
        const to = new Date(e).toISOString().slice(0, 10);
        if (this.scenario === "gap" && from <= addDays(t, -5) && to >= addDays(t, -5))
          throw new OkxApiError("50026", "System error. Try again later");
        return { from, to };
      }
      case "today":
        if (this.scenario === "today_failed") throw new OkxApiError("50001", "Service temporarily unavailable. Please try again later.");
        return { from: t, to: t };
      case "this_week":
        return { from: weekStart(t), to: t };
      case "this_month":
        return { from: monthStart(monthOf(t)), to: t };
      case "last_7d":
        return { from: addDays(t, -7), to: y };
      case "last_30d":
        return { from: addDays(t, -30), to: y };
      case "last_month": {
        const start = monthStart(addMonths(monthOf(t), -1));
        return { from: start, to: addDays(monthStart(monthOf(t)), -1) };
      }
      case "total":
        return { from: addDays(t, -LIFE_DAYS), to: t };
    }
  }

  private sum(from: string, to: string, cat?: Category) {
    const acc = new Map<string, { vol: number; fee: number; com: number; dep: number }>();
    for (let d = from; d <= to; d = addDays(d, 1))
      for (const [uid, r] of this.day(d)) {
        const a = acc.get(uid) ?? { vol: 0, fee: 0, com: 0, dep: 0 };
        for (const c of cat ? [cat] : CATEGORIES) {
          a.vol += r.vol[c];
          a.fee += r.fee[c];
          a.com += r.com[c];
        }
        a.dep += r.dep;
        acc.set(uid, a);
      }
    return acc;
  }

  private firstTrade(m: SeedMember): number | null {
    if (!m.base) return null;
    for (let d = m.start; d <= this.today && d <= m.stop; d = addDays(d, 1))
      if (rnd(`${m.uid}:${d}:on`) < m.activeRate) return Math.min(this.now, okxBusinessDayStart(d) + 9 * 3_600_000);
    return null;
  }

  private page<T>(rows: T[], page = "1", limit = "100", max = 100, strict = false): Envelope<T> {
    const n = Number(limit);
    if (strict && n > max) throw new OkxApiError("51000", "Parameter limit error");
    const size = Math.min(max, Math.max(1, Number.isFinite(n) ? n : 100));
    const p = Math.max(1, Number(page) || 1);
    return {
      code: "0",
      msg: "",
      totalPage: String(Math.ceil(rows.length / size)),
      data: rows.slice((p - 1) * size, p * size),
    };
  }

  async performanceSummary(p: SummaryParams) {
    checkParams(p, ALLOWED.summary);
    const w = this.window(p, false);
    const invited = this.members.filter((m) => m.joinDate >= w.from && m.joinDate <= w.to).length;
    let dep = 0;
    const details = CATEGORIES.map((c) => {
      const s = this.sum(w.from, w.to, c);
      let vol = 0;
      let com = 0;
      let traders = 0;
      for (const v of s.values()) {
        vol += v.vol;
        com += v.com;
        if (v.vol > 0) traders++;
      }
      if (c === "SPOT") for (const v of s.values()) dep += v.dep;
      return {
        commissionCategory: c,
        firstTraderCnt: "0",
        traderCnt: String(traders),
        vol: vol.toFixed(8),
        commission: com.toFixed(10),
      };
    });
    return {
      code: "0",
      msg: "",
      data: [{ uTime: String(this.now), inviteeCnt: String(invited), depAmt: dep.toFixed(8), details }],
    };
  }

  async inviteeList(p: InviteeListParams): Promise<Envelope<OkxInvitee>> {
    checkParams(p, ALLOWED.invitee);
    if (this.scenario === "forbidden") throw new OkxApiError("50030", "You don't have permission to use this API endpoint");
    const w = this.window(p, true);
    const s = this.sum(w.from, w.to, p.commissionCategory);
    const uids = p.uid?.split(",");
    const rows = this.members
      .filter((m) => !p.subAffiliateUid || m.sub?.uid === p.subAffiliateUid)
      .filter((m) => !p.kycStatus || m.verified === (p.kycStatus === "verified"))
      .filter((m) => !uids || uids.includes(m.uid))
      .sort((a, b) => (p.orderDir === "asc" ? 1 : -1) * (a.joinTime - b.joinTime || (a.uid < b.uid ? -1 : 1)))
      .map((m): OkxInvitee => {
        const v = s.get(m.uid) ?? { vol: 0, fee: 0, com: 0, dep: 0 };
        const first = this.firstTrade(m);
        return {
          uid: m.uid,
          country: m.country,
          joinTime: String(m.joinTime),
          firstTradeTime: first ? String(first) : "",
          channelName: m.channel,
          rebateRate: m.rebate.toFixed(4),
          feeTierRank: String(m.tier),
          kycStatus: m.verified ? "verified" : "unverified",
          kycTime: m.kycTime ? String(m.kycTime) : "",
          depAmt: v.dep.toFixed(10),
          totalVol: v.vol.toFixed(10),
          totalFee: v.fee.toFixed(10),
          totalCommission: v.com.toFixed(10),
          isCompliant: true,
        };
      });
    return this.page(rows, p.page, p.limit, 1000, true);
  }

  async subAffiliateList(p: { page?: string; limit?: string }): Promise<Envelope<OkxSubAffiliate>> {
    const s = this.sum(addDays(this.today, -LIFE_DAYS), this.today);
    const rows = SUBS.map((x): OkxSubAffiliate => {
      const mine = this.members.filter((m) => m.sub?.uid === x.uid);
      const t = { vol: 0, fee: 0, com: 0, dep: 0, traders: 0 };
      for (const m of mine) {
        const v = s.get(m.uid);
        if (!v) continue;
        t.vol += v.vol;
        t.fee += v.fee;
        t.com += v.com;
        t.dep += v.dep;
        if (v.vol > 0) t.traders++;
      }
      return {
        subAffiliateUid: x.uid,
        country: "KR",
        joinTime: String(okxBusinessDayStart(addDays(this.today, -x.joinedAgo))),
        subAffiliateLevel: String(x.level),
        commissionRate: x.rate.toFixed(4),
        isCompliant: true,
        inviteeCnt: String(mine.length),
        traderCnt: String(t.traders),
        depAmt: t.dep.toFixed(6),
        totalVol: t.vol.toFixed(6),
        totalFee: t.fee.toFixed(6),
        totalCommission: t.com.toFixed(6),
      };
    });
    return this.page(rows, p.page, p.limit);
  }

  async linkList(p: { page?: string; limit?: string }): Promise<Envelope<OkxLink>> {
    const life = this.sum(addDays(this.today, -LIFE_DAYS), this.today);
    const y = this.day(addDays(this.today, -1));
    const rows = LINKS.map((l, i): OkxLink => {
      const mine = this.members.filter((m) => !m.sub && m.channel === l.name);
      let com = 0;
      let com24 = 0;
      let traders = 0;
      for (const m of mine) {
        const v = life.get(m.uid);
        if (v) {
          com += v.com;
          if (v.vol > 0) traders++;
        }
        const r = y.get(m.uid);
        if (r) for (const c of CATEGORIES) com24 += r.com[c];
      }
      return {
        channelId: l.id,
        channelName: l.name,
        // 실제 추천 링크처럼 보이지 않도록 예약 도메인을 쓴다.
        joinLink: `https://example.com/demo/${l.id}`,
        linkType: "standard",
        inviterCommissionRate: MY_RATE.toFixed(4),
        coInviterCommissionRate: "",
        inviteeDiscountRate: l.discount.toFixed(4),
        inviteeCnt: String(mine.length),
        traderCnt: String(traders),
        totalCommission: com.toFixed(6),
        commission24h: com24.toFixed(6),
        cTime: String(okxBusinessDayStart(addDays(this.today, -(LIFE_DAYS - i * 40)))),
        isDefault: i === 0,
        linkStatus: i === 3 ? "abnormal" : "normal",
      };
    });
    return this.page(rows, p.page, p.limit);
  }

  async coInviterList(p: { page?: string; limit?: string }): Promise<Envelope<OkxCoInviterLink>> {
    const rows: OkxCoInviterLink[] = [
      { n: "DEMO_CO_A", c: "184.220000", d: "2.410000", i: 21, t: 9, k: 412, a: "valid" as const },
      { n: "DEMO_CO_B", c: "12.870000", d: "0", i: 6, t: 2, k: 95, a: "not_reach_trade" as const },
    ].map((x, i) => ({
      channelId: `DEMO010${i + 1}`,
      channelName: x.n,
      joinLink: `https://example.com/demo/DEMO010${i + 1}`,
      inviterCommissionRate: "0.1000",
      coInviterCommissionRate: "0.2000",
      inviteeDiscountRate: "0.1000",
      parUserName: "DE****MO",
      coUserName: "***",
      isCompliant: true,
      isDefault: false,
      totalCommission: x.c,
      commission24h: x.d,
      inviteeCnt: String(x.i),
      traderCnt: String(x.t),
      clickCnt: String(x.k),
      totalFee: (Number(x.c) / 0.2).toFixed(6),
      cTime: String(okxBusinessDayStart(addDays(this.today, -200 + i * 60))),
      channelAssessmentStatus: x.a,
      inviterChannelStatus: "valid",
      coInviterChannelStatus: x.a === "valid" ? "valid" : "not_reach_assessment",
      linkStatus: x.a === "valid" ? "normal" : "abnormal",
    }));
    return this.page(rows, p.page, p.limit);
  }
}
