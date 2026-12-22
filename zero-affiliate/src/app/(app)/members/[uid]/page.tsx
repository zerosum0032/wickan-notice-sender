import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnnotationEditor } from "@/components/annotation-editor";
import { TrendChart } from "@/components/charts/trend-chart";
import { PageHeader } from "@/components/layout/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { RuleEditor } from "@/components/rule-editor";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Delta, MetricValue } from "@/components/values";
import { dailySeries, lastTradeDates, memberCoverage, totalsByMember, zero } from "@/lib/data/analytics";
import { requireData } from "@/lib/data/context";
import { belongsTo, nameOf } from "@/lib/data/names";
import { EMPTY_ANNOTATION } from "@/lib/data/state-types";
import { changeRate, ok, type Metric } from "@/lib/domain/metric";
import { resolvePeriod, type DateRange } from "@/lib/domain/period";
import { formatKst } from "@/lib/domain/time";
import type { Totals } from "@/lib/domain/types";
import { money, percent, volume } from "@/lib/format";

export const metadata: Metadata = { title: "회원 상세" };

export default async function MemberDetail({ params, searchParams }: PageProps<"/members/[uid]">) {
  const { uid } = await params;
  const { session, state, ds, fx, rate } = await requireData();
  const m = ds.members.find((x) => x.uid === uid);
  if (!m) {
    if (ds.memberAccess === "ok") notFound();
    return (
      <>
        <PageHeader title="회원 상세" ds={ds} fx={fx} />
        <p className="text-muted">지금은 회원 목록을 조회할 수 없어 상세 정보를 표시하지 못합니다.</p>
      </>
    );
  }
  const a = state.annotations[uid] ?? EMPTY_ANNOTATION;
  const period = resolvePeriod(await searchParams, ds.today);
  const metric = (r: DateRange, k: keyof Totals): Metric => {
    const c = memberCoverage(ds, r);
    return "error" in c ? c.error : ok((totalsByMember(ds, r).get(uid) ?? zero())[k], c.missing);
  };
  const delta = (k: keyof Totals) =>
    period.compare ? changeRate(metric(period.compare.current, k), metric(period.compare.previous, k)) : null;
  const rule = state.rules.find((r) => r.target === "member" && r.uid === uid) ?? null;
  const partnerRule = state.rules.find((r) => r.target === "partner" && r.uid === m.partnerUid);
  const base = totalsByMember(ds, period).get(uid) ?? zero();
  const last = lastTradeDates(ds).get(uid);
  const day = (t: number | null, none: string) => (t ? formatKst(t, { dateOnly: true }) : none);

  const info: [string, React.ReactNode][] = [
    ["UID", uid],
    [
      "소속",
      m.partnerUid ? (
        <Link key="p" href={`/partners/${m.partnerUid}`} className="text-info hover:underline">
          {belongsTo(state, m)}
        </Link>
      ) : (
        "직접 가입"
      ),
    ],
    ["가입 채널", m.channelName],
    ["초대 관계 형성일", day(m.joinTime, "–")],
    ["최초 거래일", day(m.firstTradeTime, "거래 없음")],
    ["마지막 거래일", last ?? (m.firstTradeTime ? `${ds.historyFrom} 이전` : "거래 없음")],
    ["KYC2 인증", m.kycVerified ? `완료 (${day(m.kycTime, "날짜 없음")})` : "미완료"],
    ["국가", m.country || "미설정"],
    ["텔레그램", a.telegram || "미입력"],
    ["누적 거래량", `${volume(m.lifetime.vol)} USDT`],
    ["누적 커미션", `${money(m.lifetime.commission)} USDT`],
    ["누적 입금액", `${money(m.lifetime.dep)} USDT`],
  ];

  return (
    <>
      <Link href="/members" className="mb-3 inline-flex min-h-9 items-center gap-1 text-[13px] text-muted hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden />
        회원 목록
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {nameOf(state, uid)}
            <Badge>{m.partnerUid ? "하부 소속" : "직접 가입"}</Badge>
          </span>
        }
        ds={ds}
        fx={fx}
      />
      <Card>
        <CardBody>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <dl className="grid flex-1 basis-full grid-cols-2 sm:basis-0 gap-x-6 gap-y-3 text-[13px] sm:grid-cols-3 xl:grid-cols-6">
              {info.map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <dt className="text-xs text-dim">{k}</dt>
                  <dd className="mt-0.5 wrap-anywhere">{v}</dd>
                </div>
              ))}
            </dl>
            {session.role === "owner" && <AnnotationEditor uid={uid} value={a} />}
          </div>
          {a.memo && <p className="mt-4 whitespace-pre-wrap border-t pt-3 text-[13px] text-muted">{a.memo}</p>}
        </CardBody>
      </Card>

      <div className="my-5">
        <PeriodPicker key={`${period.key}${period.from}${period.to}`} period={period} min={ds.historyFrom} max={ds.today} />
      </div>
      <Card>
        <CardBody className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {(
            [
              ["거래량", "vol", "volume"],
              ["발생 커미션", "commission", "money"],
              ["발생 수수료", "fee", "money"],
              ["입금액", "dep", "money"],
            ] as const
          ).map(([label, k, kind]) => (
            <div key={k} className="min-w-0">
              <p className="mb-1 text-xs text-dim">{label}</p>
              <MetricValue m={metric(period, k)} kind={kind} rate={rate} />
              {(k === "vol" || k === "commission") && (
                <div className="mt-1">
                  <Delta value={delta(k)} label={period.compare?.label} />
                </div>
              )}
            </div>
          ))}
        </CardBody>
      </Card>
      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="거래량 추이" note="USDT, 일별" />
          <CardBody>
            <TrendChart data={dailySeries(ds, period, new Set([uid]))} field="vol" label="거래량" />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="페이백" />
          <CardBody className="space-y-4 text-[13px]">
            <div>
              <p className="text-xs text-dim">거래소 자동 지급</p>
              <p className="mt-0.5">요율 {percent(m.rebateRate, 2)}</p>
              <p className="mt-0.5 text-xs text-dim">지급 금액은 OKX가 제공하지 않습니다.</p>
            </div>
            <div>
              <p className="text-xs text-dim">추가 수동 지급</p>
              <p className="mb-3 mt-0.5">
                {rule ? `${rule.basis === "commission" ? "내 커미션" : "발생 수수료"}의 ${rule.rate}%` : "설정된 규칙이 없습니다."}
              </p>
              {partnerRule && (
                <p className="mb-3 text-xs text-warn">소속 파트너에게도 추가 페이백이 설정되어 있어 이중 지급이 될 수 있습니다.</p>
              )}
              {session.role === "owner" && (
                <RuleEditor
                  target="member"
                  uid={uid}
                  name={nameOf(state, uid)}
                  rule={rule}
                  preview={{ label: period.label, commission: base.commission, fee: base.fee }}
                />
              )}
            </div>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
