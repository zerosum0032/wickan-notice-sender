import type { Metadata } from "next";
import { DataTable, type Column, type Row } from "@/components/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Card, CardBody } from "@/components/ui/card";
import { MetricValue } from "@/components/values";
import { memberCoverage, totalsByMember } from "@/lib/data/analytics";
import { requireData } from "@/lib/data/context";
import { belongsTo, nameOf, partnerOptions } from "@/lib/data/names";
import { resolvePeriod } from "@/lib/domain/period";
import { formatKst } from "@/lib/domain/time";
import { ExportLinks } from "@/components/export-links";

export const metadata: Metadata = { title: "회원 관리" };

const COLUMNS: Column[] = [
  { key: "vol", label: "거래량", fmt: "volume", mobile: true, krw: true },
  { key: "commission", label: "커미션", fmt: "money", mobile: true, krw: true },
  { key: "fee", label: "발생 수수료", fmt: "money", mobile: true },
  { key: "dep", label: "입금액", fmt: "money" },
  { key: "partner", label: "소속", fmt: "text", mobile: true },
  { key: "channel", label: "가입 채널", fmt: "text" },
  { key: "rebate", label: "페이백 요율", fmt: "percent" },
  { key: "joined", label: "초대 관계일", fmt: "text", mobile: true },
  { key: "first", label: "최초 거래일", fmt: "text", empty: "거래 없음" },
  { key: "kyc", label: "KYC", fmt: "text", mobile: true },
];

export default async function Members({ searchParams }: PageProps<"/members">) {
  const { state, ds, fx, rate } = await requireData();
  const period = resolvePeriod(await searchParams, ds.today);
  const cov = memberCoverage(ds, period);
  const available = !("error" in cov);
  const totals = totalsByMember(ds, period);

  const rows: Row[] = ds.members.map((m) => {
    const v = totals.get(m.uid);
    const n = (k: "vol" | "commission" | "fee" | "dep") => (available ? (v?.[k] ?? 0) : null);
    return {
      id: m.uid,
      href: `/members/${m.uid}`,
      title: nameOf(state, m.uid),
      sub: `UID ${m.uid}`,
      search: state.annotations[m.uid]?.memo,
      facets: {
        partner: m.partnerUid ?? "direct",
        kyc: m.kycVerified ? "y" : "n",
        active: available ? ((v?.vol ?? 0) > 0 ? "y" : "n") : "",
      },
      badges: m.isCompliant ? [] : [{ text: "지역 제한", tone: "warn" }],
      cells: {
        vol: n("vol"),
        commission: n("commission"),
        fee: n("fee"),
        dep: n("dep"),
        partner: belongsTo(state, m),
        channel: m.channelName,
        rebate: m.rebateRate,
        joined: formatKst(m.joinTime, { dateOnly: true }),
        first: m.firstTradeTime ? formatKst(m.firstTradeTime, { dateOnly: true }) : null,
        kyc: m.kycVerified ? "완료" : "미완료",
      },
    };
  });
  const qs = new URLSearchParams({ type: "members", period: period.key, from: period.from, to: period.to });

  return (
    <>
      <PageHeader title="회원 관리" ds={ds} fx={fx}>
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
        {available && (
          <div className="flex justify-end px-4 pt-4">
            <ExportLinks query={qs.toString()} />
          </div>
        )}
        <DataTable
          columns={COLUMNS}
          rows={rows}
          rate={rate}
          initialSort="vol"
          titleLabel="회원"
          searchPlaceholder="닉네임 또는 UID 검색"
          emptyText={ds.memberAccess === "ok" ? "조건에 맞는 회원이 없습니다." : "회원 목록을 불러오지 못했습니다."}
          facets={[
            { key: "partner", label: "소속", options: partnerOptions(ds, state) },
            {
              key: "kyc",
              label: "KYC",
              options: [
                { value: "y", label: "완료" },
                { value: "n", label: "미완료" },
              ],
            },
            {
              key: "active",
              label: "거래",
              options: [
                { value: "y", label: "기간 중 거래함" },
                { value: "n", label: "거래 없음" },
              ],
            },
          ]}
        />
      </Card>
      <p className="mt-3 text-xs text-dim">
        거래량·수수료·커미션·입금액은 선택한 기간의 값입니다. 페이백 요율은 OKX가 자동 적용하는 비율이며, 자동 지급된 금액은 OKX가 제공하지
        않습니다.
      </p>
    </>
  );
}
