import type { AuthError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { BaseRow, TableName } from './db';
import { SyncEngine, type SyncBackend } from './sync';

function isNetworkAuthError(e: AuthError | null): boolean {
  if (!e) return false;
  return e.name === 'AuthRetryableFetchError' || e.status === 0 || /fetch|network/i.test(e.message);
}

export const supabaseBackend: SyncBackend = {
  async upsert(table: TableName, rows) {
    const { data, error, status } = await supabase.from(table).upsert(rows, { onConflict: 'id' }).select();
    return {
      data: (data as BaseRow[] | null) ?? null,
      error: error ? { message: error.message, code: error.code, status } : null,
    };
  },
  async pullSince(table: TableName, sinceISO: string, limit: number) {
    const { data, error, status } = await supabase
      .from(table)
      .select('*')
      .gte('updated_at', sinceISO)
      .order('updated_at', { ascending: true })
      .limit(limit);
    return {
      data: (data as BaseRow[] | null) ?? null,
      error: error ? { message: error.message, code: error.code, status } : null,
    };
  },
  async session() {
    const { data, error } = await supabase.auth.getSession();
    if (error) return isNetworkAuthError(error) ? 'offline' : 'none';
    if (!data.session) return 'none';
    const exp = (data.session.expires_at ?? 0) * 1000;
    if (exp && exp < Date.now()) {
      const r = await supabase.auth.refreshSession();
      if (r.error) return isNetworkAuthError(r.error) ? 'offline' : 'none';
    }
    return 'ok';
  },
};

export const engine = new SyncEngine(supabaseBackend);
export { isNetworkAuthError };
