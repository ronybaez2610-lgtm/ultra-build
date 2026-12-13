import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { engine, isNetworkAuthError } from '../lib/backend';
import { getMeta, setMeta } from '../lib/db';
import { wipeLocal } from '../lib/repo';
import { USER_DOMAIN } from '../config';

type Status = 'loading' | 'signed-out' | 'ready';

interface AuthValue {
  status: Status;
  ownerId: string | null;
  login: (user: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function toEmail(user: string): string {
  const u = user.trim().toLowerCase();
  return u.includes('@') ? u : `${u}@${USER_DOMAIN}`;
}

function translate(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Usuario o contraseña incorrectos.';
  if (/email not confirmed/i.test(message)) return 'La cuenta no está confirmada. Creala desde Supabase con «Auto Confirm User».';
  if (/fetch|network/i.test(message)) return 'No hay conexión. Para entrar la primera vez hace falta internet.';
  if (/rate limit/i.test(message)) return 'Demasiados intentos. Esperá un momento y probá de nuevo.';
  return message;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [ownerId, setOwnerId] = useState<string | null>(null);

  const becomeOwner = useCallback(async (uid: string) => {
    const { data, error } = await supabase.rpc('claim_ownership');
    if (error) throw new Error(translate(error.message));
    if (data !== true) {
      await supabase.auth.signOut({ scope: 'local' });
      throw new Error('Esta app es privada y pertenece a otra cuenta.');
    }
    const prev = await getMeta<string>('owner_id');
    if (prev && prev !== uid) await wipeLocal();
    await setMeta('owner_id', uid);
    try {
      await engine.pull();
    } catch {
      // si falla, se completa en la próxima sincronización
    }
    setOwnerId(uid);
    setStatus('ready');
    void engine.run();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await getMeta<string>('owner_id');
      if (saved) {
        // Abre al instante con lo guardado; la sesión se revisa al sincronizar.
        if (!cancelled) {
          setOwnerId(saved);
          setStatus('ready');
        }
        void engine.run();
        return;
      }
      const { data, error } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session && !error) {
        try {
          await becomeOwner(data.session.user.id);
        } catch {
          setStatus('signed-out');
        }
      } else {
        setStatus('signed-out');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [becomeOwner]);

  useEffect(() => {
    const onOnline = () => engine.schedule(200);
    const onVisible = () => document.visibilityState === 'visible' && engine.schedule(400);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    const every = window.setInterval(() => engine.schedule(0), 60_000);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(every);
    };
  }, []);

  const login = useCallback(
    async (user: string, password: string) => {
      const { data, error } = await supabase.auth.signInWithPassword({ email: toEmail(user), password });
      if (error) throw new Error(isNetworkAuthError(error) ? translate('network') : translate(error.message));
      await becomeOwner(data.user.id);
    },
    [becomeOwner],
  );

  const logout = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    await wipeLocal();
    setOwnerId(null);
    setStatus('signed-out');
  }, []);

  const value = useMemo(() => ({ status, ownerId, login, logout }), [status, ownerId, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth fuera de AuthProvider');
  return v;
}
