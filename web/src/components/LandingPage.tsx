import { useState, type FormEvent } from 'react';
import {
  ArrowRight, ArrowUp, BarChart3, Check, Command, Download,
  Inbox, Layers, Moon, RotateCcw, ShieldCheck, Sun,
} from 'lucide-react';
import { fmtINR } from '../lib/format';

interface DemoRow {
  id: string;
  name: string;
  cat: string;
  amount: number;
  pos: boolean;
}

const INITIAL_ROWS: DemoRow[] = [
  { id: '1', name: 'Salary Credit', cat: 'Salary', amount: 85000, pos: true },
  { id: '2', name: 'Electricity Bill', cat: 'Utilities', amount: 2100, pos: false },
  { id: '3', name: 'Grocery & Dining', cat: 'Food', amount: 30350, pos: false },
];

const ROUTER_DEMOS = [
  {
    prompt: 'balance',
    badge: 'Pattern Matcher · 6ms · 0 tokens',
    isLlm: false,
    reply: 'December 2026 — Income: ₹85,000.00 | Expenses: ₹32,450.00 | Balance: ₹52,550.00',
  },
  {
    prompt: 'spent 250 on food via UPI',
    badge: 'Pattern Matcher · 9ms · 0 tokens',
    isLlm: false,
    reply: 'Logged expense of ₹250.00 under Food via UPI. ₹4,750.00 remaining in Food budget.',
  },
  {
    prompt: 'compare this month vs last month',
    badge: 'Groq Tool Loop · SSE',
    isLlm: true,
    reply: 'December spend (₹32,450) is 12.4% lower than November (₹37,050), driven by lower dining & transport costs.',
  },
];

