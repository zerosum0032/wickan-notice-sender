"use client";
import { useState, type ReactNode } from "react";
import type { Result } from "@/app/actions";
import { ActionMessage } from "./action-message";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "./ui/dialog";
import { useAction } from "./use-action";

export function ConfirmAction({
  trigger,
  title,
  description,
  confirm,
  action,
  danger,
}: {
  trigger: ReactNode;
  title: string;
  description: string;
  confirm: string;
  action: () => Promise<Result>;
  danger?: boolean;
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
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={description}>
        <ActionMessage msg={msg} />
        <div className="mt-2 flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="outline">취소</Button>
          </DialogClose>
          <Button variant={danger ? "danger" : "default"} disabled={pending} onClick={() => run(action, () => setOpen(false))}>
            {pending ? "처리 중" : confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
