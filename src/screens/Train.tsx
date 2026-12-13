import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, NumberInput, Notice, Screen, Segmented, Sheet, TextInput } from '../ui/components';
import { Icon } from '../ui/icons';
import { useCtx, useDaySummary, useEquipment, useSettings, useToday } from '../state/data';
import { saveSettings } from '../lib/repo';
import { hhmm, weekdayOf } from '../lib/time';
import { shortDate } from '../lib/format';
import { planWeek } from '../domain/calendar';
import { WEEKDAYS } from '../domain/defaults';
import type { TrainingKind, TrainingPlan } from '../domain/schedule';
import { barLoadouts, formatKg } from '../domain/plates';

const KIND_LABEL: Record<TrainingKind, string> = { strength: 'Fuerza', cardio: 'Cardio', sport: 'Deporte', rest: 'Descanso' };

export function useBarLoads() {
  const equipment = useEquipment();
  const bar = equipment.find((e) => e.type === 'bar');
  const plates = equipment.filter((e) => e.type === 'plate').map((p) => ({ mass_g: p.mass_g ?? 0, qty: p.quantity }));
  const collars = equipment.filter((e) => e.type === 'collar').reduce((a, c) => a + (c.mass_g ?? 0) * Math.min(2, c.quantity), 0);
  return bar ? barLoadouts(bar.mass_g ?? 0, plates, collars) : null;
}

export function Train() {
  const today = useToday();
  const s = useDaySummary(today);
  const settings = useSettings();
  const ctx = useCtx();
  const nav = useNavigate();
  const equipment = useEquipment();
  const loads = useBarLoads();
  const [editing, setEditing] = useState<{ day: number; plan: TrainingPlan } | null>(null);

  const plan = settings.weeklyPlan[String(weekdayOf(today))];
  const week = planWeek(settings.planStart, today);
  const t = s.schedule.training;

  async function savePlan() {
    if (!ctx || !editing) return;
    await saveSettings(ctx.ownerId, { ...settings, weeklyPlan: { ...settings.weeklyPlan, [String(editing.day)]: editing.plan } });
    setEditing(null);
  }

  async function setStart(date: string | null) {
    if (!ctx) return;
    await saveSettings(ctx.ownerId, { ...settings, planStart: date });
  }

  return (
    <Screen kicker={week && week <= 24 ? `PLAN DE 24 SEMANAS / SEMANA ${week}` : 'ENTRENAR'} title={plan?.name ?? 'Entrenar'}>
      <Card tone="action">
        <div className="hero-kicker">Hoy</div>
        {plan && (plan.kind === 'strength' || plan.kind === 'cardio') ? (
          <>
            <h2>
              {plan.name} · {plan.minutes} min
            </h2>
            <p className="muted small">
              {!s.schedule.started
                ? 'El horario se calcula cuando marcás «Ya me levanté».'
                : t?.status === 'done'
                  ? 'Sesión hecha. ¡Bien!'
                  : t?.status === 'skipped'
                    ? 'Hoy la saltaste.'
                    : t
                      ? `Propuesta: ${hhmm(t.start)} a ${hhmm(t.end)}.`
                      : ''}
            </p>
            <Button variant="primary" onClick={() => nav('/agenda')}>
              Ver en la agenda
            </Button>
          </>
        ) : (
          <h2>{plan?.kind === 'sport' ? `Hoy toca ${plan.name}` : 'Día de descanso'}</h2>
        )}
      </Card>

      <Notice>La sesión guiada, con series, repeticiones en reserva, descanso y montaje de discos, llega en la etapa 2. Por ahora marcá la sesión como hecha desde la agenda.</Notice>

      <Card>
        <div className="card-head">
          <h3>Mi semana</h3>
        </div>
        <ul className="list">
          {WEEKDAYS.map((d) => {
            const p = settings.weeklyPlan[String(d.n)];
            const isToday = d.n === weekdayOf(today);
            return (
              <li key={d.n}>
                <button className={`row-btn${isToday ? ' current' : ''}`} onClick={() => setEditing({ day: d.n, plan: { ...p } })}>
                  <span className="day-badge">{d.short}</span>
                  <span>
                    <strong>{p.name}</strong>
                    <small className="muted">
                      {' '}
                      · {KIND_LABEL[p.kind]}
                      {p.minutes && p.kind !== 'rest' ? ` · ${p.minutes} min` : ''}
                    </small>
                  </span>
                  <Icon name="edit" size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card>
        <h3>Plan de 24 semanas</h3>
        {settings.planStart ? (
          <p className="small">
            Empezó el <span className="num">{shortDate(settings.planStart)}</span>
            {week ? ` · vas por la semana ${week}` : ' · todavía no empezó'}. Las sesiones omitidas no se apilan.
          </p>
        ) : (
          <p className="small muted">Elegí cuándo empieza el contador de semanas.</p>
        )}
        <div className="row gap wrap">
          <Button small variant="secondary" onClick={() => setStart(today)}>
            Empezar hoy
          </Button>
          {settings.planStart && (
            <Button small variant="ghost" onClick={() => setStart(null)}>
              Pausar contador
            </Button>
          )}
        </div>
      </Card>

      <Card onClick={() => nav('/mas/equipo')}>
        <div className="card-head">
          <h3>Mi equipo</h3>
          <Icon name="right" size={18} />
        </div>
        <p className="small muted">
          {equipment.length === 0
            ? 'Cargá barra, discos y mancuernas para que la app proponga solo pesos que podés armar.'
            : loads && loads.length
              ? `Con tu barra podés armar: ${loads
                  .slice(0, 8)
                  .map((l) => formatKg(l.total_g))
                  .join(' · ')}${loads.length > 8 ? '…' : ''}`
              : `${equipment.length} elementos cargados.`}
        </p>
      </Card>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing ? WEEKDAYS[editing.day - 1].name : ''}>
        {editing && (
          <>
            <TextInput label="Nombre" value={editing.plan.name} onChange={(name) => setEditing({ ...editing, plan: { ...editing.plan, name } })} />
            <div className="field">
              <span className="label-like">Tipo</span>
              <Segmented
                label="Tipo"
                value={editing.plan.kind}
                onChange={(kind) => setEditing({ ...editing, plan: { ...editing.plan, kind } })}
                options={(Object.keys(KIND_LABEL) as TrainingKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
              />
            </div>
            {(editing.plan.kind === 'strength' || editing.plan.kind === 'cardio') && (
              <NumberInput
                label="Duración"
                unit="min"
                value={editing.plan.minutes}
                onChange={(v) => setEditing({ ...editing, plan: { ...editing.plan, minutes: v ?? 30 } })}
                min={10}
                max={180}
              />
            )}
            {editing.plan.kind === 'sport' && <p className="small muted">El horario del partido se carga como bloque fijo en Más → Horarios.</p>}
            <Button variant="primary" block onClick={savePlan}>
              Guardar
            </Button>
          </>
        )}
      </Sheet>
    </Screen>
  );
}
