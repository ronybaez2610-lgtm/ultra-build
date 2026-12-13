import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { UltraDB, type BaseRow, type DrinkRow, type TableName } from '../src/lib/db';
import { SyncEngine, type SyncBackend } from '../src/lib/sync';

const META = ['created_at', 'updated_at', 'revision'];
const strip = (r: Record<string, unknown>) => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !META.includes(k)).sort()));

/** Servidor falso con las mismas reglas que la base: revisión que solo sube si cambia el contenido. */
class FakeServer implements SyncBackend {
  tables = new Map<string, Map<string, Record<string, unknown>>>();
  online = true;
  loseNextResponse = false;
  beforeRespond: (() => Promise<void>) | null = null;
  clock = Date.parse('2026-12-15T12:00:00Z');

  private ts() {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  table(name: string) {
    if (!this.tables.has(name)) this.tables.set(name, new Map());
    return this.tables.get(name)!;
  }

  async upsert(table: TableName, rows: Record<string, unknown>[]) {
    if (!this.online) return { data: null, error: { message: 'Failed to fetch' } };
    const t = this.table(table);
    const out: BaseRow[] = [];
    for (const r of rows) {
      const prev = t.get(r.id as string);
      let row: Record<string, unknown>;
      if (!prev) row = { ...r, created_at: this.ts(), updated_at: this.ts(), revision: 1 };
      else {
        const merged = { ...prev, ...r };
        row = strip(merged) === strip(prev) ? prev : { ...merged, updated_at: this.ts(), revision: (prev.revision as number) + 1 };
      }
      t.set(r.id as string, row);
      out.push(row as unknown as BaseRow);
    }
    if (this.beforeRespond) {
      const fn = this.beforeRespond;
      this.beforeRespond = null;
      await fn();
    }
    if (this.loseNextResponse) {
      this.loseNextResponse = false;
      return { data: null, error: { message: 'Se perdió la respuesta' } };
    }
    return { data: out, error: null };
  }

  async pullSince(table: TableName, since: string, limit: number) {
    const rows = [...this.table(table).values()]
      .filter((r) => (r.updated_at as string) >= since)
      .sort((a, b) => (a.updated_at as string).localeCompare(b.updated_at as string))
      .slice(0, limit);
    return { data: rows as unknown as BaseRow[], error: null };
  }

  async session() {
    return this.online ? ('ok' as const) : ('offline' as const);
  }
}

let n = 0;
function setup() {
  const db = new UltraDB(`test-${++n}`);
  const server = new FakeServer();
  const engine = new SyncEngine(server, db, { auto: false, isOnline: () => server.online });
  return { db, server, engine };
}

const drink = (id: string, ml = 250): DrinkRow => ({
  id,
  owner_id: 'u1',
  local_date: '2026-12-15',
  occurred_at: '2026-12-15T18:10:00.000Z',
  tz: 'America/Asuncion',
  kind: 'water',
  volume_ml: ml,
  container: null,
  note: null,
});

describe('Sincronización', () => {
  it('sin señal guarda en el dispositivo y al volver la red sube una sola vez', async () => {
    const { db, server, engine } = setup();
    server.online = false;
    await engine.save('drinks', drink('d1'));
    await engine.run();
    expect(engine.status.state).toBe('offline');
    expect(await db.outbox.count()).toBe(1);

    server.online = true;
    await engine.run();
    expect(server.table('drinks').size).toBe(1);
    expect(await db.outbox.count()).toBe(0);
    const local = await db.drinks.get('d1');
    expect(local).toMatchObject({ _dirty: 0, revision: 1 });
  });

  it('B08: si se pierde la respuesta, el reintento no duplica ni cambia la revisión', async () => {
    const { server, engine } = setup();
    await engine.save('drinks', drink('d1'));
    server.loseNextResponse = true;
    await engine.run();
    expect(server.table('drinks').size).toBe(1);
    await engine.run();
    expect(server.table('drinks').size).toBe(1);
    expect(server.table('drinks').get('d1')!.revision).toBe(1);
  });

  it('un cambio hecho mientras se sincronizaba no se pierde', async () => {
    const { db, server, engine } = setup();
    await engine.save('drinks', drink('d1', 250));
    server.beforeRespond = async () => {
      const row = await db.drinks.get('d1');
      await engine.save('drinks', { ...row!, volume_ml: 500 });
    };
    await engine.push();
    expect((await db.drinks.get('d1'))!.volume_ml).toBe(500);
    expect(await db.outbox.count()).toBe(1);
    await engine.run();
    expect(server.table('drinks').get('d1')).toMatchObject({ volume_ml: 500, revision: 2 });
  });

  it('deshacer un vaso lo marca como borrado en el servidor', async () => {
    const { server, engine } = setup();
    await engine.save('drinks', drink('d1'));
    await engine.run();
    await engine.remove('drinks', 'd1');
    await engine.run();
    const r = server.table('drinks').get('d1')!;
    expect(r.deleted_at).toBeTruthy();
    expect(r.revision).toBe(2);
  });

  it('baja lo registrado en otro dispositivo, sin pisar un cambio local pendiente', async () => {
    const { db, server, engine } = setup();
    server.table('drinks').set('d2', { ...drink('d2', 300), created_at: '2026-12-15T12:00:05.000Z', updated_at: '2026-12-15T12:00:05.000Z', revision: 1 });
    server.table('drinks').set('d3', { ...drink('d3', 100), created_at: '2026-12-15T12:00:05.000Z', updated_at: '2026-12-15T12:00:05.000Z', revision: 1 });
    server.online = false;
    await engine.save('drinks', drink('d3', 999));
    await engine.pull();
    expect((await db.drinks.get('d2'))!.volume_ml).toBe(300);
    expect((await db.drinks.get('d3'))!.volume_ml).toBe(999);
  });
});
