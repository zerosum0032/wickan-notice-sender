import { addDays, okxBusinessDate, okxDateParam, eachDay } from "@/lib/domain/time";
import type { AffiliateLink, ApiIssue, Coverage, DailyFact, Dataset, Member, Partner, Summary, Totals } from "@/lib/domain/types";
import { OkxApiError, type Envelope, type InviteeListParams, type OkxAffiliateClient, type OkxInvitee, type OkxSummary } from "./api-types";

/** 공식 문서: 회원 목록 custom 조회는 180일 전까지만 가능 → 안전하게 179일 전부터 */
export const HISTORY_DAYS = 180;
const FORBIDDEN = new Set(["50030", "50120", "51620"]);

/** 숫자 문자열 변환. 빈 값·깨진 값은 0으로 바꾸지 않고 오류로 처리한다. */
export function num(v: string, field: string): number {
  const n = v === "" || v == null ? NaN : Number(v);
  if (!Number.isFinite(n)) throw new OkxApiError("PARSE", `${field} 값을 해석할 수 없습니다`);
  return n;
}
const ts = (v: string) => (v === "" ? null : num(v, "timestamp"));

/**
 * totalPage를 끝까지 읽는다. 읽는 중 페이지 수가 바뀌거나 같은 행이 다시 나오면
 * 목록이 움직인 것이므로 처음부터 다시 읽어 누락을 막는다.
 */
export async function fetchAllPages<T>(
  load: (page: number) => Promise<Envelope<T>>,
  keyOf: (row: T) => string,
  attempts = 3,
): Promise<T[]> {
  for (let a = 0; a < attempts; a++) {
    const rows = new Map<string, T>();
    let count = 0;
    let total = 1;
    let stable = true;
    for (let page = 1; page <= total; page++) {
      const res = await load(page);
      const t = Math.max(1, num(res.totalPage ?? "1", "totalPage"));
      if (page > 1 && t !== total) stable = false;
      total = t;
      for (const r of res.data) {
        rows.set(keyOf(r), r);
        count++;
      }
    }
    if (stable && count === rows.size) return [...rows.values()];
  }
  throw new OkxApiError("PAGING", "조회 중 목록이 계속 바뀌어 전체를 확정하지 못했습니다");
}

/**
 * 회원 목록 응답에는 소속 파트너 필드가 없다. 파트너별 필터 결과로 판정하며
 * UID 하나는 반드시 한 곳에만 귀속시켜 중복 합산을 막는다(깊은 단계 우선).
 */
export function attributeMembers(bySub: { partnerUid: string; level: number; uids: string[] }[]): {
  owner: Map<string, string>;
  conflicts: string[];
} {
  const owner = new Map<string, string>();
  const conflicts = new Set<string>();
  const order = [...bySub].sort((a, b) => b.level - a.level || a.partnerUid.localeCompare(b.partnerUid));
  for (const s of order)
    for (const uid of s.uids) {
      if (owner.has(uid)) conflicts.add(uid);
      else owner.set(uid, s.partnerUid);
    }
  return { owner, conflicts: [...conflicts] };
}

function toSummary(s: OkxSummary): Summary {
  const empty = () => ({ vol: 0, commission: 0, traders: 0, firstTraders: 0 });
  const byCategory: Summary["byCategory"] = { SPOT: empty(), DERIVATIVE: empty(), BSC: empty() };
  for (const d of s.details)
    byCategory[d.commissionCategory] = {
      vol: num(d.vol, "vol"),
      commission: num(d.commission, "commission"),
      traders: num(d.traderCnt, "traderCnt"),
      firstTraders: num(d.firstTraderCnt, "firstTraderCnt"),
    };
  return { inviteeCnt: num(s.inviteeCnt, "inviteeCnt"), dep: num(s.depAmt, "depAmt"), byCategory };
}

const totalsOf = (r: { totalVol: string; totalFee: string; totalCommission: string; depAmt: string }): Totals => ({
  vol: num(r.totalVol, "totalVol"),
  fee: num(r.totalFee, "totalFee"),
  commission: num(r.totalCommission, "totalCommission"),
  dep: num(r.depAmt, "depAmt"),
});

/** 오늘은 periodType=today, 지난 날은 begin=end=해당 날짜. (새벽에는 UTC 날짜가 하루 늦어 custom이 미래가 될 수 있음) */
const dayWindow = (date: string, today: string) =>
  date === today ? { periodType: "today" as const } : { periodType: "custom" as const, begin: okxDateParam(date), end: okxDateParam(date) };

