"use client";
import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { refreshData } from "@/app/actions";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  // 5분마다 서버의 최신 저장분을 다시 읽는다. 화면을 보고 있을 때만.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 5 * 60_000);
    return () => clearInterval(id);
  }, [router]);

  return (
    <div className="flex items-center gap-2">
      <span role="status" className="text-xs text-warn">
        {error}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await refreshData();
            setError(r.ok ? "" : r.error);
          })
        }
      >
        <RefreshCw className={cn(pending && "animate-spin")} aria-hidden />
        새로고침
      </Button>
    </div>
  );
}
