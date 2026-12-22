import { describe, expect, it } from "vitest";
import { changeRate, failed, ok } from "@/lib/domain/metric";
import { resolvePeriod } from "@/lib/domain/period";
import { addDays, monthEnd, okxBusinessDate, okxDateParam, weekStart } from "@/lib/domain/time";
import type { OkxAffiliateClient } from "@/lib/exchanges/okx/api-types";
import { MockOkxClient, type DemoScenario } from "@/lib/exchanges/okx/mock-client";
import { attributeMembers, fetchAllPages, num, syncOkx } from "@/lib/exchanges/okx/sync";
import { activeTraders, dailySeries, partnerPerformance, reconcile, summaryMetric } from "@/lib/data/analytics";
import { buildAlerts } from "@/lib/data/alerts";
import { checkPayout, closeMonth, settleMonth, splitNet } from "@/lib/data/settlement";
import { DEFAULT_SETTINGS, settingsSchema, type AppState } from "@/lib/data/state-types";
import { toExternalMessage } from "@/lib/data/notifier";
import { toCsv } from "@/lib/csv";

const NOW = Date.parse("2026-12-22T20:40:00Z"); // KST 12-23 05:40, UTC+8 12-23 04:40
const load = (s: DemoScenario = "normal", c?: OkxAffiliateClient) => syncOkx(c ?? new MockOkxClient(NOW, s), NOW, { isDemo: true });
const state = (over: Partial<AppState> = {}): AppState => ({
  version: 1,
  annotations: {},
  rules: [],
  closings: {},
  payouts: [],
  settings: structuredClone(DEFAULT_SETTINGS),
  ackedAlerts: [],
  audit: [],
  demo: { scenario: "normal", refreshedAt: 0 },
  ...over,
});

describe("날짜 규칙", () => {
  it("OKX 하루는 한국 시간 01:00에 시작한다", () => {
    expect(okxBusinessDate(Date.parse("2026-12-03T00:59:59+09:00"))).toBe("2026-12-02");
    expect(okxBusinessDate(Date.parse("2026-12-03T01:00:00+09:00"))).toBe("2026-12-03");
  });
  it("begin/end는 공식 문서 예시와 같은 값이다", () => {
    expect(okxDateParam("2026-12-03")).toBe("1796256000000");
  });
  it("월말·주 시작·윤년", () => {
    expect(monthEnd("2028-02")).toBe("2028-02-29");
    expect(weekStart("2026-12-20")).toBe("2026-12-14"); // 일요일
    expect(weekStart("2026-12-21")).toBe("2026-12-21");
  });
});

describe("조회 기간", () => {
  const t = "2026-12-23";
  it("7일은 OKX last_7d처럼 어제까지다", () => {
    expect(resolvePeriod({ period: "7d" }, t)).toMatchObject({ from: "2026-12-16", to: "2026-12-22" });
  });
  it("이번 달은 끝난 날짜끼리만 비교한다", () => {
    expect(resolvePeriod({ period: "this_month" }, t).compare).toMatchObject({
      current: { from: "2026-12-01", to: "2026-12-22" },
      previous: { from: "2026-11-01", to: "2026-11-22" },
    });
    expect(resolvePeriod({ period: "this_month" }, "2026-12-01").compare).toBeNull();
    expect(resolvePeriod({ period: "this_month" }, "2026-03-31").compare?.previous.to).toBe("2026-02-28");
  });
  it("오늘은 진행 중이라 비교하지 않는다", () => {
    expect(resolvePeriod({ period: "today" }, t).compare).toBeNull();
  });
  it("잘못된 직접 설정은 기본값으로, 뒤집힌 날짜는 바로잡는다", () => {
    expect(resolvePeriod({ period: "custom", from: "2026-02-31", to: "x" }, t).key).toBe("30d");
    expect(resolvePeriod({ period: "custom", from: "2026-12-10", to: "2026-12-01" }, t)).toMatchObject({
      from: "2026-12-01",
      to: "2026-12-10",
    });
    expect(resolvePeriod({ period: "custom", from: "2027-01-01", to: "2027-02-01" }, t)).toMatchObject({ from: t, to: t });
  });
});

