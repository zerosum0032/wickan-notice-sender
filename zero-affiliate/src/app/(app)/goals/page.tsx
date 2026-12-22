import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { SettingsForm } from "@/components/settings-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { MetricValue, Progress } from "@/components/values";
import { partnerQualification } from "@/lib/data/alerts";
import { memberCoverage, newMembers, summaryMetric, totalsByMember } from "@/lib/data/analytics";
import { requireData } from "@/lib/data/context";
import { nameOf } from "@/lib/data/names";
import { ok, type Metric } from "@/lib/domain/metric";
import { resolvePeriod } from "@/lib/domain/period";
import { addDays, diffDays, monthEnd, monthOf, okxBusinessDate } from "@/lib/domain/time";
import { count, money, monthLabel, percent, volume } from "@/lib/format";

export const metadata: Metadata = { title: "목표·자격" };

export default async function Goals() {
  const { session, state, ds, fx } = await requireData();
  const month = resolvePeriod({ period: "this_month" }, ds.today);
  const y = addDays(ds.today, -1);
  const doneDays = y >= month.from ? diffDays(month.from, y) + 1 : 0;
  const totalDays = diffDays(month.from, monthEnd(monthOf(ds.today))) + 1;
  const { goal, qualification: ql } = state.settings;

  // 월말 예상 = 끝난 날의 하루 평균 × 그 달의 일수
  const project = (f: (r: { from: string; to: string }) => Metric) => {
    if (!doneDays) return null;
    const m = f({ from: month.from, to: y });
    return m.status === "ok" && !m.missing ? (m.value / doneDays) * totalDays : null;
  };
  const vol = (r: { from: string; to: string }) => summaryMetric(ds, r, "vol");
  const com = (r: { from: string; to: string }) => summaryMetric(ds, r, "commission");
  const joined = (r: { from: string; to: string }) => newMembers(ds, r);
  const goals = [
    { label: "거래량", kind: "volume" as const, f: vol, target: goal.volume, show: volume },
    { label: "커미션", kind: "money" as const, f: com, target: goal.commission, show: money },
    { label: "신규 가입자", kind: "count" as const, f: joined, target: goal.newMembers, show: count },
  ];

  const cov = memberCoverage(ds, month);
  const totals = totalsByMember(ds, month);
  // 이번 달 가입해서 이번 달에 거래한 회원
  const newTraders: Metric =
    "error" in cov
      ? cov.error
      : ok(ds.members.filter((m) => okxBusinessDate(m.joinTime) >= month.from && (totals.get(m.uid)?.vol ?? 0) > 0).length, cov.missing);
  const mine = [
    { label: "월 거래량", m: vol(month), kind: "volume" as const, target: ql.myVolume, show: volume },
    { label: "신규 거래자", m: newTraders, kind: "count" as const, target: ql.myNewTraders, show: count },
  ];
  const q = partnerQualification(ds, ql.linkMinTraders);

  return (
    <>
      <PageHeader title="목표·자격" ds={ds} fx={fx} />
      <h2 className="mb-3 text-lg font-bold">{monthLabel(monthOf(ds.today))} 목표</h2>
      <div className="grid gap-3 md:grid-cols-3">
        {goals.map((g) => {
          const m = g.f(month);
          const p = project(g.f);
          return (
            <Card key={g.label}>
              <CardBody>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="mb-1 text-xs text-dim">{g.label}</p>
                    <MetricValue m={m} kind={g.kind} />
                  </div>
                  {m.status === "ok" && g.target > 0 && <span className="text-xl font-bold">{percent(m.value / g.target, 0)}</span>}
                </div>
                {m.status === "ok" && g.target > 0 && (
                  <div className="mt-3">
                    <Progress ratio={m.value / g.target} label={`${g.label} 달성률`} />
                  </div>
                )}
                <p className="mt-2 text-xs text-muted">목표 {g.show(g.target)}</p>
                <p className="mt-0.5 text-xs text-dim">
                  {p === null ? "월말 예상은 하루 이상 지나야 계산합니다" : `지금 속도면 월말 ${g.show(p)} (추정)`}
                </p>
              </CardBody>
            </Card>
          );
        })}
      </div>

      <div className="mt-8 grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="하부 링크 자격"
            note={`OKX 규정: 직전 2개월 활성 거래자 ${ql.linkMinTraders}명 이상 · 다음 평가 ${q.nextCheck}`}
          />
          <CardBody>
            {ds.memberAccess !== "ok" ? (
              <MetricValue m={newTraders} kind="count" />
            ) : (
              <ul className="divide-y">
                {[...q.rows]
                  .sort((a, b) => a.active - b.active)
                  .map((r) => (
                    <li key={r.uid} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                      <Link href={`/partners/${r.uid}`} className="min-w-0 hover:underline">
                        {nameOf(state, r.uid)}
                      </Link>
                      <span className="flex shrink-0 items-center gap-3">
                        활성 {r.active}명<Badge tone={r.pass ? "up" : "down"}>{r.pass ? "충족" : `${r.need}명 부족`}</Badge>
                      </span>
                    </li>
                  ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-dim">
              지난달과 이번 달을 합친 파트너 단위 추정입니다. OKX는 링크마다 평가하고, 미달하면 그 링크의 커미션을 0%로 바꿉니다. 새 링크는
              처음 몇 달간 평가에서 빠집니다.
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="내 등급 유지 조건" note="OKX가 등급별 수치를 공개하지 않아 직접 입력한 기준과 비교합니다" />
          <CardBody className="space-y-5">
            {mine.map((g) => (
              <div key={g.label}>
                <div className="mb-2 flex items-end justify-between gap-3">
                  <div>
                    <p className="mb-1 text-xs text-dim">{g.label}</p>
                    <MetricValue m={g.m} kind={g.kind} />
                  </div>
                  <span className="text-xs text-muted">기준 {g.show(g.target)}</span>
                </div>
                {g.m.status === "ok" && g.target > 0 && <Progress ratio={g.m.value / g.target} label={g.label} />}
              </div>
            ))}
            <p className="text-xs text-dim">
              OKX는 월 거래량과 신규 또는 전체 거래 회원 수로 매월 등급을 평가하고, 3개월 연속 미달이면 조정한다고 안내합니다. 정확한 기준은
              담당 매니저(BD)에게 확인하세요.
            </p>
          </CardBody>
        </Card>
      </div>

      {session.role === "owner" && (
        <div className="mt-8 grid gap-3 lg:grid-cols-2">
          <Card>
            <CardHeader title="월간 목표 설정" />
            <CardBody>
              <SettingsForm
                section="goal"
                fields={[
                  { name: "volume", label: "월 거래량(USDT)", value: goal.volume },
                  { name: "commission", label: "월 커미션(USDT)", value: goal.commission },
                  { name: "newMembers", label: "신규 가입자(명)", value: goal.newMembers, step: "1" },
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="자격 조건 설정" />
            <CardBody>
              <SettingsForm
                section="qualification"
                fields={[
                  { name: "linkMinTraders", label: "하부 링크 최소 활성 거래자(명)", value: ql.linkMinTraders, step: "1", min: 1 },
                  { name: "myVolume", label: "내 등급: 월 거래량(USDT)", value: ql.myVolume },
                  { name: "myNewTraders", label: "내 등급: 신규 거래자(명)", value: ql.myNewTraders, step: "1" },
                ]}
              />
            </CardBody>
          </Card>
        </div>
      )}
    </>
  );
}
