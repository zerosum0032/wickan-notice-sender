"use client";
import { useState } from "react";
import { saveSettings } from "@/app/actions";
import { ActionMessage } from "./action-message";
import { Button } from "./ui/button";
import { Field, Input, Select, Textarea } from "./ui/input";
import { Switch } from "./ui/switch";
import { useAction } from "./use-action";

export type FieldDef = { name: string; label: string; hint?: string } & (
  | { type?: "number"; value: number; step?: string; min?: number; max?: number }
  | { type: "switch"; value: boolean }
  | { type: "text"; value: string; placeholder?: string; maxLength?: number }
  | { type: "textarea"; value: string; placeholder?: string; maxLength?: number }
  | { type: "select"; value: string; options: { value: string; label: string }[] }
);

function Control({ f }: { f: Exclude<FieldDef, { type: "switch" }> }) {
  switch (f.type) {
    case "select":
      return (
        <Select name={f.name} defaultValue={f.value}>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      );
    case "textarea":
      return <Textarea name={f.name} defaultValue={f.value} placeholder={f.placeholder} maxLength={f.maxLength} />;
    case "text":
      return <Input name={f.name} defaultValue={f.value} placeholder={f.placeholder} maxLength={f.maxLength} />;
    default:
      return (
        <Input
          name={f.name}
          type="number"
          inputMode="decimal"
          defaultValue={f.value}
          min={f.min ?? 0}
          max={f.max}
          step={f.step ?? "any"}
          required
        />
      );
  }
}

export function SettingsForm({ section, fields }: { section: string; fields: FieldDef[] }) {
  const [flags, setFlags] = useState<Record<string, boolean>>(
    Object.fromEntries(fields.flatMap((f) => (f.type === "switch" ? [[f.name, f.value]] : []))),
  );
  const { pending, msg, run } = useAction();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const value: Record<string, unknown> = {};
        for (const f of fields) {
          if (f.type === "switch") value[f.name] = flags[f.name];
          else if (!f.type || f.type === "number") {
            const raw = String(form.get(f.name) ?? "");
            value[f.name] = raw === "" ? null : Number(raw);
          } else value[f.name] = String(form.get(f.name) ?? "");
        }
        run(() => saveSettings({ section, value }));
      }}
    >
      {fields.map((f) =>
        f.type === "switch" ? (
          <div key={f.name} className="flex items-center justify-between gap-4">
            <label htmlFor={`${section}-${f.name}`} className="text-[13px]">
              {f.label}
              {f.hint && <span className="mt-0.5 block text-xs text-dim">{f.hint}</span>}
            </label>
            <Switch id={`${section}-${f.name}`} checked={flags[f.name]} onCheckedChange={(v) => setFlags((s) => ({ ...s, [f.name]: v }))} />
          </div>
        ) : (
          <Field key={f.name} label={f.label} hint={f.hint}>
            <Control f={f} />
          </Field>
        ),
      )}
      <div className="flex items-center justify-end gap-3">
        <ActionMessage msg={msg} />
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "저장 중" : "저장"}
        </Button>
      </div>
    </form>
  );
}
