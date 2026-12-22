import type { Alert } from "./alerts";

/** 외부 알림 확장 지점. 텔레그램은 이 인터페이스를 구현해 7단계 이후 연결한다. */
export interface Notifier {
  readonly channel: "telegram";
  send(message: string): Promise<void>;
}

const mask = (uid: string) => `****${uid.slice(-4)}`;

/** 외부 메신저에는 UID 전체·닉네임·금액을 보내지 않는다(OKX 약관 10조 기밀유지). */
export function toExternalMessage(a: Alert): string {
  const who = a.subject ? ` (${a.subject.kind === "member" ? "회원" : "파트너"} ${mask(a.subject.uid)})` : "";
  const label = { info: "알림", warn: "주의", critical: "긴급" }[a.level];
  return `[${label}] ${a.type}${who} · 자세한 내용은 대시보드에서 확인하세요.`;
}
