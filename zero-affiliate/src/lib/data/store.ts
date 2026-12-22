import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { addMonths, monthEnd, monthOf } from "@/lib/domain/time";
import type { Dataset } from "@/lib/domain/types";
import { DEMO_PARTNER_UIDS, MockOkxClient, demoMemberUid } from "@/lib/exchanges/okx/mock-client";
import { syncOkx } from "@/lib/exchanges/okx/sync";
import { assertDemoMode } from "./session";
import { closeMonth } from "./settlement";
import { DEFAULT_SETTINGS, stateSchema, type AppState } from "./state-types";

/**
 * DEMO 저장소: 사용자가 입력한 값(닉네임·메모·정산·설정)을 .demo-data/state.json에 둔다.
 * 5~6단계에서 같은 함수 모양을 유지한 채 Supabase로 바꾼다.
 */
const FILE = path.join(process.cwd(), ".demo-data", "state.json");
const SYNC_MS = 5 * 60_000;

// 개발 서버가 모듈을 다시 불러와도 유지되도록 globalThis에 둔다.
const g = globalThis as unknown as {
  zaState?: AppState;
  zaQueue?: Promise<unknown>;
  zaData?: { key: string; value: Promise<Dataset> };
};

function buildDataset(now: number, scenario: AppState["demo"]["scenario"]): Promise<Dataset> {
  return syncOkx(new MockOkxClient(now, scenario), now, { isDemo: true });
}

export function getDataset(state: AppState): Promise<Dataset> {
  assertDemoMode();
  // 5분마다, 또는 수동 새로고침 시점에 갱신
  const at = Math.max(Math.floor(Date.now() / SYNC_MS) * SYNC_MS, state.demo.refreshedAt);
  const key = `${at}:${state.demo.scenario}`;
  if (g.zaData?.key !== key) {
    const value = buildDataset(at, state.demo.scenario);
    value.catch(() => {
      if (g.zaData?.key === key) g.zaData = undefined;
    });
    g.zaData = { key, value };
  }
  return g.zaData.value;
}

async function seed(): Promise<AppState> {
  const now = Date.now();
  const names = ["알파", "브라보", "찰리", "델타", "에코", "폭스", "골프", "호텔"];
  const state: AppState = {
    version: 1,
    annotations: Object.fromEntries(
      DEMO_PARTNER_UIDS.map((uid, i) => [
        uid,
        {
          nickname: `DEMO 파트너 ${names[i]}`,
          telegram: i < 5 ? `@demo_partner_${i + 1}` : "",
          memo: i === 1 ? "가상 메모: 최근 거래량 감소, 다음 주 통화 예정" : "",
          parentUid: i >= 6 ? DEMO_PARTNER_UIDS[i - 6] : "",
        },
      ]),
    ),
    rules: [
      { target: "partner", uid: DEMO_PARTNER_UIDS[0], basis: "commission", rate: 20 },
      { target: "partner", uid: DEMO_PARTNER_UIDS[2], basis: "commission", rate: 15 },
      { target: "partner", uid: DEMO_PARTNER_UIDS[3], basis: "commission", rate: 10 },
    ],
    closings: {},
    payouts: [],
    settings: structuredClone(DEFAULT_SETTINGS),
    ackedAlerts: [],
    audit: [],
    demo: { scenario: "normal", refreshedAt: 0 },
  };
  for (let i = 0; i < 12; i++)
    state.annotations[demoMemberUid(i * 7)] = { nickname: `DEMO 회원 ${i + 1}`, telegram: "", memo: "", parentUid: "" };

  const ds = await buildDataset(now, "normal");
  const direct = ds.members
    .filter((m) => !m.partnerUid && m.lifetime.commission > 0)
    .sort((a, b) => b.lifetime.commission - a.lifetime.commission);
  for (const m of direct.slice(0, 5)) state.rules.push({ target: "member", uid: m.uid, basis: "fee", rate: 5 });

  // 지지난달은 전액 지급, 지난달은 일부 지급한 상태로 시작
  const thisMonth = monthOf(ds.today);
  for (const [back, payAll] of [
    [-2, true],
    [-1, false],
  ] as const) {
    const month = addMonths(thisMonth, back);
    const c = closeMonth(ds, state, month, now);
    state.closings[month] = c;
    c.lines.forEach((l, i) => {
      if (Number(l.due) <= 0 || (!payAll && i % 2)) return;
      state.payouts.push({
        id: randomUUID(),
        month,
        target: l.target,
        uid: l.uid,
        amount: l.due,
        paidAt: monthEnd(month),
        memo: "DEMO 지급 기록",
        createdAt: now,
      });
    });
  }
  return state;
}

async function persist(s: AppState) {
  try {
    await mkdir(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
    await rename(tmp, FILE);
  } catch {
    // 읽기 전용 환경에서는 메모리에만 남는다(DEMO 한정)
  }
}

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const p = (g.zaQueue ?? Promise.resolve()).then(fn, fn);
  g.zaQueue = p.catch(() => undefined);
  return p;
}

async function load(): Promise<AppState> {
  if (g.zaState) return g.zaState;
  let s: AppState | null = null;
  try {
    const parsed = stateSchema.safeParse(JSON.parse(await readFile(FILE, "utf8")));
    if (parsed.success) s = parsed.data;
  } catch {
    // 파일 없음 → 새로 만든다
  }
  if (!s) {
    s = await seed();
    await persist(s);
  }
  g.zaState = s;
  return s;
}

export const getState = (): Promise<AppState> => (g.zaState ? Promise.resolve(g.zaState) : enqueue(load));

/** 한 번에 하나씩 처리한다. 검증에 실패하면 아무것도 저장하지 않는다. */
export function updateState(actor: string, action: string, detail: string, fn: (draft: AppState) => void | Promise<void>): Promise<void> {
  return enqueue(async () => {
    const draft = structuredClone(await load());
    await fn(draft);
    draft.audit.unshift({ at: Date.now(), actor, action, detail });
    draft.audit = draft.audit.slice(0, 300);
    const next = stateSchema.parse(draft);
    await persist(next);
    g.zaState = next;
  });
}

export function resetState(actor: string): Promise<void> {
  return enqueue(async () => {
    const s = await seed();
    s.audit.unshift({ at: Date.now(), actor, action: "DEMO 초기화", detail: "모든 입력값을 처음 상태로 되돌림" });
    await persist(s);
    g.zaState = s;
  });
}
