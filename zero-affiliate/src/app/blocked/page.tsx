import { Lock } from "lucide-react";
import type { Metadata } from "next";
import { setDemoRole } from "@/app/actions";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "열람 제한" };

export default async function Blocked({ searchParams }: PageProps<"/blocked">) {
  const owner = (await searchParams).reason === "owner";
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center px-6">
      <Lock className="size-7 text-warn" aria-hidden />
      <h1 className="mt-4 text-xl font-bold">{owner ? "최고 관리자만 볼 수 있습니다" : "데이터 열람이 제한되어 있습니다"}</h1>
      <p className="mt-2 leading-relaxed text-muted">
        {owner
          ? "설정은 최고 관리자 계정에서만 열 수 있습니다."
          : "OKX 제휴 약관 10조는 회원·하부 파트너 정보를 기밀로 정하고 있습니다. 공유해도 되는 범위가 확인될 때까지 동업자 계정에는 데이터를 보내지 않습니다."}
      </p>
      <form action={setDemoRole.bind(null, "owner")} className="mt-6">
        <Button type="submit" variant="outline">
          DEMO: 최고 관리자 화면으로 돌아가기
        </Button>
      </form>
    </main>
  );
}
