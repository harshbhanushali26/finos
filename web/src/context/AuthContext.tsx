import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getStoredToken, setUnauthorizedHandler } from '../lib/apiClient';

export interface User {
  id: number;
  username: string;
  monthly_income: number;
  currency: string;
}

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  signup: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const clearSession = () => {
    localStorage.removeItem('finos-token');
    localStorage.removeItem('finos-user');
    setUser(null);
  };

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    if (!getStoredToken()) {
      setLoading(false);
      return;
    }
    api.get<User>('/auth/me')
      .then((u) => setUser(u))
      .catch(clearSession)
      .finally(() => setLoading(false));
  }, []);

  const login = async (username: string, password: string) => {
    const res = await api.post<{ token: string }>('/auth/login', { username, password });
    localStorage.setItem('finos-token', res.token);
    const me = await api.get<User>('/auth/me');
    setUser(me);
  };

  const signup = async (username: string, password: string) => {
    const res = await api.post<{ token: string }>('/auth/signup', { username, password });
    localStorage.setItem('finos-token', res.token);
    const me = await api.get<User>('/auth/me');
    setUser(me);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // ignore if already expired
    }
    clearSession();
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}