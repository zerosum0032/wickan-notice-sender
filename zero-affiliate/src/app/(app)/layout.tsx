import { BottomNav, Sidebar } from "@/components/layout/navigation";
import { setDemoRole } from "@/app/actions";
import { buildAlerts } from "@/lib/data/alerts";
import { canViewData, getSession } from "@/lib/data/session";
import { getDataset, getState } from "@/lib/data/store";

// 모든 화면이 로그인 사용자별 비공개 데이터이므로 미리 만들어 두지 않는다.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [session, state] = await Promise.all([getSession(), getState()]);
  let unread = 0;
  if (canViewData(session, state)) {
    const acked = new Set(state.ackedAlerts);
    unread = buildAlerts(await getDataset(state), state.settings).filter((a) => !acked.has(a.id)).length;
  }
  return (
    <div className="flex min-h-dvh">
      <Sidebar alerts={unread} />
      <div className="min-w-0 flex-1">
        <div className="sticky top-0 z-30 flex min-h-9 items-center justify-between gap-3 border-b bg-black px-4 pt-[env(safe-area-inset-top)] text-xs lg:px-8">
          <p>
            <strong className="mr-2 rounded bg-warn px-1.5 py-0.5 text-[11px] text-black">DEMO</strong>
            <span className="text-muted">모든 회원·실적은 가상 데이터입니다</span>
          </p>
          <span className="flex items-center gap-2 text-dim">
            <span className="hidden sm:inline">{session.name}</span>
            {session.role === "partner" && (
              <form action={setDemoRole.bind(null, "owner")}>
                <button className="min-h-9 text-info underline underline-offset-4">관리자로 돌아가기</button>
              </form>
            )}
          </span>
        </div>
        <main className="mx-auto max-w-[1440px] px-4 pb-28 pt-5 lg:px-8 lg:pb-12 lg:pt-7">{children}</main>
      </div>
      <BottomNav alerts={unread} />
    </div>
  );
}
