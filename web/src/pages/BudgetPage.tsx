import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, Pencil, Plus } from 'lucide-react';
import { api } from '../lib/apiClient';
import { fmtINR } from '../lib/format';
import { useAuth } from '../context/AuthContext';

interface BudgetItem {
  category: string;
  monthly_limit: number;
  spent: number;
  remaining: number;
  percent_used: number;
}
interface Category { id: number; name: string; type: string; }

export function BudgetPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [expenseCats, setExpenseCats] = useState<Category[]>([]);
  const [income, setIncome] = useState(() => String(user?.monthly_income || ''));
  const [savedIncome, setSavedIncome] = useState(() => Number(user?.monthly_income || 0));
  const [cat, setCat] = useState('');
  const [limit, setLimit] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => {
    api.get<BudgetItem[]>('/budget/status').then(setItems).catch(() => {});
    api.get<Category[]>('/categories/?type=expense').then((cats) => {
      setExpenseCats(cats);
      if (!cat && cats.length) setCat(cats[0].name);
    }).catch(() => {});
  };

  useEffect(() => { load(); }, []);

  const saveIncome = async (e: FormEvent) => {
    e.preventDefault();
    setMsg('');
    const val = Number(income);
    try {
      await api.put('/auth/me', { monthly_income: val });
      setSavedIncome(val);
      setMsg('Monthly income saved');
    } catch (ex) {
      setMsg(ex instanceof Error ? ex.message : 'Failed to save income');
    }
  };

  const saveBudget = async (e: FormEvent) => {
    e.preventDefault();
    setMsg('');
    if (!cat) return setMsg('Select an expense category');
    try {
      await api.post('/budget/', { category: cat, monthly_limit: Number(limit) });
      setLimit('');
      setMsg(`Budget saved for ${cat}`);
      load();
    } catch (ex) {
      setMsg(ex instanceof Error ? ex.message : 'Failed to save budget');
    }
  };

  const totalLimit = items.reduce((s, b) => s + b.monthly_limit, 0);
  const totalSpent = items.reduce((s, b) => s + b.spent, 0);
  const totalPct = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;
  const allocPct = savedIncome > 0 ? Math.round((totalLimit / savedIncome) * 100) : null;
  const unallocated = savedIncome > 0 ? savedIncome - totalLimit : null;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="surface-card p-5">
        <div className="flex items-start justify-between gap-4 flex-wrap mb-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Total Monthly Budget</div>
            <div className="text-[28px] font-bold font-mono-num text-[var(--t1)]">{fmtINR(totalLimit)}</div>
          </div>
          {savedIncome > 0 && (
            <div className="flex items-center gap-3 text-[12px] text-[var(--t2)] bg-[var(--s2)] border border-[var(--b)] rounded-[8px] px-3.5 py-2">
              <div>
                <span className="text-[var(--t3)]">Allocated:</span>{' '}
                <span className="font-mono-num font-semibold text-[var(--t1)]">{fmtINR(totalLimit)}</span>{' '}
                <span className="font-mono-num text-[var(--t3)]">({allocPct}% of {fmtINR(savedIncome)})</span>
              </div>
              <span className="w-px h-3.5 bg-[var(--b)]" />
              <div>
                <span className="text-[var(--t3)]">Unallocated:</span>{' '}
                <span className={`font-mono-num font-semibold ${(unallocated ?? 0) < 0 ? 'text-[var(--red)]' : 'text-[var(--green)]'}`}>
                  {fmtINR(unallocated ?? 0)}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="relative h-1.5 rounded-full bg-[var(--s3)] overflow-hidden mb-2">
          <div className="absolute left-[80%] top-0 bottom-0 w-px bg-[var(--bh)] z-10" title="80% threshold" />
          <div
            className={`h-full rounded-full transition-all duration-500 ${totalPct >= 100 ? 'bg-[var(--red)]' : totalPct >= 80 ? 'bg-[var(--amber)]' : 'bg-[var(--green)]'}`}
            style={{ width: `${Math.min(totalPct, 100)}%` }}
          />
        </div>
        <div className="flex justify-between text-[12px] text-[var(--t2)]">
          <span>Spent: <strong className="font-mono-num text-[var(--t1)]">{fmtINR(totalSpent)}</strong></span>
          <span className="font-mono-num font-semibold text-[var(--t1)]">{totalPct}% Used</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={saveIncome} className="surface-card p-4 flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Monthly Income (₹)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={income}
              onChange={(e) => setIncome(e.target.value)}
              className="w-full h-10 px-3 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] font-mono-num text-[13px] focus:outline-none focus:border-[var(--bh)]"
            />
          </div>
          <button type="submit" className="h-10 px-4 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold hover:opacity-90 transition">
            Save
          </button>
        </form>

        <form onSubmit={saveBudget} className="surface-card p-4 flex items-end gap-2 flex-wrap">
          <div className="flex-1 min-w-[130px]">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Category</label>
            <div className="relative flex items-center">
              <select
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                className="no-native-arrow w-full h-10 pl-3 pr-8 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px] focus:outline-none focus:border-[var(--bh)]"
              >
                <option value="">Select…</option>
                {expenseCats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400" />
            </div>
          </div>
          <div className="w-32">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Limit (₹)</label>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              placeholder="5000"
              className="w-full h-10 px-3 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] font-mono-num text-[13px] focus:outline-none focus:border-[var(--bh)]"
            />
          </div>
          <button type="submit" className="h-10 inline-flex items-center gap-1 px-4 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold hover:opacity-90 transition">
            <Plus size={14} /> Set
          </button>
        </form>
      </div>

      {msg && <div className="text-[12px] text-[var(--t2)]">{msg}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map((b) => (
          <div key={b.category} className="surface-card p-4 group">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[13.5px] font-bold">{b.category}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={`Edit ${b.category} budget`}
                  onClick={() => { setCat(b.category); setLimit(String(b.monthly_limit)); }}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded text-[var(--t3)] hover:text-[var(--t1)] transition"
                >
                  <Pencil size={12} />
                </button>
                <span className={`text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded ${
                  b.percent_used >= 100
                    ? 'bg-[rgba(244,63,94,0.14)] text-[var(--red)]'
                    : b.percent_used >= 80
                    ? 'bg-[rgba(245,158,11,0.14)] text-[var(--amber)]'
                    : 'bg-[rgba(16,185,129,0.14)] text-[var(--green)]'
                }`}>
                  {b.percent_used}%
                </span>
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-2 mb-2.5">
              <div className="text-[17px] font-bold font-mono-num text-[var(--t1)]">
                {fmtINR(b.spent)} <span className="text-[11.5px] font-normal text-[var(--t3)]">/ {fmtINR(b.monthly_limit)}</span>
              </div>
              <span className={`text-[11px] font-mono-num ${b.remaining < 0 ? 'text-[var(--red)]' : 'text-[var(--t3)]'}`}>
                {b.remaining >= 0 ? `${fmtINR(b.remaining)} left` : `${fmtINR(Math.abs(b.remaining))} over`}
              </span>
            </div>

            <div className="relative h-1.5 rounded-full bg-[var(--s3)] overflow-hidden">
              <div className="absolute left-[80%] top-0 bottom-0 w-px bg-[var(--bh)] z-10" title="80% threshold" />
              <div
                className={`h-full rounded-full transition-all duration-500 ${b.percent_used >= 100 ? 'bg-[var(--red)]' : b.percent_used >= 80 ? 'bg-[var(--amber)]' : 'bg-[var(--green)]'}`}
                style={{ width: `${Math.min(b.percent_used, 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}