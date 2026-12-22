import { cn } from "@/lib/utils";

export function ActionMessage({ msg }: { msg: { ok: boolean; text: string } | null }) {
  return (
    <p role="status" className={cn("text-[13px]", msg?.ok ? "text-up" : "text-down", !msg && "sr-only")}>
      {msg?.text}
    </p>
  );
}
