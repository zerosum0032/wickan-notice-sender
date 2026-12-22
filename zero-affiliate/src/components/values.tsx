import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { METRIC_LABEL, type Metric } from "@/lib/domain/metric";
import { count, krw, money, signedPercent, volume } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "./ui/badge";

const TONE = { failed: "down", forbidden: "warn", unavailable: "neutral" } as const;

export function MetricValue({
  m,
  kind,
  rate,
  size = "md",
}: {
  m: Metric;
  kind: "volume" | "money" | "count";
  rate?: number | null;
  size?: "lg" | "md";
}) {
  if (m.status !== "ok")
    return (
      <div>
        <Badge tone={TONE[m.status]}>{METRIC_LABEL[m.status]}</Badge>
        <p className="mt-1 text-xs text-dim">{m.reason}</p>
      </div>
    );
  const text = kind === "volume" ? volume(m.value) : kind === "money" ? money(m.value) : count(m.value);
  const won = kind === "count" || rate === undefined ? null : rate === null ? "환율 조회 실패" : `≈ ${krw(m.value * rate)}`;
  return (
    <div className="min-w-0">
      <p className={cn("wrap-anywhere font-semibold leading-tight", size === "lg" ? "text-2xl sm:text-[28px]" : "text-lg")}>
        {text}
        {kind === "count" && <span className="ml-0.5 text-xs font-normal text-dim">명</span>}
      </p>
      {kind !== "count" && (
        <p className="mt-0.5 text-xs text-muted">
          <span className="text-dim">USDT</span> {won}
        </p>
      )}
      {m.missing && (
        <Badge tone="warn" className="mt-1" title={m.missing.join(", ")}>
          {m.missing.length}일 누락, 실제보다 작음
        </Badge>
      )}
    </div>
  );
}

export function Delta({ value, label }: { value: number | null; label?: string }) {
  if (value === null) return <span className="text-xs text-dim">{label ? `${label} 비교 불가` : "–"}</span>;
  const flat = Math.abs(value) < 0.0005;
  const Icon = value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", flat ? "text-muted" : value > 0 ? "text-up" : "text-down")}>
      {!flat && <Icon className="size-3.5" aria-hidden />}
      {flat ? "0.0%" : signedPercent(value)}
      {label && <span className="ml-1 font-normal text-dim">{label}</span>}
    </span>
  );
}

export function Progress({ ratio, label }: { ratio: number; label: string }) {
  const p = Math.max(0, Math.min(1, ratio));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(p * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2 overflow-hidden rounded-full bg-raised"
    >
      <div className={cn("h-full rounded-full", ratio >= 1 ? "bg-up" : "bg-foreground")} style={{ width: `${p * 100}%` }} />
    </div>
  );
}
