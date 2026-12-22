import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnnotationEditor } from "@/components/annotation-editor";
import { TrendChart } from "@/components/charts/trend-chart";
import { DataTable, type Column } from "@/components/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { RuleEditor } from "@/components/rule-editor";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Delta, MetricValue } from "@/components/values";
import { partnerQualification } from "@/lib/data/alerts";
import { dailySeries, memberCoverage, partnerPerformance, totalsByMember } from "@/lib/data/analytics";
import { requireData } from "@/lib/data/context";
import { nameOf } from "@/lib/data/names";
import { EMPTY_ANNOTATION } from "@/lib/data/state-types";
import { changeRate, ok, type Metric } from "@/lib/domain/metric";
import { resolvePeriod, type DateRange } from "@/lib/domain/period";
import { formatKst } from "@/lib/domain/time";
import { count, levelLabel, money, percent, volume } from "@/lib/format";

export const metadata: Metadata = { title: "파트너 상세" };

const COLUMNS: Column[] = [
  { key: "vol", label: "기간 거래량", fmt: "volume", mobile: true, krw: true },
  { key: "commission", label: "나의 커미션", fmt: "money", mobile: true, krw: true },
  { key: "fee", label: "발생 수수료", fmt: "money" },
  { key: "dep", label: "기간 입금액", fmt: "money" },
  { key: "joined", label: "가입일", fmt: "text", mobile: true },
  { key: "kyc", label: "KYC", fmt: "text", mobile: true },
];

