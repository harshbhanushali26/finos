import { useEffect, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { ArrowRight, TrendingUp } from 'lucide-react';
import { api } from '../lib/apiClient';
import { fmtDate, fmtINR } from '../lib/format';

interface Summary { income: number; expense: number; balance: number; period: string; }
interface ChartPoint { label: string; income: number; expense: number; }
interface Txn { id: number; amount: number; type: string; category: string; date: string; note: string; }
interface BudgetItem { category: string; monthly_limit: number; spent: number; percent_used: number; }
interface ForecastData { forecast: number; current_month_spend_so_far: number; }
interface InsightCard { type: string; severity: string; message: string; }
interface BreakdownItem { category: string; total: number; }

const DONUT_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#06B6D4', '#8B5CF6', '#F43F5E'];

function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[8px] bg-zinc-950/95 backdrop-blur-md border border-white/15 shadow-xl px-3 py-2 text-[12px] space-y-1">
      {label && <div className="text-[10.5px] font-semibold text-zinc-400 mb-1">{label}</div>}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-zinc-300 capitalize">
            <span className="w-2 h-2 rounded-full" style={{ background: entry.color || '#FAFAFA' }} />
            {entry.name}
          </span>
          <span className="font-mono-num font-semibold text-zinc-50">
            {fmtINR(Number(entry.value ?? 0))}
          </span>
        </div>
      ))}
    </div>
  );
}

