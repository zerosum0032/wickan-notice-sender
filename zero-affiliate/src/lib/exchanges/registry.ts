import type { ExchangeId } from "@/lib/domain/types";

/** 새 거래소는 여기에 등록하고 Dataset을 돌려주는 sync 함수를 추가한다. */
export const EXCHANGES: Record<ExchangeId, { name: string; status: "demo" | "planned"; dayOffset: string }> = {
  okx: { name: "OKX", status: "demo", dayOffset: "UTC+8" },
  bybit: { name: "Bybit", status: "planned", dayOffset: "미조사" },
};
