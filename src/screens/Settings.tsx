import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Button,
  Card,
  Chips,
  Field,
  NumberInput,
  Notice,
  Screen,
  Segmented,
  Sheet,
  TextInput,
  TimeInput,
  Toggle,
} from '../ui/components';
import { Icon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useAuth } from '../state/auth';
import { useBlocks, useCtx, useEquipment, useLatestWeight, useProfile, useSettings, useSyncStatus } from '../state/data';
import { db, type BlockRow, type EquipmentRow, type EquipmentType } from '../lib/db';
import { exportAll, removeBlock, removeEquipment, saveBlock, saveEquipment, saveProfile, saveSettings } from '../lib/repo';
import { engine } from '../lib/backend';
import { uuid } from '../lib/ids';
import { deviceTz, hhmm } from '../lib/time';
import { fmtNum, relativeTime } from '../lib/format';
import { BLOCK_KINDS, OBJECTIVES, WEEKDAYS, type Settings } from '../domain/defaults';
import { proteinGoal } from '../domain/nutrition';
import { formatKg } from '../domain/plates';
import { useBarLoads } from './Train';

function useSaveSettings() {
  const ctx = useCtx();
  return (s: Settings) => (ctx ? saveSettings(ctx.ownerId, s) : Promise.resolve());
}

// ---------------- Perfil ----------------
export function ProfileSettings() {
  const profile = useProfile();
  const settings = useSettings();
  const { ownerId } = useAuth();
  const toast = useToast();
  const [nickname, setNickname] = useState('');
  const [city, setCity] = useState('');
  const [tz, setTz] = useState('');
  const [height, setHeight] = useState<number | null>(null);
  const [objectives, setObjectives] = useState<string[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    if (!profile || loaded.current) return;
    loaded.current = true;
    setNickname(profile.nickname ?? '');
    setCity(profile.city ?? '');
    setTz(profile.tz ?? deviceTz());
    setHeight(settings.heightCm);
    setObjectives(settings.objectives);
  }, [profile, settings]);

  async function save() {
    if (!ownerId) return;
    await saveProfile(ownerId, { nickname: nickname.trim() || null, city: city.trim() || null, tz: tz.trim() || deviceTz(), settings: { ...settings, heightCm: height, objectives } });
    toast.show('Perfil guardado');
  }

  return (
    <Screen back="/mas" kicker="MÁS" title="Perfil">
      <Card>
        <TextInput label="Apodo" value={nickname} onChange={setNickname} />
        <TextInput label="Ciudad" value={city} onChange={setCity} />
        <TextInput label="Zona horaria" value={tz} onChange={setTz} hint={`Este dispositivo usa ${deviceTz()}.`} />
        <NumberInput label="Estatura" unit="cm" value={height} onChange={setHeight} min={100} max={250} />
        <Field label="Objetivos">{() => <Chips label="Objetivos" options={OBJECTIVES.map((o) => ({ value: o.key, label: o.label }))} values={objectives} onChange={setObjectives} />}</Field>
      </Card>
      <Button variant="primary" block onClick={save}>
        Guardar
      </Button>
    </Screen>
  );
}