export function DashboardPage({
  period,
  onViewTransactions,
}: {
  period: 'weekly' | 'monthly' | 'yearly';
  onViewTransactions?: () => void;
}) {
  const [summary, setSummary] = useState<Summary>({ income: 0, expense: 0, balance: 0, period });
  const [todayNet, setTodayNet] = useState(0);
  const [forecast, setForecast] = useState<ForecastData | null>(null);
  const [insights, setInsights] = useState<InsightCard[]>([]);

  const [barType, setBarType] = useState<'both' | 'income' | 'expense'>('both');
  const [barData, setBarData] = useState<ChartPoint[]>([]);

  const [donutType, setDonutType] = useState<'expense' | 'income'>('expense');
  const [breakdown, setBreakdown] = useState<BreakdownItem[]>([]);
  const [hoveredSlice, setHoveredSlice] = useState<BreakdownItem | null>(null);

  const [recent, setRecent] = useState<Txn[]>([]);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    api.get<Summary>(`/analytics/summary?period=${period}`).then(setSummary).catch(() => {});
    api.get<Txn[]>(`/transactions/?limit=200&offset=0&date_from=${today}&date_to=${today}`)
      .then((rows) => setTodayNet(rows.reduce((a, t) => a + (t.type === 'income' ? t.amount : -t.amount), 0)))
      .catch(() => {});
    api.get<ForecastData>('/analytics/forecast').then(setForecast).catch(() => {});
    api.get<{ insights: InsightCard[] }>('/insights/').then((r) => setInsights(r.insights || [])).catch(() => {});
    api.get<Txn[]>('/transactions/?limit=6&offset=0').then(setRecent).catch(() => {});
    api.get<BudgetItem[]>('/budget/status').then(setBudgets).catch(() => {});
  }, [period]);

  useEffect(() => {
    api.get<ChartPoint[]>(`/analytics/chart/bar?period=${period}&type=${barType}`).then(setBarData).catch(() => {});
  }, [period, barType]);

  useEffect(() => {
    setHoveredSlice(null);
    api.get<BreakdownItem[]>(`/analytics/breakdown?period=${period}&type=${donutType}`).then(setBreakdown).catch(() => {});
  }, [period, donutType]);

  const donutTotal = breakdown.reduce((s, d) => s + d.total, 0);
  const centerVal = hoveredSlice ? hoveredSlice.total : donutTotal;
  const centerLabel = hoveredSlice ? hoveredSlice.category : 'Total';

  return (
    <div className="space-y-4">
      {/* Row 1: 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total Balance', val: summary.balance, pill: summary.balance >= 0 ? 'Surplus' : 'Deficit', pos: summary.balance >= 0 },
          { label: 'Total Income', val: summary.income, pill: 'Inflows', pos: true },
          { label: 'Total Expenses', val: summary.expense, pill: 'Outflows', pos: false },
          { label: "Today's Net", val: todayNet, pill: 'Today', pos: todayNet >= 0 },
        ].map((k) => (
          <div key={k.label} className="surface-card p-4 sm:p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--t3)]">{k.label}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                k.pos ? 'bg-[rgba(16,185,129,0.12)] text-[var(--green)]' : 'bg-[rgba(244,63,94,0.12)] text-[var(--red)]'
              }`}>
                {k.pill}
              </span>
            </div>
            <div className="text-[24px] font-bold font-mono-num tracking-tight text-[var(--t1)]">
              {fmtINR(k.val)}
            </div>
          </div>
        ))}
      </div>

            {/* Row 2: Compact Insight Strip */}
      <div className="surface-card p-4 flex flex-col lg:flex-row lg:items-center gap-4 min-w-0 overflow-hidden">
        <div className="shrink-0 lg:w-[270px] flex items-center gap-3.5">
          <div className="w-9 h-9 rounded-[8px] bg-[var(--s2)] border border-[var(--b)] flex items-center justify-center text-[var(--t2)] shrink-0">
            <TrendingUp size={16} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--t3)]">Projected Spend</span>
              <span className="font-mono-num text-[13.5px] font-bold text-[var(--t1)]">
                {forecast ? fmtINR(forecast.forecast) : '—'}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[var(--s3)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  forecast && forecast.current_month_spend_so_far > forecast.forecast ? 'bg-[var(--red)]' : 'bg-[var(--ink)]'
                }`}
                style={{
                  width: `${
                    forecast && forecast.forecast > 0
                      ? Math.min((forecast.current_month_spend_so_far / forecast.forecast) * 100, 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        </div>

        <div className="min-w-0 flex-1 grid grid-cols-1 xl:grid-cols-2 gap-2.5">
          {insights.length === 0 ? (
            <div className="text-[12px] text-[var(--t3)]">No notable spending anomalies detected this month.</div>
          ) : (
            insights.slice(0, 2).map((c, i) => (
              <div
                key={i}
                className="min-w-0 flex items-start gap-2.5 px-3 py-2 rounded-[8px] bg-[var(--s2)] border border-[var(--b)] text-[12px] text-[var(--t2)]"
              >
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${c.severity === 'warning' ? 'bg-[var(--amber)]' : 'bg-[var(--green)]'}`} />
                <span className="whitespace-normal leading-snug">{c.message}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Row 3: 8-Col Cash Flow BarChart + 4-Col Category Breakdown Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 surface-card p-4 sm:p-5 min-w-0">
          <div className="flex items-start justify-between gap-2 flex-wrap mb-4">
            <div>
              <div className="text-[14px] font-bold">Cash Flow Trend</div>
              <div className="text-[11px] text-[var(--t3)]">Daily volume ({period})</div>
            </div>
            <div className="flex gap-0.5 p-0.5 rounded-[6px] bg-[var(--s2)] border border-[var(--b)]">
              {(['both', 'income', 'expense'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setBarType(t)}
                  className={`px-2.5 py-1 rounded-[4px] text-[11px] font-semibold capitalize ${
                    barType === t ? 'bg-[var(--s1)] text-[var(--t1)] border border-[var(--b)]' : 'text-[var(--t3)]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={2}>
                <CartesianGrid stroke="var(--b)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: 'var(--t3)', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--t3)', fontSize: 10 }} axisLine={false} tickLine={false} />
                            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={breakdown}
                  dataKey="total"
                  nameKey="category"
                  innerRadius={64}
                  outerRadius={82}
                  paddingAngle={3}
                  stroke="none"
                  onMouseEnter={(_, idx) => setHoveredSlice(breakdown[idx] || null)}
                  onMouseLeave={() => setHoveredSlice(null)}
                >
                  {breakdown.map((_, i) => (
                    <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
                <Tooltip
                    wrapperStyle={{ zIndex: 50 }}
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    content={<CustomTooltip />}
                    />
                {(barType === 'both' || barType === 'income') && (
                  <Bar dataKey="income" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={14} background={{ fill: 'rgba(255,255,255,0.03)', radius: 4 }} />
                )}
                {(barType === 'both' || barType === 'expense') && (
                  <Bar dataKey="expense" fill="#F43F5E" radius={[4, 4, 0, 0]} maxBarSize={14} background={{ fill: 'rgba(255,255,255,0.03)', radius: 4 }} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 surface-card p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-3">
            <div className="text-[14px] font-bold">Category Breakdown</div>
            <div className="flex gap-0.5 p-0.5 rounded-[6px] bg-[var(--s2)] border border-[var(--b)]">
              {(['expense', 'income'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setDonutType(t)}
                  className={`px-2 py-0.5 rounded-[4px] text-[11px] font-semibold uppercase ${
                    donutType === t ? 'bg-[var(--s1)] text-[var(--t1)] border border-[var(--b)]' : 'text-[var(--t3)]'
                  }`}
                >
                  {t.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[190px] relative">
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-0 px-6 text-center">
              <span className="text-[15px] font-bold font-mono-num text-[var(--t1)] truncate max-w-full">
                {fmtINR(centerVal)}
              </span>
              <span className="text-[10.5px] text-[var(--t3)] truncate max-w-full">{centerLabel}</span>
            </div>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={breakdown}
                  dataKey="total"
                  nameKey="category"
                  innerRadius={58}
                  outerRadius={78}
                  paddingAngle={3}
                  stroke="none"
                  onMouseEnter={(_, idx) => setHoveredSlice(breakdown[idx] || null)}
                  onMouseLeave={() => setHoveredSlice(null)}
                >
                  {breakdown.map((_, i) => (
                    <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip wrapperStyle={{ zIndex: 50 }} content={<CustomTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1.5 mt-2">
            {breakdown.length === 0 ? (
              <div className="text-[12px] text-[var(--t3)] text-center py-2">No category data</div>
            ) : (
              breakdown.slice(0, 5).map((b, i) => (
                <div key={b.category} className="flex items-center justify-between text-[12px]">
                  <span className="flex items-center gap-2 text-[var(--t2)]">
                    <span className="w-2 h-2 rounded-full" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                    {b.category}
                  </span>
                  <span className="font-mono-num text-[var(--t1)]">{fmtINR(b.total)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Row 4: 7-Col Recent Transactions + 5-Col Budget Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 surface-card p-4 sm:p-5 min-w-0 overflow-x-auto">
          <div className="flex items-center justify-between mb-3">
            <div className="text-[14px] font-bold">Recent Transactions</div>
            {onViewTransactions && (
              <button
                type="button"
                onClick={onViewTransactions}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--t2)] hover:text-[var(--t1)] transition"
              >
                View all <ArrowRight size={12} />
              </button>
            )}
          </div>
          <table className="w-full text-[12.5px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--b)] text-[10px] uppercase tracking-wider text-[var(--t3)] text-left">
                <th className="py-2 pr-3">Description</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {recent.length === 0 ? (
                <tr><td colSpan={4} className="py-8 text-center text-[var(--t3)]">No transactions yet</td></tr>
              ) : (
                recent.map((t, i) => (
                  <tr key={t.id} className="border-b border-[var(--b)] last:border-none hover:bg-[var(--s2)] transition">
                    <td className="py-2 pr-3 text-[var(--t1)]">{t.note || '—'}</td>
                    <td className="py-2 pr-3">
                      <span className="inline-flex items-center gap-1.5 text-[var(--t2)]">
                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                        {t.category}
                      </span>
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap text-[var(--t3)] font-mono-num text-[11.5px]">{fmtDate(t.date)}</td>
                    <td className={`py-2 text-right font-mono-num font-semibold whitespace-nowrap ${t.type === 'income' ? 'text-[var(--green)]' : 'text-[var(--t1)]'}`}>
                      {t.type === 'income' ? '+' : '-'}{fmtINR(t.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 surface-card p-4 sm:p-5 min-w-0">
          <div className="text-[14px] font-bold mb-3">Budget Overview</div>
          <div className="space-y-3.5">
            {budgets.length === 0 ? (
              <div className="text-[12px] text-[var(--t3)]">No budgets set yet.</div>
            ) : (
              budgets.slice(0, 4).map((b) => (
                <div key={b.category}>
                  <div className="flex justify-between text-[12px] mb-1.5">
                    <span className="font-medium text-[var(--t2)]">{b.category}</span>
                    <span className="font-mono-num text-[var(--t1)]">
                      {fmtINR(b.spent)} <span className="text-[var(--t3)]">/ {fmtINR(b.monthly_limit)}</span>
                    </span>
                  </div>
                  <div className="relative h-1.5 rounded-full bg-[var(--s3)] overflow-hidden">
                    <div className="absolute left-[80%] top-0 bottom-0 w-px bg-[var(--bh)] z-10" title="80% threshold" />
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        b.percent_used >= 100 ? 'bg-[var(--red)]' : b.percent_used >= 80 ? 'bg-[var(--amber)]' : 'bg-[var(--green)]'
                      }`}
                      style={{ width: `${Math.min(b.percent_used, 100)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}