# 2단계: 구조, 데이터베이스, 보안, 비용

## 1. 전체 구조

```
[5분마다 예약 실행] ─▶ [동기화 서버 함수] ─▶ OKX 조회 API (Read 키)
                            │ 정규화·중복 제거·누락 기록
                            ▼
                     [Supabase PostgreSQL + RLS]
                            ▲
[브라우저/PWA] ─▶ [Next.js 서버] ─ 로그인·2단계 인증·역할 확인 후 필요한 값만 전달
```

브라우저는 OKX와 직접 통신하지 않는다. API 키는 동기화 서버에만 있다.

지금(DEMO)은 OKX 자리에 가상 클라이언트, Supabase 자리에 로컬 파일을 끼웠다. 수집·집계·정산·화면 코드는 그대로 쓴다.

**거래소 추가**: 화면은 `Dataset`이라는 공통 구조만 본다. Bybit를 붙일 때는 Bybit 응답을 `Dataset`으로 바꾸는 `sync` 함수를 만들고 `registry.ts`에 등록한다. DB의 모든 표에는 `exchange` 열이 있다.

## 2. 데이터베이스

스키마 전문: `supabase/migrations/0001_init.sql`

| 묶음 | 표 | 핵심 규칙 |
| --- | --- | --- |
| 접근 | allowed_emails, admin_users, app_settings | 관리자 1명 + 동업자 1명까지만 등록 가능 |
| 수집 상태 | sync_runs, day_coverage | 날짜별 성공 여부를 기록해 "실제 0"과 "모름"을 구분. 동시 실행 차단 |
| 거래소 데이터 | partners, members, member_daily, summary_daily, summary_lifetime, links, link_snapshots | (거래소, UID, 날짜)가 유일 → 다시 받아도 중복되지 않음. 화면에서는 읽기만 가능 |
| 관리 입력 | annotations, payback_rules | 닉네임, 텔레그램, 메모, 추가 페이백 |
| 정산 | settlement_closings, settlement_lines, payouts | 확정 금액 수정 불가, 초과 지급은 DB가 거부 |
| 기록 | alert_events, audit_log, access_log | 변경 기록은 DB가 자동으로 남기고 아무도 지울 수 없음 |

금액은 `numeric`(소수 오차가 없는 숫자), UID는 `text`로 저장한다.

## 3. 보안

| 요구 | 설계 | 상태 |
| --- | --- | --- |
| Google 이메일 2개만 | 허용 목록에 없으면 DB가 계정 생성을 거부 | DB 규칙 검증됨, 로그인 화면은 6단계 |
| 2단계 인증 | TOTP(인증 앱 6자리). 통과 전에는 DB가 0건 반환 | DB 규칙 검증됨, 화면은 6단계 |
| 서버 권한 검증 | 화면 입구 `requireData()`, 쓰기 `ownerAction()`, 내보내기 각각 확인 | 적용됨 |
| 역할 분리 | 동업자는 허용돼도 읽기만 | 적용됨 |
| 동업자 기본 차단 | 확인 근거를 적어야만 열 수 있음 | 적용됨 |
| 로그인 전 실데이터 금지 | demo가 아니면 서버가 화면을 열지 않음 | 적용됨 |
| API 키 | 서버 환경변수에만. 로그·DB·브라우저에 두지 않음 | 5단계 |
| 외부 알림 | UID 끝 4자리만, 닉네임·금액 제외 | 메시지 형식만 준비 |
| 브라우저 보호 | CSP(허용한 출처만 실행), 다른 사이트에 끼워 넣기 금지, 검색엔진 차단 | 적용됨. nonce 방식 강화는 6단계 |

**키를 어떤 IP에서 쓸지**: Vercel과 Supabase 함수는 기본적으로 고정 IP가 없다. IP를 묶지 못한 키가 유출되면 어디서든 조회에 쓰일 수 있다. Read 전용이라 자금 이동은 불가능하지만 회원 정보와 계좌 정보가 노출된다. 유출이 의심되면 즉시 키를 삭제한다.

**PWA 저장**: 비공개 데이터가 휴대폰에 남지 않도록 오프라인 저장(서비스 워커)은 넣지 않았다. 홈 화면 추가는 이것 없이도 된다.

## 4. 기술 선택

| 요청 | 결정 | 이유 |
| --- | --- | --- |
| Next.js, TypeScript, Tailwind, Recharts | 그대로 | |
| shadcn/ui | 같은 방식(Radix + Tailwind)으로 직접 작성 | 개발 환경에서 shadcn 저장소 접속이 막혀 있었음. `components.json`이 있어 이후 `npx shadcn add`로 추가할 수 있음 |
| Supabase DB·Auth | 그대로 | RLS와 2단계 인증을 함께 쓸 수 있음 |
| 엑셀 | `write-excel-file` | 흔히 쓰는 `exceljs`는 설치 시 보안 경고 3건(높음 2)이 나와 제외 |
| 5분 예약 실행 | Supabase의 pg_cron → Edge Function | Vercel 무료 플랜의 예약 실행은 하루 1회까지 |
| **배포** | **Vercel 무료 플랜은 쓰지 않음** | 아래 참고 |

## 5. 예상 비용 (2026-12-22 웹 검색 기준)

공식 페이지에 직접 접속하지 못해 검색 결과에 인용된 공식 문서 내용으로 확인했다. 가입 직전에 다시 확인한다.

- [확인] [Vercel Hobby는 비상업적 개인 용도 전용](https://vercel.com/docs/limits/fair-use-guidelines)이다. 레퍼럴 수익 관리 도구는 상업용으로 볼 가능성이 높다.
- [확인] [Vercel Hobby 예약 실행은 하루 1회](https://vercel.com/docs/cron-jobs/usage-and-pricing)다.
- [확인] [Supabase 무료](https://supabase.com/pricing): DB 500MB, 전송량 5GB, 함수 호출 월 50만 회, 1주 미사용 시 정지, 자동 백업 없음.
- [확인] [Cloudflare Workers 무료](https://developers.cloudflare.com/workers/platform/limits/): 하루 10만 요청, 요청당 CPU 10ms.
- [추정] Vercel Pro 약 $20/월, Cloudflare Workers 유료 약 $5/월, Supabase Pro 약 $25/월(학습 데이터 기준).

| 조합 | 월 비용 | 장점 | 위험 |
| --- | --- | --- | --- |
| A. Cloudflare Workers + Supabase 무료 | $0~5 | 가장 저렴 | CPU 10ms를 넘으면 유료 필요. Next.js 변환 도구를 거쳐 설정이 더 복잡 |
| **B. Vercel Pro + Supabase 무료 (추천)** | 약 $20 | 약관 문제가 없고 설정이 가장 단순 | 비용 |
| C. Vercel 무료 + Supabase 무료 | $0 | 비용 없음 | **약관 위반으로 정지될 수 있음. 비추천** |

비용이 우선이면 7단계에서 A를 먼저 시험하고, CPU 제한에 걸리면 A 유료나 B로 옮긴다.

**무료 DB로 버틸 수 있는 기간** [추정]: 회원 2,000명 중 하루 25%가 거래하면 하루 500행, 행당 약 0.3KB로 1년에 약 55MB다. 500MB면 여러 해를 쓸 수 있다. 5분마다 갱신하면 함수 호출은 월 약 8,640회로 한도의 2% 미만이다.

**백업**: Supabase 무료는 자동 백업이 없다. 180일이 지난 회원별 일별 실적은 OKX에서 다시 받을 수 없으므로 주 1회 이상 직접 백업해야 한다.