describe("값 상태", () => {
  it("실패·누락이 있으면 증감률을 만들지 않는다", () => {
    expect(changeRate(ok(10), failed("x"))).toBeNull();
    expect(changeRate(ok(10, ["2026-12-01"]), ok(5))).toBeNull();
    expect(changeRate(ok(10), ok(0))).toBeNull();
    expect(changeRate(ok(10), ok(8))).toBeCloseTo(0.25);
  });
  it("빈 문자열을 0으로 바꾸지 않는다", () => {
    expect(() => num("", "vol")).toThrow();
    expect(num("0", "vol")).toBe(0);
  });
});

describe("페이지 처리", () => {
  const src = Array.from({ length: 25 }, (_, i) => ({ id: String(i) }));
  const page = (rows: { id: string }[], p: number) => ({
    code: "0",
    msg: "",
    totalPage: String(Math.ceil(rows.length / 10)),
    data: rows.slice((p - 1) * 10, p * 10),
  });
  it("끝 페이지까지 모두 읽는다", async () => {
    expect(
      await fetchAllPages(
        async (p) => page(src, p),
        (r) => r.id,
      ),
    ).toHaveLength(25);
  });
  it("중간에 목록이 밀리면 다시 읽는다", async () => {
    let calls = 0;
    const rows = await fetchAllPages(
      async (p) => {
        calls++;
        return page(calls === 1 ? src : [{ id: "new" }, ...src], p);
      },
      (r) => r.id,
    );
    expect(rows).toHaveLength(26);
    expect(new Set(rows.map((r) => r.id)).size).toBe(26);
  });
  it("계속 바뀌면 불완전한 결과 대신 오류를 낸다", async () => {
    let n = 0;
    await expect(
      fetchAllPages(
        async (p) => ({ ...page(src, p), totalPage: String(3 + (n++ % 2)) }),
        (r) => r.id,
      ),
    ).rejects.toThrow();
  });
});

describe("소속 판정과 중복 방지", () => {
  it("상·하위 파트너 필터에 모두 잡힌 회원은 깊은 단계 한 곳에만 귀속", () => {
    const { owner, conflicts } = attributeMembers([
      { partnerUid: "P2", level: 2, uids: ["1", "2"] },
      { partnerUid: "P3", level: 3, uids: ["2"] },
    ]);
    expect([...owner]).toEqual(
      expect.arrayContaining([
        ["1", "P2"],
        ["2", "P3"],
      ]),
    );
    expect(conflicts).toEqual(["2"]);
  });

  it("필터 없는 목록이 하부를 포함하든 제외하든 결과가 같다", async () => {
    const a = await load();
    const base = new MockOkxClient(NOW);
    const subUids = new Set(a.members.filter((m) => m.partnerUid).map((m) => m.uid));
    const directOnly = new Proxy(base, {
      get(t, k) {
        if (k !== "inviteeList") return Reflect.get(t, k).bind(t);
        return async (p: Parameters<OkxAffiliateClient["inviteeList"]>[0]) => {
          const r = await t.inviteeList(p);
          return p.subAffiliateUid ? r : { ...r, data: r.data.filter((x) => !subUids.has(x.uid)) };
        };
      },
    });
    const b = await load("normal", directOnly);
    expect(b.members.length).toBe(a.members.length);
    expect(b.facts.length).toBe(a.facts.length);
    const r = { from: "2026-11-01", to: "2026-11-30" };
    for (const [uid, p] of partnerPerformance(a, r)) expect(partnerPerformance(b, r).get(uid)!.vol).toBeCloseTo(p.vol, 4);
    expect(b.apiCalls).toBeGreaterThan(a.apiCalls);
  });

  it("전체 실적과 회원별 합계가 일치하고, 직접+하부 합이 전체와 같다", async () => {
    const ds = await load();
    const r = { from: ds.historyFrom, to: ds.today };
    const c = reconcile(ds, r);
    expect(c.days).toBe(180);
    expect(c.volGap).toBeLessThan(1e-9);
    expect(c.comGap).toBeLessThan(1e-9);
    expect(new Set(ds.members.map((m) => m.uid)).size).toBe(ds.members.length);
    expect(ds.partners.reduce((a, p) => a + p.inviteeCnt, 0)).toBe(ds.members.filter((m) => m.partnerUid).length);
  });

  it("활성 거래자는 고유 UID라서 상품별 합보다 작다", async () => {
    const ds = await load();
    const d = addDays(ds.today, -1);
    const a = activeTraders(ds, { from: d, to: d });
    const s = ds.summaryDaily[d].byCategory;
    expect(a.status === "ok" && a.value).toBeGreaterThan(0);
    expect(a.status === "ok" && a.value).toBeLessThan(s.SPOT.traders + s.DERIVATIVE.traders);
  });
});

