"use client";
import { useState } from "react";
import { saveRule } from "@/app/actions";
import type { PaybackRule } from "@/lib/data/state-types";
import { money } from "@/lib/format";
import { ActionMessage } from "./action-message";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { Field, Input, Select } from "./ui/input";
import { useAction } from "./use-action";

export function RuleEditor({
  target,
  uid,
  name,
  rule,
  preview,
}: {
  target: PaybackRule["target"];
  uid: string;
  name: string;
  rule: PaybackRule | null;
  /** 미리 계산해 볼 기준 금액 */
  preview: { label: string; commission: number; fee: number } | null;
}) {
  const [open, setOpen] = useState(false);
  const [basis, setBasis] = useState<PaybackRule["basis"]>(rule?.basis ?? "commission");
  const [rate, setRate] = useState(String(rule?.rate ?? ""));
  const { pending, msg, setMsg, run } = useAction();
  const r = Number(rate || 0);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setMsg(null);
        if (o) {
          setBasis(rule?.basis ?? "commission");
          setRate(String(rule?.rate ?? ""));
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {rule ? "요율 변경" : "추가 페이백 설정"}
        </Button>
      </DialogTrigger>
      <DialogContent
        title="추가 수동 페이백"
        description={`${name} · 거래소가 자동으로 돌려주는 페이백과 별개로, 직접 지급할 금액의 기준입니다.`}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => saveRule({ target, uid, basis, rate: r }),
              () => setOpen(false),
            );
          }}
        >
          <Field label="계산 기준">
            <Select value={basis} onChange={(e) => setBasis(e.target.value as PaybackRule["basis"])}>
              <option value="commission">내가 받은 커미션</option>
              <option value="fee">발생 수수료</option>
            </Select>
          </Field>
          <Field label="지급 비율(%)" hint="0을 저장하면 규칙이 삭제됩니다. 이미 확정한 달에는 영향이 없습니다.">
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="0.01"
              required
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          </Field>
          {preview && (
            <div className="rounded-md bg-raised px-3 py-2.5 text-[13px]">
              <p className="text-muted">
                {preview.label} 기준 {money(preview[basis])} USDT × {r || 0}%
              </p>
              <p className="mt-0.5 font-semibold">= {money(Math.floor(preview[basis] * r + 1e-9) / 100)} USDT</p>
            </div>
          )}
          <div className="flex items-center justify-end gap-3">
            <ActionMessage msg={msg} />
            <Button type="submit" disabled={pending}>
              {pending ? "저장 중" : "저장"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