export default async function PartnerDetail({ params, searchParams }: PageProps<"/partners/[uid]">) {
  const { uid } = await params;
  const { session, state, ds, fx, rate } = await requireData();
  const p = ds.partners.find((x) => x.uid === uid);
  if (!p) notFound();
  const a = state.annotations[uid] ?? EMPTY_ANNOTATION;
  const period = resolvePeriod(await searchParams, ds.today);
  const members = ds.members.filter((m) => m.partnerUid === uid);
  const totals = totalsByMember(ds, period);
  const metric = (r: DateRange, k: "vol" | "commission" | "fee" | "active" | "newMembers"): Metric => {
    const c = memberCoverage(ds, r);
    return "error" in c ? c.error : ok(partnerPerformance(ds, r).get(uid)![k], c.missing);
  };
  const delta = (k: "vol" | "commission") =>
    period.compare ? changeRate(metric(period.compare.current, k), metric(period.compare.previous, k)) : null;
  const q = partnerQualification(ds, state.settings.qualification.linkMinTraders);
  const mine = q.rows.find((r) => r.uid === uid)!;
  const rule = state.rules.find((r) => r.target === "partner" && r.uid === uid) ?? null;
  const base = partnerPerformance(ds, period).get(uid)!;
  const available = !("error" in memberCoverage(ds, period));
  const children = ds.partners.filter((x) => state.annotations[x.uid]?.parentUid === uid);

  return (
    <>
      <Link href="/partners" className="mb-3 inline-flex min-h-9 items-center gap-1 text-[13px] text-muted hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden />
        파트너 목록
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {nameOf(state, uid)}
            <Badge>{levelLabel(p.level)}</Badge>
          </span>
        }
        ds={ds}
        fx={fx}
      />

      <Card>
        <CardBody>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <dl className="grid flex-1 basis-full grid-cols-2 sm:basis-0 gap-x-6 gap-y-3 text-[13px] sm:grid-cols-3 xl:grid-cols-6">
              {[
                ["UID", uid],
                ["텔레그램", a.telegram || "미입력"],
                ["적용 요율", percent(p.commissionRate, 2)],
                ["하부 등록일", formatKst(p.joinTime, { dateOnly: true })],
                ["누적 거래량", `${volume(p.lifetime.vol)} USDT`],
                ["누적 나의 커미션", `${money(p.lifetime.commission)} USDT`],
                ...(p.level > 2 ? [["상위 파트너", a.parentUid ? nameOf(state, a.parentUid) : "미지정"]] : []),
                ...(children.length ? [["아래 단계 파트너", children.map((c) => nameOf(state, c.uid)).join(", ")]] : []),
              ].map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <dt className="text-xs text-dim">{k}</dt>
                  <dd className="mt-0.5 wrap-anywhere">{v}</dd>
                </div>
              ))}
            </dl>
            {session.role === "owner" && (
              <div className="flex gap-2">
                <AnnotationEditor
                  uid={uid}
                  value={a}
                  parents={
                    p.level > 2
                      ? ds.partners.filter((x) => x.level === p.level - 1).map((x) => ({ uid: x.uid, name: nameOf(state, x.uid) }))
                      : undefined
                  }
                />
              </div>
            )}
          </div>
          {a.memo && <p className="mt-4 whitespace-pre-wrap border-t pt-3 text-[13px] text-muted">{a.memo}</p>}
        </CardBody>
      </Card>

      <div className="my-5">
        <PeriodPicker key={`${period.key}${period.from}${period.to}`} period={period} min={ds.historyFrom} max={ds.today} />
      </div>
      <Card>
        <CardBody className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {(
            [
              ["거래량", "vol", "volume"],
              ["나의 커미션", "commission", "money"],
              ["발생 수수료", "fee", "money"],
              ["활성 거래자", "active", "count"],
              ["신규 가입자", "newMembers", "count"],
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
          <CardHeader title="거래량 추이" note="소속 회원 합계, USDT" />
          <CardBody>
            <TrendChart data={dailySeries(ds, period, new Set(members.map((m) => m.uid)))} field="vol" label="거래량" />
          </CardBody>
        </Card>
        <div className="grid content-start gap-3">
          <Card>
            <CardHeader title="하부 링크 자격" note={`다음 평가 ${q.nextCheck}`} />
            <CardBody>
              {ds.memberAccess === "ok" ? (
                <>
                  <p>
                    <Badge tone={mine.pass ? "up" : "down"}>{mine.pass ? "기준 충족" : `${mine.need}명 부족`}</Badge>
                    <span className="ml-2">
                      활성 거래자 {count(mine.active)}명 / 기준 {state.settings.qualification.linkMinTraders}명
                    </span>
                  </p>
                  <p className="mt-2 text-xs text-dim">
                    {q.from}부터 집계한 추정입니다. OKX는 링크마다 따로 평가하므로 링크가 여러 개면 결과가 다를 수 있습니다.
                  </p>
                </>
              ) : (
                <MetricValue m={metric(period, "active")} kind="count" />
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="추가 수동 페이백" />
            <CardBody>
              <p className="mb-3 text-[13px]">
                {rule ? `${rule.basis === "commission" ? "내 커미션" : "발생 수수료"}의 ${rule.rate}%` : "설정된 규칙이 없습니다."}
              </p>
              {session.role === "owner" && (
                <RuleEditor
                  target="partner"
                  uid={uid}
                  name={nameOf(state, uid)}
                  rule={rule}
                  preview={available ? { label: period.label, commission: base.commission, fee: base.fee } : null}
                />
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <Card className="mt-3">
        <CardHeader title={`소속 회원 ${count(members.length)}명`} />
        <DataTable
          columns={COLUMNS}
          rate={rate}
          initialSort="vol"
          titleLabel="회원"
          searchPlaceholder="닉네임 또는 UID 검색"
          rows={members.map((m) => {
            const v = totals.get(m.uid);
            const n = (k: "vol" | "commission" | "fee" | "dep") => (available ? (v?.[k] ?? 0) : null);
            return {
              id: m.uid,
              href: `/members/${m.uid}`,
              title: nameOf(state, m.uid),
              sub: `UID ${m.uid}`,
              cells: {
                vol: n("vol"),
                commission: n("commission"),
                fee: n("fee"),
                dep: n("dep"),
                joined: formatKst(m.joinTime, { dateOnly: true }),
                kyc: m.kycVerified ? "완료" : "미완료",
              },
            };
          })}
        />
      </Card>
    </>
  );
}
