import Link from "next/link";
import type { ReactNode } from "react";
import { TrendChart } from "@/components/charts/trend-chart";
import { PageHeader } from "@/components/layout/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Delta, MetricValue, Progress } from "@/components/values";
import {
  activeTraders,
  countMembers,
  dailySeries,
  lifetimeMetric,
  memberCoverage,
  newMembers,
  partnerPerformance,
  summaryMetric,
} from "@/lib/data/analytics";
import { buildAlerts } from "@/lib/data/alerts";
import { requireData } from "@/lib/data/context";
import { nameOf } from "@/lib/data/names";
import { METRIC_LABEL, changeRate, completeValue, type Metric } from "@/lib/domain/metric";
import { resolvePeriod, type DateRange } from "@/lib/domain/period";
import { addDays, monthOf, monthStart, weekStart } from "@/lib/domain/time";
import { CATEGORIES } from "@/lib/domain/types";
import { compact, count, money, percent } from "@/lib/format";

const CATEGORY_LABEL = { SPOT: "현물", DERIVATIVE: "파생상품", BSC: "BSC" };

function Item({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs text-dim">{label}</p>
      {children}
      {note && <div className="mt-1">{note}</div>}
    </div>
  );
}

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  const { state, ds, fx, rate } = await requireData();
  const period = resolvePeriod(await searchParams, ds.today);
  const t = ds.today;
  const y = addDays(t, -1);
  const day = (d: string): DateRange => ({ from: d, to: d });
  const month = resolvePeriod({ period: "this_month" }, t);
  const change = (p: typeof period, f: (r: DateRange) => Metric) =>
    p.compare ? changeRate(f(p.compare.current), f(p.compare.previous)) : null;

  const headline = (["vol", "commission"] as const).map((field) => {
    const f = (r: DateRange) => summaryMetric(ds, r, field);
    const today = f(day(t));
    const yest = f(day(y));
    const a = completeValue(today);
    const b = completeValue(yest);
    return {
      field,
      title: field === "vol" ? "거래량" : "커미션",
      kind: field === "vol" ? ("volume" as const) : ("money" as const),
      today,
      paceNote: a !== null && b ? `진행 중 · 어제 하루의 ${percent(a / b, 0)}` : "진행 중",
      yest,
      yestDelta: changeRate(yest, f(day(addDays(y, -1)))),
      week: f({ from: weekStart(t), to: t }),
      month: f(month),
      monthDelta: change(month, f),
      total: lifetimeMetric(ds, field),
    };
  });

  const series = dailySeries(ds, period);
  const summaryCompareLabel = period.compare?.label;
  const goal = state.settings.goal;
  const goals = [
    { label: "거래량", m: headline[0].month, target: goal.volume, show: compact, unit: "USDT" },
    { label: "커미션", m: headline[1].month, target: goal.commission, show: money, unit: "USDT" },
    { label: "신규 가입자", m: newMembers(ds, month), target: goal.newMembers, show: count, unit: "명" },
  ];
  const cov = memberCoverage(ds, period);
  const top = "error" in cov ? [] : [...partnerPerformance(ds, period).values()].sort((a, b) => b.vol - a.vol).slice(0, 5);
  const acked = new Set(state.ackedAlerts);
  const alerts = buildAlerts(ds, state.settings).filter((a) => !acked.has(a.id));

  return (
    <>
      <PageHeader title="대시보드" ds={ds} fx={fx} />

      <div className="grid gap-3 xl:grid-cols-2">
        {headline.map((h) => (
          <Card key={h.field}>
            <CardHeader
              title={h.title}
              note={h.field === "commission" ? "OKX가 집계한 실제 발생 커미션" : "직접 가입과 하부 소속을 합친 전체"}
            />
            <CardBody className="@container">
              <Item label="오늘" note={h.today.status === "ok" && <span className="text-xs text-dim">{h.paceNote}</span>}>
                <MetricValue m={h.today} kind={h.kind} rate={rate} size="lg" />
              </Item>
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 border-t pt-4 @lg:grid-cols-4">
                <Item label="어제" note={<Delta value={h.yestDelta} label="전일 대비" />}>
                  <MetricValue m={h.yest} kind={h.kind} rate={rate} />
                </Item>
                <Item label="이번 주" note={<span className="text-xs text-dim">월요일부터</span>}>
                  <MetricValue m={h.week} kind={h.kind} rate={rate} />
                </Item>
                <Item label="이번 달" note={<Delta value={h.monthDelta} label="전월 같은 기간" />}>
                  <MetricValue m={h.month} kind={h.kind} rate={rate} />
                </Item>
                <Item label="전체 누적">
                  <MetricValue m={h.total} kind={h.kind} rate={rate} />
                </Item>
              </div>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card className="mt-3">
        <CardBody className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
          <Item label="전체 가입자">
            <MetricValue m={countMembers(ds)} kind="count" />
          </Item>
          <Item label="직접 / 하부 소속">
            {ds.memberAccess === "ok" ? (
              <p className="text-lg font-semibold leading-tight">
                {count(ds.members.filter((m) => !m.partnerUid).length)} / {count(ds.members.filter((m) => m.partnerUid).length)}
              </p>
            ) : (
              <MetricValue m={countMembers(ds)} kind="count" />
            )}
          </Item>
          <Item label="신규 가입 (이번 달)">
            <MetricValue m={newMembers(ds, month)} kind="count" />
          </Item>
          <Item label="활성 거래자 (이번 달)">
            <MetricValue m={activeTraders(ds, month)} kind="count" />
          </Item>
          <Item label="KYC 완료">
            <MetricValue m={countMembers(ds, (m) => m.kycVerified)} kind="count" />
          </Item>
          <Item label="하부 파트너">
            <MetricValue m={{ status: "ok", value: ds.partners.length }} kind="count" />
          </Item>
        </CardBody>
      </Card>

      <section className="mt-8" aria-labelledby="period-h">
        <h2 id="period-h" className="mb-3 text-lg font-bold">
          기간별 실적
        </h2>
        <PeriodPicker key={`${period.key}${period.from}${period.to}`} period={period} min={ds.historyFrom} max={ds.today} />
        <Card className="mt-3">
          <CardBody className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Item label="거래량" note={<Delta value={change(period, (r) => summaryMetric(ds, r, "vol"))} label={summaryCompareLabel} />}>
              <MetricValue m={summaryMetric(ds, period, "vol")} kind="volume" rate={rate} />
            </Item>
            <Item
              label="커미션"
              note={<Delta value={change(period, (r) => summaryMetric(ds, r, "commission"))} label={summaryCompareLabel} />}
            >
              <MetricValue m={summaryMetric(ds, period, "commission")} kind="money" rate={rate} />
            </Item>
            <Item label="신규 가입자" note={<Delta value={change(period, (r) => newMembers(ds, r))} label={summaryCompareLabel} />}>
              <MetricValue m={newMembers(ds, period)} kind="count" />
            </Item>
            <Item label="활성 거래자" note={<Delta value={change(period, (r) => activeTraders(ds, r))} label={summaryCompareLabel} />}>
              <MetricValue m={activeTraders(ds, period)} kind="count" />
            </Item>
          </CardBody>
          <dl className="flex flex-wrap gap-x-6 gap-y-1 border-t px-4 py-3 text-xs">
            {CATEGORIES.map((c) => {
              const v = summaryMetric(ds, period, "vol", c);
              const k = summaryMetric(ds, period, "commission", c);
              return (
                <div key={c} className="flex gap-2">
                  <dt className="text-dim">{CATEGORY_LABEL[c]}</dt>
                  <dd>{v.status === "ok" && k.status === "ok" ? `${compact(v.value)} · 커미션 ${money(k.value)}` : "조회 실패"}</dd>
                </div>
              );
            })}
          </dl>
        </Card>
        <div className="mt-3 grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          <Card>
            <CardHeader title="거래량 추이" note="USDT, 일별" />
            <CardBody>
              <TrendChart data={series} field="vol" label="거래량" />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="커미션 추이" note="USDT, 일별" />
            <CardBody>
              <TrendChart data={series} field="commission" label="커미션" />
            </CardBody>
          </Card>
          <Card className="lg:col-span-2 2xl:col-span-1">
            <CardHeader title="신규 가입자 추이" note="초대 관계가 맺어진 날짜 기준" />
            <CardBody>
              <TrendChart data={series} field="joined" label="신규 가입자" />
            </CardBody>
          </Card>
        </div>
      </section>

      <div className="mt-8 grid gap-3 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="이번 달 목표"
            note={`${monthStart(monthOf(t))}부터`}
            action={
              <Link href="/goals" className="text-xs text-info hover:underline">
                자세히
              </Link>
            }
          />
          <CardBody className="space-y-4">
            {goals.map((g) => (
              <div key={g.label}>
                <div className="mb-1.5 flex justify-between gap-2 text-[13px]">
                  <span>{g.label}</span>
                  <span className="text-muted">
                    {g.m.status === "ok" ? (
                      <>
                        <strong className="text-foreground">{g.target ? percent(g.m.value / g.target, 0) : "목표 없음"}</strong> ·{" "}
                        {g.show(g.m.value)} / {g.show(g.target)} {g.unit}
                      </>
                    ) : (
                      METRIC_LABEL[g.m.status]
                    )}
                  </span>
                </div>
                {g.m.status === "ok" && g.target > 0 && <Progress ratio={g.m.value / g.target} label={`${g.label} 달성률`} />}
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="파트너 거래량 순위"
            note="위에서 고른 기간"
            action={
              <Link href="/partners" className="text-xs text-info hover:underline">
                전체 보기
              </Link>
            }
          />
          <CardBody>
            {"error" in cov ? (
              <MetricValue m={cov.error} kind="count" />
            ) : (
              <ol className="space-y-3">
                {top.map((p, i) => (
                  <li key={p.uid} className="flex items-baseline justify-between gap-3 text-[13px]">
                    <Link href={`/partners/${p.uid}`} className="min-w-0 truncate hover:underline">
                      <span className="mr-2 text-dim">{i + 1}</span>
                      {nameOf(state, p.uid)}
                    </Link>
                    <span className="shrink-0">{compact(p.vol)}</span>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={`확인할 알림 ${alerts.length}건`}
            action={
              <Link href="/alerts" className="text-xs text-info hover:underline">
                전체 보기
              </Link>
            }
          />
          <CardBody>
            {alerts.length === 0 ? (
              <p className="text-muted">새 알림이 없습니다.</p>
            ) : (
              <ul className="space-y-3 text-[13px]">
                {alerts.slice(0, 4).map((a) => (
                  <li key={a.id} className="flex items-start gap-2">
                    <Badge tone={a.level === "critical" ? "down" : a.level === "warn" ? "warn" : "info"}>
                      {{ critical: "긴급", warn: "주의", info: "정보" }[a.level]}
                    </Badge>
                    <span className="min-w-0">
                      {a.subject && <span className="text-muted">{nameOf(state, a.subject.uid)} · </span>}
                      {a.title}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
