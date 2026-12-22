import type { NextRequest } from "next/server";
import writeXlsxFile from "write-excel-file/node";
import { safeText, toCsv, type Cell } from "@/lib/csv";
import { memberCoverage, partnerPerformance, summaryMetric, totalsByMember } from "@/lib/data/analytics";
import { belongsTo } from "@/lib/data/names";
import { canViewData, getSession } from "@/lib/data/session";
import { settleMonth } from "@/lib/data/settlement";
import { getDataset, getState } from "@/lib/data/store";
import { resolvePeriod } from "@/lib/domain/period";
import { formatKst, monthEnd, monthStart } from "@/lib/domain/time";

const text = (status: number, msg: string) => new Response(msg, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(req: NextRequest) {
  // 파일 내려받기도 화면과 똑같이 서버에서 권한을 확인한다.
  const [session, state] = await Promise.all([getSession(), getState()]);
  if (!canViewData(session, state)) return text(403, "열람 권한이 없습니다");
  const ds = await getDataset(state);
  const sp = req.nextUrl.searchParams;
  const type = sp.get("type");
  const format = sp.get("format") === "xlsx" ? "xlsx" : "csv";
  const nick = (uid: string) => state.annotations[uid]?.nickname ?? "";
  const status = { none: "지급액 없음", unpaid: "미지급", partial: "일부 지급", paid: "지급 완료" };

  let head: string[];
  let rows: Cell[][];
  let name: string;
  const notes: Cell[][] = [
    [ds.isDemo ? "DEMO 가상 데이터 (실제 정산에 사용 금지)" : "ZERO AFFILIATE"],
    ["생성 시각(KST)", formatKst(Date.now())],
  ];

  if (type === "members") {
    const p = resolvePeriod(
      { period: sp.get("period") ?? undefined, from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined },
      ds.today,
    );
    const cov = memberCoverage(ds, p);
    if ("error" in cov) return text(409, cov.error.status === "ok" ? "조회 실패" : cov.error.reason);
    if (cov.missing.length) notes.push(["주의", `데이터 누락일: ${cov.missing.join(" ")}`]);
    notes.push(["기간(OKX 집계일, UTC+8)", `${p.from} ~ ${p.to}`]);
    const t = totalsByMember(ds, p);
    head = [
      "UID",
      "닉네임",
      "소속",
      "가입 채널",
      "초대 관계일",
      "최초 거래일",
      "KYC",
      "페이백 요율(%)",
      "거래량",
      "발생 수수료",
      "커미션",
      "입금액",
      "메모",
    ];
    rows = ds.members.map((m) => {
      const v = t.get(m.uid);
      return [
        m.uid,
        nick(m.uid),
        belongsTo(state, m),
        m.channelName,
        formatKst(m.joinTime, { dateOnly: true }),
        m.firstTradeTime ? formatKst(m.firstTradeTime, { dateOnly: true }) : null,
        m.kycVerified ? "완료" : "미완료",
        Number((m.rebateRate * 100).toFixed(4)),
        v?.vol ?? 0,
        v?.fee ?? 0,
        v?.commission ?? 0,
        v?.dep ?? 0,
        state.annotations[m.uid]?.memo ?? "",
      ];
    });
    name = `members_${p.from}_${p.to}`;
  } else if (type === "settlement-partner" || type === "settlement-member" || type === "payouts") {
    const month = sp.get("month") ?? "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return text(400, "month 값이 올바르지 않습니다");
    const range = { from: monthStart(month), to: monthEnd(month) > ds.today ? ds.today : monthEnd(month) };
    const s = settleMonth(ds, state, month);
    const cov = memberCoverage(ds, range);
    const gross = summaryMetric(ds, range, "commission");
    if (s.state === "open") {
      if ("error" in cov) return text(409, cov.error.status === "ok" ? "조회 실패" : cov.error.reason);
      if (gross.status !== "ok") return text(409, gross.reason);
      if (s.missingDays.length) notes.push(["주의", `데이터 누락일: ${s.missingDays.join(" ")}`]);
    }
    notes.push(["정산 월", month], ["상태", s.state === "closed" ? "확정" : "잠정"]);
    if (type === "payouts") {
      head = ["지급일", "구분", "UID", "닉네임", "지급액(USDT)", "메모"];
      rows = state.payouts
        .filter((p) => p.month === month)
        .map((p) => [p.paidAt, p.target === "partner" ? "파트너" : "회원", p.uid, nick(p.uid), Number(p.amount), p.memo]);
    } else {
      const target = type === "settlement-partner" ? "partner" : "member";
      const v = target === "partner" ? partnerPerformance(ds, range) : totalsByMember(ds, range);
      notes.push(["발생 커미션", Number(s.gross)], ["추가 페이백", Number(s.due)], ["최종 순수익", Number(s.net)]);
      for (const x of s.shares) notes.push([`배분: ${x.name} ${x.pct}%`, Number(x.amount)]);
      const lines = new Map(s.rows.filter((r) => r.target === target).map((r) => [r.uid, r]));
      head = [
        "UID",
        "닉네임",
        "발생 수수료",
        "발생 커미션",
        "계산 기준",
        "추가 페이백 요율(%)",
        "지급 예정",
        "지급 완료",
        "미지급",
        "상태",
      ];
      rows = [...new Set([...lines.keys(), ...v.keys()])].map((uid) => {
        const l = lines.get(uid);
        const t = v.get(uid);
        return [
          uid,
          nick(uid),
          t?.fee ?? 0,
          t?.commission ?? 0,
          l ? (l.basis === "commission" ? "내 커미션" : "발생 수수료") : "",
          l?.rate ?? null,
          l ? Number(l.due) : 0,
          l ? Number(l.paid) : 0,
          l ? Number(l.unpaid) : 0,
          l ? status[l.status] : "규칙 없음",
        ];
      });
    }
    name = `${type}_${month}`;
  } else return text(400, "지원하지 않는 내보내기입니다");

  const table: Cell[][] = [...notes, [], head, ...rows];
  const file = `${ds.isDemo ? "DEMO_" : ""}${name}.${format}`;
  const headers = { "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" };
  if (format === "csv") return new Response(toCsv(table), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" } });

  // UID는 15자리를 넘어 숫자로 저장하면 뒷자리가 0으로 바뀐다. 반드시 문자열로 쓴다.
  const headAt = notes.length + 1;
  const data = table.map((r, i) =>
    r.map((c) =>
      c === null
        ? null
        : typeof c === "number"
          ? { value: c, type: Number, format: "#,##0.00" }
          : { value: safeText(c), type: String, ...(i === headAt || i === 0 ? { fontWeight: "bold" as const } : {}) },
    ),
  );
  const buf = await writeXlsxFile(data, {
    columns: head.map((_, i) => ({ width: i === 0 ? 26 : 16 })),
    sheet: "ZERO AFFILIATE",
  }).toBuffer();
  return new Response(new Uint8Array(buf), {
    headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  });
}
