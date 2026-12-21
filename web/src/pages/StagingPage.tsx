import { useEffect, useRef, useState } from 'react';
import { Camera, Check, FileSpreadsheet, MessageSquarePlus, UploadCloud } from 'lucide-react';
import { api } from '../lib/apiClient';
import { fmtINR } from '../lib/format';

interface StagedItem {
  id: number;
  source_type: string;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  date: string;
  note: string;
  confidence: number;
  duplicate_of_id: number | null;
}

function resizeImage(file: File, maxDim = 1280): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(
        (b) => resolve(new File([b || file], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' })),
        'image/jpeg',
        0.82
      );
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

export function StagingPage() {
  const [items, setItems] = useState<StagedItem[]>([]);
  const [selected, setSelected] = useState<StagedItem | null>(null);
  const [smsOpen, setSmsOpen] = useState(false);
  const [smsText, setSmsText] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [dragging, setDragging] = useState(false);
  const receiptRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    const rows = await api.get<StagedItem[]>('/staging?status_filter=pending').catch(() => []);
    setItems(rows);
    if (selected) setSelected(rows.find((r) => r.id === selected.id) || null);
  };

  useEffect(() => { load(); }, []);

  const handleReceipt = async (file?: File) => {
    if (!file) return;
    setStatusMsg('Scanning receipt…');
    try {
      const fd = new FormData();
      fd.append('file', await resizeImage(file));
      const res = await api.post<{ staged: number }>('/imports/receipt', fd);
      setStatusMsg(`Staged ${res.staged} item(s) from receipt`);
      await load();
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Receipt scan failed');
    }
  };

  const handleCsv = async (file?: File) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    const res = await api.post<{ staged: number; skipped: number }>('/imports/csv', fd);
    setStatusMsg(`Staged ${res.staged} CSV rows (${res.skipped} skipped)`);
    await load();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.csv')) handleCsv(file);
    else handleReceipt(file);
  };

  const handleSms = async () => {
    if (!smsText.trim()) return;
    const res = await api.post<{ staged: number; skipped: number }>('/imports/sms', { messages: smsText.split('\n') });
    setSmsOpen(false);
    setSmsText('');
    setStatusMsg(`Staged ${res.staged} SMS entries (${res.skipped} skipped)`);
    await load();
  };

  const approveSelected = async () => {
    if (!selected) return;
    await api.post(`/staging/${selected.id}/approve`, {
      amount: selected.amount,
      type: selected.type,
      category: selected.category,
      date: selected.date,
      note: selected.note,
    });
    setSelected(null);
    await load();
  };

  const rejectSelected = async () => {
    if (!selected) return;
    await api.del(`/staging/${selected.id}`);
    setSelected(null);
    await load();
  };

  const approveAll = async () => {
    if (!items.length) return;
    await api.post('/staging/bulk-approve', { ids: items.map((i) => i.id) });
    setSelected(null);
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <input ref={receiptRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleReceipt(e.target.files?.[0])} />
          <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => handleCsv(e.target.files?.[0])} />
          <button type="button" onClick={() => receiptRef.current?.click()} className="h-8 inline-flex items-center gap-1.5 px-3 rounded-[6px] border border-transparent bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold hover:opacity-90 transition">
            <Camera size={14} /> Scan Receipt
          </button>
          <button type="button" onClick={() => csvRef.current?.click()} className="h-8 inline-flex items-center gap-1.5 px-3 rounded-[6px] border border-[var(--b)] bg-[var(--s1)] text-[var(--t2)] hover:text-[var(--t1)] text-[12px] font-semibold transition">
            <FileSpreadsheet size={14} /> Import CSV
          </button>
          <button type="button" onClick={() => setSmsOpen(!smsOpen)} className="h-8 inline-flex items-center gap-1.5 px-3 rounded-[6px] border border-[var(--b)] bg-[var(--s1)] text-[var(--t2)] hover:text-[var(--t1)] text-[12px] font-semibold transition">
            <MessageSquarePlus size={14} /> Paste SMS
          </button>
        </div>
        {items.length > 0 && (
          <button type="button" onClick={approveAll} className="h-8 inline-flex items-center gap-1.5 px-3 rounded-[6px] border border-transparent bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold">
            <Check size={14} /> Approve All
          </button>
        )}
      </div>

      {statusMsg && <div className="text-[12px] text-[var(--t2)] px-3 py-2 rounded-[6px] bg-[var(--s1)] border border-[var(--b)]">{statusMsg}</div>}

      {smsOpen && (
        <div className="surface-card p-4 space-y-3">
          <textarea rows={4} value={smsText} onChange={(e) => setSmsText(e.target.value)} placeholder="Paste bank/UPI SMS messages (one per line)…" className="w-full p-2.5 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12.5px]" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSmsOpen(false)} className="px-3 py-1.5 rounded-[6px] border border-[var(--b)] text-[12px]">Cancel</button>
            <button type="button" onClick={handleSms} className="px-3 py-1.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold">Stage Messages</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-start">
        <div className="lg:col-span-3 surface-card p-4 overflow-x-auto">
          <div className="text-[14px] font-bold mb-3">Pending Review</div>
          {items.length === 0 ? (
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`border border-dashed rounded-[8px] py-10 px-6 text-center transition ${
                dragging ? 'border-[var(--ink)] bg-[var(--s2)]' : 'border-[var(--bh)] bg-[var(--s2)]/40'
              }`}
            >
              <UploadCloud size={26} className="mx-auto text-[var(--t3)] mb-2.5" />
              <div className="text-[13.5px] font-semibold text-[var(--t1)]">Drop a receipt photo or CSV here</div>
              <div className="text-[12px] text-[var(--t3)] mt-1 mb-4">Supports JPEG, PNG, WebP receipts or CSV exports</div>
              <button
                type="button"
                onClick={() => receiptRef.current?.click()}
                className="px-3.5 py-1.5 rounded-[6px] bg-[var(--s1)] border border-[var(--b)] hover:border-[var(--bh)] text-[12px] font-semibold text-[var(--t1)] transition"
              >
                Select File
              </button>
            </div>
          ) : (
            <table className="w-full text-[12.5px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--b)] text-[10px] uppercase tracking-wider text-[var(--t3)] text-left">
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 pr-3">Merchant / Note</th>
                  <th className="py-2 pr-3">Conf.</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelected({ ...item })}
                    className={`border-b border-[var(--b)] last:border-none cursor-pointer hover:bg-[var(--s2)] ${selected?.id === item.id ? 'bg-[var(--s2)]' : ''}`}
                  >
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[var(--s2)] border border-[var(--b)] text-[10.5px] font-semibold uppercase">{item.source_type}</span>
                      {item.duplicate_of_id && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[rgba(245,158,11,0.14)] text-[var(--amber)] text-[10.5px] font-semibold">DUP</span>}
                    </td>
                    <td className="py-2.5 pr-3">{item.note || item.category}</td>
                    <td className="py-2.5 pr-3 font-mono-num text-[var(--t2)]">{Math.round(item.confidence * 100)}%</td>
                    <td className={`py-2.5 text-right font-mono-num font-semibold whitespace-nowrap ${item.type === 'income' ? 'text-[var(--green)]' : 'text-[var(--t1)]'}`}>
                      {item.type === 'income' ? '+' : '-'}{fmtINR(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="lg:col-span-2 surface-card p-4">
          <div className="text-[14px] font-bold mb-3">{selected ? `Review #${selected.id}` : 'Inspector'}</div>
          {!selected ? (
            <div className="space-y-2.5">
              {[
                { step: '1', title: 'Drop receipt, CSV, or paste SMS', desc: 'Upload a photo or bank statement rows' },
                { step: '2', title: 'AI parses merchant, amount & duplicates', desc: 'Extracts items and flags matching entries' },
                { step: '3', title: 'Verify & approve to ledger', desc: 'Edit any field before saving permanently' },
              ].map((s) => (
                <div key={s.step} className="flex items-start gap-2.5 p-2.5 rounded-[8px] bg-[var(--s2)] border border-[var(--b)]">
                  <span className="w-5 h-5 rounded-full bg-[var(--s1)] border border-[var(--b)] text-[10.5px] font-mono-num font-semibold text-[var(--t2)] flex items-center justify-center shrink-0 mt-0.5">
                    {s.step}
                  </span>
                  <div>
                    <div className="text-[12.5px] font-semibold text-[var(--t1)]">{s.title}</div>
                    <div className="text-[11px] text-[var(--t3)]">{s.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <div><label className="block text-[10px] font-semibold uppercase text-[var(--t3)] mb-1">Amount</label><input type="number" step="0.01" value={selected.amount} onChange={(e) => setSelected({ ...selected, amount: Number(e.target.value) })} className="w-full px-2.5 py-2 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] font-mono-num text-[13px]" /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="block text-[10px] font-semibold uppercase text-[var(--t3)] mb-1">Type</label><select value={selected.type} onChange={(e) => setSelected({ ...selected, type: e.target.value as 'income' | 'expense' })} className="w-full px-2.5 py-2 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12.5px]"><option value="expense">Expense</option><option value="income">Income</option></select></div>
                <div><label className="block text-[10px] font-semibold uppercase text-[var(--t3)] mb-1">Date</label><input type="date" value={selected.date} onChange={(e) => setSelected({ ...selected, date: e.target.value })} className="w-full px-2.5 py-2 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12.5px]" /></div>
              </div>
              <div><label className="block text-[10px] font-semibold uppercase text-[var(--t3)] mb-1">Category</label><input type="text" value={selected.category} onChange={(e) => setSelected({ ...selected, category: e.target.value })} className="w-full px-2.5 py-2 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12.5px]" /></div>
              <div><label className="block text-[10px] font-semibold uppercase text-[var(--t3)] mb-1">Note</label><input type="text" value={selected.note} onChange={(e) => setSelected({ ...selected, note: e.target.value })} className="w-full px-2.5 py-2 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[12.5px]" /></div>
              <div className="flex justify-between pt-2">
                <button type="button" onClick={rejectSelected} className="px-3 py-1.5 rounded-[6px] bg-[rgba(244,63,94,0.14)] text-[var(--red)] text-[12px] font-semibold">Reject</button>
                <button type="button" onClick={approveSelected} className="px-3 py-1.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold">Approve &amp; Save</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}