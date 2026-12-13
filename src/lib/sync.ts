/**
 * Guardado local primero y sincronización con Supabase.
 * Cada cambio se escribe en IndexedDB junto con una entrada en la cola.
 * Al haber conexión: se suben los cambios (upsert por id, idempotente) y se bajan los nuevos.
 */
import { db as defaultDb, getMeta, setMeta, SYNC_TABLES, type BaseRow, type TableName, type UltraDB } from './db';
import { nowISO } from './time';

export interface BackendError {
  message: string;
  code?: string;
  status?: number;
}

export interface SyncBackend {
  upsert(table: TableName, rows: Record<string, unknown>[]): Promise<{ data: BaseRow[] | null; error: BackendError | null }>;
  pullSince(table: TableName, sinceISO: string, limit: number): Promise<{ data: BaseRow[] | null; error: BackendError | null }>;
  /** 'ok' = hay sesión válida, 'offline' = no se pudo comprobar por red, 'none' = hay que volver a entrar */
  session(): Promise<'ok' | 'offline' | 'none'>;
}

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error' | 'needs-login';

export interface SyncStatus {
  state: SyncState;
  lastSyncAt: string | null;
  lastError: string | null;
}

type Listener = (s: SyncStatus) => void;

const SERVER_FIELDS = ['created_at', 'updated_at', 'revision'];
const PAGE = 1000;
const BATCH = 100;

export function toServer(row: BaseRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k.startsWith('_') || SERVER_FIELDS.includes(k)) continue;
    out[k] = v;
  }
  return out;
}

function isTransient(err: BackendError): boolean {
  if (!err.status) return true; // sin respuesta: red caída
  return err.status >= 500 || err.status === 401 || err.status === 408 || err.status === 429;
}

export class SyncEngine {
  status: SyncStatus = { state: 'idle', lastSyncAt: null, lastError: null };
  private listeners = new Set<Listener>();
  private running = false;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  private isOnline: () => boolean;
  private auto: boolean;

