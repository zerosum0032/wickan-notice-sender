"use client";
import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { acknowledgeAlerts } from "@/app/actions";
import { cn } from "@/lib/utils";
import { ActionMessage } from "./action-message";
import { Badge, type Tone } from "./ui/badge";
import { Button } from "./ui/button";
import { useAction } from "./use-action";

export interface AlertItem {
  id: string;
  type: string;
  typeLabel: string;
  level: "info" | "warn" | "critical";
  date: string;
  title: string;
  detail: string;
  name: string | null;
  href: string | null;
  read: boolean;
}
const LEVEL: Record<AlertItem["level"], { text: string; tone: Tone }> = {
  critical: { text: "긴급", tone: "down" },
  warn: { text: "주의", tone: "warn" },
  info: { text: "정보", tone: "info" },
};
const PAGE = 40;

export function AlertList({ items, types, canEdit }: { items: AlertItem[]; types: { key: string; label: string }[]; canEdit: boolean }) {
  const [type, setType] = useState("");
  const [showRead, setShowRead] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const { pending, msg, run } = useAction();
  const base = items.filter((i) => showRead || !i.read);
  const view = base.filter((i) => !type || i.type === type);
  const chip = (on: boolean) =>
    cn(
      "inline-flex h-9 shrink-0 items-center rounded-md px-3 text-[13px]",
      on ? "bg-foreground font-semibold text-black" : "text-muted hover:bg-raised",
    );
  const pick = (t: string) => {
    setType(t);
    setLimit(PAGE);
  };
  return (
    <div>
      <div className="flex gap-1 overflow-x-auto p-4 pb-2 [scrollbar-width:none] md:flex-wrap" role="group" aria-label="알림 종류">
        <button type="button" className={chip(!type)} aria-pressed={!type} onClick={() => pick("")}>
          전체 {base.length}
        </button>
        {types.map((t) => {
          const n = base.filter((i) => i.type === t.key).length;
          return (
            <button key={t.key} type="button" className={chip(type === t.key)} aria-pressed={type === t.key} onClick={() => pick(t.key)}>
              {t.label} {n}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 pb-3">
        <label className="flex min-h-9 items-center gap-2 text-[13px] text-muted">
          <input type="checkbox" checked={showRead} onChange={(e) => setShowRead(e.target.checked)} className="size-4 accent-white" />
          확인한 알림도 보기
        </label>
        <div className="flex items-center gap-3">
          <ActionMessage msg={msg?.ok ? null : msg} />
          {canEdit && view.some((i) => !i.read) && (
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => run(() => acknowledgeAlerts(view.filter((i) => !i.read).map((i) => i.id)))}
            >
              보이는 알림 모두 확인
            </Button>
          )}
        </div>
      </div>
      {view.length === 0 ? (
        <p className="px-4 py-10 text-center text-muted">해당하는 알림이 없습니다.</p>
      ) : (
        <ul>
          {view.slice(0, limit).map((a) => (
            <li
              key={a.id}
              className={cn("flex items-start justify-between gap-3 border-b px-4 py-3 last:border-0", a.read && "opacity-60")}
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-dim">
                  <Badge tone={LEVEL[a.level].tone}>{LEVEL[a.level].text}</Badge>
                  {a.typeLabel} · {a.date}
                </p>
                <p className="mt-1">
                  {a.name && a.href && (
                    <Link href={a.href} className="mr-1.5 font-medium text-info hover:underline">
                      {a.name}
                    </Link>
                  )}
                  {a.title}
                </p>
                <p className="mt-0.5 text-[13px] text-muted">{a.detail}</p>
              </div>
              {canEdit && !a.read && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="확인 처리"
                  disabled={pending}
                  onClick={() => run(() => acknowledgeAlerts([a.id]))}
                >
                  <Check />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {view.length > limit && (
        <div className="border-t p-3 text-center">
          <Button variant="outline" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
            {view.length - limit}건 더 보기
          </Button>
        </div>
      )}
    </div>
  );
}
