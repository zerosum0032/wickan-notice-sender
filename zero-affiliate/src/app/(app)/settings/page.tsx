import type { Metadata } from "next";
import { DemoTools } from "@/components/demo-tools";
import { PageHeader } from "@/components/layout/page-header";
import { SettingsForm } from "@/components/settings-form";
import { SharesForm } from "@/components/shares-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { requireOwnerPage } from "@/lib/data/context";
import { formatKst } from "@/lib/domain/time";
import { DEMO_SCENARIOS } from "@/lib/exchanges/okx/mock-client";

export const metadata: Metadata = { title: "설정" };

const SECURITY = [
  ["Google 로그인(허용 이메일 2개)", "6단계"],
  ["2단계 인증(TOTP)", "6단계"],
  ["조회 전용 API 키 암호화 보관", "5단계"],
  ["관리자 접근 기록", "6단계"],
  ["서버 측 역할 검사", "적용됨"],
  ["데이터베이스 행 단위 보안(RLS)", "설계·검증됨"],
];

export default async function SettingsPage() {
  const { state, ds, fx } = await requireOwnerPage();
  const s = state.settings;
  return (
    <>
      <PageHeader title="설정" ds={ds} fx={fx} />
      <div className="grid items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">
        <Card>
          <CardHeader title="동업자 수익 배분" note="아직 확정하지 않은 달부터 적용됩니다" />
          <CardBody>
            <SharesForm shares={s.shares} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="동업자 데이터 열람"
            action={<Badge tone={s.partnerAccess.allowed ? "up" : "warn"}>{s.partnerAccess.allowed ? "허용" : "차단"}</Badge>}
            note="기본 차단"
          />
          <CardBody>
            <p className="mb-4 text-[13px] text-muted">
              OKX 제휴 약관 10조는 회원과 하부 파트너 정보를 기밀로 정합니다. OKX의 서면 확인을 받은 뒤에만 허용하세요.
            </p>
            <SettingsForm
              section="partnerAccess"
              fields={[
                { type: "switch", name: "allowed", label: "동업자에게 데이터 보이기", value: s.partnerAccess.allowed },
                {
                  type: "textarea",
                  name: "evidence",
                  label: "확인 근거",
                  value: s.partnerAccess.evidence,
                  placeholder: "확인한 담당자, 날짜, 허용 범위",
                  maxLength: 300,
                },
              ]}
            />
            {s.partnerAccess.changedAt > 0 && (
              <p className="mt-3 text-xs text-dim">마지막 변경 {formatKst(s.partnerAccess.changedAt)} KST</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="원화 환율" note="과거 금액도 현재 환율로 환산해 보여줍니다" />
          <CardBody>
            <SettingsForm
              section="fx"
              fields={[
                {
                  type: "select",
                  name: "mode",
                  label: "환율 출처",
                  value: s.fx.mode,
                  options: [
                    { value: "upbit", label: "업비트 KRW-USDT 체결가(실시간)" },
                    { value: "manual", label: "직접 입력" },
                  ],
                },
                { name: "manualRate", label: "직접 입력 환율(1 USDT = 원)", value: s.fx.manualRate, min: 1, max: 100000 },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="예상 수익 가정" note="정산에 쓰지 않는 참고용 계산입니다" />
          <CardBody>
            <SettingsForm
              section="estimate"
              fields={[
                { name: "feePct", label: "평균 거래 수수료(%)", value: s.estimate.feePct, max: 100 },
                { name: "commissionPct", label: "내 평균 커미션 비율(%)", value: s.estimate.commissionPct, max: 100 },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="보안 상태" />
          <CardBody>
            <ul className="divide-y text-[13px]">
              {SECURITY.map(([k, v]) => (
                <li key={k} className="flex items-center justify-between gap-3 py-2.5">
                  {k}
                  <Badge tone={v.endsWith("됨") ? "up" : "neutral"}>{v}</Badge>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="DEMO 도구" note="실데이터를 연결하면 사라집니다" />
          <CardBody>
            <DemoTools
              scenario={state.demo.scenario}
              options={Object.entries(DEMO_SCENARIOS).map(([value, label]) => ({ value, label }))}
            />
          </CardBody>
        </Card>
      </div>
      <p className="mt-3 text-xs text-dim">알림 기준은 알림 화면, 목표와 자격 조건은 목표·자격 화면에서 바꿉니다.</p>
    </>
  );
}
