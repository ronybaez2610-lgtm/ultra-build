import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Card, Notice, Screen, Segmented, Sheet, Stepper, TextInput, TimeInput } from '../ui/components';
import { Icon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useCtx, useDay, useSettings, useSleepLoaded, useToday, useTz } from '../state/data';
import { removeSleep, saveSleep, updateDay } from '../lib/repo';
import { uuid } from '../lib/ids';
import { hhmm, instantAt, minutesInDay, minutesNow } from '../lib/time';
import { bedtimePlan, formatDuration, sleepSummary } from '../domain/sleep';
import { longDate, capitalize } from '../lib/format';
import type { SleepRow } from '../lib/db';

/** Una hora de dormirse después del mediodía pertenece a la noche anterior. */
const eveningToDay = (m: number) => (m >= 12 * 60 ? m - 1440 : m);

export function DayStart() {
  const [params, setParams] = useSearchParams();
  const today = useToday();
  const date = params.get('fecha') || today;
  const tz = useTz();
  const ctx = useCtx();
  const settings = useSettings();
  const day = useDay(date);
  const loadedSegments = useSleepLoaded(date);
  const segments = loadedSegments ?? [];
  const ready = day !== undefined && loadedSegments !== undefined;
  const nav = useNavigate();
  const toast = useToast();
  const dtz = day?.tz || tz;

  const mains = segments.filter((s) => s.kind === 'main');
  const primary: SleepRow | undefined = mains[0];
  const extra = segments.filter((s) => s !== primary);

  const [slept, setSlept] = useState<number | null>(null);
  const [woke, setWoke] = useState<number | null>(null);
  const [gotUp, setGotUp] = useState<number | null>(null);
  const [awake, setAwake] = useState(0);
  const [energy, setEnergy] = useState<number | null>(null);
  const [hurt, setHurt] = useState<'no' | 'si'>('no');
  const [hurtText, setHurtText] = useState('');
  const [sheet, setSheet] = useState<null | 'main' | 'nap'>(null);
  const [segStart, setSegStart] = useState<number | null>(null);
  const [segEnd, setSegEnd] = useState<number | null>(null);
  const loadedFor = useRef<string | null>(null);

  // Cargar el formulario una sola vez por fecha, cuando llegan los datos guardados.
  // Después manda lo que escribís: un guardado rápido no borra lo que ya cargaste.
  useEffect(() => {
    if (!ready) return;
    if (loadedFor.current === date) return;
    loadedFor.current = date;
    setWoke(day?.woke_at ? minutesInDay(day.woke_at, date, dtz) : primary ? minutesInDay(primary.end_at, date, dtz) : null);
    setGotUp(day?.got_up_at ? minutesInDay(day.got_up_at, date, dtz) : null);
    setSlept(primary ? minutesInDay(primary.start_at, date, dtz) : null);
    setAwake(day?.night_awake_min ?? 0);
    setEnergy(day?.energy ?? null);
    setHurt(day?.discomfort ? 'si' : 'no');
    setHurtText(day?.discomfort ?? '');
  }, [ready, day, primary, date, dtz]);

  // Atajo del ícono: «Ya me levanté».
  useEffect(() => {
    if (params.get('accion') !== 'levante' || !ctx || day === undefined) return;
    const next = new URLSearchParams(params);
    next.delete('accion');
    setParams(next, { replace: true });
    if (day?.got_up_at) return;
    const at = new Date().toISOString();
    void updateDay(ctx, date, { got_up_at: at }).then(() => {
      setGotUp(minutesInDay(at, date, dtz));
      toast.show('Listo: arrancó tu día.');
    });
  }, [params, ctx, day, date, dtz, setParams, toast]);

  async function quick(which: 'woke' | 'got_up') {
    if (!ctx) return;
    const at = new Date().toISOString();
    const m = minutesNow(date, dtz);
    if (which === 'woke') {
      setWoke(m);
      await updateDay(ctx, date, { woke_at: at });
    } else {
      setGotUp(m);
      await updateDay(ctx, date, { got_up_at: at });
      toast.show('Listo: arrancó tu día.');
    }
  }

  async function save() {
    if (!ctx) return;
    await updateDay(ctx, date, {
      woke_at: woke != null ? instantAt(date, woke, dtz) : null,
      got_up_at: gotUp != null ? instantAt(date, gotUp, dtz) : null,
      night_awake_min: awake,
      energy,
      discomfort: hurt === 'si' ? hurtText.trim() || 'Molestia sin detallar' : null,
    });
    if (slept != null && woke != null) {
      const start = instantAt(date, eveningToDay(((slept % 1440) + 1440) % 1440), dtz);
      const end = instantAt(date, woke, dtz);
      if (Date.parse(end) > Date.parse(start)) {
        await saveSleep(ctx, { id: primary?.id ?? uuid(), local_date: date, kind: 'main', start_at: start, end_at: end });
      }
    }
    toast.show(gotUp != null ? 'Guardado. Tu agenda está lista.' : 'Guardado.');
    nav(gotUp != null ? `/agenda${date !== today ? `?fecha=${date}` : ''}` : '/hoy');
  }

  async function addSegment() {
    if (!ctx || segStart == null || segEnd == null || !sheet) return;
    const startM = sheet === 'main' ? eveningToDay(segStart) : segStart;
    const start = instantAt(date, startM, dtz);
    let end = instantAt(date, segEnd, dtz);
    if (Date.parse(end) <= Date.parse(start)) end = instantAt(date, segEnd + 1440, dtz);
    await saveSleep(ctx, { id: uuid(), local_date: date, kind: sheet, start_at: start, end_at: end });
    setSheet(null);
    setSegStart(null);
    setSegEnd(null);
  }

  // Cálculo visible, como en la página 6 del documento.
  const span = slept != null && woke != null ? woke - eveningToDay(((slept % 1440) + 1440) % 1440) : null;
  const preview = useMemo(() => {
    const fromForm =
      slept != null && woke != null
        ? [{ kind: 'main' as const, start_at: instantAt(date, eveningToDay(((slept % 1440) + 1440) % 1440), dtz), end_at: instantAt(date, woke, dtz) }]
        : [];
    return sleepSummary([...fromForm, ...extra], awake);
  }, [slept, woke, extra, awake, date, dtz]);

  const wakeTarget = settings.sleep.wakeTargetMin ?? woke;
  const tonight = wakeTarget != null ? bedtimePlan(wakeTarget, settings.sleep.goalMin, settings.sleep.prepMin) : null;

  if (!ready) {
    return (
      <Screen back="/hoy" kicker="INICIO DEL DÍA" title="Empezar mi día">
        <div className="card skeleton" aria-busy="true" aria-label="Cargando" />
      </Screen>
    );
  }

  return (
    <Screen back="/hoy" kicker={date === today ? 'INICIO DEL DÍA' : capitalize(longDate(date))} title={gotUp != null ? 'Ya estoy arriba' : 'Empezar mi día'}>
      {params.get('recien') && gotUp != null && <Notice tone="ok">Listo, tu día arrancó a las {hhmm(gotUp)}. Si querés, completá cómo dormiste.</Notice>}

      {(woke == null || gotUp == null) && date === today && (
        <div className="quick two">
          <Button variant={woke == null ? 'secondary' : 'ghost'} icon="alarm" disabled={woke != null} onClick={() => quick('woke')}>
            {woke == null ? 'Me desperté' : `Despierto ${hhmm(woke)}`}
          </Button>
          <Button variant="primary" icon="sun" disabled={gotUp != null} onClick={() => quick('got_up')}>
            {gotUp == null ? 'Ya me levanté' : `Arriba ${hhmm(gotUp)}`}
          </Button>
        </div>
      )}

      {gotUp != null && woke == null && (
        <Notice>
          Falta la hora de despertar.{' '}
          <button className="link" onClick={() => setWoke(gotUp)}>
            Usar {hhmm(gotUp)} como estimación
          </button>
        </Notice>
      )}

      <Card>
        <h3>Horarios</h3>
        <div className="grid-time">
          <TimeInput label="Me dormí" value={slept != null ? ((slept % 1440) + 1440) % 1440 : null} onChange={setSlept} clearable />
          <TimeInput label="Me desperté" value={woke} onChange={setWoke} clearable />
          <TimeInput label="Me levanté" value={gotUp} onChange={setGotUp} clearable />
        </div>
        <div className="field">
          <span className="label-like">Despierto de noche</span>
          <Stepper label="Minutos despierto de noche" value={awake} onChange={setAwake} step={5} max={600} unit="min" />
        </div>

        <div className="calc">
          <div className="calc-total">
            <span className="num big-num">{preview.mainSegments ? formatDuration(preview.sleepMin) : '—'}</span>
            <span className="muted">Sueño estimado</span>
          </div>
          {span != null && span > 0 && (
            <p className="small muted">
              De {hhmm(slept!)} a {hhmm(woke!)} pasan {formatDuration(span)}.
              {awake > 0 && ` Restando ${awake} minutos despierto durante la noche, quedan ${formatDuration(Math.max(0, span - awake))}.`}
              {gotUp != null && woke != null && gotUp > woke && ` Los ${gotUp - woke} minutos hasta levantarte se registran aparte.`}
              {extra.some((e) => e.kind === 'main') && ' Se suman los otros tramos sin contar dos veces lo que se solapa.'}
            </p>
          )}
          {preview.mainSegments === 0 && <p className="small muted">Marcá cuándo te dormiste y cuándo te despertaste para estimar el sueño.</p>}
        </div>

        {extra.length > 0 && (
          <ul className="list compact">
            {extra.map((s) => (
              <li key={s.id}>
                <Icon name={s.kind === 'nap' ? 'sun' : 'moon'} size={18} />
                <span>
                  {s.kind === 'nap' ? 'Siesta' : 'Otro tramo'} · <span className="num">{hhmm(minutesInDay(s.start_at, date, dtz))}–{hhmm(minutesInDay(s.end_at, date, dtz))}</span>
                </span>
                <button className="icon-btn small" aria-label="Borrar tramo" onClick={() => removeSleep(s.id)}>
                  <Icon name="trash" size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="row gap wrap">
          <Button small variant="ghost" icon="moon" onClick={() => setSheet('main')}>
            Seguí durmiendo
          </Button>
          <Button small variant="ghost" icon="sun" onClick={() => setSheet('nap')}>
            Agregar siesta
          </Button>
        </div>
      </Card>

      <Card>
        <h3>¿Cómo te sentís?</h3>
        <div className="field">
          <span className="label-like">Energía</span>
          <Segmented
            label="Energía de 1 a 5"
            value={energy}
            onChange={setEnergy}
            options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: <span className="num">{n}</span> }))}
          />
          <div className="hint">1 = sin energía · 5 = a full</div>
        </div>
        <div className="field">
          <span className="label-like">Molestias</span>
          <Segmented
            label="Molestias"
            value={hurt}
            onChange={setHurt}
            options={[
              { value: 'no', label: 'Ninguna' },
              { value: 'si', label: 'Tengo una' },
            ]}
          />
        </div>
        {hurt === 'si' && (
          <>
            <TextInput label="Zona y movimiento" value={hurtText} onChange={setHurtText} placeholder="Ej.: rodilla derecha al bajar escaleras" />
            <Notice tone="review">Si es dolor de pecho, mareo fuerte o te desmayaste, pedí atención médica urgente.</Notice>
          </>
        )}
      </Card>

      {tonight && (
        <Card tone="sleep">
          <h3>La noche siguiente</h3>
          <p className="small">
            Para despertar a las <span className="num">{hhmm(wakeTarget!)}</span> con una meta de {formatDuration(settings.sleep.goalMin)}, conviene estar dormido a las{' '}
            <span className="num">{hhmm(tonight.asleepBy)}</span>. Con {settings.sleep.prepMin} min de preparación, empezá a las{' '}
            <span className="num">{hhmm(tonight.prepStart)}</span>.
          </p>
          <p className="small muted">Es una guía que podés cambiar en Más → Metas. Para adultos se recomiendan al menos 7 horas.</p>
        </Card>
      )}

      <div className="sticky-actions">
        <Button variant="primary" block onClick={save}>
          {gotUp != null ? 'Organizar mi día' : 'Guardar'}
        </Button>
      </div>

      <Sheet open={sheet != null} onClose={() => setSheet(null)} title={sheet === 'nap' ? 'Agregar siesta' : 'Seguí durmiendo'}>
        <p className="small muted">{sheet === 'nap' ? 'La siesta figura aparte y no cambia tu agenda.' : 'Se suma otro tramo de sueño. Lo que se solapa cuenta una sola vez.'}</p>
        <div className="grid2">
          <TimeInput label="Desde" value={segStart} onChange={setSegStart} />
          <TimeInput label="Hasta" value={segEnd} onChange={setSegEnd} />
        </div>
        <Button variant="primary" block disabled={segStart == null || segEnd == null} onClick={addSegment}>
          Agregar
        </Button>
      </Sheet>
    </Screen>
  );
}