export async function syncOkx(client: OkxAffiliateClient, now: number, opts: { isDemo: boolean; historyDays?: number }): Promise<Dataset> {
  const today = okxBusinessDate(now);
  const historyFrom = addDays(today, -(opts.historyDays ?? HISTORY_DAYS) + 1);
  const issues: ApiIssue[] = [];
  let apiCalls = 0;
  const call = <T>(p: Promise<T>) => (apiCalls++, p);

  const guard = async <T>(scope: string, fn: () => Promise<T>): Promise<T | { error: "forbidden" | "failed" }> => {
    try {
      return await fn();
    } catch (e) {
      const code = e instanceof OkxApiError ? e.code : "UNKNOWN";
      issues.push({ scope, code, message: e instanceof OkxApiError ? e.message : "알 수 없는 오류" });
      return { error: FORBIDDEN.has(code) ? "forbidden" : "failed" };
    }
  };
  const isErr = (v: unknown): v is { error: "forbidden" | "failed" } => typeof v === "object" && v !== null && "error" in v;

  const listInvitees = (p: InviteeListParams) =>
    fetchAllPages<OkxInvitee>(
      (page) => call(client.inviteeList({ ...p, page: String(page), limit: "1000", orderBy: "cTime", orderDir: "asc" })),
      (r) => r.uid,
    );

  // 1) 하부 파트너
  const subsRaw = await guard("하부 파트너 목록", () =>
    fetchAllPages(
      (page) => call(client.subAffiliateList({ page: String(page), limit: "100" })),
      (r) => r.subAffiliateUid,
    ),
  );
  const partners: Partner[] = isErr(subsRaw)
    ? []
    : subsRaw.map((r) => ({
        uid: r.subAffiliateUid,
        level: num(r.subAffiliateLevel, "subAffiliateLevel"),
        country: r.country,
        joinTime: num(r.joinTime, "joinTime"),
        commissionRate: num(r.commissionRate, "commissionRate"),
        isCompliant: r.isCompliant,
        inviteeCnt: num(r.inviteeCnt, "inviteeCnt"),
        traderCnt: num(r.traderCnt, "traderCnt"),
        lifetime: totalsOf(r),
      }));

  // 2) 회원 명단(누적) + 파트너별 필터로 소속 판정
  const roster = await guard("회원 목록", async () => {
    const all = await listInvitees({ periodType: "total" });
    const subs = [];
    for (const p of partners)
      subs.push({
        partnerUid: p.uid,
        level: p.level,
        rows: await listInvitees({ periodType: "total", subAffiliateUid: p.uid }),
      });
    return { all, subs };
  });

  let members: Member[] = [];
  let conflicts: string[] = [];
  let memberAccess: Dataset["memberAccess"] = "ok";
  let unfilteredHasAll = true;
  if (isErr(roster)) memberAccess = roster.error;
  else {
    const attr = attributeMembers(roster.subs.map((s) => ({ partnerUid: s.partnerUid, level: s.level, uids: s.rows.map((r) => r.uid) })));
    conflicts = attr.conflicts;
    const merged = new Map(roster.all.map((r) => [r.uid, r]));
    for (const s of roster.subs)
      for (const r of s.rows)
        if (!merged.has(r.uid)) {
          // 필터 없는 목록에 하부 회원이 빠져 있으면 일별 조회도 파트너별로 나눠서 한다.
          unfilteredHasAll = false;
          merged.set(r.uid, r);
        }
    members = [...merged.values()].map((r) => ({
      uid: r.uid,
      partnerUid: attr.owner.get(r.uid) ?? null,
      country: r.country,
      joinTime: num(r.joinTime, "joinTime"),
      firstTradeTime: ts(r.firstTradeTime),
      channelName: r.channelName,
      rebateRate: num(r.rebateRate, "rebateRate"),
      feeTierRank: num(r.feeTierRank, "feeTierRank"),
      kycVerified: r.kycStatus === "verified",
      kycTime: ts(r.kycTime),
      isCompliant: r.isCompliant,
      lifetime: totalsOf(r),
    }));
  }

  // 3) 전체 실적: 누적 + 일별
  const total = await guard("전체 실적(누적)", async () =>
    toSummary((await call(client.performanceSummary({ periodType: "total" }))).data[0]),
  );
  const summaryDaily: Dataset["summaryDaily"] = {};
  const summaryCoverage: Record<string, Coverage> = {};
  const memberCoverage: Record<string, Coverage> = {};
  const facts: DailyFact[] = [];

  for (const date of eachDay(historyFrom, today)) {
    const w = dayWindow(date, today);
    const s = await guard(`전체 실적 ${date}`, async () => toSummary((await call(client.performanceSummary(w))).data[0]));
    if (isErr(s)) summaryCoverage[date] = "failed";
    else {
      summaryDaily[date] = s;
      summaryCoverage[date] = "ok";
    }

    if (memberAccess !== "ok") continue;
    const day = await guard(`회원별 실적 ${date}`, async () => {
      const rows = new Map((await listInvitees(w)).map((r) => [r.uid, r]));
      if (!unfilteredHasAll)
        for (const p of partners) for (const r of await listInvitees({ ...w, subAffiliateUid: p.uid })) rows.set(r.uid, r);
      return [...rows.values()].map((r) => ({ date, uid: r.uid, ...totalsOf(r) }));
    });
    if (isErr(day)) memberCoverage[date] = "failed";
    else {
      memberCoverage[date] = "ok";
      // 전부 0인 행은 저장하지 않는다. coverage가 "ok"이면 행이 없는 것이 곧 실제 0이다.
      for (const f of day) if (f.vol || f.fee || f.commission || f.dep) facts.push(f);
    }
  }

  // 4) 링크
  const links: AffiliateLink[] = [];
  const own = await guard("추천 링크 목록", () =>
    fetchAllPages(
      (page) => call(client.linkList({ page: String(page), limit: "100" })),
      (r) => r.channelId,
    ),
  );
  if (!isErr(own))
    for (const l of own)
      links.push({
        channelId: l.channelId,
        channelName: l.channelName,
        joinLink: l.joinLink,
        kind: l.linkType,
        inviterRate: num(l.inviterCommissionRate, "inviterCommissionRate"),
        coInviterRate: l.coInviterCommissionRate === "" ? null : num(l.coInviterCommissionRate, "coInviterCommissionRate"),
        discountRate: num(l.inviteeDiscountRate, "inviteeDiscountRate"),
        inviteeCnt: num(l.inviteeCnt, "inviteeCnt"),
        traderCnt: num(l.traderCnt, "traderCnt"),
        totalCommission: num(l.totalCommission, "totalCommission"),
        commission24h: num(l.commission24h, "commission24h"),
        clickCnt: null,
        assessment: null,
        createdAt: num(l.cTime, "cTime"),
        isDefault: l.isDefault,
        normal: l.linkStatus === "normal",
      });
  const co = await guard("공동 초대자 링크 목록", () =>
    fetchAllPages(
      (page) => call(client.coInviterList({ page: String(page), limit: "100" })),
      (r) => r.channelId,
    ),
  );
  if (!isErr(co))
    for (const l of co)
      links.push({
        channelId: l.channelId,
        channelName: l.channelName,
        joinLink: l.joinLink,
        kind: "as_co_inviter",
        inviterRate: num(l.inviterCommissionRate, "inviterCommissionRate"),
        coInviterRate: num(l.coInviterCommissionRate, "coInviterCommissionRate"),
        discountRate: num(l.inviteeDiscountRate, "inviteeDiscountRate"),
        inviteeCnt: num(l.inviteeCnt, "inviteeCnt"),
        traderCnt: num(l.traderCnt, "traderCnt"),
        totalCommission: num(l.totalCommission, "totalCommission"),
        commission24h: num(l.commission24h, "commission24h"),
        clickCnt: num(l.clickCnt, "clickCnt"),
        assessment: l.channelAssessmentStatus,
        createdAt: num(l.cTime, "cTime"),
        isDefault: l.isDefault,
        normal: l.linkStatus === "normal",
      });

  return {
    exchange: "okx",
    isDemo: opts.isDemo,
    syncedAt: now,
    today,
    historyFrom,
    summaryTotal: isErr(total) ? null : total,
    summaryDaily,
    summaryCoverage,
    memberAccess,
    memberCoverage,
    members,
    partners,
    facts,
    links,
    attributionConflicts: conflicts,
    issues,
    apiCalls,
  };
}