export function LandingPage({ onEnter }: { onEnter: (mode: 'login' | 'signup') => void }) {
  const [dark, setDark] = useState(() => (localStorage.getItem('finos-theme') || 'dark') === 'dark');
  const [rows, setRows] = useState<DemoRow[]>(INITIAL_ROWS);
  const [lastAction, setLastAction] = useState('Click a preset or type below to test live ledger updates.');
  const [miniInput, setMiniInput] = useState('');

  const [activeRouterIdx, setActiveRouterIdx] = useState(0);
  const [hitlApproved, setHitlApproved] = useState(false);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.className = next ? 'dark' : 'light';
    localStorage.setItem('finos-theme', next ? 'dark' : 'light');
  };

  const addPreset = (name: string, cat: string, amount: number, pos: boolean) => {
    setRows((prev) => [{ id: String(Date.now()), name, cat, amount, pos }, ...prev]);
    setLastAction(`Logged ${pos ? '+' : '-'}${fmtINR(amount)} under ${cat}.`);
  };

  const handleMiniSubmit = (e: FormEvent) => {
    e.preventDefault();
    const raw = miniInput.trim();
    if (!raw) return;
    const numMatch = raw.match(/(\d+(?:\.\d{1,2})?)/);
    if (!numMatch) {
      setLastAction('Include an amount, e.g. "lunch 180" or "salary 5000".');
      return;
    }
    const amt = Number(numMatch[1]);
    const label = raw.replace(numMatch[0], '').trim() || 'Quick Entry';
    const isIncome = /\b(salary|income|bonus|freelance|refund|credit)\b/i.test(raw);
    const cat = isIncome ? 'Income' : /coffee|lunch|dinner|food|swiggy/i.test(raw) ? 'Food' : 'General';
    addPreset(label.charAt(0).toUpperCase() + label.slice(1), cat, amt, isIncome);
    setMiniInput('');
  };

  const resetDemo = () => {
    setRows(INITIAL_ROWS);
    setLastAction('Ledger reset to baseline.');
  };

  const net = rows.reduce((sum, r) => sum + (r.pos ? r.amount : -r.amount), 0);
  const activeDemo = ROUTER_DEMOS[activeRouterIdx];

  return (
    <div className="relative min-h-screen bg-[var(--bg)] text-[var(--t1)] overflow-x-hidden">
      <div className="absolute inset-0 masked-dot-grid opacity-45 pointer-events-none" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[780px] h-[420px] bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.065),transparent_70%)] pointer-events-none" />

      <div className="relative max-w-5xl mx-auto px-6">
        <header className="h-16 flex items-center justify-between border-b border-[var(--b)]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] flex items-center justify-center">
              <BarChart3 size={15} />
            </div>
            <span className="text-[15px] font-bold tracking-tight">FinOS</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Toggle theme"
              onClick={toggleTheme}
              className="w-8 h-8 rounded-[6px] border border-[var(--b)] bg-[var(--s1)] flex items-center justify-center text-[var(--t2)] hover:text-[var(--t1)] transition"
            >
              {dark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            <button
              type="button"
              onClick={() => onEnter('login')}
              className="px-3.5 py-1.5 rounded-[6px] border border-[var(--b)] bg-[var(--s1)] text-[12.5px] font-medium text-[var(--t2)] hover:text-[var(--t1)] hover:border-[var(--bh)] transition"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onEnter('signup')}
              className="px-3.5 py-1.5 rounded-[6px] border border-transparent bg-[var(--ink)] text-[var(--ink-fg)] text-[12.5px] font-semibold hover:opacity-90 transition"
            >
              Get Started
            </button>
          </div>
        </header>

        <section className="py-16 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[var(--b)] bg-[var(--s1)] text-[11px] font-medium text-[var(--t2)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--green)]" />
              FinOS v2.0 · Local-First Personal Ledger
            </div>

            <h1 className="text-[36px] sm:text-[46px] font-bold tracking-[-0.035em] leading-[1.08]">
              Financial clarity without the noise.
            </h1>

            <p className="text-[15px] leading-relaxed text-[var(--t2)] max-w-md">
              Track daily cash flow, set monthly category limits, scan receipts or bank SMS into a review queue, and query your ledger in plain language.
            </p>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onEnter('signup')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[6px] border border-transparent bg-[var(--ink)] text-[var(--ink-fg)] text-[13px] font-semibold hover:opacity-90 transition"
              >
                Open Workspace <ArrowRight size={14} />
              </button>
              <a
                href="#features"
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="px-5 py-2.5 rounded-[6px] border border-[var(--b)] bg-[var(--s1)] text-[13px] font-medium text-[var(--t2)] hover:text-[var(--t1)] hover:border-[var(--bh)] transition"
              >
                Explore Features
              </a>
            </div>
          </div>

          {/* Interactive December Ledger Preview */}
          <div className="lg:col-span-6 relative">
            <div className="absolute -inset-6 bg-[radial-gradient(circle_at_50%_50%,rgba(255,255,255,0.06),transparent_65%)] pointer-events-none" />
            <div className="relative surface-card overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--b)] flex items-center justify-between text-[12px]">
                <span className="font-semibold text-[var(--t1)]">December Ledger</span>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono-num text-[11px] font-semibold ${
                  net >= 0
                    ? 'bg-[rgba(16,185,129,0.12)] text-[var(--green)]'
                    : 'bg-[rgba(244,63,94,0.12)] text-[var(--red)]'
                }`}>
                  {net >= 0 ? '+' : ''}{fmtINR(net)} net
                </span>
              </div>

              <div className="divide-y divide-[var(--b)] text-[13px] max-h-[210px] overflow-y-auto">
                {rows.map((r) => (
                  <div key={r.id} className="px-4 py-2.5 flex items-center justify-between hover:bg-[var(--s2)] transition">
                    <div className="flex items-center gap-2.5">
                      <span className={`w-1.5 h-1.5 rounded-full ${r.pos ? 'bg-[var(--green)]' : 'bg-[var(--t3)]'}`} />
                      <div>
                        <div className="font-medium text-[var(--t1)]">{r.name}</div>
                        <div className="text-[11px] text-[var(--t3)]">{r.cat}</div>
                      </div>
                    </div>
                    <span className={`font-mono-num font-semibold ${r.pos ? 'text-[var(--green)]' : 'text-[var(--t1)]'}`}>
                      {r.pos ? '+' : '-'}{fmtINR(r.amount)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="px-4 py-2.5 bg-[var(--s2)] border-t border-[var(--b)] space-y-2">
                <div className="text-[11.5px] text-[var(--t2)]">{lastAction}</div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => addPreset('Blue Tokai Coffee', 'Food', 350, false)}
                    className="px-2.5 py-1 rounded-[5px] bg-[var(--s1)] border border-[var(--b)] hover:border-[var(--bh)] text-[11px] font-mono-num text-[var(--t1)] transition"
                  >
                    + ₹350 Coffee
                  </button>
                  <button
                    type="button"
                    onClick={() => addPreset('Design Retainer', 'Freelance', 2400, true)}
                    className="px-2.5 py-1 rounded-[5px] bg-[var(--s1)] border border-[var(--b)] hover:border-[var(--bh)] text-[11px] font-mono-num text-[var(--green)] transition"
                  >
                    + ₹2,400 Freelance
                  </button>
                  <button
                    type="button"
                    onClick={resetDemo}
                    className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-[5px] text-[11px] text-[var(--t3)] hover:text-[var(--t1)] transition"
                  >
                    <RotateCcw size={11} /> Reset
                  </button>
                </div>

                {/* Inline Mini-Prompt */}
                <form onSubmit={handleMiniSubmit} className="flex items-center gap-1.5 pt-0.5">
                  <input
                    type="text"
                    value={miniInput}
                    onChange={(e) => setMiniInput(e.target.value)}
                    placeholder='Try: "lunch 180" or "salary 5000"...'
                    className="flex-1 h-8 px-2.5 rounded-[5px] bg-[var(--s1)] border border-[var(--b)] text-[11.5px] text-[var(--t1)] placeholder:text-[var(--t3)] focus:outline-none focus:border-[var(--bh)]"
                  />
                  <button
                    type="submit"
                    aria-label="Run mini prompt"
                    className="w-8 h-8 rounded-[5px] bg-[var(--ink)] text-[var(--ink-fg)] flex items-center justify-center hover:opacity-90 transition shrink-0"
                  >
                    <ArrowUp size={13} />
                  </button>
                </form>
              </div>
            </div>
          </div>
        </section>

        {/* 4-Card Feature Grid */}
        <section className="pb-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { icon: Layers, title: 'Unified Ledger', desc: 'Log via forms, natural chat, receipt photos, CSV, or bank SMS.' },
            { icon: Inbox, title: 'HITL Staging', desc: 'Review extracted entries and duplicate flags before committing.' },
            { icon: ShieldCheck, title: 'Budget Guardrails', desc: 'Threshold alerts at 80% and 100% across every category.' },
            { icon: Download, title: 'Portable Exports', desc: 'Download filtered history anytime in CSV, JSON, or Excel.' },
          ].map(({ icon: Icon, title, desc }) => (
            <div
              key={title}
              className="surface-card p-4 space-y-2.5 transition duration-200 hover:-translate-y-0.5 hover:border-[var(--bh)]"
            >
              <div className="w-8 h-8 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] flex items-center justify-center text-[var(--t2)]">
                <Icon size={15} />
              </div>
              <h3 className="text-[13.5px] font-bold">{title}</h3>
              <p className="text-[12.5px] leading-relaxed text-[var(--t2)]">{desc}</p>
            </div>
          ))}
        </section>

        {/* Two-Card Interactive #features Showcase */}
        <section id="features" className="pb-16 max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left Card: ⌘K Deterministic AI Router */}
          <div className="surface-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] flex items-center justify-center text-[var(--t2)]">
                  <Command size={14} />
                </div>
                <div>
                  <h3 className="text-[14px] font-bold">⌘K Deterministic AI Router</h3>
                  <p className="text-[11.5px] text-[var(--t3)]">Instant regex fast-path or streaming tool calls</p>
                </div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-mono-num font-semibold ${
                activeDemo.isLlm
                  ? 'bg-[rgba(245,158,11,0.14)] text-[var(--amber)]'
                  : 'bg-[rgba(16,185,129,0.14)] text-[var(--green)]'
              }`}>
                {activeDemo.badge}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ROUTER_DEMOS.map((d, i) => (
                <button
                  key={d.prompt}
                  type="button"
                  onClick={() => setActiveRouterIdx(i)}
                  className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-mono-num border transition ${
                    activeRouterIdx === i
                      ? 'bg-[var(--ink)] text-[var(--ink-fg)] border-transparent font-semibold'
                      : 'bg-[var(--s2)] border-[var(--b)] text-[var(--t2)] hover:text-[var(--t1)]'
                  }`}
                >
                  {d.prompt}
                </button>
              ))}
            </div>

            <div className="rounded-[8px] bg-[var(--s2)] border border-[var(--b)] p-3.5 space-y-1.5">
              <div className="text-[11px] font-mono-num text-[var(--t3)]">&gt; {activeDemo.prompt}</div>
              <div className="text-[12.5px] font-mono-num text-[var(--t1)] leading-relaxed">
                {activeDemo.reply}
              </div>
            </div>
          </div>

          {/* Right Card: Import & Scan HITL Pipeline */}
          <div className="surface-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] flex items-center justify-center text-[var(--t2)]">
                  <Inbox size={14} />
                </div>
                <div>
                  <h3 className="text-[14px] font-bold">Import &amp; Scan HITL Pipeline</h3>
                  <p className="text-[11.5px] text-[var(--t3)]">Receipt vision, CSV &amp; SMS staged before commit</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-[var(--s2)] border border-[var(--b)] text-[10.5px] font-mono-num text-[var(--t2)]">
                SHA-256 Dedup
              </span>
            </div>

            <div className="rounded-[8px] bg-[var(--s2)] border border-[var(--b)] p-3 text-[12px] font-mono-num text-[var(--t2)]">
              “Debited ₹420.00 at Blue Tokai via UPI”
            </div>

            <div className="rounded-[8px] bg-[var(--s2)] border border-[var(--b)] p-3.5 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <span className="px-2 py-0.5 rounded bg-[var(--s1)] border border-[var(--b)] text-[10px] font-semibold uppercase text-[var(--t2)]">
                  SMS
                </span>
                <div>
                  <div className="text-[13px] font-semibold text-[var(--t1)]">Blue Tokai · Food</div>
                  <div className="text-[11px] font-mono-num text-[var(--green)]">
                    {hitlApproved ? 'Approved & saved to ledger' : '₹420.00 · Verified (No duplicate)'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setHitlApproved((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-[12px] font-semibold transition ${
                  hitlApproved
                    ? 'bg-[rgba(16,185,129,0.14)] text-[var(--green)]'
                    : 'bg-[var(--ink)] text-[var(--ink-fg)] hover:opacity-90'
                }`}
              >
                <Check size={13} /> {hitlApproved ? 'Approved' : 'Approve'}
              </button>
            </div>
          </div>
        </section>

        <footer className="py-6 border-t border-[var(--b)] flex items-center justify-between text-[11.5px] text-[var(--t3)]">
          <span>FinOS · Built for clarity</span>
          <span>PostgreSQL · Redis · BYOK Vision</span>
        </footer>
      </div>
    </div>
  );
}