describe("장애 상황", () => {
  it("오늘 조회 실패는 0이 아니라 실패", async () => {
    const ds = await load("today_failed");
    const t = { from: ds.today, to: ds.today };
    expect(summaryMetric(ds, t, "vol").status).toBe("failed");
    const m = summaryMetric(ds, { from: "2026-12-01", to: ds.today }, "vol");
    expect(m).toMatchObject({ status: "ok", missing: [ds.today] });
    expect(dailySeries(ds, t)[0].vol).toBeNull();
  });
  it("하루 누락이면 증감률 계산과 월 확정을 막는다", async () => {
    const ds = await load("gap");
    const gap = addDays(ds.today, -5);
    expect(ds.summaryCoverage[gap]).toBe("failed");
    expect(buildAlerts(ds, DEFAULT_SETTINGS)[0].type).toBe("data");
    ds.today = "2027-01-02";
    expect(settleMonth(ds, state(), "2026-12").closeBlock).not.toBeNull();
  });
  it("권한 없음은 실패와 구분하고, 거짓 알림을 만들지 않는다", async () => {
    const ds = await load("forbidden");
    expect(activeTraders(ds, { from: ds.today, to: ds.today }).status).toBe("forbidden");
    expect(buildAlerts(ds, DEFAULT_SETTINGS).every((a) => a.type === "data")).toBe(true);
  });
  it("보유 기간 이전은 제공 안 됨", async () => {
    const ds = await load();
    expect(summaryMetric(ds, { from: addDays(ds.historyFrom, -1), to: ds.today }, "vol").status).toBe("unavailable");
  });
});

describe("가상 클라이언트의 공식 규칙", () => {
  const c = new MockOkxClient(NOW);
  it("begin만 보내면 50014, 180일 이전·90일 초과·limit 초과·미정의 파라미터는 거부", async () => {
    await expect(c.inviteeList({ begin: "1" })).rejects.toMatchObject({ code: "50014" });
    const q = (from: string, to: string) => ({ begin: okxDateParam(from), end: okxDateParam(to) });
    await expect(c.inviteeList(q("2026-01-01", "2026-01-02"))).rejects.toMatchObject({ code: "51000" });
    await expect(c.inviteeList(q("2026-08-01", "2026-12-01"))).rejects.toMatchObject({ code: "51000" });
    await expect(c.inviteeList({ limit: "1001" })).rejects.toMatchObject({ code: "51000" });
    await expect(c.inviteeList({ keyword: "x" } as never)).rejects.toMatchObject({ code: "51000" });
  });
});

