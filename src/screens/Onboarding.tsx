import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Chips, Field, NumberInput, Notice, Segmented, TextInput, TimeInput, Toggle } from '../ui/components';
import { Icon } from '../ui/icons';
import { useAuth } from '../state/auth';
import { useToday } from '../state/data';
import { addMeasurement, saveBlock, saveEquipment, saveProfile } from '../lib/repo';
import { uuid } from '../lib/ids';
import { deviceTz, nowISO } from '../lib/time';
import { DEFAULT_SETTINGS, OBJECTIVES, WEEKDAYS, withDefaults } from '../domain/defaults';
import { proteinGoal } from '../domain/nutrition';
import { formatKg, barLoadouts } from '../domain/plates';

interface PlateRow {
  kg: number | null;
  qty: number | null;
}

export function Onboarding() {
  const { ownerId } = useAuth();
  const today = useToday();
  const nav = useNavigate();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);

  // Paso 1
  const [nickname, setNickname] = useState('');
  const [objectives, setObjectives] = useState<string[]>(DEFAULT_SETTINGS.objectives);
  const [weight, setWeight] = useState<number | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  // Paso 2
  const [city, setCity] = useState('');
  const [hasClasses, setHasClasses] = useState(true);
  const [classDays, setClassDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [classStart, setClassStart] = useState<number | null>(18 * 60);
  const [classEnd, setClassEnd] = useState<number | null>(21 * 60);
  const [hasFutsal, setHasFutsal] = useState(true);
  const [futsalDay, setFutsalDay] = useState(6);
  const [futsalStart, setFutsalStart] = useState<number | null>(19 * 60);
  const [trainAt, setTrainAt] = useState<number | null>(16 * 60 + 35);
  const [sleepGoal, setSleepGoal] = useState(8);
  const [waterMode, setWaterMode] = useState<'track' | 'goal'>('goal');
  const [waterGoal, setWaterGoal] = useState<number | null>(1800);
  // Paso 3
  const [bar, setBar] = useState<number | null>(null);
  const [plates, setPlates] = useState<PlateRow[]>([{ kg: null, qty: 2 }]);
  const [dumbbells, setDumbbells] = useState<PlateRow[]>([]);
  const [backpack, setBackpack] = useState<number | null>(null);
  const [pullup, setPullup] = useState<'si' | 'no' | 'nose'>('nose');

  const tz = deviceTz();
  const preview =
    bar != null
      ? barLoadouts(
          Math.round(bar * 1000),
          plates.filter((p) => p.kg && p.qty).map((p) => ({ mass_g: Math.round(p.kg! * 1000), qty: p.qty! })),
        )
      : null;

  async function finish() {
    if (!ownerId || busy) return;
    setBusy(true);
    const ctx = { ownerId, tz, settings: withDefaults({}) };
    const settings = withDefaults({
      objectives,
      heightCm: height,
      proteinGoalG: weight ? proteinGoal(weight) : null,
      water: { ...DEFAULT_SETTINGS.water, mode: waterMode, goalMl: waterGoal ?? 1800 },
      sleep: { ...DEFAULT_SETTINGS.sleep, goalMin: Math.round(sleepGoal * 60) },
      schedule: { ...DEFAULT_SETTINGS.schedule, trainingPreferredMin: trainAt ?? DEFAULT_SETTINGS.schedule.trainingPreferredMin },
      planStart: today,
    });
    ctx.settings = settings;

    if (hasClasses && classStart != null && classEnd != null && classEnd > classStart && classDays.length) {
      await saveBlock(ctx, {
        id: uuid(),
        title: 'Clases',
        kind: 'class',
        weekdays: [...classDays].sort(),
        on_date: null,
        start_min: classStart,
        end_min: classEnd,
        margin_before_min: 20,
        margin_after_min: 15,
        skip_dates: [],
        active: true,
      });
    }
    if (hasFutsal && futsalStart != null) {
      await saveBlock(ctx, {
        id: uuid(),
        title: 'Futsal',
        kind: 'futsal',
        weekdays: [futsalDay],
        on_date: null,
        start_min: futsalStart,
        end_min: Math.min(1440, futsalStart + 60),
        margin_before_min: 20,
        margin_after_min: 20,
        skip_dates: [],
        active: true,
      });
    }
    if (weight) await addMeasurement(ctx, { kind: 'weight', value: weight, unit: 'kg' });
    if (height) await addMeasurement(ctx, { kind: 'height', value: height, unit: 'cm' });

    const equip = async (type: Parameters<typeof saveEquipment>[1]['type'], kg: number | null, qty = 1, meta = {}) =>
      saveEquipment(ctx, { id: uuid(), type, label: null, mass_g: kg != null ? Math.round(kg * 1000) : null, quantity: qty, meta, valid_from: today });
    if (bar != null) await equip('bar', bar);
    for (const p of plates) if (p.kg && p.qty) await equip('plate', p.kg, p.qty);
    for (const d of dumbbells) if (d.kg && d.qty) await equip('dumbbell', d.kg, d.qty);
    if (backpack) await equip('backpack', backpack);
    if (pullup !== 'nose') await equip('pullup_bar', null, 1, { fixed: pullup === 'si' });

    await saveProfile(ownerId, { nickname: nickname.trim() || null, city: city.trim() || null, tz, settings, onboarded_at: nowISO() });
    nav('/hoy', { replace: true });
  }

  const rows = (list: PlateRow[], setList: (l: PlateRow[]) => void, what: string) => (
    <>
      {list.map((p, i) => (
        <div className="row gap end" key={i}>
          <NumberInput label={`${what} (kg)`} value={p.kg} onChange={(kg) => setList(list.map((x, j) => (j === i ? { ...x, kg } : x)))} step={0.5} min={0} max={100} />
          <NumberInput label="Cantidad" value={p.qty} onChange={(qty) => setList(list.map((x, j) => (j === i ? { ...x, qty } : x)))} min={0} max={50} />
          <button className="icon-btn" aria-label="Quitar fila" onClick={() => setList(list.filter((_, j) => j !== i))}>
            <Icon name="x" />
          </button>
        </div>
      ))}
      <Button small variant="ghost" icon="plus" onClick={() => setList([...list, { kg: null, qty: 2 }])}>
        Agregar {what.toLowerCase()}
      </Button>
    </>
  );

  return (
    <div className="onboarding">
      <header className="onb-head">
        <span className="logo">UB</span>
        <div>
          <div className="kicker">PASO {step} DE 3</div>
          <h1>{step === 1 ? 'Mis objetivos' : step === 2 ? 'Mi realidad' : 'Mi equipo'}</h1>
        </div>
      </header>
      <div className="steps" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span key={n} className={n <= step ? 'on' : ''} />
        ))}
      </div>

      {step === 1 && (
        <Card>
          <TextInput label="¿Cómo te llamo?" value={nickname} onChange={setNickname} placeholder="Tu apodo" />
          <Field label="Prioridades">{() => <Chips label="Prioridades" options={OBJECTIVES.map((o) => ({ value: o.key, label: o.label }))} values={objectives} onChange={setObjectives} />}</Field>
          <div className="grid2">
            <NumberInput label="Peso aproximado" unit="kg" value={weight} onChange={setWeight} min={30} max={250} step={0.5} hint="Sirve para tu meta de proteína." />
            <NumberInput label="Estatura" unit="cm" value={height} onChange={setHeight} min={120} max={230} />
          </div>
          {weight ? (
            <p className="small muted">
              Meta inicial de proteína: {proteinGoal(weight)} g por día (1,6 g por kilo, redondeado). La podés cambiar cuando quieras.
            </p>
          ) : null}
        </Card>
      )}

      {step === 2 && (
        <>
          <Card>
            <TextInput label="Ciudad" value={city} onChange={setCity} placeholder="Tu ciudad" hint={`Zona horaria: ${tz}`} />
            <TimeInput label="Hora preferida para entrenar" value={trainAt} onChange={setTrainAt} hint="La agenda busca un hueco cerca de esa hora." />
            <div className="field">
              <span className="label-like">Meta de sueño</span>
              <Segmented label="Meta de sueño" value={sleepGoal} onChange={setSleepGoal} options={[7, 7.5, 8, 8.5, 9].map((h) => ({ value: h, label: `${String(h).replace('.', ',')} h` }))} />
            </div>
            <div className="field">
              <span className="label-like">Agua</span>
              <Segmented
                label="Agua"
                value={waterMode}
                onChange={setWaterMode}
                options={[
                  { value: 'track', label: 'Solo registrar' },
                  { value: 'goal', label: 'Meta personal' },
                ]}
              />
            </div>
            {waterMode === 'goal' && <NumberInput label="Meta de agua" unit="ml" value={waterGoal} onChange={setWaterGoal} min={250} max={6000} />}
          </Card>
          <Card>
            <Toggle label="¿Cursás?" hint="Las clases quedan como bloque protegido." checked={hasClasses} onChange={setHasClasses} />
            {hasClasses && (
              <>
                <Field label="Días de clase">{() => <Chips label="Días de clase" options={WEEKDAYS.map((d) => ({ value: d.n, label: d.short }))} values={classDays} onChange={setClassDays} />}</Field>
                <div className="grid2">
                  <TimeInput label="Desde" value={classStart} onChange={setClassStart} />
                  <TimeInput label="Hasta" value={classEnd} onChange={setClassEnd} />
                </div>
              </>
            )}
            <Toggle label="¿Jugás futsal?" checked={hasFutsal} onChange={setHasFutsal} />
            {hasFutsal && (
              <div className="grid2">
                <div className="field">
                  <label>Día</label>
                  <select value={futsalDay} onChange={(e) => setFutsalDay(Number(e.target.value))}>
                    {WEEKDAYS.map((d) => (
                      <option key={d.n} value={d.n}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <TimeInput label="Hora" value={futsalStart} onChange={setFutsalStart} />
              </div>
            )}
            <p className="small muted">Trabajo u otros bloques fijos se agregan después en Más → Horarios.</p>
          </Card>
        </>
      )}

      {step === 3 && (
        <Card>
          <Notice>Antes de proponer kilos, la app necesita saber qué podés armar. Si no estás seguro, completalo después.</Notice>
          <NumberInput label="Barra (peso sola)" unit="kg" value={bar} onChange={setBar} step={0.5} min={0} max={50} />
          <div className="label-like">Discos</div>
          {rows(plates, setPlates, 'Disco')}
          <div className="label-like">Mancuernas</div>
          {rows(dumbbells, setDumbbells, 'Mancuerna')}
          <NumberInput label="Mochila cargada" unit="kg" value={backpack} onChange={setBackpack} step={0.5} min={0} max={60} />
          <div className="field">
            <span className="label-like">Barra de dominadas fija y apta</span>
            <Segmented
              label="Barra de dominadas"
              value={pullup}
              onChange={setPullup}
              options={[
                { value: 'si', label: 'Sí' },
                { value: 'no', label: 'No tengo' },
                { value: 'nose', label: 'No sé' },
              ]}
            />
          </div>
          {preview && preview.length > 1 && (
            <p className="small">
              Con eso podés armar: <span className="num">{preview.map((l) => formatKg(l.total_g)).join(' · ')}</span>
            </p>
          )}
        </Card>
      )}

      <div className="onb-actions">
        {step > 1 && (
          <Button variant="ghost" onClick={() => setStep(step - 1)}>
            Atrás
          </Button>
        )}
        {step < 3 ? (
          <Button variant="primary" block onClick={() => setStep(step + 1)}>
            Siguiente
          </Button>
        ) : (
          <Button variant="primary" block disabled={busy} onClick={finish}>
            {busy ? 'Guardando…' : 'Empezar'}
          </Button>
        )}
      </div>
      <button className="link center-block" onClick={finish} disabled={busy}>
        Empezar sin completar
      </button>
    </div>
  );
}
