"use client";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="py-16 text-center">
      <h1 className="text-xl font-bold">화면을 불러오지 못했습니다</h1>
      <p className="mt-2 text-muted">잠시 뒤 다시 시도하세요. 입력해 둔 값은 그대로 남아 있습니다.</p>
      <Button className="mt-5" onClick={() => retry()}>
        다시 시도
      </Button>
    </div>
  );
}
