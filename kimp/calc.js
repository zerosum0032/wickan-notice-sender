/* 김프 실질 수익률 계산 엔진 (화면과 분리된 순수 함수)
 *
 * 김프(fwd): USDT → (해외 매수) 코인 → (출금) → (국내 매도) KRW → (테더 매수) USDT → (출금) USDT
 * 역프(rev): KRW → (국내 매수) 코인 → (출금) → (해외 매도) USDT → (출금) → (국내 테더 매도) KRW
 *
 * 각 단계의 손실은 '남은 단계를 비용 없이 진행했을 때의 최종 자산' 기준으로 환산한다.
 * 그래서 비용 항목을 모두 더하면 정확히 (수수료 전 최종 자산 − 최종 자산)이 된다.
 *
 * 입력 p (비율은 소수: 0.1% → 0.001)
 *   dir  'fwd' | 'rev'
 *   I    시작 자산 (fwd: USDT, rev: KRW)
 *   fx   원·달러 환율          uu  해외 1 USDT의 달러 가치
 *   T    국내 테더 가격(원)     po  해외 코인 가격(USDT)   pd  국내 코인 가격(원)
 *   fo   해외 거래 수수료      fd  국내 코인 거래 수수료   ft  국내 테더 거래 수수료
 *   s    슬리피지(거래 1회당)   wc  코인 출금 수수료(코인)  wu  테더 출금 수수료(USDT)
 *   tgt  목표 순수익률         coin 코인 심볼(표시용)
 */
