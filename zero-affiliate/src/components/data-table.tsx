"use client";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { count, krw, money, percent, signedPercent, volume } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge, type Tone } from "./ui/badge";
import { Button } from "./ui/button";
import { Input, Select } from "./ui/input";

export type Fmt = "count" | "volume" | "money" | "percent" | "delta" | "text";
export type CellValue = string | number | null;
export interface Column {
  key: string;
  label: string;
  fmt: Fmt;
  /** 모바일 카드에서도 보일지 */
  mobile?: boolean;
  /** 원화 환산을 함께 보일지 */
  krw?: boolean;
  /** 값이 null일 때 문구 */
  empty?: string;
}
export interface Row {
  id: string;
  href?: string;
  title: string;
  sub?: string;
  badges?: { text: string; tone?: Tone }[];
  search?: string;
  facets?: Record<string, string>;
  cells: Record<string, CellValue>;
}
export interface Facet {
  key: string;
  label: string;
  options: { value: string; label: string }[];
}

function format(fmt: Fmt, v: CellValue, empty = "–"): string {
  if (v === null) return empty;
  if (typeof v === "string") return v;
  switch (fmt) {
    case "count":
      return count(v);
    case "volume":
      return volume(v);
    case "money":
      return money(v);
    case "percent":
      return percent(v, 2);
    case "delta":
      return signedPercent(v);
    default:
      return String(v);
  }
}

function Value({ c, v, rate }: { c: Column; v: CellValue; rate?: number | null }) {
  const tone = v === null ? "text-dim" : c.fmt === "delta" && typeof v === "number" ? (v > 0 ? "text-up" : v < 0 ? "text-down" : "") : "";
  return (
    <>
      <span className={tone}>{format(c.fmt, v, c.empty)}</span>
      {c.krw && typeof v === "number" && rate ? <span className="block text-[11px] text-dim">{krw(v * rate)}</span> : null}
    </>
  );
}

