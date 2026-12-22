import "server-only";
import type { Settings } from "./state-types";

export type FxRate = { status: "ok"; rate: number; source: string; at: number; stale: boolean } | { status: "failed"; source: string };

const TTL = 60_000;
let cache: { rate: number; at: number; fetchedAt: number } | null = null;
let lastTry = 0;
let inflight: Promise<void> | null = null;

async function load(): Promise<void> {
  try {
    const res = await fetch("https://api.upbit.com/v1/ticker?markets=KRW-USDT", {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    const j: unknown = res.ok ? await res.json() : null;
    const t = Array.isArray(j) ? j[0] : null;
    if (t && Number.isFinite(t.trade_price) && t.trade_price > 0 && Number.isFinite(t.trade_timestamp))
      cache = { rate: t.trade_price, at: t.trade_timestamp, fetchedAt: Date.now() };
  } catch {
    // 호출한 쪽에서 이전 값 또는 실패로 표시한다
  }
}

/** 업비트 공개 시세(API 키 불필요). 실패하면 마지막 값을 '지연'으로 표시하고, 그것도 없으면 실패로 둔다. */
export async function getFx(fx: Settings["fx"]): Promise<FxRate> {
  if (fx.mode === "manual") return { status: "ok", rate: fx.manualRate, source: "직접 입력", at: fx.manualAt, stale: false };
  const source = "업비트 KRW-USDT 체결가";
  const now = Date.now();
  if ((!cache || now - cache.fetchedAt > TTL) && !inflight && now - lastTry > 10_000) {
    lastTry = now;
    inflight = load().finally(() => {
      inflight = null;
    });
  }
  // 동시에 들어온 요청도 같은 조회를 기다린다. 이전 값이 있으면 기다리지 않는다.
  if (!cache && inflight) await inflight;
  if (!cache) return { status: "failed", source };
  return { status: "ok", rate: cache.rate, source, at: cache.at, stale: now - cache.fetchedAt > TTL * 5 };
}