// ---------------- Metas ----------------
export function GoalsSettings() {
  const settings = useSettings();
  const save = useSaveSettings();
  const weight = useLatestWeight();
  const toast = useToast();
  const [s, setS] = useState<Settings>(settings);
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current || !settings) return;
    loaded.current = true;
    setS(settings);
  }, [settings]);

  const set = (patch: Partial<Settings>) => setS((p) => ({ ...p, ...patch }));

  return (
    <Screen back="/mas" kicker="MÁS" title="Metas">
      <Card tone="review">
        <h3>Proteína</h3>
        <NumberInput label="Meta diaria" unit="g" value={s.proteinGoalG} onChange={(v) => set({ proteinGoalG: v })} min={0} max={400} />
        {weight ? (
          <Button small variant="ghost" onClick={() => set({ proteinGoalG: proteinGoal(weight) })}>
            Calcular con {fmtNum(weight, 1)} kg × 1,6 g/kg = {proteinGoal(weight)} g
          </Button>
        ) : (
          <p className="small muted">Registrá tu peso en Progreso para calcularla (1,6 g por kilo).</p>
        )}
        <p className="small muted">Es una referencia editable para entrenamiento de fuerza. Incluye alimentos y suplementos.</p>
      </Card>

      <Card tone="water">
        <h3>Agua</h3>
        <Segmented
          label="Modo"
          value={s.water.mode}
          onChange={(mode) => set({ water: { ...s.water, mode } })}
          options={[
            { value: 'track', label: 'Solo registrar' },
            { value: 'goal', label: 'Meta personal' },
          ]}
        />
        {s.water.mode === 'goal' && (
          <>
            <NumberInput label="Meta" unit="ml" value={s.water.goalMl} onChange={(v) => set({ water: { ...s.water, goalMl: v ?? 1800 } })} min={250} max={6000} />
            <Toggle label="Contar tereré y otras bebidas en la meta" checked={s.water.countAll} onChange={(countAll) => set({ water: { ...s.water, countAll } })} />
          </>
        )}
        <div className="grid3">
          {s.water.glasses.slice(0, 3).map((g, i) => (
            <NumberInput
              key={i}
              label={`Vaso ${i + 1}`}
              unit="ml"
              value={g}
              onChange={(v) => {
                const glasses = [...s.water.glasses];
                glasses[i] = v ?? g;
                set({ water: { ...s.water, glasses } });
              }}
              min={10}
              max={3000}
            />
          ))}
        </div>
        <p className="small muted">Tu necesidad varía con el calor y el ejercicio. El vaso 2 es el del botón rápido de Hoy.</p>
      </Card>

      <Card tone="sleep">
        <h3>Sueño</h3>
        <div className="grid2">
          <NumberInput label="Meta" unit="h" step={0.5} value={s.sleep.goalMin / 60} onChange={(v) => set({ sleep: { ...s.sleep, goalMin: Math.round((v ?? 8) * 60) } })} min={4} max={12} />
          <NumberInput label="Preparación" unit="min" value={s.sleep.prepMin} onChange={(v) => set({ sleep: { ...s.sleep, prepMin: v ?? 25 } })} min={0} max={120} />
        </div>
        <TimeInput
          label="Hora objetivo de despertar"
          value={s.sleep.wakeTargetMin}
          onChange={(v) => set({ sleep: { ...s.sleep, wakeTargetMin: v } })}
          clearable
          hint="Vacío = usa la hora en que te despertaste hoy."
        />
      </Card>

      <Button
        variant="primary"
        block
        onClick={async () => {
          await save(s);
          toast.show('Metas guardadas');
        }}
      >
        Guardar
      </Button>
    </Screen>
  );
}

