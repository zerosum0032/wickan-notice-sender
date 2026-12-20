// 실행: node --test kimp/test/calc.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {run, premiums, simpleReal} = require('../calc.js');

const near = (a, b, eps = 1e-9, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} expected ${b}, got ${a}`);
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
const zero = {fo:0, fd:0, ft:0, s:0, wc:0, wu:0, tgt:0};
const base = {dir:'fwd', coin:'BTC', fx:1400, uu:1, T:1414, po:100000, pd:144200000, I:10000, ...zero};
const withCosts = {...base, fo:0.001, fd:0.0005, ft:0.0005, s:0.0005, wc:0.0002, wu:1, tgt:0.01};

test('간편 모드 예시: 코인 김프 / 테더 김프 → 실질 김프', () => {
  const cases = [[1, 1, 0], [3, 1, 1.98], [5, 1, 3.96], [1, 2, -0.98]];
  for (const [k, t, want] of cases) {
    const got = simpleReal(k / 100, t / 100, 'fx') * 100;
    assert.equal(got.toFixed(2), want.toFixed(2), `${k}% / ${t}%`);
  }
});

test('테더 기준 김프에는 테더 프리미엄을 다시 빼지 않는다', () => {
  near(simpleReal(0.0198, 0.01, 'usdt'), 0.0198);
});

test('가격 입력으로 계산한 실질 김프 = (1+일반)/(1+테더) − 1', () => {
  const p = premiums(base);
  near(p.gen, 0.03, 1e-12);
  near(p.tet, 0.01, 1e-12);
  near(p.real, (1 + p.gen) / (1 + p.tet) - 1, 1e-12);
});

test('USDT/USD 보정은 일반·테더 김프에만 영향, 실질 김프는 그대로', () => {
  const a = premiums(base), b = premiums({...base, uu:0.998});
  assert.notEqual(a.gen, b.gen);
  near(a.real, b.real, 1e-15);
  near(run(base).ret, run({...base, uu:0.998}).ret, 1e-15);
});

test('비용이 없으면 순수익률 = 실질 김프 (김프 방향)', () => {
  const r = run(base);
  near(r.ret, r.real, 1e-12);
  near(r.cost, 0, 1e-9);
});

test('비용이 없으면 역프 방향 수익률 = 1/(1+실질 김프) − 1', () => {
  const r = run({...base, dir:'rev', I:14140000, pd:139000000});
  near(r.ret, 1 / (1 + r.real) - 1, 1e-12);
});

for (const dir of ['fwd', 'rev']) {
  const p = dir === 'fwd' ? withCosts : {...withCosts, dir:'rev', I:14140000, pd:139000000};
  test(`${dir}: 비용 항목 합계 = 수수료 전 최종 − 최종`, () => {
    const r = run(p);
    near(sum(r.c), r.cost, Math.abs(r.cost) * 1e-9);
    near(r.gross - r.final, r.cost, Math.abs(r.cost) * 1e-9);
  });
  test(`${dir}: 손익분기 국내가에서 순수익률 0`, () => {
    const r = run(p);
    near(run({...p, pd:r.be.pd}).ret, 0, 1e-12);
  });
  test(`${dir}: 목표 수익률 국내가에서 순수익률 = 목표`, () => {
    const r = run(p);
    near(run({...p, pd:r.tg.pd}).ret, p.tgt, 1e-12);
  });
  test(`${dir}: 목표 순수익에 필요한 투자금을 넣으면 그 순수익`, () => {
    const r = run(p), want = dir === 'fwd' ? 500 : 700000;
    const I = r.investFor(want);
    assert.ok(Number.isFinite(I) && I > 0);
    near(run({...p, I}).profit, want, want * 1e-9);
  });
}

test('김프 방향 수치 예시 (10,000 USDT, 일반 3% / 테더 1%)', () => {
  const r = run(withCosts);
  assert.equal((r.real * 100).toFixed(2), '1.98');
  assert.equal((r.ret * 100).toFixed(2), '1.41');
  assert.equal(r.final.toFixed(2), '10141.03');
});

test('출금 수수료가 수량보다 크면 계산 불가로 표시', () => {
  const r = run({...withCosts, I:10, wc:1});
  assert.equal(r.ok, false);
  assert.match(r.err, /출금 수수료/);
});

test('비율 비용이 차익보다 크면 필요한 투자금은 NaN', () => {
  const r = run({...withCosts, pd:141400000});  // 실질 김프 0%
  assert.ok(Number.isNaN(r.investFor(100)));
});
