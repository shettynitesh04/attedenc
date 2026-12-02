import React, { createContext, useCallback, useContext, useState } from 'react';
import type { AuthUser } from '../types/index.ts';
import { apiClient, setInMemoryToken } from '../services/api.ts';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  token: null,
  login: async () => {},
  logout: async () => {},
  refreshUser: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiClient.post<{ token: string; user: AuthUser }>('/auth/login', { email, password });
    setInMemoryToken(data.token);
    setToken(data.token);
    setUser(data.user);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!token) return;
    const data = await apiClient.get<{ user: AuthUser }>('/auth/me');
    setUser(data.user);
  }, [token]);

  const logout = useCallback(async () => {
    try {
      if (token) await apiClient.post('/auth/logout', {});
    } catch {
      // Ignore network errors on logout
    } finally {
      setInMemoryToken(null);
      setToken(null);
      setUser(null);
    }
  }, [token]);

  return (
    <AuthContext.Provider value={{ user, token, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
