import { z } from "zod";
import { DEMO_SCENARIOS, type DemoScenario } from "@/lib/exchanges/okx/mock-client";

const uid = z.string().regex(/^\d{1,30}$/, "UID는 숫자여야 합니다");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const text = (max: number) => z.string().trim().max(max);
/** 소수 둘째 자리까지의 금액 문자열 */
const amount = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "금액은 0 이상, 소수 둘째 자리까지 입력하세요");
const pct = z.number().finite().min(0).max(100);

export const annotationSchema = z.object({
  nickname: text(40),
  telegram: text(40).regex(/^$|^@?[A-Za-z0-9_]{4,32}$/, "텔레그램 아이디 형식이 아닙니다"),
  memo: text(1000),
  /** 3단계 하부의 상위 파트너. OKX API가 제공하지 않아 직접 입력한다. */
  parentUid: z.union([uid, z.literal("")]),
});
export type Annotation = z.infer<typeof annotationSchema>;

export const ruleSchema = z.object({
  target: z.enum(["member", "partner"]),
  uid,
  basis: z.enum(["commission", "fee"]),
  /** 퍼센트. 20 = 20% */
  rate: pct,
});
export type PaybackRule = z.infer<typeof ruleSchema>;

export const lineSchema = ruleSchema.extend({ base: z.string(), due: amount });
export type SettlementLine = z.infer<typeof lineSchema>;

const shareSchema = z.object({ name: text(20).min(1), pct });
export type Share = z.infer<typeof shareSchema>;

export const closingSchema = z.object({
  month,
  closedAt: z.number(),
  gross: z.string(),
  lines: z.array(lineSchema),
  shares: z.array(shareSchema),
});
export type Closing = z.infer<typeof closingSchema>;

export const payoutSchema = z.object({
  id: z.string().uuid(),
  month,
  target: z.enum(["member", "partner"]),
  uid,
  amount,
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  memo: text(200),
  createdAt: z.number(),
});
export type Payout = z.infer<typeof payoutSchema>;

export const alertSettingsSchema = z.object({
  newMember: z.boolean(),
  largeVolume: z.number().finite().min(1).max(1e12),
  inactiveDays: z.number().int().min(1).max(179),
  partnerDropPct: z.number().finite().min(1).max(100),
  noCommissionVolume: z.number().finite().min(1).max(1e12),
});
export const goalSchema = z.object({
  volume: z.number().finite().min(0).max(1e15),
  commission: z.number().finite().min(0).max(1e12),
  newMembers: z.number().int().min(0).max(1e6),
});
export const qualificationSchema = z.object({
  /** OKX 하부 링크 규정: 직전 2개월 활성 거래자 5명 이상 */
  linkMinTraders: z.number().int().min(1).max(1000),
  /** 내 등급 유지 조건. OKX가 수치를 공개하지 않아 직접 입력한다. */
  myVolume: z.number().finite().min(0).max(1e15),
  myNewTraders: z.number().int().min(0).max(1e6),
});
export const fxSchema = z.object({
  mode: z.enum(["upbit", "manual"]),
  manualRate: z.number().finite().min(1).max(100000),
  manualAt: z.number(),
});
export const settingsSchema = z.object({
  shares: z
    .array(shareSchema)
    .length(2)
    .refine((s) => Math.abs(s[0].pct + s[1].pct - 100) < 1e-9, "배분 비율의 합은 100%여야 합니다"),
  estimate: z.object({ feePct: pct, commissionPct: pct }),
  alerts: alertSettingsSchema,
  goal: goalSchema,
  qualification: qualificationSchema,
  fx: fxSchema,
  partnerAccess: z.object({ allowed: z.boolean(), evidence: text(300), changedAt: z.number() }),
});
export type Settings = z.infer<typeof settingsSchema>;

export const auditSchema = z.object({ at: z.number(), actor: z.string(), action: z.string(), detail: z.string() });
export type AuditEntry = z.infer<typeof auditSchema>;

export const stateSchema = z.object({
  version: z.literal(1),
  annotations: z.record(z.string(), annotationSchema),
  rules: z.array(ruleSchema),
  closings: z.record(z.string(), closingSchema),
  payouts: z.array(payoutSchema),
  settings: settingsSchema,
  ackedAlerts: z.array(z.string()),
  audit: z.array(auditSchema),
  demo: z.object({
    scenario: z.enum(Object.keys(DEMO_SCENARIOS) as [DemoScenario, ...DemoScenario[]]),
    refreshedAt: z.number(),
  }),
});
export type AppState = z.infer<typeof stateSchema>;

export const EMPTY_ANNOTATION: Annotation = { nickname: "", telegram: "", memo: "", parentUid: "" };
export const DEFAULT_SETTINGS: Settings = {
  shares: [
    { name: "최고 관리자", pct: 60 },
    { name: "동업자", pct: 40 },
  ],
  estimate: { feePct: 0.05, commissionPct: 30 },
  alerts: { newMember: true, largeVolume: 1_000_000, inactiveDays: 30, partnerDropPct: 30, noCommissionVolume: 10_000 },
  goal: { volume: 110_000_000, commission: 10_000, newMembers: 40 },
  qualification: { linkMinTraders: 5, myVolume: 100_000_000, myNewTraders: 10 },
  fx: { mode: "upbit", manualRate: 1400, manualAt: 0 },
  partnerAccess: { allowed: false, evidence: "", changedAt: 0 },
};
