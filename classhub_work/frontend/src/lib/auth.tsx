import { createContext, useContext, useState, ReactNode } from 'react';
import { api } from './api';
import { User } from '../types';
type RegisterData = {
  name: string;
  email: string;
  password: string;
  role: string;
  username?: string;
  course?: string;
  semester?: string;
  ra?: string;
  institution?: string;
  institutionCode?: string;
  subjectName?: string;
};
type C = {
  user: User | null;
  login: (e: string, p: string, rememberMe?: boolean, challenge?: { twoFactorToken?: string; twoFactorBackupCode?: string }) => Promise<boolean>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (patch: Partial<User>) => void;
};
const AuthContext = createContext<C>({
  user: null,
  login: async () => false,
  register: async () => {},
  logout: async () => {},
  updateUser: () => {},
});
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try {
      return JSON.parse(localStorage.getItem('classhub_user') || 'null');
    } catch {
      return null;
    }
  });
  async function login(email: string, password: string, rememberMe = false, challenge?: { twoFactorToken?: string; twoFactorBackupCode?: string }) {
    const r = await api.post('/auth/login', { email, password, rememberMe, ...challenge });
    if (r.data.requireTwoFactor) return false;
    localStorage.setItem('classhub_user', JSON.stringify(r.data.user));
    setUser(r.data.user);
    return true;
  }
  async function register(data: RegisterData) {
    const r = await api.post('/auth/register', data);
    localStorage.setItem('classhub_user', JSON.stringify(r.data.user));
    setUser(r.data.user);
  }
  async function logout() {
    try {
      await api.post('/auth/logout');
    } catch {}
    localStorage.removeItem('classhub_user');
    setUser(null);
  }
  function updateUser(patch: Partial<User>) {
    setUser((previous) => {
      if (!previous) return previous;
      const next = { ...previous, ...patch };
      localStorage.setItem('classhub_user', JSON.stringify(next));
      return next;
    });
  }
  return (
    <AuthContext.Provider value={{ user, login, register, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
