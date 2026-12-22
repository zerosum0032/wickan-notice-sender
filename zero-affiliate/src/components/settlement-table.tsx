"use client";
import { useState } from "react";
import { addPayout } from "@/app/actions";
import type { PaybackRule } from "@/lib/data/state-types";
import { ActionMessage } from "./action-message";
import { DataTable, type Column, type Facet, type Row } from "./data-table";
import { RuleEditor } from "./rule-editor";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { Field, Input } from "./ui/input";
import { useAction } from "./use-action";

export interface SettlementMeta {
  target: PaybackRule["target"];
  rule: PaybackRule | null;
  unpaid: string;
  commission: number;
  fee: number;
}

function PayoutDialog({ row, meta, month, today }: { row: Row; meta: SettlementMeta; month: string; today: string }) {
  const [open, setOpen] = useState(false);
  const { pending, msg, setMsg, run } = useAction();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setMsg(null);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">지급 기록</Button>
      </DialogTrigger>
      <DialogContent title="지급 기록 추가" description={`${row.title} · 이미 보낸 금액을 기록만 합니다. 실제 송금은 하지 않습니다.`}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(
              () =>
                addPayout({
                  month,
                  target: meta.target,
                  uid: row.id,
                  amount: String(f.get("amount")).trim(),
                  paidAt: String(f.get("paidAt")),
                  memo: String(f.get("memo")),
                }),
              () => setOpen(false),
            );
          }}
        >
          <Field label="지급액(USDT)" hint={`미지급액 ${meta.unpaid} USDT`}>
            <Input name="amount" inputMode="decimal" defaultValue={meta.unpaid} required autoComplete="off" />
          </Field>
          <Field label="지급일">
            <Input name="paidAt" type="date" defaultValue={today} max={today} required />
          </Field>
          <Field label="메모">
            <Input name="memo" maxLength={200} placeholder="예: 지급 수단, 참고 번호" autoComplete="off" />
          </Field>
          <div className="flex items-center justify-end gap-3">
            <ActionMessage msg={msg} />
            <Button type="submit" disabled={pending}>
              {pending ? "저장 중" : "기록"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SettlementTable({
  columns,
  rows,
  meta,
  month,
  monthLabel,
  closed,
  canEdit,
  today,
  rate,
  facets,
  titleLabel,
}: {
  columns: Column[];
  rows: Row[];
  meta: Record<string, SettlementMeta>;
  month: string;
  monthLabel: string;
  closed: boolean;
  canEdit: boolean;
  today: string;
  rate: number | null;
  facets?: Facet[];
  titleLabel: string;
}) {
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rate={rate}
      facets={facets}
      titleLabel={titleLabel}
      initialSort="due"
      searchPlaceholder="닉네임 또는 UID 검색"
      renderAction={
        canEdit
          ? (r) => {
              const m = meta[r.id];
              if (closed) return Number(m.unpaid) > 0 ? <PayoutDialog row={r} meta={m} month={month} today={today} /> : null;
              return (
                <RuleEditor
                  target={m.target}
                  uid={r.id}
                  name={r.title}
                  rule={m.rule}
                  preview={{ label: monthLabel, commission: m.commission, fee: m.fee }}
                />
              );
            }
          : undefined
      }
    />
  );
}
