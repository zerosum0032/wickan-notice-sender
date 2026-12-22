/** 공식 문서 확인 결과(2026-12-22). docs/OKX_API_RESEARCH.md와 함께 갱신한다. */
export const OKX_CAPABILITIES: { item: string; source: "api" | "calc" | "none"; how: string }[] = [
  { item: "기간별 전체 거래량·커미션·입금액", source: "api", how: "Performance summary (어제는 custom 하루 조회)" },
  { item: "일별 추이, 전일·전월 대비", source: "calc", how: "하루 단위로 조회해 저장한 뒤 계산" },
  { item: "회원 목록·KYC·가입일·최초 거래일", source: "api", how: "Invitee list" },
  { item: "회원의 소속 파트너", source: "calc", how: "subAffiliateUid 필터 결과로 판정 (응답에 필드 없음)" },
  { item: "파트너 누적 실적·요율·단계", source: "api", how: "Sub-affiliate list (누적만 제공)" },
  { item: "파트너 기간별 실적", source: "calc", how: "소속 회원의 일별 데이터 합산" },
  { item: "중복 없는 활성 거래자 수", source: "calc", how: "거래량이 있는 고유 UID 수" },
  { item: "링크 누적 실적·24시간 커미션", source: "api", how: "Link list / Co-inviter link list" },
  { item: "링크 기간별 실적", source: "calc", how: "회원의 가입 채널명으로 묶어 계산" },
  { item: "180일보다 오래된 회원별 일별 실적", source: "none", how: "조회 불가. 지금부터 저장해야 쌓임" },
  { item: "자동 페이백 지급 금액", source: "none", how: "요율만 제공" },
  { item: "파트너 본인이 받는 커미션", source: "none", how: "내가 받는 커미션만 제공" },
  { item: "3단계 파트너의 상위 파트너 UID", source: "none", how: "단계 숫자만 제공 → 직접 입력" },
  { item: "텔레그램 아이디·닉네임·메모", source: "none", how: "직접 입력" },
];