export function DataTable({
  columns,
  rows,
  facets = [],
  initialSort,
  titleLabel,
  searchPlaceholder,
  rate,
  pageSize = 30,
  emptyText = "표시할 항목이 없습니다.",
  renderAction,
}: {
  columns: Column[];
  rows: Row[];
  facets?: Facet[];
  initialSort: string;
  titleLabel: string;
  searchPlaceholder?: string;
  rate?: number | null;
  pageSize?: number;
  emptyText?: string;
  renderAction?: (row: Row) => ReactNode;
}) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Record<string, string>>({});
  const [sort, setSort] = useState({ key: initialSort, desc: true });
  const [page, setPage] = useState(0);

  const view = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = rows.filter(
      (r) =>
        (!needle || `${r.title} ${r.sub ?? ""} ${r.id} ${r.search ?? ""}`.toLowerCase().includes(needle)) &&
        Object.entries(sel).every(([k, v]) => !v || r.facets?.[k] === v),
    );
    // 값이 없는 행은 정렬 방향과 무관하게 맨 뒤로 보낸다.
    return list.sort((a, b) => {
      const x = a.cells[sort.key] ?? null;
      const y = b.cells[sort.key] ?? null;
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      const d = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "ko");
      return (sort.desc ? -d : d) || a.id.localeCompare(b.id);
    });
  }, [rows, q, sel, sort]);

  const pages = Math.max(1, Math.ceil(view.length / pageSize));
  const cur = Math.min(page, pages - 1);
  const shown = view.slice(cur * pageSize, (cur + 1) * pageSize);
  const toggle = (key: string) => {
    setPage(0);
    setSort((s) => ({ key, desc: s.key === key ? !s.desc : true }));
  };
  const heading = (r: Row, i: number) => (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="w-6 shrink-0 pt-px text-right text-xs text-dim">{cur * pageSize + i + 1}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {r.href ? (
            <Link href={r.href} className="-my-1.5 inline-block py-1.5 font-medium underline-offset-4 hover:underline">
              {r.title}
            </Link>
          ) : (
            <span className="font-medium">{r.title}</span>
          )}
          {r.badges?.map((b) => (
            <Badge key={b.text} tone={b.tone}>
              {b.text}
            </Badge>
          ))}
        </div>
        {r.sub && <p className="mt-0.5 wrap-anywhere text-xs text-dim">{r.sub}</p>}
      </div>
    </div>
  );
  const tools = searchPlaceholder || facets.length > 0;

  return (
    <div>
      <div className={cn("grid grid-cols-2 gap-2 p-4 md:flex md:flex-wrap", !tools && "md:hidden")}>
        {searchPlaceholder && (
          <div className="relative col-span-2 min-w-48 flex-1 md:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-dim" aria-hidden />
            <Input
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="pl-9"
            />
          </div>
        )}
        {facets.map((f) => (
          <Select
            key={f.key}
            aria-label={f.label}
            className="md:w-auto"
            value={sel[f.key] ?? ""}
            onChange={(e) => {
              setSel((s) => ({ ...s, [f.key]: e.target.value }));
              setPage(0);
            }}
          >
            <option value="">{f.label}: 전체</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        ))}
        <div className="flex gap-2 md:hidden">
          <Select
            aria-label="정렬 기준"
            className="min-w-0 flex-1"
            value={sort.key}
            onChange={(e) => setSort({ key: e.target.value, desc: true })}
          >
            {columns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}순
              </option>
            ))}
          </Select>
          <Button
            variant="outline"
            size="icon"
            aria-label={sort.desc ? "오름차순으로 바꾸기" : "내림차순으로 바꾸기"}
            onClick={() => toggle(sort.key)}
          >
            {sort.desc ? <ArrowDown /> : <ArrowUp />}
          </Button>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="border-t px-4 py-10 text-center text-sm text-muted">{emptyText}</p>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full whitespace-nowrap text-[13px]">
              <thead>
                <tr className="border-y text-xs text-dim">
                  <th scope="col" className="px-4 py-2.5 pl-12 text-left font-medium">
                    {titleLabel}
                  </th>
                  {columns.map((c) => (
                    <th
                      key={c.key}
                      scope="col"
                      aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : undefined}
                      className={cn("px-3 py-1 font-medium", c.fmt === "text" ? "text-left" : "text-right")}
                    >
                      <button
                        type="button"
                        onClick={() => toggle(c.key)}
                        className={cn("inline-flex h-8 items-center gap-1 hover:text-foreground", sort.key === c.key && "text-foreground")}
                      >
                        {c.label}
                        {sort.key === c.key && (sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
                      </button>
                    </th>
                  ))}
                  {renderAction && <th className="px-4" aria-label="작업" />}
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-raised/50">
                    <td className="px-4 py-2.5">{heading(r, i)}</td>
                    {columns.map((c) => (
                      <td key={c.key} className={cn("px-3 py-2.5 last:pr-4", c.fmt !== "text" && "text-right")}>
                        <Value c={c} v={r.cells[c.key] ?? null} rate={rate} />
                      </td>
                    ))}
                    {renderAction && <td className="px-4 py-2 text-right">{renderAction(r)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="border-t md:hidden">
            {shown.map((r, i) => (
              <li key={r.id} className="border-b px-4 py-3.5 last:border-0">
                {heading(r, i)}
                <dl className="ml-8 mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2">
                  {columns
                    .filter((c) => c.mobile || c.key === sort.key)
                    .map((c) => (
                      <div key={c.key} className="min-w-0">
                        <dt className="text-[11px] text-dim">{c.label}</dt>
                        <dd className="wrap-anywhere text-[13px]">
                          <Value c={c} v={r.cells[c.key] ?? null} rate={rate} />
                        </dd>
                      </div>
                    ))}
                </dl>
                {renderAction && <div className="ml-8 mt-3">{renderAction(r)}</div>}
              </li>
            ))}
          </ul>
        </>
      )}

      {(pages > 1 || tools) && (
        <div className="flex items-center justify-between gap-3 border-t px-4 py-2.5 text-xs text-dim">
          <span>
            {count(view.length)}건{view.length !== rows.length && ` (전체 ${count(rows.length)}건)`}
          </span>
          {pages > 1 && (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" aria-label="이전 페이지" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
                <ChevronLeft />
              </Button>
              <span>
                {cur + 1} / {pages}
              </span>
              <Button variant="ghost" size="icon" aria-label="다음 페이지" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