(function (root) {
  'use strict';

  /* 일반 김프 · 테더 김프 · 실질 김프 */
  function premiums(p) {
    return {
      gen: p.pd / (p.po * p.uu * p.fx) - 1,
      tet: p.T / (p.uu * p.fx) - 1,
      real: p.pd / (p.po * p.T) - 1
    };
  }

  /* 간편 계산: 김프 수치만으로 실질 김프. basis 'usdt'면 이미 테더 기준이라 그대로 쓴다 (중복 차감 방지) */
  function simpleReal(coinPremium, tetherPremium, basis) {
    return basis === 'usdt' ? coinPremium : (1 + coinPremium) / (1 + tetherPremium) - 1;
  }

  function run(p) {
    const {dir, I, fx, uu, T, po, pd, fo, fd, ft, wc, wu, s} = p;
    const coin = p.coin || 'COIN';
    const r = Object.assign({dir, I}, premiums(p), {c:{feeO:0, feeD:0, feeT:0, wdC:0, wdU:0, slip:0}, steps:[], ok:true, err:''});
    if (dir === 'fwd') {
      r.unit = 'USDT';
      const kC = pd / T;                                   // 코인 1개 → 최종 USDT (비용 없이)
      const q0 = I / po, qS = I / (po * (1 + s)), q1 = qS * (1 - fo);
      const s1 = (q0 - qS) * kC, f1 = qS * fo * kC; r.c.slip += s1; r.c.feeO = f1;
      const q2 = q1 - wc; r.c.wdC = wc * kC;
      if (q2 <= 0) { r.ok = false; r.err = '코인 출금 수수료가 매수 수량보다 큽니다.'; }
      const kG = q2 * pd, kS = kG * (1 - s), k1 = kS * (1 - fd);
      const s3 = (kG - kS) / T, f3 = kS * fd / T; r.c.slip += s3; r.c.feeD = f3;
      const uG = k1 / T, uS = k1 / (T * (1 + s)), u1 = uS * (1 - ft);
      const s4 = uG - uS, f4 = uS * ft; r.c.slip += s4; r.c.feeT = f4;
      const u2 = u1 - wu; r.c.wdU = wu;
      if (u2 <= 0 && r.ok) { r.ok = false; r.err = '테더 출금 수수료가 회수 수량보다 큽니다.'; }
      r.final = u2; r.gross = I * pd / (po * T);
      r.steps = [
        {h:[q1, coin], c:[['매수 수수료', qS * fo, coin, f1], ['슬리피지', q0 - qS, coin, s1]], fill:po * (1 + s), fillU:'USDT'},
        {h:[q2, coin], c:[['출금 수수료', wc, coin, wc * kC]], rk:'전송 중 코인 가격 변동·김프 축소 위험 구간'},
        {h:[k1, 'KRW'], c:[['매도 수수료', kS * fd, 'KRW', f3], ['슬리피지', kG - kS, 'KRW', s3]], fill:pd * (1 - s), fillU:'KRW'},
        {h:[u1, 'USDT'], c:[['매수 수수료', uS * ft, 'USDT', f4], ['슬리피지', uG - uS, 'USDT', s4]], fill:T * (1 + s), fillU:'KRW'},
        {h:[u2, 'USDT'], c:[['출금 수수료', wu, 'USDT', wu]], rk:'네트워크 혼잡 시 도착 지연 가능'}];
      // 최종 = I·m − F  (투자금에 대해 선형)
      const g = pd * (1 - s) * (1 - fd) * (1 - ft) / (T * (1 + s));
      r.m = (1 - fo) / (po * (1 + s)) * g; r.F = wc * g + wu;
      // 최종 = 국내가·cc − wu  (국내 코인 가격에 대해 선형) → 목표 수익률에 필요한 국내가
      const cc = q2 * (1 - s) * (1 - fd) * (1 - ft) / (T * (1 + s));
      r.pdAt = rr => (I * (1 + rr) + wu) / cc;
    } else {
      r.unit = 'KRW';
      const kC = po * T;                                   // 코인 1개 → 최종 원화 (비용 없이)
      const q0 = I / pd, qS = I / (pd * (1 + s)), q1 = qS * (1 - fd);
      const s1 = (q0 - qS) * kC, f1 = qS * fd * kC; r.c.slip += s1; r.c.feeD = f1;
      const q2 = q1 - wc; r.c.wdC = wc * kC;
      if (q2 <= 0) { r.ok = false; r.err = '코인 출금 수수료가 매수 수량보다 큽니다.'; }
      const uG = q2 * po, uS = uG * (1 - s), u1 = uS * (1 - fo);
      const s3 = (uG - uS) * T, f3 = uS * fo * T; r.c.slip += s3; r.c.feeO = f3;
      const u2 = u1 - wu; r.c.wdU = wu * T;
      if (u2 <= 0 && r.ok) { r.ok = false; r.err = '테더 출금 수수료가 회수 수량보다 큽니다.'; }
      const kG = u2 * T, kS = kG * (1 - s), k1 = kS * (1 - ft);
      const s5 = kG - kS, f5 = kS * ft; r.c.slip += s5; r.c.feeT = f5;
      r.final = k1; r.gross = I * po * T / pd;
      r.steps = [
        {h:[q1, coin], c:[['매수 수수료', qS * fd, coin, f1], ['슬리피지', q0 - qS, coin, s1]], fill:pd * (1 + s), fillU:'KRW'},
        {h:[q2, coin], c:[['출금 수수료', wc, coin, wc * kC]], rk:'전송 중 코인 가격 변동 위험 구간'},
        {h:[u1, 'USDT'], c:[['매도 수수료', uS * fo, 'USDT', f3], ['슬리피지', uG - uS, 'USDT', s3]], fill:po * (1 - s), fillU:'USDT'},
        {h:[u2, 'USDT'], c:[['출금 수수료', wu, 'USDT', wu * T]], rk:'전송 중 국내 테더 가격 변동 위험'},
        {h:[k1, 'KRW'], c:[['매도 수수료', f5, 'KRW', f5], ['슬리피지', s5, 'KRW', s5]], fill:T * (1 - s), fillU:'KRW'}];
      const A = po * (1 - s) * (1 - fo), B = T * (1 - s) * (1 - ft);
      r.m = (1 - fd) * A * B / (pd * (1 + s)); r.F = wc * A * B + wu * B;
      r.pdAt = rr => { const Q1 = (I * (1 + rr) / B + wu) / A + wc; return I * (1 - fd) / ((1 + s) * Q1); };
    }
    r.profit = r.final - I; r.ret = r.final / I - 1;
    r.grossProfit = r.gross - I; r.grossRet = r.gross / I - 1;
    r.cost = r.gross - r.final; r.costPct = r.cost / I;
    const at = rr => { const x = r.pdAt(rr); return {gen: x / (po * uu * fx) - 1, real: x / (po * T) - 1, pd: x}; };
    r.be = at(0); r.tg = at(p.tgt || 0);
    /* 목표 순수익(계산 단위)에 필요한 투자금. 비율 비용이 차익보다 크면 NaN */
    r.investFor = profit => (r.m > 1 ? (profit + r.F) / (r.m - 1) : NaN);
    r.toKRW = v => dir === 'fwd' ? v * T : v;
    r.toUSDT = v => dir === 'fwd' ? v : v / T;
    return r;
  }

  const api = {run, premiums, simpleReal};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KimpCalc = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
