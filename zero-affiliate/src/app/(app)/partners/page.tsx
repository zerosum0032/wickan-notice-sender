import type { Metadata } from "next";
import { DataTable, type Column, type Row } from "@/components/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Card, CardBody } from "@/components/ui/card";
import { MetricValue } from "@/components/values";
import { memberCoverage, partnerPerformance, summaryMetric } from "@/lib/data/analytics";
import { requireData } from "@/lib/data/context";
import { nameOf } from "@/lib/data/names";
import { completeValue } from "@/lib/domain/metric";
import { resolvePeriod } from "@/lib/domain/period";
import { levelLabel } from "@/lib/format";

export const metadata: Metadata = { title: "하부 파트너" };

const COLUMNS: Column[] = [
  { key: "vol", label: "기간 거래량", fmt: "volume", mobile: true, krw: true },
  { key: "commission", label: "나의 커미션", fmt: "money", mobile: true, krw: true },
  { key: "share", label: "수익 기여도", fmt: "percent", mobile: true },
  { key: "mom", label: "전월 대비", fmt: "delta", mobile: true, empty: "비교 불가" },
  { key: "members", label: "가입자", fmt: "count", mobile: true },
  { key: "active", label: "활성 거래자", fmt: "count", mobile: true },
  { key: "fee", label: "발생 수수료", fmt: "money" },
  { key: "rate", label: "적용 요율", fmt: "percent" },
  { key: "level", label: "단계", fmt: "text" },
  { key: "telegram", label: "텔레그램", fmt: "text" },
  { key: "lifetimeVol", label: "누적 거래량", fmt: "volume" },
];

export default async function Partners({ searchParams }: PageProps<"/partners">) {
  const { state, ds, fx, rate } = await requireData();
  const period = resolvePeriod(await searchParams, ds.today);
  const cov = memberCoverage(ds, period);
  const available = !("error" in cov);
  const perf = partnerPerformance(ds, period);
  const total = completeValue(summaryMetric(ds, period, "commission"));

  const month = resolvePeriod({ period: "this_month" }, ds.today).compare;
  const comparable =
    month &&
    [month.current, month.previous].every((r) => {
      const c = memberCoverage(ds, r);
      return !("error" in c) && c.missing.length === 0;
    });
  const cur = month && partnerPerformance(ds, month.current);
  const prev = month && partnerPerformance(ds, month.previous);

  const rows: Row[] = ds.partners.map((p) => {
    const a = state.annotations[p.uid];
    const v = perf.get(p.uid)!;
    const before = prev?.get(p.uid)?.vol ?? 0;
    const val = (n: number) => (available ? n : null);
    return {
      id: p.uid,
      href: `/partners/${p.uid}`,
      title: nameOf(state, p.uid),
      sub: `UID ${p.uid}`,
      search: `${a?.telegram ?? ""} ${a?.memo ?? ""}`,
      facets: { level: String(p.level) },
      badges: p.isCompliant ? [] : [{ text: "지역 제한", tone: "warn" }],
      cells: {
        vol: val(v.vol),
        commission: val(v.commission),
        fee: val(v.fee),
        share: available && total ? v.commission / total : null,
        mom: comparable && before > 0 ? cur!.get(p.uid)!.vol / before - 1 : null,
        members: p.inviteeCnt,
        active: val(v.active),
        rate: p.commissionRate,
        level: levelLabel(p.level),
        telegram: a?.telegram || null,
        lifetimeVol: p.lifetime.vol,
      },
    };
  });

  return (
    <>
      <PageHeader title="하부 파트너" ds={ds} fx={fx}>
        <PeriodPicker key={`${period.key}${period.from}${period.to}`} period={period} min={ds.historyFrom} max={ds.today} />
      </PageHeader>
      {"error" in cov ? (
        <Card className="mb-3">
          <CardBody>
            <MetricValue m={cov.error} kind="count" />
          </CardBody>
        </Card>
      ) : (
        cov.missing.length > 0 && (
          <p className="mb-3 text-[13px] text-warn">{cov.missing.length}일치 데이터가 누락되어 기간 수치가 실제보다 작습니다.</p>
        )
      )}
      <Card>
        <DataTable
          columns={COLUMNS}
          rows={rows}
          rate={rate}
          initialSort="vol"
          titleLabel="파트너"
          searchPlaceholder="닉네임, UID, 텔레그램 검색"
          facets={[
            {
              key: "level",
              label: "단계",
              options: [...new Set(ds.partners.map((p) => p.level))].sort().map((l) => ({ value: String(l), label: levelLabel(l) })),
            },
          ]}
        />
      </Card>
      <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-dim">
        <li>
          기간 수치는 소속 회원의 일별 데이터를 합산한 값, 누적 거래량은 OKX 하부 목록 API가 주는 전체 기간 값입니다. 둘을 더하지 않습니다.
        </li>
        <li>전월 대비는 이번 달 어제까지와 지난달 같은 날짜까지의 거래량을 비교합니다.</li>
        <li>파트너 본인이 받는 커미션 금액은 OKX가 제공하지 않습니다.</li>
      </ul>
    </>
  );
}
