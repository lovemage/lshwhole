import { useEffect, useState } from "react";
import type { Comparison, DashboardData } from "@/lib/dashboardStats";

const money = (n: number) => `NT$ ${Math.round(n).toLocaleString()}`;
const shortDate = (iso: string) => iso.slice(5).replace("-", "/");

/** 取大於等於最大值的整齊刻度上限（1、2、5 × 10 的次方） */
const niceMax = (max: number) => {
  if (max <= 0) return 0;
  const unit = 10 ** Math.floor(Math.log10(max));
  return unit * ([1, 2, 5, 10].find((m) => m * unit >= max) ?? 10);
};

function Change({ current, previous, versus }: Comparison & { versus: string }) {
  if (previous <= 0) {
    return <p className="text-sm text-text-secondary-light">{versus}無資料可比較</p>;
  }
  const pct = Math.round(((current - previous) / previous) * 1000) / 10;
  const color = pct > 0 ? "text-success" : pct < 0 ? "text-danger" : "text-text-secondary-light";
  return (
    <p className={`text-sm font-medium ${color}`}>
      {pct > 0 ? "+" : ""}
      {pct}% <span className="font-normal text-text-secondary-light">較{versus}</span>
    </p>
  );
}

function SalesChart({ daily }: { daily: DashboardData["last30Days"]["daily"] }) {
  const [active, setActive] = useState<number | null>(null);
  const top = niceMax(Math.max(...daily.map((d) => d.sales)));

  if (top === 0) {
    return <p className="flex h-64 items-center justify-center text-sm text-text-secondary-light">最近 30 天沒有銷售紀錄</p>;
  }

  const point = active === null ? null : daily[active];
  return (
    <div>
      <div className="flex h-56 gap-2">
        <div aria-hidden="true" className="flex flex-col justify-between text-right text-xs tabular-nums text-text-secondary-light">
          {[top, top / 2, 0].map((v) => (
            <span key={v} className="-my-2 leading-4">{v.toLocaleString()}</span>
          ))}
        </div>
        <div aria-hidden="true" className="relative flex-1" onPointerLeave={() => setActive(null)}>
          {[0, 50, 100].map((y) => (
            <div key={y} className="absolute inset-x-0 border-t border-border-light" style={{ top: `${y}%` }} />
          ))}
          <div className="absolute inset-0 flex">
            {daily.map((d, i) => (
              <div
                key={d.date}
                onPointerEnter={() => setActive(i)}
                onPointerDown={() => setActive(i)}
                className={`flex h-full flex-1 items-end px-px ${active === i ? "bg-background-light" : ""}`}
              >
                <div
                  className="mx-auto w-full max-w-6 rounded-t bg-[#3182CE]"
                  style={{ height: `${(Math.max(d.sales, 0) / top) * 100}%`, minHeight: d.sales > 0 ? 2 : 0 }}
                />
              </div>
            ))}
          </div>
          {point && active !== null && (
            <div
              className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg border border-border-light bg-card-light px-3 py-2 text-xs shadow-md"
              style={active < daily.length / 2 ? { left: `${((active + 1) / daily.length) * 100}%` } : { right: `${(1 - active / daily.length) * 100}%` }}
            >
              <p className="text-text-secondary-light">{shortDate(point.date)}</p>
              <p className="text-sm font-bold text-text-primary-light">{money(point.sales)}</p>
            </div>
          )}
        </div>
      </div>
      <div aria-hidden="true" className="mt-3 flex justify-between pl-12 text-xs tabular-nums text-text-secondary-light">
        {[0, Math.floor((daily.length - 1) / 2), daily.length - 1].map((i) => (
          <span key={i}>{shortDate(daily[i].date)}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>最近 30 天每日銷售額</caption>
        <tbody>
          {daily.map((d) => (
            <tr key={d.date}>
              <th scope="row">{d.date}</th>
              <td>{money(d.sales)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DashboardHome() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/dashboard-stats")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((json: DashboardData) => {
        if (cancelled) return;
        setData(json);
        setFailed(false);
      })
      .catch((err) => {
        console.error("Failed to fetch dashboard stats:", err);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (failed) {
    return (
      <div role="alert" className="my-6 flex flex-wrap items-center gap-4 rounded-xl border border-border-light bg-card-light p-6 text-text-primary-light">
        <p>統計資料載入失敗。</p>
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
          className="rounded-lg border border-border-light px-4 py-2 text-sm font-medium hover:bg-background-light"
        >
          重新載入
        </button>
      </div>
    );
  }

  const cards = [
    { label: "本月銷售額", stat: data?.month.sales, format: money },
    { label: "本月新訂單", stat: data?.month.orders, format: (n: number) => n.toLocaleString() },
    { label: "本月新會員", stat: data?.month.members, format: (n: number) => n.toLocaleString() },
  ];
  const categoryTotal = data?.categories.reduce((sum, c) => sum + c.sales, 0) ?? 0;

  return (
    <div aria-busy={!data}>
      <div className="grid grid-cols-1 gap-6 py-6 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ label, stat, format }) => (
          <div key={label} className="flex flex-col gap-2 rounded-xl border border-border-light bg-card-light p-6">
            <p className="text-base font-medium text-text-secondary-light">{label}</p>
            <p className="text-3xl font-bold tracking-tight text-text-primary-light">{stat ? format(stat.current) : "-"}</p>
            {stat ? <Change {...stat} versus="上月同期" /> : <p className="text-sm text-text-secondary-light">載入中…</p>}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="flex flex-col gap-2 rounded-xl border border-border-light bg-card-light p-6 lg:col-span-3">
          <p className="text-lg font-medium text-text-primary-light">每日銷售額（最近 30 天）</p>
          <p className="text-3xl font-bold tracking-tight text-text-primary-light">{data ? money(data.last30Days.current) : "-"}</p>
          {data && <Change current={data.last30Days.current} previous={data.last30Days.previous} versus="前 30 天" />}
          <div className="mt-4 min-h-64">{data && <SalesChart daily={data.last30Days.daily} />}</div>
        </div>

        <div className="flex flex-col gap-4 rounded-xl border border-border-light bg-card-light p-6 lg:col-span-2">
          <p className="text-lg font-medium text-text-primary-light">分類銷售排行（最近 30 天）</p>
          {data && data.categories.length === 0 && <p className="text-sm text-text-secondary-light">最近 30 天沒有銷售紀錄</p>}
          <ul className="flex flex-col gap-4">
            {data?.categories.map((cat) => {
              const pct = Math.round((cat.sales / categoryTotal) * 1000) / 10;
              return (
                <li key={cat.name} className="flex flex-col gap-1">
                  <div className="flex justify-between gap-3 text-sm font-medium text-text-primary-light">
                    <span className="truncate">{cat.name}</span>
                    <span className="shrink-0 tabular-nums">
                      {money(cat.sales)} <span className="font-normal text-text-secondary-light">{pct}%</span>
                    </span>
                  </div>
                  <div aria-hidden="true" className="h-2 w-full rounded-full bg-primary/20">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }}></div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <p className="mt-4 text-sm text-text-secondary-light">
        銷售額為商品金額，不含運費，已排除取消訂單並扣除退款；以台灣時間計算。會員數不含管理員。
      </p>
    </div>
  );
}