describe("정산", () => {
  it("배분 합계는 순수익과 항상 같다", () => {
    for (const net of ["100.01", "0.01", "33.33", "-5.55", "0.00"])
      for (const pct of [50, 33.3, 60, 0, 100]) {
        const s = splitNet(net, [
          { name: "a", pct },
          { name: "b", pct: 100 - pct },
        ]);
        expect(Math.round(s.reduce((x, y) => x + Number(y.amount) * 100, 0))).toBe(Math.round(Number(net) * 100));
      }
  });

  it("확정 뒤에는 요율을 바꿔도 금액이 변하지 않는다", async () => {
    const ds = await load();
    const uid = ds.partners[0].uid;
    const st = state({ rules: [{ target: "partner", uid, basis: "commission", rate: 20 }] });
    const before = settleMonth(ds, st, "2026-11");
    const perf = partnerPerformance(ds, { from: "2026-11-01", to: "2026-11-30" }).get(uid)!;
    expect(Number(before.rows[0].due)).toBe(Math.floor(perf.commission * 20 + 1e-7) / 100);
    st.closings["2026-11"] = closeMonth(ds, st, "2026-11", NOW);
    st.rules[0].rate = 90;
    st.settings.shares[0].pct = 10;
    st.settings.shares[1].pct = 90;
    const after = settleMonth(ds, st, "2026-11");
    expect(after.due).toBe(before.due);
    expect(after.shares).toEqual(before.shares);
    expect(() => closeMonth(ds, st, "2026-11", NOW)).toThrow();
  });

  it("진행 중인 달은 확정할 수 없고, 초과 지급은 막는다", async () => {
    const ds = await load();
    const uid = ds.partners[0].uid;
    const st = state({ rules: [{ target: "partner", uid, basis: "commission", rate: 20 }] });
    expect(() => closeMonth(ds, st, "2026-12", NOW)).toThrow();
    expect(checkPayout(settleMonth(ds, st, "2026-11"), "partner", uid, "1")).toMatch("확정");
    st.closings["2026-11"] = closeMonth(ds, st, "2026-11", NOW);
    const s = settleMonth(ds, st, "2026-11");
    const due = s.rows[0].due;
    expect(checkPayout(s, "partner", uid, due)).toBeNull();
    expect(checkPayout(s, "partner", uid, (Number(due) + 0.01).toFixed(2))).toMatch("넘을 수 없습니다");
    expect(checkPayout(s, "partner", uid, "0")).not.toBeNull();
    st.payouts.push({
      id: crypto.randomUUID(),
      month: "2026-11",
      target: "partner",
      uid,
      amount: "1.00",
      paidAt: "2026-12-01",
      memo: "",
      createdAt: NOW,
    });
    const p = settleMonth(ds, st, "2026-11");
    expect(p.rows[0].status).toBe("partial");
    expect(Number(p.paid) + Number(p.unpaid)).toBeCloseTo(Number(p.due), 6);
  });

  it("회원 규칙과 파트너 규칙이 겹치면 알려준다", async () => {
    const ds = await load();
    const m = ds.members.find((x) => x.partnerUid)!;
    const st = state({
      rules: [
        { target: "partner", uid: m.partnerUid!, basis: "commission", rate: 10 },
        { target: "member", uid: m.uid, basis: "commission", rate: 10 },
      ],
    });
    expect(settleMonth(ds, st, "2026-11").overlaps).toEqual([m.uid]);
  });

  it("배분 비율 합이 100이 아니면 저장할 수 없다", () => {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.shares[0].pct = 70;
    expect(settingsSchema.safeParse(s).success).toBe(false);
  });
});

describe("알림", () => {
  it("다시 계산해도 id가 같고 중복이 없다", async () => {
    const ds = await load();
    const a = buildAlerts(ds, DEFAULT_SETTINGS);
    expect(new Set(a.map((x) => x.id)).size).toBe(a.length);
    expect(buildAlerts(await load(), DEFAULT_SETTINGS).map((x) => x.id)).toEqual(a.map((x) => x.id));
    expect(new Set(a.map((x) => x.type)).size).toBeGreaterThanOrEqual(5);
  });
  it("외부 메시지에 전체 UID가 나가지 않는다", async () => {
    const ds = await load();
    for (const a of buildAlerts(ds, DEFAULT_SETTINGS)) if (a.subject) expect(toExternalMessage(a)).not.toContain(a.subject.uid);
  });
});

describe("CSV", () => {
  it("엑셀 수식 주입을 막고 따옴표를 처리한다", () => {
    const csv = toCsv([
      ["닉네임", "값"],
      ['=HYPERLINK("x")', -5],
      ["a,b", null],
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")",-5`);
    expect(csv).toContain('"a,b",');
  });
});
