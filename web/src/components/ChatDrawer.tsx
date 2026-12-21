import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight, ArrowUp, Command, CornerDownLeft,
  ListOrdered, PlusCircle, Trash2, TrendingUp, Wallet,
} from 'lucide-react';
import { api, getStoredToken } from '../lib/apiClient';
import { Shimmer } from './ui/Shimmer';

interface Msg {
  role: 'user' | 'ai';
  text: string;
}

const QUICK_COMMANDS = [
  { label: 'Check monthly balance', prompt: 'balance', icon: Wallet, hint: '0 tokens' },
  { label: "Show this month's expenses", prompt: "show this month's expenses", icon: ListOrdered, hint: 'Summary' },
  { label: 'Top spending categories', prompt: 'top spending categories', icon: TrendingUp, hint: 'Analytics' },
  { label: 'Log ₹150 for Milk', prompt: 'spent 150 on food for Milk', icon: PlusCircle, hint: 'Quick log' },
];

export function ChatDrawer({
  open,
  onClose,
  onNavigateTransactions,
}: {
  open: boolean;
  onClose: () => void;
  onNavigateTransactions?: () => void;
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const STATUS_PHRASES = ['Thinking...', 'Querying ledger...', 'Preparing response...'];
  const [statusIdx, setStatusIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!streaming) {
        setStatusIdx(0);
        return;
    }
    const timer = setInterval(() => {
        setStatusIdx((i) => (i + 1) % STATUS_PHRASES.length);
    }, 1600);
    return () => clearInterval(timer);
    }, [streaming]);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || streaming) return;
    if (!textOverride) setInput('');
    setMessages((prev) => [...prev, { role: 'user', text }, { role: 'ai', text: '' }]);
    setStreaming(true);

    try {
      const token = getStoredToken();
      const res = await fetch('/api/v1/agent/chat', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ message: text }),
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let full = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const payload = line.slice(6);
          if (payload === '[DONE]') break;
          full += payload.replace(/\\n/g, '\n');
          setMessages((prev) => {
            const copy = [...prev];
            copy[copy.length - 1] = { role: 'ai', text: full };
            return copy;
          });
        }
      }
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch {
      setMessages((prev) => {
        const copy = [...prev];
        copy[copy.length - 1] = { role: 'ai', text: 'Failed to reach assistant. Please try again.' };
        return copy;
      });
    } finally {
      setStreaming(false);
    }
  };

  const clearChat = async () => {
    setMessages([]);
    await api.post('/agent/clear', {}).catch(() => {});
  };

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[12vh] sm:pt-[15vh] px-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="FinOS Command Palette"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl surface-card shadow-2xl overflow-hidden transition-all duration-150"
      >
        {/* Top Command Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--b)]">
          <Command size={16} className="text-[var(--t3)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
            placeholder="Ask FinOS or log an expense..."
            className="flex-1 bg-transparent text-[14px] outline-none text-[var(--t1)] placeholder:text-[var(--t3)]"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                aria-label="Clear history"
                onClick={clearChat}
                className="p-1.5 rounded-[6px] text-[var(--t3)] hover:text-[var(--t1)] hover:bg-[var(--s2)] transition"
              >
                <Trash2 size={13} />
              </button>
            )}
            <button
              type="button"
              disabled={streaming || !input.trim()}
              onClick={() => sendMessage()}
              aria-label="Run command"
              className="w-7 h-7 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] flex items-center justify-center disabled:opacity-30 transition"
            >
              <ArrowUp size={14} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-1.5 py-0.5 rounded bg-[var(--s2)] border border-[var(--b)] text-[10px] font-mono-num text-[var(--t3)] hover:text-[var(--t1)]"
            >
              ESC
            </button>
          </div>
        </div>

        {/* Body: Quick Action Rows or Structured Responses */}
        <div className="max-h-[52vh] overflow-y-auto p-3 space-y-2.5">
          {messages.length === 0 ? (
            <div className="space-y-1">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)]">
                Quick Actions
              </div>
              {QUICK_COMMANDS.map(({ label, prompt, icon: Icon, hint }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-[8px] text-left hover:bg-[var(--s2)] transition group"
                >
                  <span className="flex items-center gap-3 text-[13px] text-[var(--t1)]">
                    <Icon size={15} className="text-[var(--t3)] group-hover:text-[var(--t1)] transition" />
                    <span>{label}</span>
                  </span>
                  <span className="flex items-center gap-2 text-[11px] font-mono-num text-[var(--t3)]">
                    <span>{hint}</span>
                    <CornerDownLeft size={12} className="opacity-0 group-hover:opacity-100 transition" />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-2.5 p-1">
              {messages.map((m, i) => {
                if (m.role === 'user') {
                  return (
                    <div key={i} className="flex items-center gap-2 text-[12px] text-[var(--t3)] px-1">
                      <span className="font-mono-num">&gt;</span>
                      <span className="font-medium text-[var(--t2)]">{m.text}</span>
                    </div>
                  );
                }
                const needsConfirm = /reply yes to confirm|yes\/no/i.test(m.text);
                const loggedTxn = /logged|deleted|updated|created/i.test(m.text);
                return (
                  <div key={i} className="rounded-[8px] bg-[var(--s2)] border border-[var(--b)] p-3.5 space-y-2.5">
                        <div className="text-[13px] leading-relaxed text-[var(--t1)] whitespace-pre-wrap font-mono-num">
                        {m.text ? (
                            m.text
                        ) : (
                            <span className="inline-flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            <Shimmer>{STATUS_PHRASES[statusIdx]}</Shimmer>
                            </span>
                        )}
                    </div>
                    {needsConfirm && !streaming && (
                      <div className="flex items-center gap-2 pt-1">
                        {['Yes', 'No', 'Cancel'].map((ans) => (
                          <button
                            key={ans}
                            type="button"
                            onClick={() => sendMessage(ans.toLowerCase())}
                            className={`px-2.5 py-1 rounded-[5px] text-[11.5px] font-semibold transition ${
                              ans === 'Yes'
                                ? 'bg-[var(--ink)] text-[var(--ink-fg)]'
                                : 'bg-[var(--s1)] border border-[var(--b)] text-[var(--t2)] hover:text-[var(--t1)]'
                            }`}
                          >
                            {ans}
                          </button>
                        ))}
                      </div>
                    )}
                    {loggedTxn && onNavigateTransactions && !streaming && (
                      <div className="pt-1 border-t border-[var(--b)] flex justify-end">
                        <button
                          type="button"
                          onClick={onNavigateTransactions}
                          className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--t2)] hover:text-[var(--t1)] transition"
                        >
                          View in Transactions <ArrowRight size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2 border-t border-[var(--b)] bg-[var(--s2)]/60 flex items-center justify-between text-[11px] text-[var(--t3)]">
          <span>Enter to run · Esc to close</span>
          <span className="font-mono-num">⌘K</span>
        </div>
      </div>
    </div>
  );
}