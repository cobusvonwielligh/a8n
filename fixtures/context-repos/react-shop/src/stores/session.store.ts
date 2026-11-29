import { create } from 'zustand';
import { apiFetch } from '../api/client';

export interface SessionUser { id: string; email: string }

interface SessionState {
  user: SessionUser | null;
  login: (email: string, passphrase: string) => Promise<void>;
  logout: () => void;
}

export const useSessionStore = create<SessionState>()((set) => ({
  user: null,
  login: async (email, passphrase) => set({ user: await apiFetch<SessionUser>('/login', { method: 'POST', body: JSON.stringify({ email, passphrase }) }) }),
  logout: () => set({ user: null }),
}));
