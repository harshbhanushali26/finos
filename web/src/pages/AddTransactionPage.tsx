import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, Plus, TrendingDown, TrendingUp } from 'lucide-react';
import { api } from '../lib/apiClient';

interface Category { id: number; name: string; type: string; }
interface PaymentMethod { id: number; name: string; }

const QUICK_INCREMENTS = [50, 100, 500, 1000];

export function AddTransactionPage() {
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [note, setNote] = useState('');
  const [cats, setCats] = useState<Category[]>([]);
  const [pms, setPms] = useState<PaymentMethod[]>([]);
  const [fb, setFb] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    api.get<Category[]>(`/categories/?type=${type}`).then((list) => { setCats(list); setCategory(''); }).catch(() => {});
  }, [type]);
  useEffect(() => { api.get<PaymentMethod[]>('/payment-methods/').then(setPms).catch(() => {}); }, []);

  const bumpAmount = (delta: number) => {
    const next = (Number(amount) || 0) + delta;
    setAmount(String(next));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFb(null);
    const val = Number(amount);
    if (!val || val <= 0) return setFb({ text: 'Enter a valid amount', ok: false });
    if (!category) return setFb({ text: 'Select a category', ok: false });
    try {
      await api.post('/transactions/', { amount: val, type, category, payment_method: paymentMethod || null, date, note: note.trim() });
      setAmount(''); setNote(''); setPaymentMethod('');
      setFb({ text: 'Transaction added!', ok: true });
    } catch (ex) { setFb({ text: ex instanceof Error ? ex.message : 'Failed', ok: false }); }
  };

  return (
    <div className="max-w-xl mx-auto surface-card p-6 sm:p-7">
      <div className="text-[17px] font-bold mb-1">New Transaction</div>
      <div className="text-[12.5px] text-[var(--t3)] mb-5">Record an entry directly to your ledger</div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-4 rounded-[8px] bg-[var(--s2)] border border-[var(--b)] space-y-3">
          <div className="flex items-center gap-2">
            <span className={`font-mono-num text-[24px] font-bold transition-colors ${type === 'income' ? 'text-emerald-400' : 'text-zinc-400'}`}>
              ₹
            </span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full bg-transparent font-mono-num text-[28px] font-bold outline-none text-[var(--t1)] placeholder:text-[var(--t3)]"
            />
          </div>
          <div className="flex items-center justify-end gap-1.5 flex-wrap">
            {QUICK_INCREMENTS.map((inc) => (
              <button
                key={inc}
                type="button"
                onClick={() => bumpAmount(inc)}
                className="px-2 py-0.5 rounded-[5px] bg-[var(--s1)] border border-[var(--b)] hover:border-[var(--bh)] text-[11px] font-mono-num text-[var(--t2)] hover:text-[var(--t1)] transition"
              >
                +₹{inc.toLocaleString('en-IN')}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1.5">Type</label>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[6px] bg-[var(--s2)] border border-[var(--b)]">
              <button type="button" onClick={() => setType('expense')} className={`py-1.5 rounded-[4px] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition ${type === 'expense' ? 'bg-[var(--ink)] text-[var(--ink-fg)]' : 'text-[var(--t2)]'}`}><TrendingDown size={13} /> Expense</button>
              <button type="button" onClick={() => setType('income')} className={`py-1.5 rounded-[4px] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition ${type === 'income' ? 'bg-[var(--ink)] text-[var(--ink-fg)]' : 'text-[var(--t2)]'}`}><TrendingUp size={13} /> Income</button>
            </div>
          </div>
          <div>
            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1.5">Date</label>
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="w-full h-10 px-3 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px] focus:outline-none focus:border-[var(--bh)]" />
          </div>
        </div>

        <div>
          <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1.5">Category</label>
          <div className="flex flex-wrap gap-1.5">
            {cats.map((c) => (
              <button key={c.id} type="button" onClick={() => setCategory(c.name)} className={`px-3 py-1.5 rounded-[6px] text-[12px] font-medium border transition ${category === c.name ? 'bg-[var(--ink)] text-[var(--ink-fg)] border-transparent font-semibold' : 'bg-[var(--s2)] border-[var(--b)] text-[var(--t2)] hover:text-[var(--t1)]'}`}>
                {c.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1.5">Payment Method</label>
            <div className="relative">
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="no-native-arrow w-full h-10 pl-3 pr-9 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px] focus:outline-none focus:border-[var(--bh)]"
              >
                <option value="">Optional…</option>
                {pms.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
              </select>
              <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400" />
            </div>
          </div>
          <div>
            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1.5">Note</label>
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was this for?" className="w-full h-10 px-3 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px] focus:outline-none focus:border-[var(--bh)]" />
          </div>
        </div>

        <button type="submit" className="w-full py-2.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[13px] font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 transition"><Plus size={15} /> Add Transaction</button>
        {fb && <div className={`text-[12px] ${fb.ok ? 'text-[var(--green)]' : 'text-[var(--red)]'}`}>{fb.text}</div>}
      </form>
    </div>
  );
}