"use client";
import { useState, useTransition } from "react";
import type { Result } from "@/app/actions";

/** 서버 작업 실행 + 진행/결과 문구 */
export function useAction() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<Result>, onOk?: () => void, okText = "저장했습니다") =>
    start(async () => {
      setMsg(null);
      try {
        const r = await fn();
        setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error });
        if (r.ok) onOk?.();
      } catch {
        setMsg({ ok: false, text: "서버에 연결하지 못했습니다" });
      }
    });
  return { pending, msg, setMsg, run };
}
