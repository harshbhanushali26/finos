import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Pencil, X,
} from 'lucide-react';
import { api } from '../lib/apiClient';
import { fmtDate, fmtINR } from '../lib/format';

interface Txn {
  id: number;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  payment_method?: string | null;
  date: string;
  note: string;
}
interface Category { id: number; name: string; type: string; }
interface PaymentMethod { id: number; name: string; }

const PAGE_SIZE = 20;

export function TransactionsPage() {
  const [allTxns, setAllTxns] = useState<Txn[]>([]);
  const [page, setPage] = useState(1);

  const [filterType, setFilterType] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterPm, setFilterPm] = useState('');
  const [exactMode, setExactMode] = useState(false);
  const [exactDate, setExactDate] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');

  const [allCats, setAllCats] = useState<Category[]>([]);
  const [pms, setPms] = useState<PaymentMethod[]>([]);
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [editing, setEditing] = useState<Txn | null>(null);
  const [editCats, setEditCats] = useState<Category[]>([]);

  useEffect(() => {
    api.get<PaymentMethod[]>('/payment-methods/').then(setPms).catch(() => {});
    api.get<Category[]>('/categories/').then(setAllCats).catch(() => {});
  }, []);

  useEffect(() => {
    if (!catMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCatMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [catMenuOpen]);

  const load = () => {
    const params = new URLSearchParams({ limit: '500', offset: '0' });
    if (filterType) params.set('type', filterType);
    if (filterPm) params.set('payment_method', filterPm);
    if (exactMode && exactDate) {
      params.set('date', exactDate);
    } else {
      if (filterFrom) params.set('date_from', filterFrom);
      if (filterTo) params.set('date_to', filterTo);
    }
    api.get<Txn[]>(`/transactions/?${params.toString()}`).then(setAllTxns).catch(() => {});
  };

  useEffect(() => { load(); }, [filterType, filterPm, exactMode, exactDate, filterFrom, filterTo]);
  useEffect(() => {
    if (editing) api.get<Category[]>(`/categories/?type=${editing.type}`).then(setEditCats).catch(() => {});
  }, [editing?.type]);

  const availableFilterCats = useMemo(() => {
    const list = filterType ? allCats.filter((c) => c.type === filterType) : allCats;
    return Array.from(new Set(list.map((c) => c.name)));
  }, [allCats, filterType]);

  const handleTypeChange = (nextType: string) => {
    setFilterType(nextType);
    if (nextType && filterCat) {
      const valid = allCats.some((c) => c.type === nextType && c.name.toLowerCase() === filterCat.toLowerCase());
      if (!valid) setFilterCat('');
    }
    setPage(1);
  };

  const filtered = useMemo(() => {
    const q = filterCat.trim().toLowerCase();
    if (!q) return allTxns;
    return allTxns.filter((t) => t.category.toLowerCase().includes(q));
  }, [allTxns, filterCat]);

  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(startIdx, startIdx + PAGE_SIZE);
  const filteredNet = filtered.reduce((sum, t) => sum + (t.type === 'income' ? t.amount : -t.amount), 0);

  const activeFilterCount = [
    filterType,
    filterCat.trim(),
    filterPm,
    exactMode ? exactDate : filterFrom || filterTo,
  ].filter(Boolean).length;

  const applyPreset = (preset: 'month' | '30d') => {
    setExactMode(false);
    setExactDate('');
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    if (preset === 'month') {
      setFilterFrom(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`);
      setFilterTo(to);
    } else {
      setFilterFrom(new Date(now.getTime() - 29 * 86400000).toISOString().slice(0, 10));
      setFilterTo(to);
    }
    setPage(1);
  };

  const clearFilters = () => {
    setFilterType('');
    setFilterCat('');
    setFilterPm('');
    setExactMode(false);
    setExactDate('');
    setFilterFrom('');
    setFilterTo('');
    setPage(1);
  };

  const saveEdit = async () => {
    if (!editing) return;
    await api.put(`/transactions/${editing.id}`, {
      amount: Number(editing.amount),
      type: editing.type,
      date: editing.date,
      category: editing.category,
      payment_method: editing.payment_method || null,
      note: editing.note,
    });
    setEditing(null);
    load();
  };

  const deleteEditing = async () => {
    if (!editing) return;
    await api.del(`/transactions/${editing.id}`);
    setEditing(null);
    load();
  };

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const start = Math.max(1, safePage - 2);
    const end = Math.min(totalPages, start + 4);
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }, [safePage, totalPages]);

  return (
    <div className="space-y-3">
      {/* Compact Filter Bar */}
      <div className="surface-card p-3 space-y-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex items-center">
            <select
              value={filterType}
              onChange={(e) => handleTypeChange(e.target.value)}
              className="no-native-arrow h-9 pl-3 pr-8 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12px] text-[var(--t2)] focus:outline-none focus:border-[var(--bh)]"
            >
              <option value="">All Types</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
            <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--t3)]" />
          </div>

          <div className="relative flex items-center">
            <button
              type="button"
              onClick={() => setCatMenuOpen((o) => !o)}
              className="h-9 pl-3 pr-8 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12px] text-left min-w-[148px] flex items-center justify-between focus:outline-none focus:border-[var(--bh)]"
            >
              <span className={filterCat ? 'text-[var(--t1)]' : 'text-[var(--t2)]'}>
                {filterCat || 'All Categories'}
              </span>
              <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--t3)]" />
            </button>

            {catMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setCatMenuOpen(false)} />
                <div className="absolute left-0 top-full mt-1 z-40 w-48 max-h-64 overflow-y-auto rounded-[8px] bg-[var(--s1)] border border-[var(--bh)] shadow-xl p-1">
                  <button
                    type="button"
                    onClick={() => { setFilterCat(''); setCatMenuOpen(false); setPage(1); }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-[5px] text-[12px] transition ${
                      !filterCat ? 'bg-[var(--ink)] text-[var(--ink-fg)] font-semibold' : 'text-[var(--t2)] hover:bg-[var(--s2)] hover:text-[var(--t1)]'
                    }`}
                  >
                    All Categories
                  </button>
                  {availableFilterCats.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => { setFilterCat(name); setCatMenuOpen(false); setPage(1); }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-[5px] text-[12px] transition ${
                        filterCat === name ? 'bg-[var(--ink)] text-[var(--ink-fg)] font-semibold' : 'text-[var(--t2)] hover:bg-[var(--s2)] hover:text-[var(--t1)]'
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="relative flex items-center">
            <select
              value={filterPm}
              onChange={(e) => { setFilterPm(e.target.value); setPage(1); }}
              className="no-native-arrow h-9 pl-3 pr-8 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12px] text-[var(--t2)] focus:outline-none focus:border-[var(--bh)]"
            >
              <option value="">All Payments</option>
              {pms.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
            </select>
            <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--t3)]" />
          </div>

          {exactMode ? (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--t3)]">
              <span>Date</span>
              <input type="date" value={exactDate} onChange={(e) => { setExactDate(e.target.value); setPage(1); }} className="h-9 px-2.5 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12px] text-[var(--t1)]" />
            </label>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--t3)]">
                <span>From</span>
                <input type="date" value={filterFrom} onChange={(e) => { setFilterFrom(e.target.value); setPage(1); }} className="h-9 px-2.5 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12px] text-[var(--t1)]" />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--t3)]">
                <span>To</span>
                <input type="date" value={filterTo} onChange={(e) => { setFilterTo(e.target.value); setPage(1); }} className="h-9 px-2.5 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12px] text-[var(--t1)]" />
              </label>
            </div>
          )}

          <div className="ml-auto flex items-center gap-1.5">
            {activeFilterCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--s2)] border border-[var(--b)] text-[10.5px] font-mono-num text-[var(--t2)]">
                {activeFilterCount} active
              </span>
            )}
            <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] text-[12px] text-[var(--t3)] hover:text-[var(--t1)] transition">
              <X size={13} /> Clear
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          <button type="button" onClick={() => { setExactMode(!exactMode); setPage(1); }} className={`px-2.5 py-1 rounded-[5px] text-[11px] font-medium border transition ${exactMode ? 'bg-[var(--ink)] text-[var(--ink-fg)] border-transparent' : 'bg-[var(--s2)] border-[var(--b)] text-[var(--t2)] hover:text-[var(--t1)]'}`}>
            Exact Day
          </button>
          <button type="button" onClick={() => applyPreset('month')} className="px-2.5 py-1 rounded-[5px] text-[11px] font-medium bg-[var(--s2)] border border-[var(--b)] text-[var(--t2)] hover:text-[var(--t1)] transition">
            This Month
          </button>
          <button type="button" onClick={() => applyPreset('30d')} className="px-2.5 py-1 rounded-[5px] text-[11px] font-medium bg-[var(--s2)] border border-[var(--b)] text-[var(--t2)] hover:text-[var(--t1)] transition">
            Last 30 Days
          </button>
          {!exactMode && !filterFrom && filterTo && (
            <span className="text-[11px] text-[var(--t3)] ml-2">Showing entries up to {fmtDate(filterTo)}</span>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="surface-card px-4 py-2.5 flex items-center justify-between text-[12px]">
        <span className="text-[var(--t2)]">
          Filtered: <strong className="font-mono-num text-[var(--t1)]">{totalCount}</strong> transaction{totalCount === 1 ? '' : 's'}
        </span>
        <span className="text-[var(--t2)]">
          Net:{' '}
          <strong className={`font-mono-num ${filteredNet >= 0 ? 'text-[var(--green)]' : 'text-[var(--red)]'}`}>
            {filteredNet >= 0 ? '+' : ''}{fmtINR(filteredNet)}
          </strong>
        </span>
      </div>

      {/* Ledger Table */}
      <div className="surface-card p-4 overflow-x-auto">
        <table className="w-full text-[12.5px] border-collapse">
          <thead>
            <tr className="border-b border-[var(--b)] text-[10px] uppercase tracking-wider text-[var(--t3)] text-left">
              <th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Category</th><th className="py-2 pr-3">Type</th>
              <th className="py-2 pr-3">Payment</th><th className="py-2 pr-3">Note</th><th className="py-2 text-right">Amount</th><th className="py-2 w-8" />
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr><td colSpan={7} className="py-10 text-center text-[var(--t3)]">No transactions found</td></tr>
            ) : pageRows.map((t) => (
              <tr key={t.id} className="border-b border-[var(--b)] last:border-none hover:bg-[var(--s2)] transition">
                <td className="py-2 pr-3 whitespace-nowrap font-mono-num text-[11.5px] text-[var(--t3)]">{fmtDate(t.date)}</td>
                <td className="py-2 pr-3 font-medium text-[var(--t1)]">{t.category}</td>
                <td className="py-2 pr-3">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--t2)] capitalize">
                    <span className={`w-1.5 h-1.5 rounded-full ${t.type === 'income' ? 'bg-[var(--green)]' : 'bg-[var(--red)]'}`} />
                    {t.type}
                  </span>
                </td>
                <td className="py-2 pr-3 text-[var(--t2)]">{t.payment_method || '—'}</td>
                <td className="py-2 pr-3 text-[var(--t2)]">{t.note || '—'}</td>
                <td className={`py-2 text-right font-mono-num font-semibold whitespace-nowrap ${t.type === 'income' ? 'text-[var(--green)]' : 'text-[var(--t1)]'}`}>
                  {t.type === 'income' ? '+' : '-'}{fmtINR(t.amount)}
                </td>
                <td className="py-2 text-right">
                  <button type="button" aria-label="Edit transaction" onClick={() => setEditing({ ...t })} className="p-1 text-[var(--t3)] hover:text-[var(--t1)]">
                    <Pencil size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Pagination Footer */}
        <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[var(--b)] mt-2">
          <span className="text-[11.5px] font-mono-num text-[var(--t3)]">
            {totalCount === 0 ? 'Showing 0 of 0' : `Showing ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, totalCount)} of ${totalCount}`}
          </span>
          <div className="flex items-center gap-1">
            <button type="button" aria-label="First page" disabled={safePage === 1} onClick={() => setPage(1)} className="p-1.5 rounded-[6px] border border-[var(--b)] text-[var(--t2)] disabled:opacity-30 hover:bg-[var(--s2)]"><ChevronsLeft size={14} /></button>
            <button type="button" aria-label="Previous page" disabled={safePage === 1} onClick={() => setPage(safePage - 1)} className="p-1.5 rounded-[6px] border border-[var(--b)] text-[var(--t2)] disabled:opacity-30 hover:bg-[var(--s2)]"><ChevronLeft size={14} /></button>
            {pageNumbers.map((n) => (
              <button key={n} type="button" onClick={() => setPage(n)} className={`min-w-[28px] h-7 px-2 rounded-[6px] text-[12px] font-mono-num border transition ${n === safePage ? 'bg-[var(--ink)] text-[var(--ink-fg)] border-transparent font-semibold' : 'border-[var(--b)] text-[var(--t2)] hover:bg-[var(--s2)]'}`}>{n}</button>
            ))}
            <button type="button" aria-label="Next page" disabled={safePage === totalPages} onClick={() => setPage(safePage + 1)} className="p-1.5 rounded-[6px] border border-[var(--b)] text-[var(--t2)] disabled:opacity-30 hover:bg-[var(--s2)]"><ChevronRight size={14} /></button>
            <button type="button" aria-label="Last page" disabled={safePage === totalPages} onClick={() => setPage(totalPages)} className="p-1.5 rounded-[6px] border border-[var(--b)] text-[var(--t2)] disabled:opacity-30 hover:bg-[var(--s2)]"><ChevronsRight size={14} /></button>
          </div>
        </div>
      </div>

      {/* Edit Transaction Modal */}
      {editing && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setEditing(null)}>
          <div className="w-full max-w-md surface-card overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--b)]">
              <span className="text-[14px] font-bold">Edit Transaction</span>
              <button type="button" aria-label="Close" onClick={() => setEditing(null)} className="text-[var(--t3)] hover:text-[var(--t1)]"><X size={16} /></button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Amount</label>
                <input type="number" step="0.01" value={editing.amount} onChange={(e) => setEditing({ ...editing, amount: Number(e.target.value) })} className="w-full h-10 px-3 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] font-mono-num text-[14px]" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Type</label>
                  <div className="relative">
                    <select value={editing.type} onChange={(e) => setEditing({ ...editing, type: e.target.value as 'income' | 'expense' })} className="no-native-arrow w-full h-10 pl-3 pr-9 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px]">
                      <option value="expense">Expense</option>
                      <option value="income">Income</option>
                    </select>
                    <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--t3)]" />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Date</label>
                  <input type="date" value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} className="w-full h-10 px-3 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px]" />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Category</label>
                <div className="relative">
                  <select value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} className="no-native-arrow w-full h-10 pl-3 pr-9 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px]">
                    {editCats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select>
                  <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--t3)]" />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Payment Method</label>
                <div className="relative">
                  <select value={editing.payment_method || ''} onChange={(e) => setEditing({ ...editing, payment_method: e.target.value || null })} className="no-native-arrow w-full h-10 pl-3 pr-9 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px]">
                    <option value="">—</option>
                    {pms.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                  </select>
                  <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--t3)]" />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Note</label>
                <input type="text" value={editing.note || ''} onChange={(e) => setEditing({ ...editing, note: e.target.value })} className="w-full h-10 px-3 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px]" />
              </div>
            </div>
            <div className="flex items-center justify-between px-5 py-3.5 border-t border-[var(--b)]">
              <button type="button" onClick={deleteEditing} className="px-3 py-1.5 rounded-[6px] bg-[rgba(244,63,94,0.14)] text-[var(--red)] text-[12px] font-semibold">Delete</button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-[6px] border border-[var(--b)] text-[12px]">Cancel</button>
                <button type="button" onClick={saveEdit} className="px-3 py-1.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold">Save Changes</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}