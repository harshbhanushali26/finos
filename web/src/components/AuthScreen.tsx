import { useState, type FormEvent } from 'react';
import { ArrowLeft, BarChart3, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthScreen({
  initialMode = 'login',
  onBack,
}: {
  initialMode?: 'login' | 'signup';
  onBack: () => void;
}) {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const pwStrength = (() => {
    if (!password) return 0;
    let score = 0;
    if (password.length >= 8) score += 1;
    if (/[A-Z]/.test(password) && /[0-9]/.test(password)) score += 1;
    if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;
    return score;
  })();

  const passwordsMatch = !confirm || password === confirm;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!username.trim() || !password) return setErr('Username and password are required');
    if (mode === 'signup' && password !== confirm) return setErr('Passwords do not match');
    setBusy(true);
    try {
      if (mode === 'login') await login(username.trim(), password);
      else await signup(username.trim(), password);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] overflow-hidden">
      <div className="absolute inset-0 masked-dot-grid opacity-35 pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] bg-[radial-gradient(circle,rgba(255,255,255,0.05),transparent_65%)] pointer-events-none" />

      <div className="relative w-full max-w-[390px] surface-card p-6 sm:p-7 space-y-5">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-[12px] text-[var(--t3)] hover:text-[var(--t1)] transition">
          <ArrowLeft size={13} /> Back to overview
        </button>

        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] flex items-center justify-center">
            <BarChart3 size={16} />
          </div>
          <div>
            <h1 className="text-[17px] font-bold tracking-tight">{mode === 'login' ? 'Sign in to FinOS' : 'Create FinOS account'}</h1>
            <p className="text-[11.5px] text-[var(--t3)]">Personal Finance Workspace</p>
          </div>
        </div>

        {/* Crisp Segmented Pill Toggle */}
        <div className="grid grid-cols-2 gap-1 bg-[var(--s2)] border border-[var(--b)] p-1 rounded-lg">
          {(['login', 'signup'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => { setMode(tab); setErr(''); }}
              className={`py-1.5 rounded-[6px] text-[12.5px] font-semibold transition ${
                mode === tab
                  ? 'bg-[var(--s1)] text-[var(--t1)] shadow-sm border border-[var(--b)]'
                  : 'text-[var(--t3)] hover:text-[var(--t2)]'
              }`}
            >
              {tab === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--t2)] mb-1.5">Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
              autoComplete="username"
              className="w-full px-3 py-2 text-[13px] rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[var(--t1)] placeholder:text-[var(--t3)] focus:outline-none focus:border-[var(--bh)] focus:ring-2 focus:ring-white/10 transition"
            />
          </div>

          <div className="relative">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--t2)] mb-1.5">Password</label>
            <input
              type={showPw ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              className="w-full px-3 py-2 pr-10 text-[13px] rounded-[6px] bg-[var(--s2)] border border-[var(--b)] text-[var(--t1)] placeholder:text-[var(--t3)] focus:outline-none focus:border-[var(--bh)] focus:ring-2 focus:ring-white/10 transition"
            />
            <button
              type="button"
              aria-label="Toggle password visibility"
              onClick={() => setShowPw(!showPw)}
              className="absolute right-2.5 bottom-2 text-[var(--t3)] hover:text-[var(--t1)]"
            >
              {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>

          {mode === 'signup' && (
            <>
              {password.length > 0 && (
                <div className="flex items-center gap-2">
                  <div className="flex-1 grid grid-cols-3 gap-1">
                    {[1, 2, 3].map((lvl) => (
                      <div
                        key={lvl}
                        className={`h-1 rounded-full transition ${
                          pwStrength >= lvl
                            ? pwStrength === 1 ? 'bg-[var(--red)]' : pwStrength === 2 ? 'bg-[var(--amber)]' : 'bg-[var(--green)]'
                            : 'bg-[var(--s3)]'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[10.5px] font-medium text-[var(--t3)]">
                    {pwStrength <= 1 ? 'Weak' : pwStrength === 2 ? 'Fair' : 'Strong'}
                  </span>
                </div>
              )}

              <div className="relative">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--t2)] mb-1.5">Confirm Password</label>
                <input
                  type={showConfirm ? 'text' : 'password'}
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repeat password"
                  autoComplete="new-password"
                  className={`w-full px-3 py-2 pr-10 text-[13px] rounded-[6px] bg-[var(--s2)] border text-[var(--t1)] placeholder:text-[var(--t3)] focus:outline-none focus:ring-2 transition ${
                    !passwordsMatch ? 'border-[var(--red)] focus:ring-rose-500/20' : 'border-[var(--b)] focus:border-[var(--bh)] focus:ring-white/10'
                  }`}
                />
                <button
                  type="button"
                  aria-label="Toggle confirm password visibility"
                  onClick={() => setShowConfirm(!showConfirm)}
                  className="absolute right-2.5 bottom-2 text-[var(--t3)] hover:text-[var(--t1)]"
                >
                  {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {!passwordsMatch && <div className="text-[11px] text-[var(--red)]">Passwords do not match</div>}
            </>
          )}

          {err && <div className="text-[12px] text-[var(--red)]">{err}</div>}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[13px] font-semibold hover:opacity-90 disabled:opacity-50 transition"
          >
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}