  constructor(
    private backend: SyncBackend,
    private db: UltraDB = defaultDb,
    opts: { isOnline?: () => boolean; auto?: boolean } = {},
  ) {
    this.isOnline = opts.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));
    this.auto = opts.auto ?? true;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch };
    for (const l of this.listeners) l(this.status);
  }

  /** Guarda localmente y deja el cambio en la cola. */
  async save<T extends BaseRow>(table: TableName, row: T): Promise<T> {
    const t = this.db.table(table);
    let saved = row;
    await this.db.transaction('rw', t, this.db.outbox, async () => {
      const prev = (await t.get(row.id)) as BaseRow | undefined;
      saved = { ...row, updated_at: nowISO(), _dirty: 1, _lv: (prev?._lv ?? 0) + 1 };
      await t.put(saved);
      const queued = await this.db.outbox.where('[table+row_id]').equals([table, row.id]).first();
      if (queued) await this.db.outbox.update(queued.seq!, { queued_at: nowISO(), attempts: 0, failed: 0, error: null });
      else await this.db.outbox.add({ table, row_id: row.id, queued_at: nowISO(), attempts: 0, failed: 0 });
    });
    this.schedule();
    return saved;
  }

  /** Borrado lógico: el registro queda marcado y se sincroniza como cualquier cambio. */
  async remove(table: TableName, id: string): Promise<void> {
    const row = (await this.db.table(table).get(id)) as BaseRow | undefined;
    if (!row) return;
    await this.save(table, { ...row, deleted_at: nowISO() });
  }

  async restore(table: TableName, id: string): Promise<void> {
    const row = (await this.db.table(table).get(id)) as BaseRow | undefined;
    if (!row) return;
    await this.save(table, { ...row, deleted_at: null });
  }

  schedule(delay = 1200) {
    if (!this.auto) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, delay);
  }

  async run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return;
    }
    if (!this.isOnline()) {
      this.set({ state: 'offline' });
      return;
    }
    this.running = true;
    this.set({ state: 'syncing' });
    try {
      const s = await this.backend.session();
      if (s === 'none') {
        this.set({ state: 'needs-login' });
        return;
      }
      if (s === 'offline') {
        this.set({ state: 'offline' });
        return;
      }
      const pushed = await this.push();
      if (!pushed) {
        this.set({ state: this.isOnline() ? 'error' : 'offline' });
        return;
      }
      await this.pull();
      await this.push();
      const at = nowISO();
      await setMeta('lastSyncAt', at, this.db);
      this.set({ state: 'idle', lastSyncAt: at, lastError: null });
    } catch (e) {
      this.set({ state: this.isOnline() ? 'error' : 'offline', lastError: e instanceof Error ? e.message : String(e) });
    } finally {
      this.running = false;
      if (this.again) {
        this.again = false;
        this.schedule(300);
      }
    }
  }

  /** Sube la cola en orden. Devuelve false si hay que reintentar más tarde. */
  async push(): Promise<boolean> {
    const entries = (await this.db.outbox.orderBy('seq').toArray()).filter((e) => !e.failed);
    if (!entries.length) return true;
    const byTable = new Map<TableName, typeof entries>();
    for (const e of entries) {
      const list = byTable.get(e.table) ?? [];
      list.push(e);
      byTable.set(e.table, list);
    }
    for (const table of SYNC_TABLES) {
      const list = byTable.get(table);
      if (!list) continue;
      for (let i = 0; i < list.length; i += BATCH) {
        const chunk = list.slice(i, i + BATCH);
        const t = this.db.table(table);
        const rows = ((await t.bulkGet(chunk.map((e) => e.row_id))) as (BaseRow | undefined)[]).filter(
          (r): r is BaseRow => !!r,
        );
        const versions = new Map(rows.map((r) => [r.id, r._lv ?? 0]));
        if (!rows.length) {
          await this.db.outbox.bulkDelete(chunk.map((e) => e.seq!));
          continue;
        }
        const { data, error } = await this.backend.upsert(table, rows.map(toServer));
        if (error) {
          if (isTransient(error)) {
            await this.db.outbox.bulkUpdate(chunk.map((e) => ({ key: e.seq!, changes: { attempts: e.attempts + 1 } })));
            this.set({ lastError: error.message });
            return false;
          }
          await this.db.outbox.bulkUpdate(
            chunk.map((e) => ({ key: e.seq!, changes: { attempts: e.attempts + 1, failed: 1, error: error.message } })),
          );
          this.set({ lastError: error.message });
          continue;
        }
        const serverRows = data ?? [];
        await this.db.transaction('rw', t, this.db.outbox, async () => {
          for (const sr of serverRows) {
            const current = (await t.get(sr.id)) as BaseRow | undefined;
            if (current && (current._lv ?? 0) !== versions.get(sr.id)) continue; // cambió mientras subía
            await t.put({ ...sr, _dirty: 0, _lv: current?._lv ?? 0 });
            const q = await this.db.outbox.where('[table+row_id]').equals([table, sr.id]).first();
            if (q) await this.db.outbox.delete(q.seq!);
          }
        });
      }
    }
    return true;
  }

  /** Baja lo que cambió en el servidor. Un cambio local pendiente gana hasta que se sube. */
  async pull(): Promise<void> {
    const since = (await getMeta<string>('lastPulledAt', this.db)) ?? '1970-01-01T00:00:00.000Z';
    // un margen de 2 minutos cubre transacciones que terminaron fuera de orden
    const from0 = new Date(Date.parse(since) - 120_000).toISOString();
    // se compara como número: el servidor puede mandar microsegundos o '+00:00'
    let maxMs = Date.parse(since);
    for (const table of SYNC_TABLES) {
      let from = from0;
      for (let guard = 0; guard < 1000; guard++) {
        const { data, error } = await this.backend.pullSince(table, from, PAGE);
        if (error) throw new Error(error.message);
        const rows = data ?? [];
        const t = this.db.table(table);
        await this.db.transaction('rw', t, async () => {
          for (const r of rows) {
            const local = (await t.get(r.id)) as BaseRow | undefined;
            if (local?._dirty) continue;
            if (local && (local.revision ?? 0) > (r.revision ?? 0)) continue;
            await t.put({ ...r, _dirty: 0, _lv: local?._lv ?? 0 });
          }
        });
        for (const r of rows) {
          const t = r.updated_at ? Date.parse(r.updated_at) : NaN;
          if (Number.isFinite(t) && t > maxMs) maxMs = t;
        }
        if (rows.length < PAGE) break;
        const last = rows[rows.length - 1].updated_at!;
        if (last === from) break;
        from = last;
      }
    }
    await setMeta('lastPulledAt', new Date(maxMs).toISOString(), this.db);
  }

  async pendingCount(): Promise<{ pending: number; failed: number }> {
    const all = await this.db.outbox.toArray();
    return { pending: all.filter((e) => !e.failed).length, failed: all.filter((e) => e.failed).length };
  }

  /** Vuelve a intentar los cambios que el servidor rechazó. */
  async retryFailed(): Promise<void> {
    const failed = (await this.db.outbox.toArray()).filter((e) => e.failed);
    await this.db.outbox.bulkUpdate(failed.map((e) => ({ key: e.seq!, changes: { failed: 0, error: null, attempts: 0 } })));
    this.schedule(100);
  }
}
