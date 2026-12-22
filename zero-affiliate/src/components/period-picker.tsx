"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PERIODS, type Period } from "@/lib/domain/period";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function PeriodPicker({ period, min, max }: { period: Period; min: string; max: string }) {
  const path = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const [custom, setCustom] = useState(period.key === "custom");
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);

  const href = (key: string, extra: Record<string, string> = {}) => {
    const p = new URLSearchParams(params);
    p.delete("from");
    p.delete("to");
    p.set("period", key);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return `${path}?${p}`;
  };
  const chip = (on: boolean) =>
    cn(
      "inline-flex h-9 shrink-0 items-center rounded-md px-3 text-[13px]",
      on ? "bg-foreground font-semibold text-black" : "text-muted hover:bg-raised hover:text-foreground",
    );

  return (
    <div>
      <div
        className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
        role="group"
        aria-label="조회 기간"
      >
        {PERIODS.filter((p) => p.key !== "custom").map((p) => (
          <Link
            key={p.key}
            href={href(p.key)}
            scroll={false}
            onClick={() => setCustom(false)}
            aria-current={!custom && period.key === p.key ? "true" : undefined}
            className={chip(!custom && period.key === p.key)}
          >
            {p.label}
          </Link>
        ))}
        <button type="button" className={chip(custom)} aria-expanded={custom} onClick={() => setCustom((v) => !v)}>
          직접 설정
        </button>
      </div>
      {custom && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(href("custom", { from, to }), { scroll: false });
          }}
        >
          <Input
            type="date"
            aria-label="시작일"
            className="w-40"
            value={from}
            min={min}
            max={max}
            required
            onChange={(e) => setFrom(e.target.value)}
          />
          <span className="text-dim">~</span>
          <Input
            type="date"
            aria-label="종료일"
            className="w-40"
            value={to}
            min={min}
            max={max}
            required
            onChange={(e) => setTo(e.target.value)}
          />
          <Button type="submit" size="sm" variant="outline">
            조회
          </Button>
          <span className="text-xs text-dim">{min}부터 조회할 수 있습니다</span>
        </form>
      )}
      <p className="mt-2 text-xs text-dim">
        {period.from === period.to ? period.from : `${period.from} ~ ${period.to}`}
        {period.includesToday && " · 오늘은 진행 중"}
        {(period.key === "7d" || period.key === "30d") && " · OKX 기준과 같이 어제까지"}
      </p>
    </div>
  );
}
