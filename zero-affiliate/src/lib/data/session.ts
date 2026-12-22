import "server-only";
import { cookies } from "next/headers";
import type { AppState } from "./state-types";

export type Role = "owner" | "partner";
export interface Session {
  role: Role;
  name: string;
}
export const DEMO_ROLE_COOKIE = "za_demo_role";

/**
 * 로그인(6단계)이 붙기 전에는 가상 데이터 모드만 허용한다.
 * 실데이터 모드로 바꿔도 여기서 멈추므로 로그인 없이 실제 데이터가 노출될 수 없다.
 */
export function assertDemoMode(): void {
  const mode = process.env.DATA_MODE ?? "demo";
  if (mode !== "demo") throw new Error("DATA_MODE=demo만 지원합니다. 실데이터는 로그인과 접근 통제를 구현한 뒤 연결합니다.");
}

/** 화면 숨김이 아니라 서버에서 역할을 판단한다. 6단계에서 Supabase 세션 검증으로 교체. */
export async function getSession(): Promise<Session> {
  assertDemoMode();
  const role: Role = (await cookies()).get(DEMO_ROLE_COOKIE)?.value === "partner" ? "partner" : "owner";
  return { role, name: role === "owner" ? "최고 관리자" : "동업자" };
}

export const canViewData = (s: Session, state: AppState) => s.role === "owner" || state.settings.partnerAccess.allowed;
