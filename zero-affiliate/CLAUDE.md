# ZERO AFFILIATE: 다음 세션을 위한 안내

@AGENTS.md

거래소 레퍼럴 통합 관리 대시보드. 사용자는 개발 초보자이므로 **모든 설명은 한국어로, 전문용어는 처음에 한 줄로 풀어서** 한다.
진행 상황은 `PROJECT_STATUS.md`를 먼저 읽는다. 이 폴더는 저장소의 다른 파일(`../index.html`, `../kimp`)과 완전히 독립적이다. 서로 import하거나 수정하지 않는다.

## 절대 규칙
- 로그인·2단계 인증·RLS 연결(6단계)을 끝내고 검증하기 전에는 실제 OKX 데이터를 화면에 연결하지 않는다. `src/lib/data/session.ts`의 `assertDemoMode()`가 이를 강제한다. 우회하지 않는다.
- 동업자 계정의 실데이터 열람은 기본 차단이다. OKX의 공유 허용 범위를 사용자가 확인하기 전까지 기본값을 바꾸지 않는다.
- API 키는 조회(Read) 권한만 쓴다. 주문·송금·출금 코드는 만들지 않는다. 키를 채팅, 코드, 로그, DB에 남기지 않는다.
- 사용자의 명시적 요청 없이 배포하지 않는다.
- 공식 문서에 없는 API·필드를 만들지 않는다. 근거는 `docs/OKX_API_RESEARCH.md`. 바꾸기 전에 공식 문서를 다시 확인한다.
- 조회 실패·권한 없음·누락을 0으로 바꾸지 않는다. `Metric` 타입(`src/lib/domain/metric.ts`)을 쓴다.
- 가상 데이터에는 DEMO 표시를 유지한다.
- 저장소가 공개 상태일 수 있다. 실명, 이메일, 실제 UID, 실제 추천 링크를 커밋하지 않는다.

## 명령
```bash
npm install
npm run dev            # http://localhost:3000 (내 컴퓨터에서만 접속)
npm run check          # 타입 + 린트 + 단위 테스트
npm run build
supabase/tests/run.sh  # DB 스키마·접근 정책 검사 (PostgreSQL 15+ 필요)
```

## 구조
```
src/lib/domain/        날짜(집계일), 기간, Metric, 공통 타입. 거래소와 무관
src/lib/exchanges/okx/ api-types(공식 필드) · sync(전체 수집·정규화) · mock-client(DEMO)
src/lib/data/          analytics(집계) · settlement(정산) · alerts · store(DEMO 저장) · session(권한) · context(화면 입구)
src/app/actions.ts     모든 쓰기 작업. ownerAction()으로 서버에서 권한 확인
src/app/(app)/         화면. 데이터를 쓰는 화면은 반드시 requireData()로 시작
src/app/api/export/    엑셀·CSV
supabase/migrations/   DB 스키마 + RLS (아직 실제 프로젝트에 적용 안 함)
```
화면은 `Dataset`(정규화 결과)만 본다. 5단계에서는 `OkxAffiliateClient`를 구현한 실제 클라이언트를 추가하고, `store.ts`를 Supabase로 바꾼다.

## 틀리기 쉬운 부분
- OKX 하루는 UTC+8이라 한국 시간 01:00에 시작한다. 날짜 라벨은 `okxBusinessDate()`로만 만든다.
- `begin`/`end`는 서버가 **UTC 날짜만** 뽑아 쓴다. 한국 시간 자정을 보내면 전날이 조회된다. `okxDateParam()`을 쓴다. 오늘은 `periodType=today`.
- 회원 응답에 소속 파트너 필드가 없다. `subAffiliateUid` 필터 결과로 판정하고 UID당 한 곳에만 귀속한다.
- 하부 목록 API는 누적값만 준다. 기간 실적은 회원 일별 데이터를 합산한다.
- `traderCnt`는 상품별 값이라 더하면 같은 사람이 중복된다.
- UID는 18자리라 숫자로 바꾸면 값이 깨진다. 항상 문자열.
- 정산 금액은 `decimal.js`로 계산하고 0.01 USDT 미만은 버린다. 확정한 달은 저장된 값을 쓴다.
- 집계 로직을 바꾸면 `tests/core.test.ts`의 합계 일치 테스트를 반드시 통과시킨다.
