import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { reconcile } from "@/lib/data/analytics";
import { requireData } from "@/lib/data/context";
import { addDays, eachDay, formatKst, okxBusinessDayStart } from "@/lib/domain/time";
import { OKX_CAPABILITIES } from "@/lib/exchanges/okx/capabilities";
import { EXCHANGES } from "@/lib/exchanges/registry";
import { count, money, percent, volume } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "데이터 상태" };

const SOURCE = {
  api: { text: "API 제공", tone: "up" as const },
  calc: { text: "자체 계산", tone: "info" as const },
  none: { text: "제공 안 됨", tone: "neutral" as const },
};

export default async function Status() {
  const { session, state, ds, fx } = await requireData();
  const days = eachDay(ds.historyFrom, ds.today);
  const good = days.filter((d) => ds.summaryCoverage[d] === "ok" && ds.memberCoverage[d] === "ok").length;
  const r = reconcile(ds, { from: ds.historyFrom, to: ds.today });
  const match = r.days > 0 && r.volGap < 0.001 && r.comGap < 0.001;
  const tomorrow = addDays(ds.today, 1);

  return (
    <>
      <PageHeader title="데이터 상태" ds={ds} fx={fx} />
      <div className="grid gap-3 lg:grid-cols-3">
        <Card>
          <CardHeader title="거래소 연결" />
          <CardBody className="space-y-3 text-[13px]">
            {Object.values(EXCHANGES).map((e) => (
              <div key={e.name} className="flex items-center justify-between">
                <span>
                  {e.name} <span className="text-xs text-dim">집계 {e.dayOffset}</span>
                </span>
                <Badge tone={e.status === "demo" ? "warn" : "neutral"}>{e.status === "demo" ? "DEMO 데이터" : "추가 예정"}</Badge>
              </div>
            ))}
            <p className="border-t pt-3 text-xs text-dim">실제 API 키는 연결되어 있지 않습니다. 자동 갱신 주기는 5분입니다.</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="시간 기준" />
          <CardBody className="space-y-2 text-[13px]">
            <p>화면 시각: 한국 시간(UTC+9)</p>
            <p>OKX 집계: UTC+8</p>
            <p className="text-muted">
              집계일 {ds.today} = 한국 시간 {formatKst(okxBusinessDayStart(ds.today))} ~ {formatKst(okxBusinessDayStart(tomorrow))}
            </p>
            <p className="text-xs text-dim">한국 시간 00시부터 01시 사이의 거래는 OKX에서 전날 실적으로 잡힙니다.</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="합계 대조" note="전체 실적 API와 회원별 합계 비교" />
          <CardBody className="space-y-2 text-[13px]">
            <p>
              <Badge tone={r.days === 0 ? "neutral" : match ? "up" : "down"}>
                {r.days === 0 ? "대조 불가" : match ? "일치" : "불일치"}
              </Badge>
              <span className="ml-2 text-muted">{count(r.days)}일 비교</span>
            </p>
            {r.days > 0 && (
              <>
                <p>
                  거래량 {volume(r.sVol)} / {volume(r.mVol)} <span className="text-dim">차이 {percent(r.volGap, 2)}</span>
                </p>
                <p>
                  커미션 {money(r.sCom)} / {money(r.mCom)} <span className="text-dim">차이 {percent(r.comGap, 2)}</span>
                </p>
              </>
            )}
            <p className="text-xs text-dim">두 파트너에 동시에 잡힌 회원 {ds.attributionConflicts.length}명 (한 곳에만 귀속)</p>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-3">
        <CardHeader
          title={`일별 수신 상태 ${good}/${days.length}일`}
          note={`${ds.historyFrom} ~ ${ds.today} · 이번 갱신에서 API ${count(ds.apiCalls)}회 호출(DEMO)`}
        />
        <CardBody>
          <div className="flex flex-wrap gap-[3px]" role="img" aria-label={`${days.length}일 중 ${good}일 정상 수신`}>
            {days.map((d) => {
              const s = ds.summaryCoverage[d] === "ok";
              const m = ds.memberCoverage[d] === "ok";
              return (
                <span
                  key={d}
                  title={`${d} · 전체 ${s ? "정상" : "실패"} · 회원별 ${m ? "정상" : ds.memberAccess === "forbidden" ? "권한 없음" : "실패"}`}
                  className={cn("size-3 rounded-[2px]", s && m ? "bg-up/70" : s ? "bg-warn" : "bg-down")}
                />
              );
            })}
          </div>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span>
              <i className="mr-1.5 inline-block size-2.5 rounded-[2px] bg-up/70" />
              정상
            </span>
            <span>
              <i className="mr-1.5 inline-block size-2.5 rounded-[2px] bg-warn" />
              회원별 데이터 없음
            </span>
            <span>
              <i className="mr-1.5 inline-block size-2.5 rounded-[2px] bg-down" />
              조회 실패
            </span>
          </p>
          {ds.issues.length > 0 && (
            <ul className="mt-4 space-y-1.5 border-t pt-3 text-[13px]">
              {ds.issues.slice(0, 10).map((i, k) => (
                <li key={k}>
                  <span className="font-medium">{i.scope}</span> <span className="text-down">[{i.code}]</span>{" "}
                  <span className="text-muted">{i.message}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <div className="mt-3 grid items-start gap-3 xl:grid-cols-2">
        <Card>
          <CardHeader title="항목별 데이터 출처" note="OKX 공식 문서 기준, 2026-12-22 확인" />
          <CardBody>
            <ul className="divide-y">
              {OKX_CAPABILITIES.map((c) => (
                <li key={c.item} className="flex items-start justify-between gap-3 py-2.5 text-[13px]">
                  <span className="min-w-0">
                    {c.item}
                    <span className="mt-0.5 block text-xs text-dim">{c.how}</span>
                  </span>
                  <Badge tone={SOURCE[c.source].tone}>{SOURCE[c.source].text}</Badge>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
        {session.role === "owner" && (
          <Card>
            <CardHeader title="변경 기록" note="최근 30건. 로그인 기록은 로그인 기능과 함께 추가됩니다." />
            <CardBody>
              {state.audit.length === 0 ? (
                <p className="text-muted">아직 변경 기록이 없습니다.</p>
              ) : (
                <ul className="divide-y">
                  {state.audit.slice(0, 30).map((x, i) => (
                    <li key={i} className="flex justify-between gap-3 py-2 text-[13px]">
                      <span className="min-w-0">
                        {x.action} <span className="wrap-anywhere text-muted">{x.detail}</span>
                      </span>
                      <span className="shrink-0 text-right text-xs text-dim">
                        {formatKst(x.at, { seconds: true })}
                        <span className="block">{x.actor}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        )}
      </div>
    </>
  );
}
