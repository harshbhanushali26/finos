import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { api } from '../lib/apiClient';

interface ApiKeyInfo { provider: string; masked_key: string; }

export function SettingsPage({ onRequestLogout }: { onRequestLogout: () => void }) {
  const [geminiKey, setGeminiKey] = useState('');
  const [maskedKey, setMaskedKey] = useState<string | null>(null);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [showCur, setShowCur] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [msg, setMsg] = useState('');

  const loadKeys = () => {
    api.get<ApiKeyInfo[]>('/auth/me/keys')
      .then((rows) => {
        const g = rows.find((k) => k.provider === 'gemini');
        setMaskedKey(g ? g.masked_key : null);
      })
      .catch(() => {});
  };

  useEffect(() => { loadKeys(); }, []);

  const saveKey = async () => {
    if (!geminiKey.trim()) return;
    setMsg('');
    try {
      const res = await api.put<ApiKeyInfo>('/auth/me/keys', { provider: 'gemini', api_key: geminiKey.trim() });
      setGeminiKey('');
      setMaskedKey(res.masked_key);
      setMsg('Gemini key saved');
    } catch (ex) {
      setMsg(ex instanceof Error ? ex.message : 'Failed to save key');
    }
  };

  const removeKey = async () => {
    await api.del('/auth/me/keys/gemini').catch(() => {});
    setMaskedKey(null);
    setMsg('Gemini key removed');
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await api.put('/auth/me/password', { current_password: curPw, new_password: newPw });
      setCurPw('');
      setNewPw('');
      setMsg('Password updated');
    } catch (ex) {
      setMsg(ex instanceof Error ? ex.message : 'Failed to update password');
    }
  };

  return (
    <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
      <div className="surface-card p-5 flex flex-col justify-between gap-4">
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-bold">AI API Keys (BYOK)</span>
            <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
              maskedKey ? 'bg-[rgba(16,185,129,0.14)] text-[var(--green)]' : 'bg-[rgba(245,158,11,0.14)] text-[var(--amber)]'
            }`}>
              {maskedKey ? 'Configured' : 'Missing'}
            </span>
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1">Gemini / Gemma Key (Receipt Scan)</label>
            <input type="password" value={geminiKey} onChange={(e) => setGeminiKey(e.target.value)} placeholder="AIza..." className="w-full h-10 px-3 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px]" />
            <div className="text-[11px] font-mono-num text-[var(--t3)] mt-1.5">
              {maskedKey ? `Active key: ${maskedKey}` : 'Add your own key to enable receipt scanning'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={saveKey} className="h-9 px-3.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold hover:opacity-90 transition">Save Key</button>
          {maskedKey && (
            <button type="button" onClick={removeKey} className="h-9 px-3.5 rounded-[6px] border border-[var(--b)] text-[12px] text-[var(--t2)] hover:text-[var(--t1)] transition">Remove</button>
          )}
        </div>
      </div>

      <form onSubmit={changePassword} className="surface-card p-5 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="text-[14px] font-bold">Change Password</div>
          <div className="relative">
            <input type={showCur ? 'text' : 'password'} required value={curPw} onChange={(e) => setCurPw(e.target.value)} placeholder="Current password" className="w-full h-10 px-3 pr-10 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px]" />
            <button type="button" aria-label="Toggle current password visibility" onClick={() => setShowCur(!showCur)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--t3)] hover:text-[var(--t1)]">
              {showCur ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          <div className="relative">
            <input type={showNew ? 'text' : 'password'} required minLength={8} value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="New password (min 8 chars)" className="w-full h-10 px-3 pr-10 rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[13px]" />
            <button type="button" aria-label="Toggle new password visibility" onClick={() => setShowNew(!showNew)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--t3)] hover:text-[var(--t1)]">
              {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>
        <div>
          <button type="submit" className="h-9 px-3.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold hover:opacity-90 transition">Update Password</button>
        </div>
      </form>

      <div className="md:col-span-2 surface-card p-5 flex items-center justify-between">
        <div>
          <div className="text-[13.5px] font-bold">Sign Out</div>
          <div className="text-[11.5px] text-[var(--t3)]">Clears your active session token</div>
        </div>
        <button type="button" onClick={onRequestLogout} className="h-9 px-3.5 rounded-[6px] bg-[rgba(244,63,94,0.14)] text-[var(--red)] text-[12px] font-semibold hover:opacity-90 transition">
          Logout
        </button>
      </div>

      {msg && <div className="md:col-span-2 text-[12px] text-[var(--t2)]">{msg}</div>}
    </div>
  );
}