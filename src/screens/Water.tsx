import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Card, NumberInput, Screen, Segmented, Sheet, TimeInput } from '../ui/components';
import { Icon } from '../ui/icons';
import { useCtx, useDaySummary, useSettings, useToday, useTz } from '../state/data';
import { useQuickGlass } from './Today';
import { addDrink, removeDrink, saveDrink, saveSettings } from '../lib/repo';
import type { DrinkKind, DrinkRow } from '../lib/db';
import { fmtInt, timeOfInstant } from '../lib/format';
import { minutesInDay } from '../lib/time';
import { instantForPersonal } from '../lib/repo';
import { percent } from '../domain/water';
import { useToast } from '../ui/toast';

const KIND_LABEL: Record<DrinkKind, string> = { water: 'Agua', terere: 'Tereré', other: 'Otra bebida' };

export function Water() {
  const today = useToday();
  const s = useDaySummary(today);
  const settings = useSettings();
  const ctx = useCtx();
  const tz = useTz();
  const glass = useQuickGlass();
  const toast = useToast();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherMl, setOtherMl] = useState<number | null>(settings.water.lastOtherMl ?? 330);
  const [otherKind, setOtherKind] = useState<DrinkKind>('water');
  const [editing, setEditing] = useState<DrinkRow | null>(null);
  const [glassEdit, setGlassEdit] = useState<{ index: number; ml: number | null } | null>(null);
  const pressTimer = useRef<number | null>(null);
  const handled = useRef(false);

  // Atajo del ícono: «+250 ml»
  useEffect(() => {
    const ml = Number(params.get('sumar'));
    if (!ml || handled.current || !ctx) return;
    handled.current = true;
    const next = new URLSearchParams(params);
    next.delete('sumar');
    setParams(next, { replace: true });
    void glass(ml);
  }, [params, ctx, glass, setParams]);

  const counted = settings.water.countAll ? s.water.total : s.water.water;
  const pct = percent(counted, s.waterGoal);

  function startPress(index: number) {
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      setGlassEdit({ index, ml: settings.water.glasses[index] });
    }, 550);
  }
  function endPress(ml: number) {
    if (pressTimer.current) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
      void glass(ml);
    }
  }

  async function saveOther() {
    if (!ctx || !otherMl || otherMl <= 0) return;
    const row = await addDrink(ctx, { kind: otherKind, volume_ml: otherMl });
    await saveSettings(ctx.ownerId, { ...settings, water: { ...settings.water, lastOtherMl: otherMl } });
    setOtherOpen(false);
    toast.show(`+${fmtInt(otherMl)} ml de ${KIND_LABEL[otherKind].toLowerCase()}`, { label: 'Deshacer', run: () => void removeDrink(row.id) });
  }

  async function saveGlass() {
    if (!ctx || !glassEdit?.ml) return;
    const glasses = [...settings.water.glasses];
    glasses[glassEdit.index] = Math.round(glassEdit.ml);
    await saveSettings(ctx.ownerId, { ...settings, water: { ...settings.water, glasses } });
    setGlassEdit(null);
  }

  return (
    <Screen back="/hoy" kicker="AGUA" title="Mi botella">
      <Card tone="water" className="water-hero">
        <div className="ring" style={{ ['--p' as string]: `${Math.min(100, pct ?? 0)}` }} aria-hidden="true">
          <span className="num">{pct != null ? `${Math.min(pct, 999)} %` : '—'}</span>
        </div>
        <div>
          <div className="muted small">{s.waterGoal ? (settings.water.countAll ? 'Meta de líquidos' : 'Meta elegida de agua sola') : 'Modo solo registrar'}</div>
          <div className="big-num num">{fmtInt(counted)}</div>
          <div className="muted">{s.waterGoal ? `de ${fmtInt(s.waterGoal)} ml` : 'ml hoy'}</div>
          <button className="link small" onClick={() => nav('/mas/metas')}>
            Editar meta
          </button>
        </div>
      </Card>

      <div className="quick three" role="group" aria-label="Sumar un vaso">
        {settings.water.glasses.slice(0, 3).map((ml, i) => (
          <button
            key={i}
            className="btn btn-water"
            onPointerDown={() => startPress(i)}
            onPointerUp={() => endPress(ml)}
            onPointerLeave={() => pressTimer.current && (window.clearTimeout(pressTimer.current), (pressTimer.current = null))}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), void glass(ml))}
            aria-label={`Sumar ${ml} ml. Mantené presionado para cambiar el tamaño`}
          >
            <span className="num">+ {fmtInt(ml)}</span>
          </button>
        ))}
      </div>
      <p className="hint center">Mantené presionado un vaso para cambiar su tamaño.</p>

      <Button variant="ghost" block icon="plus" onClick={() => setOtherOpen(true)}>
        Otra cantidad o bebida
      </Button>

      <Card>
        <div className="card-head">
          <h3>Hoy</h3>
          <span className="muted small">
            Agua {fmtInt(s.water.water)} · Tereré {fmtInt(s.water.terere)} · Otras {fmtInt(s.water.other)} ml
          </span>
        </div>
        {s.drinks.length === 0 ? (
          <p className="muted small">Todavía no registraste bebidas hoy.</p>
        ) : (
          <ul className="list">
            {[...s.drinks].reverse().map((d) => (
              <li key={d.id}>
                <button className="row-btn" onClick={() => setEditing(d)}>
                  <span className="num muted">{timeOfInstant(d.occurred_at, d.tz || tz)}</span>
                  <span className="num">{fmtInt(d.volume_ml)} ml</span>
                  <span className="muted">{KIND_LABEL[d.kind]}</span>
                  <Icon name="edit" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="small muted">Tu necesidad de líquidos cambia con el calor, el ejercicio y lo que comés. La app nunca te pide tomar de golpe lo que falta.</p>

      <Sheet open={otherOpen} onClose={() => setOtherOpen(false)} title="Otra cantidad">
        <Segmented
          label="Bebida"
          value={otherKind}
          onChange={setOtherKind}
          options={(['water', 'terere', 'other'] as DrinkKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
        />
        <NumberInput label="Cantidad" unit="ml" value={otherMl} onChange={setOtherMl} min={1} max={5000} hint={otherKind === 'terere' ? 'Anotá solo lo que tomaste vos.' : undefined} />
        <Button variant="primary" block onClick={saveOther} disabled={!otherMl}>
          Sumar
        </Button>
      </Sheet>

      <Sheet open={!!glassEdit} onClose={() => setGlassEdit(null)} title="Tamaño del vaso">
        <NumberInput label="Mililitros" unit="ml" value={glassEdit?.ml ?? null} onChange={(ml) => setGlassEdit((g) => (g ? { ...g, ml } : g))} min={10} max={3000} />
        <Button variant="primary" block onClick={saveGlass}>
          Guardar
        </Button>
      </Sheet>

      {editing && <DrinkEditor drink={editing} onClose={() => setEditing(null)} />}
    </Screen>
  );
}

function DrinkEditor({ drink, onClose }: { drink: DrinkRow; onClose: () => void }) {
  const today = useToday();
  const toast = useToast();
  const [ml, setMl] = useState<number | null>(drink.volume_ml);
  const [kind, setKind] = useState<DrinkKind>(drink.kind);
  const [time, setTime] = useState<number | null>(minutesInDay(drink.occurred_at, drink.local_date, drink.tz) % 1440);

  async function save() {
    if (!ml || time == null) return;
    await saveDrink({ ...drink, volume_ml: Math.round(ml), kind, occurred_at: instantForPersonal(drink.local_date || today, time, drink.tz) });
    onClose();
  }
  async function del() {
    await removeDrink(drink.id);
    onClose();
    toast.show('Bebida borrada', { label: 'Deshacer', run: () => void saveDrink({ ...drink, deleted_at: null }) });
  }
  return (
    <Sheet open onClose={onClose} title="Editar bebida">
      <Segmented label="Bebida" value={kind} onChange={setKind} options={(['water', 'terere', 'other'] as DrinkKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
      <div className="grid2">
        <NumberInput label="Cantidad" unit="ml" value={ml} onChange={setMl} min={1} max={5000} />
        <TimeInput label="Hora" value={time} onChange={setTime} />
      </div>
      <div className="row gap">
        <Button variant="danger" icon="trash" onClick={del}>
          Borrar
        </Button>
        <Button variant="primary" block onClick={save}>
          Guardar
        </Button>
      </div>
    </Sheet>
  );
}
