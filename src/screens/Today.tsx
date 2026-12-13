import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Progress, Screen, Stat } from '../ui/components';
import { Icon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useCtx, useDaySummary, useNowMin, useProfile, useSettings, useToday } from '../state/data';
import { nextAction, type PlanItem } from '../domain/schedule';
import { formatDuration } from '../domain/sleep';
import { planWeek } from '../domain/calendar';
import { addDrink, removeDrink, updateDay } from '../lib/repo';
import { fmtInt, weekdayName } from '../lib/format';
import { hhmm, nowISO, weekdayOf } from '../lib/time';

export function useQuickGlass() {
  const ctx = useCtx();
  const toast = useToast();
  const lock = useRef(0);
  return async (ml: number, kind: 'water' | 'terere' | 'other' = 'water') => {
    if (!ctx) return;
    const now = Date.now();
    if (now - lock.current < 700) return; // doble toque accidental: una sola operación
    lock.current = now;
    const row = await addDrink(ctx, { kind, volume_ml: ml });
    toast.show(`+${fmtInt(ml)} ml registrados`, { label: 'Deshacer', run: () => void removeDrink(row.id) });
  };
}

function itemLabel(i: PlanItem): string {
  if (i.kind === 'training') return i.status === 'short' ? `${i.title} · versión corta` : i.title;
  return i.title;
}

