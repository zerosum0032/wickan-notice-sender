\set ON_ERROR_STOP on
create schema t;
create function t.login(p_email text, p_aal text) returns void language plpgsql as $$
declare v uuid; begin
  select id into v from auth.users where email = p_email;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v, 'aal', p_aal)::text, false);
end $$;
-- 실패해야 하는 문장이 성공하면 테스트를 멈춘다.
create function t.must_fail(q text, why text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice 'ok - % (%)', why, sqlerrm; return; end;
  raise exception 'FAIL - % 이(가) 허용됨', why;
end $$;
create function t.eq(got bigint, want bigint, why text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL - %: % (기대 %)', why, got, want; end if; raise notice 'ok - %', why; end $$;
create function t.run(q text) returns bigint language plpgsql as $$ declare n bigint; begin execute q; get diagnostics n = row_count; return n; end $$;
grant usage on schema t to anon, authenticated;

insert into public.allowed_emails values ('owner@example.com', 'owner'), ('partner@example.com', 'partner');
select t.must_fail($$insert into public.allowed_emails values ('x@example.com','partner')$$, '세 번째 관리자 등록');
insert into auth.users (email) values ('owner@example.com'), ('Partner@Example.com');
update auth.users set email = 'partner@example.com' where email = 'Partner@Example.com';
select t.must_fail($$insert into auth.users (email) values ('stranger@example.com')$$, '허용되지 않은 이메일 가입');
select t.must_fail($$update auth.users set email = 'stranger@example.com' where email = 'partner@example.com'$$, '허용되지 않은 이메일로 변경');

insert into public.partners values ('okx','1',2,'KR',now(),0.2,true,1,1,1,1,1,1);
insert into public.members values ('okx','990000000000010001','1','KR',now(),null,'c',0.1,0,true,null,true,1,1,1,1);
insert into public.member_daily values ('okx','990000000000010001','2026-11-01',1,1,1,1);
select t.must_fail($$insert into public.member_daily values ('okx','990000000000010001','2026-11-01',1,1,1,1)$$, '같은 회원·같은 날 중복 저장');

-- 비로그인
set role anon;
select t.must_fail('select * from public.members', '비로그인 회원 조회');
select t.must_fail('select * from public.allowed_emails', '비로그인 허용 목록 조회');
select t.must_fail('select public.can_view()', '비로그인 함수 실행');
reset role;

-- 최고 관리자, 2단계 인증 전
select t.login('owner@example.com', 'aal1');
set role authenticated;
select t.eq((select count(*) from public.members), 0, '2단계 인증 전 최고 관리자 회원 조회 0건');
select t.eq(t.run($$update public.app_settings set partner_access_allowed = true, partner_access_evidence = 'abcdef'$$), 0, '2단계 인증 전 설정 변경 0건');
select t.eq((select count(*) from public.admin_users), 1, '본인 정보만 조회');
reset role;

-- 동업자, 기본 차단
select t.login('partner@example.com', 'aal2');
set role authenticated;
select t.eq((select count(*) from public.members) + (select count(*) from public.member_daily) + (select count(*) from public.partners) + (select count(*) from public.app_settings), 0, '동업자 기본 차단');
select t.eq(t.run($$update public.app_settings set partner_access_allowed = true, partner_access_evidence = 'abcdef'$$), 0, '동업자가 스스로 권한 열기 0건');
select t.must_fail($$insert into public.annotations (exchange, uid) values ('okx','1')$$, '동업자 메모 작성');
select t.must_fail($$update public.admin_users set role = 'owner'$$, '동업자 역할 상승');
select t.must_fail('select * from public.allowed_emails', '로그인 사용자 허용 목록 조회');
reset role;

-- 최고 관리자, 2단계 인증 완료
select t.login('owner@example.com', 'aal2');
set role authenticated;
select t.eq((select count(*) from public.members), 1, '최고 관리자 회원 조회');
select t.must_fail($$update public.member_daily set commission = 999$$, '최고 관리자라도 거래소 원본 수정');
select t.must_fail($$update public.app_settings set partner_access_allowed = true$$, '근거 없이 동업자 열람 허용');
select t.must_fail($$insert into public.payouts (exchange,month,target,uid,amount,paid_at) values ('okx','2026-11-01','partner','1',1,'2026-12-01')$$, '확정 전 지급 기록');
insert into public.settlement_closings values ('okx','2026-11-01',100,'[]');
insert into public.settlement_lines values ('okx','2026-11-01','partner','1','commission',10,100,10.00);
insert into public.payouts (exchange,month,target,uid,amount,paid_at) values ('okx','2026-11-01','partner','1',6,'2026-12-01');
select t.must_fail($$insert into public.payouts (exchange,month,target,uid,amount,paid_at) values ('okx','2026-11-01','partner','1',4.01,'2026-12-01')$$, '초과 지급');
select t.must_fail($$update public.settlement_lines set due = 999$$, '확정 금액 수정');
select t.must_fail($$delete from public.settlement_closings$$, '지급 기록이 있는 달 확정 취소');
select t.must_fail($$delete from public.audit_log$$, '변경 기록 삭제');
select t.eq((select count(*) from public.audit_log where action = 'payouts:insert'), 1, '변경 기록 자동 저장');
update public.app_settings set partner_access_allowed = true, partner_access_evidence = 'BD 확인 테스트';
reset role;

-- 동업자, 허용 뒤
select t.login('partner@example.com', 'aal2');
set role authenticated;
select t.eq((select count(*) from public.members), 1, '허용 뒤 동업자 조회');
select t.eq(t.run('delete from public.payouts'), 0, '허용 뒤에도 동업자 삭제 0건');
select t.eq((select count(*) from public.audit_log), 0, '동업자 변경 기록 열람 0건');
reset role;
select t.login('partner@example.com', 'aal1');
set role authenticated;
select t.eq((select count(*) from public.members), 0, '허용 뒤라도 2단계 인증 전 동업자 0건');
reset role;

-- 비활성화된 관리자
update public.admin_users set active = false where role = 'owner';
select t.login('owner@example.com', 'aal2');
set role authenticated;
select t.eq((select count(*) from public.members), 0, '비활성 관리자 0건');
reset role;

select t.eq((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity), 0, 'RLS 꺼진 테이블 없음');
