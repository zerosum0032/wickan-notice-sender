import "server-only";
import { redirect } from "next/navigation";
import { getFx } from "./fx";
import { canViewData, getSession } from "./session";
import { getDataset, getState } from "./store";

/** 데이터가 나오는 모든 화면의 입구. 권한이 없으면 데이터를 읽기 전에 돌려보낸다. */
export async function requireData() {
  const [session, state] = await Promise.all([getSession(), getState()]);
  if (!canViewData(session, state)) redirect("/blocked");
  const [ds, fx] = await Promise.all([getDataset(state), getFx(state.settings.fx)]);
  return { session, state, ds, fx, rate: fx.status === "ok" ? fx.rate : null };
}

export async function requireOwnerPage() {
  const ctx = await requireData();
  if (ctx.session.role !== "owner") redirect("/blocked?reason=owner");
  return ctx;
}
