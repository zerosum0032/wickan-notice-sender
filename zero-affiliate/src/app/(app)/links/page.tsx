import type { Metadata } from "next";
import { DataTable, type Column, type Row } from "@/components/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { Card, CardHeader } from "@/components/ui/card";
import { memberCoverage, totalsByMember } from "@/lib/data/analytics";
import { requireData } from "@/lib/data/context";
import { resolvePeriod } from "@/lib/domain/period";
import { formatKst, okxBusinessDate } from "@/lib/domain/time";
import type { AffiliateLink } from "@/lib/domain/types";

export const metadata: Metadata = { title: "링크 성과" };

const OWN: Column[] = [
  { key: "pVol", label: "기간 거래량", fmt: "volume", mobile: true, krw: true },
  { key: "pCom", label: "기간 커미션", fmt: "money", mobile: true, krw: true },
  { key: "pNew", label: "기간 신규 가입", fmt: "count", mobile: true },
  { key: "invitees", label: "누적 가입자", fmt: "count", mobile: true },
  { key: "conv", label: "거래 전환율", fmt: "percent", mobile: true },
  { key: "com24", label: "24시간 커미션", fmt: "money" },
  { key: "total", label: "누적 커미션", fmt: "money", mobile: true, krw: true },
  { key: "rate", label: "내 요율", fmt: "percent" },
  { key: "discount", label: "회원 페이백", fmt: "percent" },
  { key: "created", label: "생성일", fmt: "text" },
];
const CO: Column[] = [
  { key: "total", label: "누적 커미션", fmt: "money", mobile: true, krw: true },
  { key: "com24", label: "24시간 커미션", fmt: "money", mobile: true },
  { key: "clicks", label: "클릭", fmt: "count", mobile: true },
  { key: "invitees", label: "누적 가입자", fmt: "count", mobile: true },
  { key: "signup", label: "가입 전환율", fmt: "percent", mobile: true },
  { key: "conv", label: "거래 전환율", fmt: "percent", mobile: true },
  { key: "rate", label: "내 요율", fmt: "percent" },
  { key: "created", label: "생성일", fmt: "text" },
];
const ASSESS = {
  valid: "평가 충족",
  not_reach_trade: "거래 기준 미달",
  not_reach_invite: "초대 기준 미달",
  not_reach_both: "거래·초대 미달",
};

export default async function Links({ searchParams }: PageProps<"/links">) {
  const { ds, fx, rate } = await requireData();
  const period = resolvePeriod(await searchParams, ds.today);
  const available = !("error" in memberCoverage(ds, period));
  const totals = totalsByMember(ds, period);

  // 링크 API는 누적·24시간 값만 준다. 기간 값은 직접 가입 회원의 가입 채널명으로 묶어 계산한다.
  const byChannel = new Map<string, { vol: number; com: number; joined: number }>();
  for (const m of ds.members) {
    if (m.partnerUid) continue;
    const c = byChannel.get(m.channelName) ?? { vol: 0, com: 0, joined: 0 };
    const t = totals.get(m.uid);
    if (t) {
      c.vol += t.vol;
      c.com += t.commission;
    }
    const d = okxBusinessDate(m.joinTime);
    if (d >= period.from && d <= period.to) c.joined++;
    byChannel.set(m.channelName, c);
  }
  const base = (l: AffiliateLink): Row => {
    const p = byChannel.get(l.channelName);
    const own = l.kind !== "as_co_inviter" && available;
    return {
      id: l.channelId,
      title: l.channelName,
      sub: l.joinLink,
      badges: [
        l.normal ? { text: "정상", tone: "up" } : { text: "비정상", tone: "down" },
        ...(l.isDefault ? [{ text: "기본 링크" }] : []),
        ...(l.assessment
          ? [{ text: ASSESS[l.assessment], tone: l.assessment === "valid" ? ("neutral" as const) : ("warn" as const) }]
          : []),
      ],
      cells: {
        pVol: own ? (p?.vol ?? 0) : null,
        pCom: own ? (p?.com ?? 0) : null,
        pNew: own ? (p?.joined ?? 0) : null,
        invitees: l.inviteeCnt,
        conv: l.inviteeCnt ? l.traderCnt / l.inviteeCnt : null,
        com24: l.commission24h,
        total: l.totalCommission,
        rate: l.kind === "as_co_inviter" ? l.coInviterRate : l.inviterRate,
        discount: l.discountRate,
        clicks: l.clickCnt,
        signup: l.clickCnt ? l.inviteeCnt / l.clickCnt : null,
        created: formatKst(l.createdAt, { dateOnly: true }),
      },
    };
  };
  const issue = ds.issues.find((i) => i.scope.includes("링크"));

  return (
    <>
      <PageHeader title="링크 성과" ds={ds} fx={fx}>
        <PeriodPicker key={`${period.key}${period.from}${period.to}`} period={period} min={ds.historyFrom} max={ds.today} />
      </PageHeader>
      {issue && (
        <p className="mb-3 text-[13px] text-down">
          {issue.scope} 조회 실패: {issue.message}
        </p>
      )}
      <Card>
        <CardHeader
          title="내 추천 링크"
          note="기간 값은 직접 가입 회원의 가입 채널명으로 계산합니다. 채널명을 바꾸거나 같은 이름을 쓰면 정확하지 않습니다."
        />
        <DataTable
          columns={OWN}
          rows={ds.links.filter((l) => l.kind !== "as_co_inviter").map(base)}
          rate={rate}
          initialSort="pVol"
          titleLabel="링크"
        />
      </Card>
      <Card className="mt-3">
        <CardHeader
          title="공동 초대자로 참여한 링크"
          note="OKX가 누적값과 최근 24시간 값만 제공합니다. 클릭 수도 이 목록에서만 제공됩니다."
        />
        <DataTable
          columns={CO}
          rows={ds.links.filter((l) => l.kind === "as_co_inviter").map(base)}
          rate={rate}
          initialSort="total"
          titleLabel="링크"
        />
      </Card>
    </>
  );
}
