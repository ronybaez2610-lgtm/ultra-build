import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Card, Notice, Screen, Segmented, Sheet, TimeInput } from '../ui/components';
import { Icon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useBlocks, useCtx, useDaySummary, useNowMin, useSettings, useToday } from '../state/data';
import { setTrainingOverride, toggleBlockSkip } from '../lib/repo';
import { addDays, hhmm, weekdayOf } from '../lib/time';
import { capitalize, weekdayName } from '../lib/format';
import { DateTime } from 'luxon';
import type { PlanItem } from '../domain/schedule';

const STATUS_LABEL: Record<string, string> = {
  done: 'Hecho',
  proposed: 'Propuesto',
  fixed: 'Protegido',
  confirmed: 'Confirmado',
  skipped: 'Saltado',
  short: 'Versión corta',
  no_slot: 'Sin hueco',
  info: '',
};

export function Agenda() {
  const [params, setParams] = useSearchParams();
  const today = useToday();
  const date = params.get('fecha') || today;
  const s = useDaySummary(date);
  const nowMin = useNowMin(date) ?? -1;
  const ctx = useCtx();
  const settings = useSettings();
  const blocks = useBlocks();
  const nav = useNavigate();
  const toast = useToast();
  const [moving, setMoving] = useState(false);
  const [moveTo, setMoveTo] = useState<number | null>(null);
  const [moveMin, setMoveMin] = useState<number>(32);

  const plan = settings.weeklyPlan[String(weekdayOf(date))];
  const skipped = blocks.filter((b) => (b.skip_dates ?? []).includes(date) && (b.on_date ? b.on_date === date : b.weekdays.includes(weekdayOf(date))));
  // Una merienda sin hueco no se dibuja en medio de otro bloque: va como nota al final.
  const noSnack = s.schedule.items.find((i) => i.kind === 'meal' && i.meal === 'merienda' && i.status === 'no_slot');
  const items = s.schedule.items.filter((i) => i !== noSnack);
  const rel = date === today ? 'HOY' : date === addDays(today, -1) ? 'AYER' : date === addDays(today, 1) ? 'MAÑANA' : date < today ? 'DÍA PASADO' : 'PRÓXIMO';
  const month = DateTime.fromISO(date).setLocale('es').toFormat('LLLL').toUpperCase();

  const go = (d: string) => {
    const next = new URLSearchParams(params);
    if (d === today) next.delete('fecha');
    else next.set('fecha', d);
    setParams(next, { replace: true });
  };

  async function training(status: 'done' | 'skipped' | 'short' | 'clear', item: PlanItem) {
    if (!ctx) return;
    if (status === 'clear') await setTrainingOverride(ctx, date, null);
    else if (status === 'done') await setTrainingOverride(ctx, date, { status: 'done', start: item.start, minutes: item.end - item.start });
    else if (status === 'skipped') await setTrainingOverride(ctx, date, { status: 'skipped' });
    else await setTrainingOverride(ctx, date, { status: 'short', start: item.start, minutes: settings.schedule.shortSessionMin });
    if (status === 'done') toast.show('¡Sesión marcada como hecha!', { label: 'Deshacer', run: () => void setTrainingOverride(ctx, date, null) });
  }

  async function confirmMove() {
    if (!ctx || moveTo == null) return;
    const short = moveMin < (plan?.minutes ?? 32);
    await setTrainingOverride(ctx, date, { status: short ? 'short' : 'moved', start: moveTo, minutes: moveMin });
    setMoving(false);
    toast.show(`Sesión movida a las ${hhmm(moveTo)}.`);
  }

  return (
    <Screen
      back="/hoy"
      kicker={`${rel} · ${month}`}
      title={`${capitalize(weekdayName(date))} ${Number(date.slice(8, 10))}`}
      actions={
        <div className="row">
          <button className="icon-btn" aria-label="Día anterior" onClick={() => go(addDays(date, -1))}>
            <Icon name="left" />
          </button>
          <button className="icon-btn" aria-label="Día siguiente" onClick={() => go(addDays(date, 1))}>
            <Icon name="right" />
          </button>
        </div>
      }
    >
      {!s.schedule.started && (
        <Card tone="action">
          <h3>La agenda espera a que te levantes</h3>
          <p className="small muted">Las comidas y el entrenamiento se calculan desde la hora real en que te levantás. Los bloques fijos ya están protegidos.</p>
          <Button variant="primary" icon="sun" onClick={() => nav(`/dia${date !== today ? `?fecha=${date}` : ''}`)}>
            {date === today ? 'Empezar mi día' : 'Cargar horarios de ese día'}
          </Button>
        </Card>
      )}

      {plan && (plan.kind === 'rest' || plan.kind === 'sport') && (
        <Notice>{plan.kind === 'rest' ? 'Hoy es día de descanso: no hay pesas planificadas.' : `Hoy toca ${plan.name}. No hay pesas planificadas.`}</Notice>
      )}

      <ol className="timeline">
        {items.map((i) => {
          const past = i.end <= nowMin && i.status !== 'done';
          return (
            <li key={i.key} className={`tl k-${i.kind} st-${i.status}${past ? ' past' : ''}`}>
              <div className="tl-time num">
                {hhmm(i.start)}
                {i.kind !== 'meal' && <small>{hhmm(i.end)}</small>}
              </div>
              <div className="tl-body">
                <div className="tl-title">
                  <strong>{i.kind === 'bed' ? i.title : i.title}</strong>
                  {STATUS_LABEL[i.status] && <span className={`badge b-${i.status}`}>{STATUS_LABEL[i.status]}</span>}
                </div>
                {i.kind === 'training' && <div className="small">{i.end - i.start} min</div>}
                {i.kind === 'bed' && (
                  <div className="small">
                    Dormido a las <span className="num">{hhmm(i.end)}</span>
                  </div>
                )}
                {i.note && <p className="tl-note">{i.note}</p>}

                {i.kind === 'training' && (
                  <div className="row gap wrap">
                    {(i.status === 'proposed' || i.status === 'short' || i.status === 'no_slot' || i.status === 'confirmed') && (
                      <>
                        <Button small variant="primary" icon="check" onClick={() => training('done', i)}>
                          Hecho
                        </Button>
                        {i.status === 'proposed' && (plan?.minutes ?? 0) > settings.schedule.shortSessionMin && (
                          <Button small variant="ghost" onClick={() => training('short', i)}>
                            {settings.schedule.shortSessionMin} min
                          </Button>
                        )}
                        <Button
                          small
                          variant="ghost"
                          icon="clock"
                          onClick={() => {
                            setMoveTo(i.start);
                            setMoveMin(i.end - i.start);
                            setMoving(true);
                          }}
                        >
                          Mover
                        </Button>
                        <Button small variant="ghost" onClick={() => training('skipped', i)}>
                          Saltar
                        </Button>
                      </>
                    )}
                    {(i.status === 'done' || i.status === 'skipped' || i.status === 'confirmed') && (
                      <Button small variant="ghost" icon="undo" onClick={() => training('clear', i)}>
                        Volver al plan
                      </Button>
                    )}
                  </div>
                )}

                {i.kind === 'meal' && i.status !== 'done' && (
                  <Button small variant="ghost" icon="plus" onClick={() => nav(`/comer/nueva?comida=${i.meal}&fecha=${date}&hora=${hhmm(i.start)}`)}>
                    Registrar
                  </Button>
                )}

                {i.kind === 'block' && (
                  <Button small variant="ghost" onClick={() => toggleBlockSkip(i.key.slice(6), date)}>
                    Hoy no hay
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {noSnack && (
        <Notice>
          Hoy no queda un hueco cómodo para la merienda entre el almuerzo y la cena.{' '}
          <button className="link" onClick={() => nav(`/comer/nueva?comida=merienda&fecha=${date}`)}>
            Registrarla igual
          </button>
        </Notice>
      )}

      {skipped.length > 0 && (
        <Card>
          <h3>Bloques que hoy no aplican</h3>
          <ul className="list compact">
            {skipped.map((b) => (
              <li key={b.id}>
                <span>
                  {b.title} · <span className="num">{hhmm(b.start_min)}–{hhmm(b.end_min)}</span>
                </span>
                <Button small variant="ghost" onClick={() => toggleBlockSkip(b.id, date)}>
                  Volver a poner
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Button variant="ghost" block icon="calendar" onClick={() => nav('/mas/horarios')}>
        Editar bloques fijos y horarios
      </Button>

      <Sheet open={moving} onClose={() => setMoving(false)} title="Mover la sesión">
        <TimeInput label="Nueva hora" value={moveTo} onChange={setMoveTo} />
        <div className="field">
          <span className="label-like">Duración</span>
          <Segmented
            label="Duración"
            value={moveMin}
            onChange={setMoveMin}
            options={[
              { value: plan?.minutes ?? 32, label: `${plan?.minutes ?? 32} min (completa)` },
              { value: settings.schedule.shortSessionMin, label: `${settings.schedule.shortSessionMin} min` },
            ]}
          />
        </div>
        <p className="small muted">El cambio solo afecta a hoy. Los avisos y el resto del plan se recalculan.</p>
        <Button variant="primary" block disabled={moveTo == null} onClick={confirmMove}>
          Confirmar
        </Button>
      </Sheet>
    </Screen>
  );
}
