import type { ReactNode } from "react";
import type { FxRate } from "@/lib/data/fx";
import { formatKst } from "@/lib/domain/time";
import type { Dataset } from "@/lib/domain/types";
import { money } from "@/lib/format";
import { RefreshButton } from "./sync-bar";

export function PageHeader({ title, ds, fx, children }: { title: ReactNode; ds: Dataset; fx: FxRate; children?: ReactNode }) {
  return (
    <header className="mb-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-xl font-bold sm:text-2xl">{title}</h1>
        <RefreshButton />
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-dim">
        <span>마지막 업데이트 {formatKst(ds.syncedAt)} KST</span>
        <span>OKX 집계일 {ds.today} (UTC+8, 한국 시간 01시 시작)</span>
        <span>
          {fx.status === "ok"
            ? `1 USDT = ₩${money(fx.rate)} · ${fx.source} ${formatKst(fx.at)}${fx.stale ? " (갱신 지연)" : ""}`
            : `환율 조회 실패 · ${fx.source}`}
        </span>
      </p>
      {children && <div className="mt-4">{children}</div>}
    </header>
  );
}
