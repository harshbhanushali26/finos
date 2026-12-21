import { useEffect, useState } from 'react';
import { FileJson, FileSpreadsheet, FileText } from 'lucide-react';
import { api, getStoredToken } from '../lib/apiClient';
import { fmtDate, fmtINR } from '../lib/format';

interface PreviewTxn {
  id: number;
  date: string;
  category: string;
  type: 'income' | 'expense';
  amount: number;
}

export function ExportPage() {
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [rows, setRows] = useState<PreviewTxn[]>([]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const params = new URLSearchParams({ limit: '200', offset: '0' });
    if (month) {
      params.set('month', month);
    } else if (year && year.length === 4) {
      params.set('date_from', `${year}-01-01`);
      params.set('date_to', `${year}-12-31`);
    }
    api.get<PreviewTxn[]>(`/transactions/?${params.toString()}`)
      .then(setRows)
      .catch(() => setRows([]));
  }, [month, year]);

  const applyScope = (scope: 'all' | 'month' | '2026') => {
    if (scope === 'all') { setMonth(''); setYear(''); }
    if (scope === 'month') {
      const now = new Date();
      setMonth(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
      setYear('');
    }
    if (scope === '2026') { setMonth(''); setYear('2026'); }
  };

  const download = async (fmt: 'csv' | 'json' | 'excel') => {
    setMsg('');
    const params = new URLSearchParams();
    if (month) params.set('month', month);
    else if (year) params.set('year', year);
    const qs = params.toString() ? `?${params.toString()}` : '';

    try {
      const token = getStoredToken();
      const res = await fetch(`/api/v1/export/${fmt}${qs}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const ext = fmt === 'excel' ? 'xlsx' : fmt;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `finos-${month || year || 'all'}.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
      setMsg(`Downloaded ${a.download}`);
    } catch (ex) {
      setMsg(ex instanceof Error ? ex.message : 'Export failed');
    }
  };

  const nowYm = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="surface-card p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="text-[16px] font-bold">Export Data</div>
            <div className="text-[12.5px] text-[var(--t3)]">Download your filtered transaction history</div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[var(--s2)] border border-[var(--b)] text-[11.5px] font-mono-num text-[var(--t2)]">
            {rows.length >= 200 ? '200+' : rows.length} matching rows
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'all' as const, label: 'All Time', active: !month && !year },
            { id: 'month' as const, label: 'This Month', active: month === nowYm },
            { id: '2026' as const, label: '2026', active: !month && year === '2026' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyScope(p.id)}
              className={`px-3 py-1 rounded-[6px] text-[11.5px] font-semibold border transition ${
                p.active ? 'bg-[var(--ink)] text-[var(--ink-fg)] border-transparent' : 'bg-[var(--s2)] border-[var(--b)] text-[var(--t2)] hover:text-[var(--t1)]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Month (optional)</label>
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-full h-10 px-3 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px]" />
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Year (optional)</label>
            <input type="number" min="2000" max="2100" placeholder="2026" value={year} onChange={(e) => setYear(e.target.value)} className="w-full h-10 px-3 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px]" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { fmt: 'csv' as const, label: 'CSV', desc: 'Spreadsheet compatible', icon: FileText },
            { fmt: 'json' as const, label: 'JSON', desc: 'Raw structured data', icon: FileJson },
            { fmt: 'excel' as const, label: 'Excel', desc: '.xlsx workbook', icon: FileSpreadsheet },
          ].map(({ fmt, label, desc, icon: Icon }) => (
            <button
              key={fmt}
              type="button"
              onClick={() => download(fmt)}
              className="flex flex-col items-center gap-2 p-5 rounded-[8px] bg-[var(--s2)] border border-[var(--b)] hover:border-[var(--bh)] transition"
            >
              <Icon size={22} className="text-[var(--t2)]" />
              <span className="text-[13.5px] font-bold">{label}</span>
              <span className="text-[11px] text-[var(--t3)]">{desc}</span>
            </button>
          ))}
        </div>

        {msg && <div className="text-[12px] text-[var(--t2)]">{msg}</div>}
      </div>

      {/* Export Preview */}
      <div className="surface-card p-5 overflow-x-auto">
        <div className="text-[13px] font-bold mb-3">Export Preview (First 4 Rows)</div>
        <table className="w-full text-[12px] border-collapse">
          <thead>
            <tr className="border-b border-[var(--b)] text-[10px] uppercase tracking-wider text-[var(--t3)] text-left">
              <th className="py-2 pr-3">Date</th>
              <th className="py-2 pr-3">Category</th>
              <th className="py-2 pr-3">Type</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={4} className="py-6 text-center text-[var(--t3)]">No matching transactions to preview</td></tr>
            ) : (
              rows.slice(0, 4).map((t) => (
                <tr key={t.id} className="border-b border-[var(--b)] last:border-none">
                  <td className="py-2 pr-3 font-mono-num text-[var(--t3)]">{fmtDate(t.date)}</td>
                  <td className="py-2 pr-3 text-[var(--t1)] font-medium">{t.category}</td>
                  <td className="py-2 pr-3 capitalize text-[var(--t2)]">{t.type}</td>
                  <td className={`py-2 text-right font-mono-num font-semibold ${t.type === 'income' ? 'text-[var(--green)]' : 'text-[var(--t1)]'}`}>
                    {t.type === 'income' ? '+' : '-'}{fmtINR(t.amount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}