import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (data: {
    full_name: string;
    email: string;
    password: string;
    confirm_password: string;
    role: 'admin' | 'customer';
    organization_name?: string;
    invite_code?: string;
    biometric_consent?: boolean;
  }) => Promise<UserProfile>;
  completeOAuthLogin: (oauthToken: string) => Promise<UserProfile | null>;
  logout: () => void;
  refreshProfile: () => Promise<UserProfile | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('eventlens_token'));
  const [loading, setLoading] = useState<boolean>(true);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    const saved = localStorage.getItem('eventlens_token');
    if (!saved) {
      setToken(null);
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const { data } = await api.get<UserProfile>('/auth/profile');
      setToken(saved);
      setUser(data);
      return data;
    } catch {
      localStorage.removeItem('eventlens_token');
      setToken(null);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (email: string, password: string) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('eventlens_token', data.access_token);
    setToken(data.access_token);
    setUser(data.user);
    return data.user as UserProfile;
  };

  const register = async (payload: Parameters<AuthContextValue['register']>[0]) => {
    const { data } = await api.post('/auth/register', payload);
    localStorage.setItem('eventlens_token', data.access_token);
    setToken(data.access_token);
    setUser(data.user);
    return data.user as UserProfile;
  };

  const completeOAuthLogin = async (oauthToken: string): Promise<UserProfile | null> => {
    localStorage.setItem('eventlens_token', oauthToken);
    setToken(oauthToken);
    setLoading(true);
    return refreshProfile();
  };

  const logout = () => {
    // Best-effort server audit log before clearing client token
    const saved = localStorage.getItem('eventlens_token');
    if (saved) {
      api.post('/auth/logout').catch(() => {});
    }
    localStorage.removeItem('eventlens_token');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, token, loading, login, register, completeOAuthLogin, logout, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
