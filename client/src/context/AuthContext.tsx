import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '@/services/api';
import axios from 'axios';

export interface User {
  id: string;
  fullName: string;
  email: string;
  role: 'VOTER' | 'ADMIN';
  voterId?: string;
  status?: string;
}

interface RegisterData {
  fullName: string;
  voterId: string;
  email: string;
  password: string;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (identifier: string, password: string, type: 'voter' | 'admin') => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    async function restoreSession() {
      try {
        const { data: res } = await api.get('/api/auth/me');
        if (!cancelled && res.success) {
          setUser(res.data as User);
        }
      } catch {
        // 401 is expected when not logged in — silently set null
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    restoreSession();
    return () => { cancelled = true; };
  }, []);

  const login = useCallback(
    async (identifier: string, password: string, type: 'voter' | 'admin') => {
      const url =
        type === 'voter' ? '/api/auth/voter/login' : '/api/auth/admin/login';
      const payload =
        type === 'voter' ? { identifier, password } : { email: identifier, password };

      const { data: res } = await api.post(url, payload);
      if (res.success) {
        setUser(res.data as User);
      }
    },
    [],
  );

  const register = useCallback(async (data: RegisterData) => {
    await api.post('/api/auth/voter/register', data);
    // Don't auto-login — caller handles redirect to login page
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Even if logout request fails, clear local state
    }
    setUser(null);
    navigate('/');
  }, [navigate]);

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: !!user,
    login,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Extract error message from API error responses
export function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error) && error.response?.data) {
    const data = error.response.data as { error?: { message?: string } };
    return data.error?.message ?? 'An unexpected error occurred';
  }
  return 'An unexpected error occurred';
}