// ---------------- Horarios ----------------
export function ScheduleSettings() {
  const settings = useSettings();
  const save = useSaveSettings();
  const blocks = useBlocks();
  const nav = useNavigate();
  const toast = useToast();
  const [sc, setSc] = useState(settings.schedule);
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    setSc(settings.schedule);
  }, [settings.schedule]);
  const set = (patch: Partial<Settings['schedule']>) => setSc((p) => ({ ...p, ...patch }));

  return (
    <Screen back="/mas" kicker="MÁS" title="Horarios">
      <Card>
        <div className="card-head">
          <h3>Bloques fijos</h3>
          <Button small variant="secondary" icon="plus" onClick={() => nav('/mas/bloque/nuevo')}>
            Agregar
          </Button>
        </div>
        <p className="small muted">Clases, partidos o trabajo: la agenda nunca los pisa y respeta el margen de traslado.</p>
        {blocks.length === 0 ? (
          <p className="small muted">No hay bloques fijos.</p>
        ) : (
          <ul className="list">
            {blocks.map((b) => (
              <li key={b.id}>
                <button className="row-btn" onClick={() => nav(`/mas/bloque/${b.id}`)}>
                  <span>
                    <strong>{b.title}</strong>
                    <small className="muted">
                      {' '}
                      · {b.on_date ? b.on_date : WEEKDAYS.filter((d) => b.weekdays.includes(d.n)).map((d) => d.short).join(' ')} ·{' '}
                      <span className="num">
                        {hhmm(b.start_min)}–{hhmm(b.end_min)}
                      </span>
                      {!b.active ? ' · pausado' : ''}
                    </small>
                  </span>
                  <Icon name="edit" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h3>Entrenamiento</h3>
        <div className="grid2">
          <TimeInput label="Hora preferida" value={sc.trainingPreferredMin} onChange={(v) => v != null && set({ trainingPreferredMin: v })} />
          <TimeInput label="Terminar antes de" value={sc.trainingLatestEndMin} onChange={(v) => v != null && set({ trainingLatestEndMin: v })} />
          <NumberInput label="Versión corta" unit="min" value={sc.shortSessionMin} onChange={(v) => set({ shortSessionMin: v ?? 20 })} min={10} max={60} />
          <NumberInput label="Descanso después de comer" unit="min" value={sc.digestMin} onChange={(v) => set({ digestMin: v ?? 30 })} min={0} max={180} />
        </div>
      </Card>

      <Card>
        <h3>Comidas</h3>
        <div className="grid2">
          <NumberInput label="Desayuno, después de levantarte" unit="min" value={sc.breakfastOffsetMin} onChange={(v) => set({ breakfastOffsetMin: v ?? 30 })} min={0} max={240} />
          <NumberInput
            label="Almuerzo, después de levantarte"
            unit="h"
            step={0.5}
            value={sc.lunchOffsetMin / 60}
            onChange={(v) => set({ lunchOffsetMin: Math.round((v ?? 4) * 60) })}
            min={2}
            max={8}
          />
          <TimeInput label="Cena habitual" value={sc.dinnerMin} onChange={(v) => v != null && set({ dinnerMin: v })} hint="Si hay clase a esa hora, va después." />
        </div>
        <Toggle label="Proponer merienda" checked={sc.snackEnabled} onChange={(snackEnabled) => set({ snackEnabled })} />
      </Card>

      <Button
        variant="primary"
        block
        onClick={async () => {
          await save({ ...settings, schedule: sc });
          toast.show('Horarios guardados');
        }}
      >
        Guardar horarios
      </Button>
    </Screen>
  );
}

export function BlockForm() {
  const { id } = useParams();
  const ctx = useCtx();
  const nav = useNavigate();
  const toast = useToast();
  const existing = useLiveQuery(async () => (id && id !== 'nuevo' ? (await db.calendar_blocks.get(id)) ?? null : null), [id]);
  const [title, setTitle] = useState('Clases');
  const [kind, setKind] = useState<BlockRow['kind']>('class');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [start, setStart] = useState<number | null>(18 * 60);
  const [end, setEnd] = useState<number | null>(21 * 60);
  const [before, setBefore] = useState<number | null>(20);
  const [after, setAfter] = useState<number | null>(15);
  const [active, setActive] = useState(true);
  const loaded = useRef(false);

  useEffect(() => {
    if (!existing || loaded.current) return;
    loaded.current = true;
    setTitle(existing.title);
    setKind(existing.kind);
    setDays(existing.weekdays);
    setStart(existing.start_min);
    setEnd(existing.end_min);
    setBefore(existing.margin_before_min);
    setAfter(existing.margin_after_min);
    setActive(existing.active);
  }, [existing]);

  const valid = title.trim() && start != null && end != null && end > start && days.length > 0;

  async function save() {
    if (!ctx || !valid) return;
    await saveBlock(ctx, {
      id: existing?.id ?? uuid(),
      title: title.trim(),
      kind,
      weekdays: [...days].sort(),
      on_date: null,
      start_min: start!,
      end_min: end!,
      margin_before_min: before ?? 0,
      margin_after_min: after ?? 0,
      skip_dates: existing?.skip_dates ?? [],
      active,
    });
    toast.show('Bloque guardado');
    nav('/mas/horarios');
  }

  return (
    <Screen back="/mas/horarios" kicker="BLOQUE FIJO" title={existing ? 'Editar bloque' : 'Nuevo bloque'}>
      <Card>
        <TextInput label="Nombre" value={title} onChange={setTitle} />
        <div className="field">
          <span className="label-like">Tipo</span>
          <Segmented label="Tipo" value={kind} onChange={setKind} options={BLOCK_KINDS.map((k) => ({ value: k.key as BlockRow['kind'], label: k.label }))} />
        </div>
        <Field label="Días">{() => <Chips label="Días" options={WEEKDAYS.map((d) => ({ value: d.n, label: d.short }))} values={days} onChange={setDays} />}</Field>
        <div className="grid2">
          <TimeInput label="Desde" value={start} onChange={setStart} />
          <TimeInput label="Hasta" value={end} onChange={setEnd} />
          <NumberInput label="Margen antes (traslado)" unit="min" value={before} onChange={setBefore} min={0} max={240} />
          <NumberInput label="Margen después" unit="min" value={after} onChange={setAfter} min={0} max={240} />
        </div>
        <Toggle label="Activo" hint="Pausalo en vacaciones sin borrarlo." checked={active} onChange={setActive} />
        {start != null && end != null && end <= start && <Notice tone="review">La hora de fin tiene que ser posterior al inicio.</Notice>}
      </Card>
      <div className="sticky-actions row gap">
        {existing && (
          <Button
            variant="danger"
            icon="trash"
            onClick={async () => {
              await removeBlock(existing.id);
              toast.show('Bloque borrado', { label: 'Deshacer', run: () => void engine.restore('calendar_blocks', existing.id) });
              nav('/mas/horarios');
            }}
          >
            Borrar
          </Button>
        )}
        <Button variant="primary" block disabled={!valid} onClick={save}>
          Guardar
        </Button>
      </div>
    </Screen>
  );
}

// ---------------- Equipo ----------------
const EQUIP_LABEL: Record<EquipmentType, string> = {
  bar: 'Barra',
  plate: 'Discos',
  collar: 'Cierres',
  dumbbell: 'Mancuernas',
  backpack: 'Mochila',
  pullup_bar: 'Barra de dominadas',
  band: 'Banda elástica',
  other: 'Otro',
};

export function EquipmentSettings() {
  const items = useEquipment();
  const ctx = useCtx();
  const toast = useToast();
  const loads = useBarLoads();
  const [edit, setEdit] = useState<EquipmentRow | null>(null);

  const blank = (type: EquipmentType): EquipmentRow => ({
    id: uuid(),
    owner_id: ctx?.ownerId ?? '',
    type,
    label: null,
    mass_g: null,
    quantity: type === 'plate' || type === 'dumbbell' || type === 'collar' ? 2 : 1,
    meta: {},
    valid_from: null,
  });

  async function save() {
    if (!ctx || !edit) return;
    await saveEquipment(ctx, edit);
    setEdit(null);
    toast.show('Equipo guardado');
  }

  const order: EquipmentType[] = ['bar', 'plate', 'collar', 'dumbbell', 'backpack', 'pullup_bar', 'band', 'other'];
  const hasBar = items.some((i) => i.type === 'bar');

  return (
    <Screen back="/mas" kicker="MÁS" title="Mi equipo">
      <p className="small muted">El inventario convierte una recomendación en un peso que realmente podés armar. Los pesos se guardan en gramos exactos.</p>
      {loads && loads.length > 0 && (
        <Card tone="action">
          <h3>Pesos que podés armar con la barra</h3>
          <p className="num">{loads.map((l) => formatKg(l.total_g)).join(' · ')}</p>
          <p className="small muted">Solo montajes simétricos: un disco suelto no cuenta.</p>
        </Card>
      )}
      {!hasBar && <Notice>Antes de asignar kilos, completá el inventario o usá variantes con peso corporal.</Notice>}

      {order.map((type) => {
        const list = items.filter((i) => i.type === type);
        if (!list.length) return null;
        return (
          <Card key={type}>
            <h3>{EQUIP_LABEL[type]}</h3>
            <ul className="list">
              {list.map((i) => (
                <li key={i.id}>
                  <button className="row-btn" onClick={() => setEdit(i)}>
                    <span>
                      {i.label || EQUIP_LABEL[i.type]}
                      {i.mass_g != null && <span className="num"> · {formatKg(i.mass_g)}</span>}
                      {(type === 'plate' || type === 'dumbbell' || type === 'collar') && <span className="muted"> × {i.quantity}</span>}
                      {type === 'pullup_bar' && <span className="muted"> · {i.meta?.fixed === true ? 'fija y apta' : i.meta?.fixed === false ? 'no apta' : 'sin confirmar'}</span>}
                    </span>
                    <Icon name="edit" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}

      <Card>
        <h3>Agregar</h3>
        <div className="chips">
          {order.map((t) => (
            <button key={t} className="chip" onClick={() => setEdit(blank(t))}>
              <Icon name="plus" size={16} /> {EQUIP_LABEL[t]}
            </button>
          ))}
        </div>
      </Card>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit ? EQUIP_LABEL[edit.type] : ''}>
        {edit && (
          <>
            <TextInput label="Nombre (opcional)" value={edit.label ?? ''} onChange={(label) => setEdit({ ...edit, label: label || null })} />
            {edit.type !== 'pullup_bar' && edit.type !== 'band' && (
              <NumberInput
                label={edit.type === 'dumbbell' ? 'Peso por mano' : edit.type === 'plate' ? 'Peso de cada disco' : edit.type === 'backpack' ? 'Peso de la mochila cargada' : 'Peso'}
                unit="kg"
                step={0.5}
                value={edit.mass_g != null ? edit.mass_g / 1000 : null}
                onChange={(v) => setEdit({ ...edit, mass_g: v != null ? Math.round(v * 1000) : null })}
                min={0}
                max={500}
              />
            )}
            {(edit.type === 'plate' || edit.type === 'dumbbell' || edit.type === 'collar' || edit.type === 'other' || edit.type === 'band') && (
              <NumberInput label="Cantidad" value={edit.quantity} onChange={(v) => setEdit({ ...edit, quantity: Math.max(0, Math.round(v ?? 0)) })} min={0} max={100} />
            )}
            {edit.type === 'pullup_bar' && (
              <div className="field">
                <span className="label-like">¿Es fija y apta para colgarte?</span>
                <Segmented
                  label="Barra de dominadas"
                  value={edit.meta?.fixed === true ? 'si' : edit.meta?.fixed === false ? 'no' : 'nose'}
                  onChange={(v) => setEdit({ ...edit, meta: { ...edit.meta, fixed: v === 'si' ? true : v === 'no' ? false : null } })}
                  options={[
                    { value: 'si', label: 'Sí' },
                    { value: 'no', label: 'No' },
                    { value: 'nose', label: 'No sé' },
                  ]}
                />
              </div>
            )}
            <div className="row gap">
              {items.some((i) => i.id === edit.id) && (
                <Button
                  variant="danger"
                  icon="trash"
                  onClick={async () => {
                    await removeEquipment(edit.id);
                    setEdit(null);
                  }}
                >
                  Borrar
                </Button>
              )}
              <Button variant="primary" block onClick={save}>
                Guardar
              </Button>
            </div>
          </>
        )}
      </Sheet>
    </Screen>
  );
}

// ---------------- Datos ----------------
export function DataSettings() {
  const sync = useSyncStatus();
  const { logout } = useAuth();
  const toast = useToast();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  async function download() {
    const json = await exportAll();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ultra-build-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.show('Exportación lista');
  }

  const stateText =
    sync.failed > 0
      ? 'Requiere revisión: el servidor rechazó algunos cambios.'
      : sync.state === 'needs-login'
        ? 'La sesión venció: cerrá sesión y volvé a entrar para sincronizar.'
        : sync.state === 'offline'
          ? 'Sin conexión: todo queda guardado en este dispositivo.'
          : sync.pending > 0
            ? 'Guardado en este dispositivo, falta sincronizar.'
            : sync.state === 'syncing'
              ? 'Sincronizando…'
              : sync.state === 'error'
                ? 'No se pudo sincronizar todavía. Se reintenta solo.'
                : 'Sincronizado.';

  return (
    <Screen back="/mas" kicker="MÁS" title="Datos">
      <Card>
        <h3>Sincronización</h3>
        <p>{stateText}</p>
        <p className="small muted">
          Última sincronización: {relativeTime(sync.lastSyncAt)} · Pendientes: {sync.pending}
          {sync.failed ? ` · Rechazados: ${sync.failed}` : ''}
        </p>
        {sync.lastError && sync.state !== 'idle' && <p className="small muted">Detalle: {sync.lastError}</p>}
        <div className="row gap wrap">
          <Button variant="secondary" icon="sync" onClick={() => engine.run()}>
            Sincronizar ahora
          </Button>
          {sync.failed > 0 && (
            <Button variant="ghost" onClick={() => engine.retryFailed()}>
              Reintentar rechazados
            </Button>
          )}
        </div>
        {persisted === false && (
          <Button
            small
            variant="ghost"
            onClick={async () => {
              const ok = await navigator.storage?.persist?.();
              setPersisted(!!ok);
              toast.show(ok ? 'El navegador va a conservar los datos de la app.' : 'El navegador no aceptó conservarlos; igual se sincronizan.');
            }}
          >
            Pedir al navegador que conserve los datos
          </Button>
        )}
      </Card>

      <Card>
        <h3>Tus datos</h3>
        <p className="small muted">Exportá todo en un archivo JSON. Las fotos todavía no existen en esta etapa.</p>
        <Button variant="secondary" icon="download" onClick={download}>
          Exportar mis datos
        </Button>
      </Card>

      <Card>
        <h3>Cerrar sesión</h3>
        <p className="small muted">Se borran los datos guardados en este dispositivo. En la nube quedan intactos.</p>
        <Button variant="danger" icon="logout" onClick={() => setConfirm(true)}>
          Cerrar sesión
        </Button>
      </Card>

      <Sheet open={confirm} onClose={() => setConfirm(false)} title="¿Cerrar sesión?">
        {sync.pending + sync.failed > 0 ? (
          <Notice tone="review">
            Hay {sync.pending + sync.failed} cambios que todavía no llegaron a la nube. Si cerrás sesión ahora, se pierden. Conectate y sincronizá primero.
          </Notice>
        ) : (
          <p>Tus datos están sincronizados.</p>
        )}
        <div className="row gap">
          <Button variant="ghost" block onClick={() => setConfirm(false)}>
            Cancelar
          </Button>
          <Button variant="danger" block onClick={() => logout()}>
            Cerrar sesión
          </Button>
        </div>
      </Sheet>
    </Screen>
  );
}
