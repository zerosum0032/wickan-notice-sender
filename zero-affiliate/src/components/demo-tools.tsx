"use client";
import { resetDemo, setDemoRole, setScenario } from "@/app/actions";
import { ActionMessage } from "./action-message";
import { ConfirmAction } from "./confirm-action";
import { Button } from "./ui/button";
import { Field, Select } from "./ui/input";
import { useAction } from "./use-action";

export function DemoTools({ scenario, options }: { scenario: string; options: { value: string; label: string }[] }) {
  const { pending, msg, run } = useAction();
  return (
    <div className="space-y-4">
      <Field label="데이터 상황 재현" hint="조회 실패, 권한 없음, 누락이 화면에 어떻게 보이는지 확인합니다.">
        <Select
          defaultValue={scenario}
          disabled={pending}
          onChange={(e) => run(() => setScenario(e.target.value), undefined, "바꿨습니다")}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>
      <ActionMessage msg={msg} />
      <div className="flex flex-wrap gap-2">
        <form action={setDemoRole.bind(null, "partner")}>
          <Button type="submit" variant="outline" size="sm">
            동업자 화면으로 보기
          </Button>
        </form>
        <ConfirmAction
          trigger={
            <Button variant="danger" size="sm">
              DEMO 초기화
            </Button>
          }
          title="DEMO를 처음 상태로 되돌릴까요?"
          description="입력한 닉네임, 메모, 정산, 설정이 모두 지워집니다."
          confirm="초기화"
          action={resetDemo}
          danger
        />
      </div>
    </div>
  );
}
