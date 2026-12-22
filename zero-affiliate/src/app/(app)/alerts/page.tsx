import type { Metadata } from "next";
import { AlertList } from "@/components/alert-list";
import { PageHeader } from "@/components/layout/page-header";
import { SettingsForm } from "@/components/settings-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ALERT_TYPES, buildAlerts } from "@/lib/data/alerts";
import { requireData } from "@/lib/data/context";
import { nameOf } from "@/lib/data/names";

export const metadata: Metadata = { title: "알림" };

export default async function Alerts() {
  const { session, state, ds, fx } = await requireData();
  const acked = new Set(state.ackedAlerts);
  const a = state.settings.alerts;
  const canEdit = session.role === "owner";
  const items = buildAlerts(ds, state.settings).map((x) => ({
    ...x,
    typeLabel: ALERT_TYPES[x.type],
    read: acked.has(x.id),
    name: x.subject && (state.annotations[x.subject.uid]?.nickname ? nameOf(state, x.subject.uid) : `UID ${x.subject.uid}`),
    href: x.subject && `/${x.subject.kind}s/${x.subject.uid}`,
  }));
  return (
    <>
      <PageHeader title="알림" ds={ds} fx={fx} />
      <div className="grid items-start gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <AlertList items={items} types={Object.entries(ALERT_TYPES).map(([key, label]) => ({ key, label }))} canEdit={canEdit} />
        </Card>
        <div className="grid gap-3">
          {canEdit && (
            <Card>
              <CardHeader title="알림 기준" note="저장하면 바로 다시 계산합니다" />
              <CardBody>
                <SettingsForm
                  section="alerts"
                  fields={[
                    { type: "switch", name: "newMember", label: "신규 가입 알림", value: a.newMember },
                    { name: "largeVolume", label: "대량 거래: 회원 하루 거래량(USDT)", value: a.largeVolume, min: 1 },
                    { name: "inactiveDays", label: "비활성: 거래 없는 일수", value: a.inactiveDays, step: "1", min: 1, max: 179 },
                    { name: "partnerDropPct", label: "파트너 하락: 전월 같은 기간 대비(%)", value: a.partnerDropPct, min: 1, max: 100 },
                    { name: "noCommissionVolume", label: "커미션 미발생 의심: 7일 거래량(USDT)", value: a.noCommissionVolume, min: 1 },
                  ]}
                />
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="텔레그램 알림" />
            <CardBody className="text-[13px] text-muted">
              아직 연결하지 않았습니다. 나중에 연결하더라도 UID 전체, 닉네임, 금액은 보내지 않고 종류와 UID 끝 4자리만 보냅니다.
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
