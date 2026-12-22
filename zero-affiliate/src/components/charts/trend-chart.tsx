"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SeriesPoint } from "@/lib/data/analytics";
import { compact, count, money, shortDate, volume } from "@/lib/format";

const COLOR = { vol: "#338ced", commission: "#d28e05", joined: "#9887ef" } as const;
type Field = keyof typeof COLOR;
const UNIT: Record<Field, string> = { vol: "USDT", commission: "USDT", joined: "명" };
const show = (f: Field, v: number) => (f === "vol" ? volume(v) : f === "commission" ? money(v) : count(v));

function Tip({ active, payload, field }: { active?: boolean; payload?: readonly { payload?: SeriesPoint }[]; field: Field }) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  const v = p[field];
  return (
    <div className="rounded-md border border-input bg-raised px-3 py-2 text-xs">
      <p className="text-muted">
        {p.date}
        {p.partial && " (진행 중)"}
      </p>
      <p className="mt-0.5 text-sm font-semibold">{v === null ? "조회 실패" : `${show(field, v)} ${UNIT[field]}`}</p>
    </div>
  );
}

export function TrendChart({ data, field, label }: { data: SeriesPoint[]; field: Field; label: string }) {
  const color = COLOR[field];
  const missing = data.filter((d) => d[field] === null);
  if (missing.length === data.length)
    return <p className="grid h-40 place-items-center text-sm text-muted">이 기간의 {label} 데이터를 표시할 수 없습니다.</p>;

  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="#24272c" />
      <XAxis
        dataKey="date"
        tickFormatter={shortDate}
        tick={{ fill: "#838b97", fontSize: 11 }}
        axisLine={{ stroke: "#343840" }}
        tickLine={false}
        minTickGap={28}
      />
      <YAxis
        width={46}
        tickFormatter={compact}
        tick={{ fill: "#838b97", fontSize: 11 }}
        axisLine={false}
        tickLine={false}
        allowDecimals={field !== "joined"}
      />
      <Tooltip
        content={(p) => <Tip active={p.active} payload={p.payload as readonly { payload?: SeriesPoint }[]} field={field} />}
        cursor={field === "vol" ? { stroke: "#838b97", strokeWidth: 1 } : { fill: "#ffffff0f" }}
      />
    </>
  );
  const margin = { top: 8, right: 6, bottom: 0, left: 0 };

  return (
    <div>
      <div className="h-52" role="img" aria-label={`${label} 일별 추이. 자세한 값은 아래 표에 있습니다.`}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 208 }}>
          {field === "vol" ? (
            <AreaChart data={data} margin={margin}>
              {axes}
              <Area
                dataKey={field}
                type="linear"
                stroke={color}
                strokeWidth={2}
                fill={color}
                fillOpacity={0.1}
                connectNulls={false}
                dot={data.length === 1 ? { r: 4, fill: color } : false}
                activeDot={{ r: 4, stroke: "#0d0e10", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </AreaChart>
          ) : (
            <BarChart data={data} margin={margin} barCategoryGap={2}>
              {axes}
              <Bar dataKey={field} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {data.map((d) => (
                  <Cell key={d.date} fill={color} fillOpacity={d.partial ? 0.5 : 1} />
                ))}
              </Bar>
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {missing.length > 0 && (
        <p className="mt-1 text-xs text-warn">
          받지 못한 날 {missing.length}일은 비워 두었습니다:{" "}
          {missing
            .slice(0, 3)
            .map((d) => d.date)
            .join(", ")}
        </p>
      )}
      <details className="mt-2 text-xs text-muted">
        <summary className="inline-block py-1">표로 보기</summary>
        <div className="mt-1 max-h-56 overflow-y-auto rounded-md border">
          <table className="w-full">
            <thead className="sticky top-0 bg-raised">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium">날짜</th>
                <th className="px-3 py-1.5 text-right font-medium">
                  {label} ({UNIT[field]})
                </th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.date} className="border-t">
                  <td className="px-3 py-1.5">{d.date}</td>
                  <td className="px-3 py-1.5 text-right text-foreground">{d[field] === null ? "조회 실패" : show(field, d[field])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
