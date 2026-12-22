"use client";
import { useState } from "react";
import { saveSettings } from "@/app/actions";
import type { Share } from "@/lib/data/state-types";
import { ActionMessage } from "./action-message";
import { Button } from "./ui/button";
import { Field, Input } from "./ui/input";
import { useAction } from "./use-action";

export function SharesForm({ shares }: { shares: Share[] }) {
  const [names, setNames] = useState(shares.map((s) => s.name));
  const [first, setFirst] = useState(String(shares[0].pct));
  const { pending, msg, run } = useAction();
  const a = Number(first);
  const valid = first !== "" && a >= 0 && a <= 100;
  const b = valid ? Math.round((100 - a) * 100) / 100 : null;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (b === null) return;
        run(() =>
          saveSettings({
            section: "shares",
            value: [
              { name: names[0], pct: a },
              { name: names[1], pct: b },
            ],
          }),
        );
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        {[0, 1].map((i) => (
          <Field key={i} label={`이름 ${i + 1}`}>
            <Input
              value={names[i]}
              maxLength={20}
              required
              onChange={(e) => setNames((n) => n.map((x, j) => (j === i ? e.target.value : x)))}
            />
          </Field>
        ))}
        <Field label={`${names[0] || "첫 번째"} 비율(%)`}>
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step="0.01"
            required
            value={first}
            onChange={(e) => setFirst(e.target.value)}
          />
        </Field>
        <Field label={`${names[1] || "두 번째"} 비율(%)`} hint="합계 100%로 자동 계산">
          <Input value={b ?? ""} readOnly className="text-muted" />
        </Field>
      </div>
      <div className="flex items-center justify-end gap-3">
        <ActionMessage msg={msg} />
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "저장 중" : "저장"}
        </Button>
      </div>
    </form>
  );
}
