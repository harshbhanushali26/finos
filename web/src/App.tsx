import { useEffect, useState } from 'react';
import {
  ArrowLeft, BarChart3, Command, Download, Inbox, LayoutDashboard, List, LogOut,
  Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, Settings, SlidersHorizontal, Sun, Target, X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LandingPage } from './components/LandingPage';
import { AuthScreen } from './components/AuthScreen';
import { ChatDrawer } from './components/ChatDrawer';
import { DashboardPage } from './pages/DashboardPage';
import { AddTransactionPage } from './pages/AddTransactionPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { StagingPage } from './pages/StagingPage';
import { BudgetPage } from './pages/BudgetPage';
import { ManagePage } from './pages/ManagePage';
import { ExportPage } from './pages/ExportPage';
import { SettingsPage } from './pages/SettingsPage';

type PageId = 'dashboard' | 'add' | 'transactions' | 'staging' | 'budget' | 'manage' | 'export' | 'settings';
type Period = 'weekly' | 'monthly' | 'yearly';

const WORKSPACE_NAV: { id: PageId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', icon: List },
  { id: 'staging', label: 'Import & Scan', icon: Inbox },
];

const CONFIG_NAV: { id: PageId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'budget', label: 'Budget', icon: Target },
  { id: 'manage', label: 'Manage', icon: SlidersHorizontal },
  { id: 'export', label: 'Export', icon: Download },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const PAGE_SUBTITLES: Partial<Record<PageId, string>> = {
  budget: 'Set monthly category spending limits and track income allocation.',
  export: 'Filter and download your ledger history as CSV, JSON, or Excel.',
  settings: 'Manage AI API keys, password security, and session preferences.',
};

