"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { buildAlerts } from "@/lib/data/alerts";
import { DEMO_ROLE_COOKIE, assertDemoMode, canViewData, getSession } from "@/lib/data/session";
import { checkPayout, closeMonth, settleMonth } from "@/lib/data/settlement";
import {
  alertSettingsSchema,
  annotationSchema,
  goalSchema,
  payoutSchema,
  qualificationSchema,
  ruleSchema,
  settingsSchema,
  stateSchema,
} from "@/lib/data/state-types";
import { getDataset, getState, resetState, updateState } from "@/lib/data/store";

export type Result = { ok: true } | { ok: false; error: string };

/** 사용자에게 보여줘도 되는 오류 */
class UserError extends Error {}

/**
 * 모든 쓰기 작업의 입구. 화면에서 버튼을 숨기는 것과 별개로 서버에서 권한을 확인한다.
 */
async function ownerAction(fn: (actor: string) => Promise<void>): Promise<Result> {
  const s = await getSession();
  if (s.role !== "owner") return { ok: false, error: "최고 관리자만 변경할 수 있습니다" };
  try {
    await fn(s.name);
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "입력값을 확인하세요" };
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error("action failed", e instanceof Error ? e.name : "unknown");
    return { ok: false, error: "저장하지 못했습니다. 다시 시도하세요" };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const uidSchema = z.string().regex(/^\d{1,30}$/);
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const tail = (uid: string) => `****${uid.slice(-4)}`;

export async function refreshData(): Promise<Result> {
  const s = await getSession();
  const state = await getState();
  if (!canViewData(s, state)) return { ok: false, error: "조회 권한이 없습니다" };
  // 연속 클릭으로 거래소 호출 제한을 넘지 않게 한다.
  if (Date.now() - state.demo.refreshedAt < 10_000) return { ok: false, error: "10초에 한 번만 새로고침할 수 있습니다" };
  await updateState(s.name, "수동 새로고침", "OKX(DEMO)", (d) => {
    d.demo.refreshedAt = Date.now();
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveAnnotation(uid: string, input: unknown): Promise<Result> {
  return ownerAction(async (actor) => {
    const id = uidSchema.parse(uid);
    const v = annotationSchema.parse(input);
    if (v.parentUid === id) throw new UserError("자기 자신을 상위 파트너로 지정할 수 없습니다");
    await updateState(actor, "메모 정보 수정", tail(id), (d) => {
      d.annotations[id] = v;
    });
  });
}

export async function saveRule(input: unknown): Promise<Result> {
  return ownerAction(async (actor) => {
    const r = ruleSchema.parse(input);
    await updateState(actor, "추가 페이백 규칙", `${tail(r.uid)} ${r.rate}%`, (d) => {
      d.rules = d.rules.filter((x) => !(x.target === r.target && x.uid === r.uid));
      if (r.rate > 0) d.rules.push(r);
    });
  });
}

export async function closeSettlement(month: string): Promise<Result> {
  return ownerAction(async (actor) => {
    const m = monthSchema.parse(month);
    const ds = await getDataset(await getState());
    await updateState(actor, "월 정산 확정", m, (d) => {
      const s = settleMonth(ds, d, m);
      if (s.state === "closed") throw new UserError("이미 확정된 달입니다");
      if (s.closeBlock) throw new UserError(s.closeBlock);
      d.closings[m] = closeMonth(ds, d, m, Date.now());
    });
  });
}

export async function reopenSettlement(month: string): Promise<Result> {
  return ownerAction(async (actor) => {
    const m = monthSchema.parse(month);
    await updateState(actor, "월 정산 확정 취소", m, (d) => {
      if (d.payouts.some((p) => p.month === m)) throw new UserError("지급 기록이 있는 달은 확정을 취소할 수 없습니다");
      delete d.closings[m];
    });
  });
}

const payoutInput = payoutSchema.omit({ id: true, createdAt: true });

export async function addPayout(input: unknown): Promise<Result> {
  return ownerAction(async (actor) => {
    const v = payoutInput.parse(input);
    if (v.paidAt > new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)) throw new UserError("지급일이 미래입니다");
    const ds = await getDataset(await getState());
    // 검사와 저장을 같은 잠금 안에서 처리해 두 번 눌러도 초과 지급이 기록되지 않는다.
    await updateState(actor, "지급 기록 추가", `${v.month} ${tail(v.uid)} ${v.amount} USDT`, (d) => {
      const err = checkPayout(settleMonth(ds, d, v.month), v.target, v.uid, v.amount);
      if (err) throw new UserError(err);
      d.payouts.push({ ...v, id: randomUUID(), createdAt: Date.now() });
    });
  });
}

export async function deletePayout(id: string): Promise<Result> {
  return ownerAction(async (actor) => {
    const pid = z.string().uuid().parse(id);
    const p = (await getState()).payouts.find((x) => x.id === pid);
    if (!p) throw new UserError("지급 기록을 찾을 수 없습니다");
    await updateState(actor, "지급 기록 삭제", `${p.month} ${tail(p.uid)} ${p.amount} USDT`, (d) => {
      d.payouts = d.payouts.filter((x) => x.id !== pid);
    });
  });
}

export async function acknowledgeAlerts(ids: string[] | "all"): Promise<Result> {
  return ownerAction(async (actor) => {
    const st = await getState();
    const known = buildAlerts(await getDataset(st), st.settings).map((a) => a.id);
    const target =
      ids === "all"
        ? known
        : z
            .array(z.string())
            .max(1000)
            .parse(ids)
            .filter((i) => known.includes(i));
    await updateState(actor, "알림 확인", `${target.length}건`, (d) => {
      d.ackedAlerts = [...new Set([...target, ...d.ackedAlerts])].slice(0, 5000);
    });
  });
}

const settingsPatch = z.discriminatedUnion("section", [
  z.object({ section: z.literal("shares"), value: settingsSchema.shape.shares }),
  z.object({ section: z.literal("estimate"), value: settingsSchema.shape.estimate }),
  z.object({ section: z.literal("alerts"), value: alertSettingsSchema }),
  z.object({ section: z.literal("goal"), value: goalSchema }),
  z.object({ section: z.literal("qualification"), value: qualificationSchema }),
  z.object({
    section: z.literal("fx"),
    value: z.object({ mode: z.enum(["upbit", "manual"]), manualRate: z.number().finite().min(1).max(100000) }),
  }),
  z.object({
    section: z.literal("partnerAccess"),
    value: z.object({ allowed: z.boolean(), evidence: z.string().trim().max(300) }),
  }),
]);
const SECTION_LABEL = {
  shares: "수익 배분 비율",
  estimate: "예상 수익 가정",
  alerts: "알림 기준",
  goal: "월간 목표",
  qualification: "자격 조건",
  fx: "환율",
  partnerAccess: "동업자 열람 권한",
};

export async function saveSettings(input: unknown): Promise<Result> {
  return ownerAction(async (actor) => {
    const p = settingsPatch.parse(input);
    if (p.section === "partnerAccess" && p.value.allowed && p.value.evidence.length < 5)
      throw new UserError("OKX 확인 근거(담당자, 날짜 등)를 5자 이상 입력해야 허용할 수 있습니다");
    await updateState(actor, "설정 변경", SECTION_LABEL[p.section], (d) => {
      const now = Date.now();
      switch (p.section) {
        case "fx":
          d.settings.fx = { ...p.value, manualAt: p.value.mode === "manual" ? now : d.settings.fx.manualAt };
          break;
        case "partnerAccess":
          d.settings.partnerAccess = { ...p.value, changedAt: now };
          break;
        default:
          Object.assign(d.settings, { [p.section]: p.value });
      }
    });
  });
}

export async function setScenario(scenario: string): Promise<Result> {
  return ownerAction(async (actor) => {
    const v = stateSchema.shape.demo.shape.scenario.parse(scenario);
    await updateState(actor, "DEMO 상황 변경", v, (d) => {
      d.demo.scenario = v;
    });
  });
}

export async function resetDemo(): Promise<Result> {
  return ownerAction((actor) => resetState(actor));
}

/** DEMO에서만 존재하는 역할 미리보기. 로그인 구현 시 제거한다. */
export async function setDemoRole(role: "owner" | "partner"): Promise<void> {
  assertDemoMode();
  (await cookies()).set(DEMO_ROLE_COOKIE, role === "partner" ? "partner" : "owner", {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
  });
  revalidatePath("/", "layout");
}
