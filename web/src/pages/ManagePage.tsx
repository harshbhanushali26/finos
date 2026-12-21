import { useEffect, useState } from 'react';
import { Banknote, ChevronDown, CreditCard, Landmark, Smartphone, Trash2, Wallet } from 'lucide-react';
import { api } from '../lib/apiClient';

interface Category { id: number; name: string; type: string; is_default: boolean; }
interface PaymentMethod { id: number; name: string; is_default: boolean; }

function pmIcon(name: string) {
  const n = name.toLowerCase();
  if (n.includes('upi')) return Smartphone;
  if (n.includes('cash')) return Banknote;
  if (n.includes('card')) return CreditCard;
  if (n.includes('bank') || n.includes('transfer')) return Landmark;
  return Wallet;
}

export function ManagePage() {
  const [cats, setCats] = useState<Category[]>([]);
  const [pms, setPms] = useState<PaymentMethod[]>([]);
  const [catFilter, setCatFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<'expense' | 'income'>('expense');
  const [pmName, setPmName] = useState('');
  const [catErr, setCatErr] = useState('');
  const [pmErr, setPmErr] = useState('');

  const load = () => {
    api.get<Category[]>('/categories/').then(setCats).catch(() => {});
    api.get<PaymentMethod[]>('/payment-methods/').then(setPms).catch(() => {});
  };

  useEffect(() => { load(); }, []);

  const addCat = async () => {
    setCatErr('');
    if (!catName.trim()) return setCatErr('Enter a category name');
    try {
      await api.post('/categories/', { name: catName.trim(), type: catType });
      setCatName('');
      load();
    } catch (ex) {
      setCatErr(ex instanceof Error ? ex.message : 'Failed to add category');
    }
  };

  const delCat = async (id: number) => {
    setCatErr('');
    try {
      await api.del(`/categories/${id}`);
      load();
    } catch (ex) {
      setCatErr(ex instanceof Error ? ex.message : 'Cannot delete — in use');
    }
  };

  const addPm = async () => {
    setPmErr('');
    if (!pmName.trim()) return setPmErr('Enter a payment method name');
    try {
      await api.post('/payment-methods/', { name: pmName.trim() });
      setPmName('');
      load();
    } catch (ex) {
      setPmErr(ex instanceof Error ? ex.message : 'Failed to add payment method');
    }
  };

  const delPm = async (id: number) => {
    setPmErr('');
    try {
      await api.del(`/payment-methods/${id}`);
      load();
    } catch (ex) {
      setPmErr(ex instanceof Error ? ex.message : 'Cannot delete — in use');
    }
  };

  const expCount = cats.filter((c) => c.type === 'expense').length;
  const incCount = cats.filter((c) => c.type === 'income').length;
  const visibleCats = catFilter === 'all' ? cats : cats.filter((c) => c.type === catFilter);

  return (
    <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
      <div className="surface-card p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-[14px] font-bold">Categories</div>
          <div className="flex gap-0.5 p-0.5 rounded-[6px] bg-[var(--s2)] border border-[var(--b)]">
            {([
              { id: 'all', label: `All (${cats.length})` },
              { id: 'expense', label: `Expense (${expCount})` },
              { id: 'income', label: `Income (${incCount})` },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCatFilter(t.id)}
                className={`px-2 py-0.5 rounded-[4px] text-[11px] font-semibold transition ${
                  catFilter === t.id ? 'bg-[var(--s1)] text-[var(--t1)] border border-[var(--b)]' : 'text-[var(--t3)] hover:text-[var(--t2)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">New Category</label>
            <input
              type="text"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g. Freelance"
              className="w-full h-9 px-2.5 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12.5px] focus:outline-none focus:border-[var(--bh)]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Type</label>
            <div className="relative flex items-center">
              <select
                value={catType}
                onChange={(e) => setCatType(e.target.value as 'expense' | 'income')}
                className="no-native-arrow h-9 pl-2.5 pr-8 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12.5px] focus:outline-none focus:border-[var(--bh)]"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
              <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400" />
            </div>
          </div>
          <button type="button" onClick={addCat} className="h-9 px-3.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold hover:opacity-90 transition">
            Add
          </button>
        </div>

        {catErr && <div className="text-[12px] text-[var(--red)]">{catErr}</div>}

        <div className="divide-y divide-[var(--b)]">
          {visibleCats.map((c) => (
            <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[13px] font-semibold text-[var(--t1)] truncate">{c.name}</span>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--t2)] capitalize">
                  <span className={`w-1.5 h-1.5 rounded-full ${c.type === 'income' ? 'bg-[var(--green)]' : 'bg-[var(--red)]'}`} />
                  {c.type}
                </span>
                {c.is_default && (
                  <span className="px-1.5 py-0.5 rounded bg-[var(--s2)] border border-[var(--b)] text-[10px] text-[var(--t3)]">
                    Default
                  </span>
                )}
              </div>
              <button
                type="button"
                aria-label={`Delete ${c.name}`}
                onClick={() => delCat(c.id)}
                className="p-1.5 rounded-[6px] text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="surface-card p-5 space-y-3.5">
        <div className="text-[14px] font-bold">Payment Methods</div>
        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">New Payment Method</label>
            <input
              type="text"
              value={pmName}
              onChange={(e) => setPmName(e.target.value)}
              placeholder="e.g. PayPal"
              className="w-full h-9 px-2.5 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12.5px] focus:outline-none focus:border-[var(--bh)]"
            />
          </div>
          <button type="button" onClick={addPm} className="h-9 px-3.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold hover:opacity-90 transition">
            Add
          </button>
        </div>

        {pmErr && <div className="text-[12px] text-[var(--red)]">{pmErr}</div>}

        <div className="divide-y divide-[var(--b)]">
          {pms.map((p) => {
            const Icon = pmIcon(p.name);
            return (
              <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] flex items-center justify-center text-[var(--t2)] shrink-0">
                    <Icon size={13} />
                  </div>
                  <span className="text-[13px] font-semibold text-[var(--t1)] truncate">{p.name}</span>
                  {p.is_default && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--s2)] border border-[var(--b)] text-[10px] text-[var(--t3)]">
                      Default
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${p.name}`}
                  onClick={() => delPm(p.id)}
                  className="p-1.5 rounded-[6px] text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}