function Shell() {
  const { user, loading, logout } = useAuth();
  const [authMode, setAuthMode] = useState<'login' | 'signup' | null>(null);
  const [page, setPage] = useState<PageId>('dashboard');
  const [period, setPeriod] = useState<Period>('monthly');
  const [chatOpen, setChatOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('finos-sb-col') === '1');
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [dark, setDark] = useState(() => (localStorage.getItem('finos-theme') || 'dark') === 'dark');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setChatOpen((o) => !o);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setCollapsed((c) => {
          const next = !c;
          localStorage.setItem('finos-sb-col', next ? '1' : '0');
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleSidebar = () => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem('finos-sb-col', next ? '1' : '0');
  };

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.className = next ? 'dark' : 'light';
    localStorage.setItem('finos-theme', next ? 'dark' : 'light');
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-[var(--t2)] text-sm">Loading…</div>;
  }
  if (!user) {
    return authMode ? (
      <AuthScreen initialMode={authMode} onBack={() => setAuthMode(null)} />
    ) : (
      <LandingPage onEnter={(m) => setAuthMode(m)} />
    );
  }

  const renderGroup = (title: string, items: typeof WORKSPACE_NAV) => (
    <div className="space-y-0.5">
      {!collapsed && (
        <div className="px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--t3)]">
          {title}
        </div>
      )}
      {items.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          title={collapsed ? label : undefined}
          onClick={() => { setPage(id); setMobileNav(false); }}
          className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'} py-2 rounded-[6px] text-[13px] font-medium transition ${
            page === id
              ? 'bg-[var(--s1)] text-[var(--t1)] font-semibold border border-[var(--b)]'
              : 'border border-transparent text-[var(--t2)] hover:bg-[var(--s2)] hover:text-[var(--t1)]'
          }`}
        >
          <Icon size={16} className={page === id ? 'text-[var(--t1)]' : 'text-[var(--t3)]'} />
          {!collapsed && <span>{label}</span>}
        </button>
      ))}
    </div>
  );

  const subtitle = PAGE_SUBTITLES[page];

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg)]">
      <aside
        className={`${mobileNav ? 'fixed inset-y-0 left-0 z-50 flex w-60' : `hidden md:flex ${collapsed ? 'w-16' : 'w-60'}`} flex-col bg-[var(--sb)] border-r border-[var(--b)] shrink-0 transition-all duration-200`}
      >
        <div className={`h-[56px] ${collapsed && !mobileNav ? 'px-2 justify-center' : 'px-4 justify-between'} flex items-center border-b border-[var(--b)]`}>
          {(!collapsed || mobileNav) && (
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] flex items-center justify-center shrink-0">
                <BarChart3 size={15} />
              </div>
              <span className="text-[14px] font-bold tracking-tight">FinOS</span>
            </div>
          )}
          <button
            type="button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar (⌘B)' : 'Collapse sidebar (⌘B)'}
            onClick={() => (mobileNav ? setMobileNav(false) : toggleSidebar())}
            className="p-1.5 rounded-[6px] text-[var(--t3)] hover:text-[var(--t1)] hover:bg-[var(--s2)] transition"
          >
            {mobileNav ? <X size={16} /> : collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <nav className="flex-1 p-2 space-y-3 overflow-y-auto">
          {renderGroup('Workspace', WORKSPACE_NAV)}
          {renderGroup('Configuration', CONFIG_NAV)}
        </nav>

        <div className="p-2.5 border-t border-[var(--b)] space-y-2">
          <button
            type="button"
            title="AI Assistant (⌘K)"
            onClick={() => setChatOpen(!chatOpen)}
            className={`w-full flex items-center ${collapsed && !mobileNav ? 'justify-center px-0 py-2' : 'justify-between px-3 py-2'} rounded-[8px] bg-[var(--s1)] border border-[var(--b)] hover:border-[var(--bh)] text-[12.5px] font-medium text-[var(--t1)] transition`}
          >
            {collapsed && !mobileNav ? (
              <kbd className="text-[10.5px] font-mono-num font-semibold text-[var(--t2)]">⌘K</kbd>
            ) : (
              <>
                <span className="flex items-center gap-2"><Command size={13} className="text-[var(--t3)]" /> AI Assistant</span>
                <kbd className="px-1.5 py-0.5 rounded bg-[var(--s2)] border border-[var(--b)] text-[10px] font-mono-num text-[var(--t3)]">⌘K</kbd>
              </>
            )}
          </button>

          <div className={`flex items-center ${collapsed && !mobileNav ? 'flex-col gap-2 py-1' : 'justify-between px-1.5 py-1'} text-[12px]`}>
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-full bg-[var(--ink)] text-[var(--ink-fg)] text-[11px] font-bold flex items-center justify-center shrink-0 uppercase">
                {user.username[0]}
              </div>
              {(!collapsed || mobileNav) && (
                <span className="font-medium text-[var(--t2)] truncate">{user.username}</span>
              )}
            </div>
            <button type="button" aria-label="Logout" title="Sign out" onClick={() => setConfirmLogout(true)} className="text-[var(--t3)] hover:text-[var(--red)] transition">
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="min-h-[56px] px-4 sm:px-6 py-2.5 bg-[var(--s1)] border-b border-[var(--b)] flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Open menu" onClick={() => setMobileNav(true)} className="md:hidden text-[var(--t2)]"><Menu size={18} /></button>
            <div>
              <h1 className="text-[15px] font-bold tracking-tight capitalize leading-tight">
                {page === 'add' ? 'Add Transaction' : page === 'staging' ? 'Import & Scan' : page}
              </h1>
              {subtitle && <p className="text-[11.5px] text-[var(--t3)] mt-0.5">{subtitle}</p>}
            </div>
            {page === 'dashboard' && (
              <div className="flex gap-0.5 p-0.5 rounded-[6px] bg-[var(--s2)] border border-[var(--b)]">
                {(['weekly', 'monthly', 'yearly'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`px-2.5 py-1 rounded-[4px] text-[11.5px] font-semibold ${
                      period === p ? 'bg-[var(--s1)] text-[var(--t1)] border border-[var(--b)]' : 'text-[var(--t2)]'
                    }`}
                  >
                    {p === 'weekly' ? 'Week' : p === 'monthly' ? 'Month' : 'Year'}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" aria-label="Toggle theme" onClick={toggleTheme} className="w-8 h-8 rounded-[6px] border border-[var(--b)] bg-[var(--s1)] flex items-center justify-center text-[var(--t2)] hover:text-[var(--t1)] hover:bg-[var(--s2)] transition">
              {dark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            {page === 'add' ? (
              <button
                type="button"
                onClick={() => setPage('dashboard')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-[var(--b)] bg-[var(--s1)] text-[12.5px] font-medium text-[var(--t2)] hover:text-[var(--t1)] hover:border-[var(--bh)] transition"
              >
                <ArrowLeft size={14} /> Back
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPage('add')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12.5px] font-semibold hover:opacity-90 transition"
              >
                <Plus size={14} /> Add Transaction
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          {page === 'dashboard' && <DashboardPage period={period} onViewTransactions={() => setPage('transactions')} />}
          {page === 'add' && <AddTransactionPage />}
          {page === 'transactions' && <TransactionsPage />}
          {page === 'staging' && <StagingPage />}
          {page === 'budget' && <BudgetPage />}
          {page === 'manage' && <ManagePage />}
          {page === 'export' && <ExportPage />}
          {page === 'settings' && <SettingsPage onRequestLogout={() => setConfirmLogout(true)} />}
        </main>
      </div>

      {confirmLogout && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setConfirmLogout(false)}>
          <div className="w-full max-w-sm surface-card p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="space-y-1">
              <div className="text-[15px] font-bold">Sign out of FinOS?</div>
              <p className="text-[12.5px] text-[var(--t2)]">You will need to sign in again to access your local ledger.</p>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmLogout(false)} className="px-3.5 py-1.5 rounded-[6px] border border-[var(--b)] text-[12px] font-medium text-[var(--t2)] hover:text-[var(--t1)]">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmLogout(false);
                  await logout();
                }}
                className="px-3.5 py-1.5 rounded-[6px] bg-[var(--ink)] text-[var(--ink-fg)] text-[12px] font-semibold"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      <ChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        onNavigateTransactions={() => {
          setPage('transactions');
          setChatOpen(false);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}