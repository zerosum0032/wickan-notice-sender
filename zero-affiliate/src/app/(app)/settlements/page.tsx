import type { Metadata } from "next";
import Link from "next/link";
import { closeSettlement, deletePayout, reopenSettlement } from "@/app/actions";
import { ConfirmAction } from "@/components/confirm-action";
import type { Column, Row } from "@/components/data-table";
import { ExportLinks } from "@/components/export-links";
import { PageHeader } from "@/components/layout/page-header";
import { SettlementTable, type SettlementMeta } from "@/components/settlement-table";
import { Badge, type Tone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { memberCoverage, partnerPerformance, summaryMetric, totalsByMember } from "@/lib/data/analytics";
import { requireData } from "@/lib/data/context";
import { belongsTo, nameOf, partnerOptions } from "@/lib/data/names";
import { settleMonth, type LineStatus } from "@/lib/data/settlement";
import { addMonths, formatKst, monthEnd, monthOf, monthStart } from "@/lib/domain/time";
import { count, krw, money, monthLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "수익·정산" };

const STATUS: Record<LineStatus, { text: string; tone: Tone }> = {
  none: { text: "지급액 없음", tone: "neutral" },
  unpaid: { text: "미지급", tone: "warn" },
  partial: { text: "일부 지급", tone: "info" },
  paid: { text: "지급 완료", tone: "up" },
};
const money2: Column[] = [
  { key: "due", label: "지급 예정", fmt: "money", mobile: true, krw: true },
  { key: "paid", label: "지급 완료", fmt: "money", mobile: true },
  { key: "unpaid", label: "미지급", fmt: "money", mobile: true },
  { key: "rule", label: "추가 페이백 규칙", fmt: "text", mobile: true, empty: "없음" },
  { key: "commission", label: "발생 커미션", fmt: "money", mobile: true, krw: true },
  { key: "fee", label: "발생 수수료", fmt: "money" },
];
const PARTNER_COLUMNS: Column[] = [...money2, { key: "rate", label: "OKX 적용 요율", fmt: "percent" }];
const MEMBER_COLUMNS: Column[] = [
  ...money2,
  { key: "rebate", label: "자동 페이백 요율", fmt: "percent" },
  { key: "partner", label: "소속", fmt: "text" },
];
const TABS = [
  { key: "partner", label: "하부별" },
  { key: "member", label: "가입자별" },
  { key: "history", label: "지급 내역" },
] as const;

export default async function Settlements({ searchParams }: PageProps<"/settlements">) {
  const { session, state, ds, fx, rate } = await requireData();
  const sp = await searchParams;
  const canEdit = session.role === "owner";
  const thisMonth = monthOf(ds.today);
  const firstFull = ds.historyFrom.endsWith("-01") ? monthOf(ds.historyFrom) : addMonths(monthOf(ds.historyFrom), 1);
  const months: string[] = [];
  for (let m = thisMonth; m >= firstFull; m = addMonths(m, -1)) months.push(m);
  const month = months.includes(String(sp.month)) ? String(sp.month) : thisMonth;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "partner";
  const href = (m: string, t: string) => `/settlements?month=${m}&tab=${t}`;

  const s = settleMonth(ds, state, month);
  const range = { from: monthStart(month), to: month < thisMonth ? monthEnd(month) : ds.today };
  const cov = memberCoverage(ds, range);
  const grossState = summaryMetric(ds, range, "commission");
  // 받지 못한 달을 0원 정산으로 보여주지 않는다. 확정된 달은 저장된 금액을 쓰므로 표시할 수 있다.
  const problem = s.state === "closed" ? null : "error" in cov ? cov.error : grossState.status !== "ok" ? grossState : null;
  const vol = summaryMetric(ds, range, "vol");
  const est = state.settings.estimate;
  const estimate = vol.status === "ok" ? (vol.value * est.feePct * est.commissionPct) / 10_000 : null;

  const lineOf = new Map(s.rows.map((r) => [`${r.target}:${r.uid}`, r]));
  const ruleText = (r?: { basis: string; rate: number }) => (r ? `${r.basis === "commission" ? "커미션" : "수수료"}의 ${r.rate}%` : null);
  const meta: Record<string, SettlementMeta> = {};
  const totals = totalsByMember(ds, range);
  const perf = partnerPerformance(ds, range);

  const build = (
    target: "member" | "partner",
    uid: string,
    v: { commission: number; fee: number },
    extra: Partial<Row> & { cells: Row["cells"] },
  ): Row => {
    const l = lineOf.get(`${target}:${uid}`);
    meta[uid] = {
      target,
      rule: state.rules.find((r) => r.target === target && r.uid === uid) ?? null,
      unpaid: l?.unpaid ?? "0.00",
      commission: v.commission,
      fee: v.fee,
    };
    const badges = [
      ...(l && l.status !== "none" ? [s.state === "closed" ? STATUS[l.status] : { text: "확정 전", tone: "neutral" as Tone }] : []),
      ...(s.overlaps.includes(uid) ? [{ text: "이중 지급 주의", tone: "warn" as Tone }] : []),
    ];
    return {
      id: uid,
      href: `/${target}s/${uid}`,
      title: nameOf(state, uid),
      sub: `UID ${uid}`,
      badges,
      ...extra,
      cells: {
        due: l ? Number(l.due) : 0,
        paid: l ? Number(l.paid) : 0,
        unpaid: l ? Number(l.unpaid) : 0,
        rule: ruleText(l),
        commission: v.commission,
        fee: v.fee,
        ...extra.cells,
      },
    };
  };
  const partnerRows =
    tab === "partner" ? ds.partners.map((p) => build("partner", p.uid, perf.get(p.uid)!, { cells: { rate: p.commissionRate } })) : [];
  const memberRows =
    tab === "member"
      ? ds.members
          .filter((m) => totals.has(m.uid) || lineOf.has(`member:${m.uid}`))
          .map((m) =>
            build("member", m.uid, totals.get(m.uid) ?? { commission: 0, fee: 0 }, {
              facets: { partner: m.partnerUid ?? "direct" },
              cells: { rebate: m.rebateRate, partner: belongsTo(state, m) },
            }),
          )
      : [];
  const payouts = state.payouts.filter((p) => p.month === month).sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  const won = (v: string | number) => (rate ? `≈ ${krw(Number(v) * rate)}` : "환율 조회 실패");

  const flow = [
    { label: "OKX 발생 커미션", v: s.gross, note: "실제 API 집계" },
    { label: "추가 페이백", v: s.due, note: `완료 ${money(Number(s.paid))} · 미지급 ${money(Number(s.unpaid))}`, minus: true },
    { label: "최종 순수익", v: s.net, note: "커미션 − 추가 페이백", strong: true },
  ];

  return (
    <>
      <PageHeader title="수익·정산" ds={ds} fx={fx}>
        <div className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" role="group" aria-label="정산 월">
          {months.map((m) => (
            <Link
              key={m}
              href={href(m, tab)}
              scroll={false}
              aria-current={m === month ? "true" : undefined}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3 text-[13px]",
                m === month ? "bg-foreground font-semibold text-black" : "text-muted hover:bg-raised hover:text-foreground",
              )}
            >
              {monthLabel(m)}
              {state.closings[m] && <span className="text-[11px] font-normal">확정</span>}
            </Link>
          ))}
        </div>
      </PageHeader>

      {problem && problem.status !== "ok" ? (
        <Card>
          <CardBody>
            <p className="font-semibold">이 달의 정산을 계산할 수 없습니다</p>
            <p className="mt-1 text-[13px] text-muted">{problem.reason}</p>
          </CardBody>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    {monthLabel(month)} 손익
                    <Badge tone={s.state === "closed" ? "up" : "neutral"}>{s.state === "closed" ? "확정" : "잠정"}</Badge>
                  </span>
                }
                note={s.closedAt ? `${formatKst(s.closedAt)} KST에 확정한 금액` : "확정 전까지 금액이 바뀔 수 있습니다"}
                action={
                  canEdit &&
                  (s.state === "closed" ? (
                    payouts.length === 0 && (
                      <ConfirmAction
                        trigger={
                          <Button variant="outline" size="sm">
                            확정 취소
                          </Button>
                        }
                        title={`${monthLabel(month)} 확정을 취소할까요?`}
                        description="현재 요율로 다시 계산되며, 다시 확정하기 전에는 지급을 기록할 수 없습니다."
                        confirm="확정 취소"
                        action={reopenSettlement.bind(null, month)}
                        danger
                      />
                    )
                  ) : s.closeBlock ? (
                    <span className="text-xs text-dim">확정 불가: {s.closeBlock}</span>
                  ) : (
                    <ConfirmAction
                      trigger={<Button size="sm">정산 확정</Button>}
                      title={`${monthLabel(month)} 정산을 확정할까요?`}
                      description="커미션, 페이백 요율, 배분 비율을 지금 값으로 고정합니다. 이후 요율을 바꿔도 이 달 금액은 변하지 않습니다."
                      confirm="확정"
                      action={closeSettlement.bind(null, month)}
                    />
                  ))
                }
              />
              <CardBody>
                {s.state === "open" && s.missingDays.length > 0 && (
                  <p className="mb-3 text-[13px] text-warn">{s.missingDays.join(", ")} 데이터를 받지 못해 아래 금액은 실제보다 작습니다.</p>
                )}
                <dl className="grid gap-4 sm:grid-cols-3">
                  {flow.map((f) => (
                    <div key={f.label} className="min-w-0">
                      <dt className="text-xs text-dim">{f.label}</dt>
                      <dd className={cn("mt-1 wrap-anywhere font-semibold leading-tight", f.strong ? "text-2xl" : "text-xl")}>
                        {f.minus && Number(f.v) > 0 && "−"}
                        {money(Number(f.v))} <span className="text-xs font-normal text-dim">USDT</span>
                      </dd>
                      <dd className="mt-0.5 text-xs text-muted">{won(f.v)}</dd>
                      <dd className="mt-0.5 text-xs text-dim">{f.note}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 border-t pt-3 text-xs text-dim">
                  참고용 예상 수익(거래량 기반): {estimate === null ? "계산 불가" : `${money(estimate)} USDT`} · 거래량 × 평균 수수료{" "}
                  {est.feePct}% × 커미션 {est.commissionPct}% 가정. 위 금액에는 쓰지 않습니다.
                </p>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="동업자 수익 배분" note={s.state === "closed" ? "확정 당시 비율" : "설정에서 비율을 바꿀 수 있습니다"} />
              <CardBody className="space-y-4">
                {s.shares.map((x, i) => (
                  <div key={i} className="flex items-baseline justify-between gap-3">
                    <span>
                      {x.name} <span className="text-dim">{x.pct}%</span>
                    </span>
                    <span className="text-right">
                      <strong className="text-lg">{money(Number(x.amount))}</strong> <span className="text-xs text-dim">USDT</span>
                      <span className="block text-xs text-muted">{won(x.amount)}</span>
                    </span>
                  </div>
                ))}
                {Number(s.net) < 0 && <p className="text-xs text-warn">페이백이 커미션보다 커서 순수익이 음수입니다.</p>}
              </CardBody>
            </Card>
          </div>

          <Card className="mt-3">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
              <nav className="flex gap-1" aria-label="정산 보기">
                {TABS.map((t) => (
                  <Link
                    key={t.key}
                    href={href(month, t.key)}
                    scroll={false}
                    aria-current={tab === t.key ? "page" : undefined}
                    className={cn(
                      "inline-flex h-9 items-center rounded-md px-3 text-[13px]",
                      tab === t.key ? "bg-raised font-semibold" : "text-muted hover:text-foreground",
                    )}
                  >
                    {t.label}
                    {t.key === "history" && ` ${count(payouts.length)}`}
                  </Link>
                ))}
              </nav>
              <ExportLinks query={new URLSearchParams({ type: tab === "history" ? "payouts" : `settlement-${tab}`, month }).toString()} />
            </div>
            {tab === "history" ? (
              payouts.length === 0 ? (
                <p className="px-4 py-10 text-center text-muted">
                  {s.state === "closed" ? "아직 지급 기록이 없습니다." : "정산을 확정하면 지급을 기록할 수 있습니다."}
                </p>
              ) : (
                <ul>
                  {payouts.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b px-4 py-3 last:border-0">
                      <div className="min-w-0">
                        <p className="font-medium">
                          {nameOf(state, p.uid)} <Badge>{p.target === "partner" ? "파트너" : "회원"}</Badge>
                        </p>
                        <p className="mt-0.5 wrap-anywhere text-xs text-dim">
                          {p.paidAt} · UID {p.uid}
                          {p.memo && ` · ${p.memo}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold">{money(Number(p.amount))} USDT</span>
                        {canEdit && (
                          <ConfirmAction
                            trigger={
                              <Button variant="ghost" size="sm">
                                삭제
                              </Button>
                            }
                            title="지급 기록을 삭제할까요?"
                            description={`${nameOf(state, p.uid)} · ${p.amount} USDT가 다시 미지급으로 바뀝니다.`}
                            confirm="삭제"
                            action={deletePayout.bind(null, p.id)}
                            danger
                          />
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <SettlementTable
                key={`${month}:${tab}`}
                columns={tab === "partner" ? PARTNER_COLUMNS : MEMBER_COLUMNS}
                rows={tab === "partner" ? partnerRows : memberRows}
                meta={meta}
                month={month}
                monthLabel={monthLabel(month)}
                closed={s.state === "closed"}
                canEdit={canEdit}
                today={formatKst(ds.syncedAt, { dateOnly: true })}
                rate={rate}
                titleLabel={tab === "partner" ? "파트너" : "회원"}
                facets={tab === "member" ? [{ key: "partner", label: "소속", options: partnerOptions(ds, state) }] : undefined}
              />
            )}
          </Card>
          <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-dim">
            <li>
              자동 페이백은 OKX가 회원에게 직접 돌려주는 금액으로, 여기의 지급 예정액에 들어 있지 않습니다. OKX는 요율만 제공하고 금액은
              제공하지 않습니다.
            </li>
            <li>
              커미션과 지급액은 0.01 USDT 미만을 버립니다. 그래서 대시보드와 0.01 차이가 날 수 있습니다. 이 시스템은 송금이나 출금을 하지
              않습니다.
            </li>
          </ul>
        </>
      )}
    </>
  );
}
