"use client";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { saveAnnotation } from "@/app/actions";
import type { Annotation } from "@/lib/data/state-types";
import { ActionMessage } from "./action-message";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { Field, Input, Select, Textarea } from "./ui/input";
import { useAction } from "./use-action";

export function AnnotationEditor({
  uid,
  value,
  parents,
}: {
  uid: string;
  value: Annotation;
  /** 3단계 파트너일 때만 전달 */
  parents?: { uid: string; name: string }[];
}) {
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
        <Button variant="outline" size="sm">
          <Pencil aria-hidden />
          정보 편집
        </Button>
      </DialogTrigger>
      <DialogContent title="정보 편집" description={`UID ${uid} · 이 시스템에만 저장되는 관리용 정보입니다.`}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const get = (k: string) => String(f.get(k) ?? "");
            run(
              () =>
                saveAnnotation(uid, {
                  nickname: get("nickname"),
                  telegram: get("telegram"),
                  memo: get("memo"),
                  parentUid: get("parentUid"),
                }),
              () => setOpen(false),
            );
          }}
        >
          <Field label="닉네임">
            <Input name="nickname" defaultValue={value.nickname} maxLength={40} autoComplete="off" />
          </Field>
          <Field label="텔레그램 아이디">
            <Input name="telegram" defaultValue={value.telegram} placeholder="@username" maxLength={33} autoComplete="off" />
          </Field>
          {parents && (
            <Field label="상위 파트너" hint="OKX API가 상위 파트너를 알려주지 않아 직접 지정합니다.">
              <Select name="parentUid" defaultValue={value.parentUid}>
                <option value="">미지정</option>
                {parents.map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="메모">
            <Textarea name="memo" defaultValue={value.memo} maxLength={1000} />
          </Field>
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