export function Today() {
  const today = useToday();
  const s = useDaySummary(today);
  const nowMin = useNowMin(today) ?? 0;
  const profile = useProfile();
  const settings = useSettings();
  const ctx = useCtx();
  const nav = useNavigate();
  const glass = useQuickGlass();
  const glassMl = settings.water.glasses[1] ?? 250;

  const week = planWeek(settings.planStart, today);
  const kicker = `${weekdayName(today).toUpperCase()}${week && week <= 24 ? ` / SEMANA ${week}` : ''}`;
  const name = profile?.nickname || 'vos';
  const plan = settings.weeklyPlan[String(weekdayOf(today))];
  const next = s.schedule.started ? nextAction(s.schedule, nowMin) : null;
  const upcoming = s.schedule.items
    .filter((i) => i.end > nowMin && i.status !== 'done' && i.status !== 'skipped' && !(i.kind === 'meal' && i.status === 'no_slot'))
    .slice(0, 4);

  const waterValue = settings.water.countAll ? s.water.total : s.water.water;
  const t = s.schedule.training;
  // La tarjeta principal prioriza la sesión del día; una comida anterior aparece como «Antes».
  const pendingTraining =
    s.schedule.started && t && (t.status === 'proposed' || t.status === 'short' || t.status === 'confirmed') && t.end > nowMin ? t : null;
  const main = pendingTraining ?? next;
  const before = pendingTraining && next && next.kind === 'meal' && next.start < pendingTraining.start ? next : null;

  async function gotUpNow() {
    if (!ctx) return;
    const at = nowISO();
    await updateDay(ctx, today, { got_up_at: at, woke_at: s.day?.woke_at ?? null });
    nav('/dia?recien=1');
  }

  return (
    <Screen kicker={kicker} title={`Buenas, ${name}`} wide>
      <p className="lead">
        {s.T != null ? (
          <>
            Te levantaste a las <span className="num">{hhmm(s.T)}</span>
          </>
        ) : (
          'Todavía no empezaste el día.'
        )}
      </p>

      <div className="today-grid">
        <div className="today-main">
          {!s.schedule.started ? (
            <Card tone="action" className="hero">
              <div className="hero-kicker">Inicio del día</div>
              <h2>¿Ya estás arriba?</h2>
              <p className="muted">Al marcar «Ya me levanté» se organizan tus comidas, el entrenamiento y los avisos alrededor de tus clases.</p>
              <div className="row gap">
                <Button variant="primary" icon="sun" onClick={gotUpNow}>
                  Ya me levanté
                </Button>
                <Button variant="ghost" onClick={() => nav('/dia')}>
                  Otra hora
                </Button>
              </div>
            </Card>
          ) : main ? (
            <Card tone="action" className="hero">
              <div className="hero-kicker num">
                {hhmm(main.start)} {main.kind === 'training' ? '/ EN CASA' : ''}
              </div>
              <h2>{itemLabel(main)}</h2>
              <p className="muted">
                {main.kind === 'training'
                  ? `${main.end - main.start} min${plan?.kind === 'strength' ? ' · fuerza' : plan?.kind === 'cardio' ? ' · cardio' : ''}`
                  : main.note}
              </p>
              {main.kind === 'training' && main.note && <p className="small muted">{main.note}</p>}
              <div className="row gap wrap">
                {main.kind === 'meal' ? (
                  <Button variant="primary" icon="plus" onClick={() => nav(`/comer/nueva?comida=${main.meal}&fecha=${today}`)}>
                    Registrar {main.title.toLowerCase()}
                  </Button>
                ) : (
                  <Button variant="primary" onClick={() => nav('/agenda')}>
                    Ver mi sesión
                  </Button>
                )}
              </div>
              {before && (
                <div className="hero-before">
                  <span>
                    Antes: {before.title.toLowerCase()} a las <span className="num">{hhmm(before.start)}</span>
                  </span>
                  <button className="link small" onClick={() => nav(`/comer/nueva?comida=${before.meal}&fecha=${today}`)}>
                    Registrar
                  </button>
                </div>
              )}
            </Card>
          ) : (
            <Card tone="action" className="hero">
              <div className="hero-kicker">Hoy</div>
              <h2>Lo planificado está hecho</h2>
              {s.schedule.bed && (
                <p className="muted">
                  Para descansar bien, empezá a prepararte a las <span className="num">{hhmm(s.schedule.bed.prepStart)}</span>.
                </p>
              )}
            </Card>
          )}

          <div className="stats">
            <Stat
              label="Sesión"
              tone="action"
              onClick={() => nav('/agenda')}
              value={
                plan?.kind === 'rest'
                  ? 'Descanso'
                  : plan?.kind === 'sport'
                    ? plan.name
                    : t?.status === 'done'
                      ? 'Hecha'
                      : t?.status === 'skipped'
                        ? 'Saltada'
                        : t && s.schedule.started
                          ? hhmm(t.start)
                          : plan?.name ?? '—'
              }
              sub={plan && (plan.kind === 'strength' || plan.kind === 'cardio') ? `${plan.name} · ${t ? t.end - t.start : plan.minutes} min` : 'Sin pesas hoy'}
            />
            <Stat
              label="Agua"
              tone="water"
              onClick={() => nav('/agua')}
              value={
                s.waterGoal ? (
                  <>
                    {fmtInt(waterValue)}
                    <small> / {fmtInt(s.waterGoal)} ml</small>
                  </>
                ) : (
                  <>
                    {fmtInt(s.water.total)}
                    <small> ml</small>
                  </>
                )
              }
              sub={s.waterGoal ? <Progress value={waterValue} max={s.waterGoal} tone="water" label="Agua" /> : 'Solo registro'}
            />
            <Stat
              label="Proteína"
              tone="review"
              onClick={() => nav('/comer')}
              value={
                <>
                  {fmtInt(s.protein)}
                  <small>{s.proteinGoal ? ` / ${fmtInt(s.proteinGoal)} g` : ' g'}</small>
                </>
              }
              sub={s.proteinGoal ? <Progress value={s.protein} max={s.proteinGoal} tone="review" label="Proteína" /> : s.proteinPartial ? 'Parcial' : 'Sin meta'}
            />
            <Stat
              label="Sueño"
              tone="sleep"
              onClick={() => nav('/dia')}
              value={s.sleep.known ? formatDuration(s.sleep.sleepMin) : '—'}
              sub={s.sleep.known ? (s.day?.energy ? `Energía ${s.day.energy} de 5` : 'Estimado') : 'Registrar'}
            />
          </div>

          <div className="quick">
            <Button variant="water" icon="drop" onClick={() => glass(glassMl)}>
              + {fmtInt(glassMl)} ml
            </Button>
            <Button variant="secondary" icon="plus" onClick={() => nav(`/comer/nueva?fecha=${today}`)}>
              Comida
            </Button>
          </div>
        </div>

        <div className="today-side">
          <Card>
            <div className="card-head">
              <h3>Próximo</h3>
              <button className="link" onClick={() => nav('/agenda')}>
                Agenda <Icon name="right" size={16} />
              </button>
            </div>
            {!s.schedule.started && <p className="muted small">Tus bloques fijos de hoy:</p>}
            <ul className="mini-timeline">
              {(s.schedule.started ? upcoming : s.schedule.items).map((i) => (
                <li key={i.key} className={`k-${i.kind} st-${i.status}`}>
                  <span className="num">{hhmm(i.start)}</span>
                  <span>{itemLabel(i)}</span>
                </li>
              ))}
              {s.schedule.started && upcoming.length === 0 && <li className="muted">Nada más por hoy.</li>}
              {!s.schedule.started && s.schedule.items.length === 0 && <li className="muted">Hoy no tenés bloques fijos.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </Screen>
  );
}
