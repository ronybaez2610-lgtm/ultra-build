import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Card, NumberInput, Screen } from '../ui/components';
import { Icon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useCtx, useMeasurements, useSettings, useToday } from '../state/data';
import { db, live } from '../lib/db';
import { addMeasurement, removeMeasurement } from '../lib/repo';
import { engine } from '../lib/backend';
import { addDays, weekdayOf } from '../lib/time';
import { fmtInt, fmtNum, shortDate } from '../lib/format';
import { formatDuration, sleepSummary } from '../domain/sleep';
import { waterTotals } from '../domain/water';
import { sumNutrients } from '../domain/nutrition';
import { WEEKDAYS } from '../domain/defaults';

export function Progress() {
  const today = useToday();
  const ctx = useCtx();
  const settings = useSettings();
  const toast = useToast();
  const weights = useMeasurements('weight');
  const [kg, setKg] = useState<number | null>(null);
  const from = addDays(today, -6);

  const rows = useLiveQuery(async () => {
    const [days, drinks, meals, sleep] = await Promise.all([
      db.days.where('local_date').between(from, today, true, true).toArray(),
      db.drinks.where('local_date').between(from, today, true, true).toArray(),
      db.meals.where('local_date').between(from, today, true, true).toArray(),
      db.sleep_segments.where('local_date').between(from, today, true, true).toArray(),
    ]);
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(from, i);
      const day = live(days).find((x) => x.local_date === d);
      const ss = sleepSummary(
        live(sleep).filter((x) => x.local_date === d),
        day?.night_awake_min ?? 0,
      );
      out.push({
        date: d,
        sleep: ss.mainSegments ? ss.sleepMin : null,
        water: waterTotals(live(drinks).filter((x) => x.local_date === d)).total,
        protein: sumNutrients(live(meals).filter((x) => x.local_date === d).flatMap((m) => m.items)).totals.protein_g,
        training: day?.overrides?.training?.status ?? null,
        plan: settings.weeklyPlan[String(weekdayOf(d))],
      });
    }
    return out.reverse();
  }, [from, today, settings.weeklyPlan]);

  const avg7 = useMemo(() => {
    const recent = weights.filter((w) => w.local_date >= from);
    if (!recent.length) return null;
    return { value: recent.reduce((a, w) => a + w.value, 0) / recent.length, n: recent.length };
  }, [weights, from]);

  async function addWeight() {
    if (!ctx || !kg) return;
    await addMeasurement(ctx, { kind: 'weight', value: kg, unit: 'kg' });
    setKg(null);
    toast.show('Peso registrado');
  }

  const days = rows ?? [];
  const sessions = days.filter((r) => r.training === 'done').length;
  const sleeps = days.filter((r) => r.sleep != null);
  const avgSleep = sleeps.length ? sleeps.reduce((a, r) => a + (r.sleep ?? 0), 0) / sleeps.length : null;

  return (
    <Screen kicker="PROGRESO" title="Últimos 7 días">
      <div className="stats">
        <div className="stat tone-action">
          <span className="stat-label">Sesiones hechas</span>
          <span className="stat-value num">{sessions}</span>
        </div>
        <div className="stat tone-sleep">
          <span className="stat-label">Sueño promedio</span>
          <span className="stat-value num">{avgSleep != null ? formatDuration(avgSleep) : '—'}</span>
          <span className="stat-sub">{sleeps.length} noches registradas</span>
        </div>
      </div>

      <Card>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col">Sueño</th>
                <th scope="col">Agua</th>
                <th scope="col">Proteína</th>
                <th scope="col">Sesión</th>
              </tr>
            </thead>
            <tbody>
              {days.map((r) => (
                <tr key={r.date} className={r.date === today ? 'current' : ''}>
                  <th scope="row">
                    {WEEKDAYS[weekdayOf(r.date) - 1].short} <span className="muted num">{shortDate(r.date)}</span>
                  </th>
                  <td className="num">{r.sleep != null ? formatDuration(r.sleep) : '—'}</td>
                  <td className="num">{r.water ? `${fmtInt(r.water)} ml` : '—'}</td>
                  <td className="num">{r.protein ? `${fmtInt(r.protein)} g` : '—'}</td>
                  <td>
                    {r.training === 'done' ? (
                      <span className="badge b-done">Hecha</span>
                    ) : r.training === 'skipped' ? (
                      <span className="badge b-skipped">Saltada</span>
                    ) : r.plan?.kind === 'rest' ? (
                      <span className="muted small">Pausa</span>
                    ) : r.plan?.kind === 'sport' ? (
                      <span className="muted small">{r.plan.name}</span>
                    ) : (
                      <span className="muted small">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">Un día sin registrar queda vacío: no se inventan datos.</p>
      </Card>

      <Card>
        <div className="card-head">
          <h3>Peso</h3>
          {avg7 && (
            <span className="small muted num">
              Media de 7 días: {fmtNum(avg7.value, 1)} kg · {avg7.n} {avg7.n === 1 ? 'registro' : 'registros'}
            </span>
          )}
        </div>
        <div className="row gap end">
          <NumberInput label="Peso de hoy" unit="kg" value={kg} onChange={setKg} min={20} max={300} step={0.1} />
          <Button variant="primary" onClick={addWeight} disabled={!kg}>
            Guardar
          </Button>
        </div>
        {weights.length > 0 && (
          <ul className="list compact">
            {weights.slice(0, 8).map((w) => (
              <li key={w.id}>
                <span className="num">{fmtNum(w.value, 1)} kg</span>
                <span className="muted small num">{shortDate(w.local_date)}</span>
                <button
                  className="icon-btn small"
                  aria-label="Borrar registro de peso"
                  onClick={async () => {
                    await removeMeasurement(w.id);
                    toast.show('Registro borrado', { label: 'Deshacer', run: () => void engine.restore('measurements', w.id) });
                  }}
                >
                  <Icon name="trash" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="small muted">El peso varía de un día a otro: mirá la media. Las fotos y los kilos por sí solos no miden cuánto músculo ganaste.</p>
      </Card>

      <p className="small muted center">Gráficos, récords y comparaciones de fuerza llegan en la etapa 3.</p>
    </Screen>
  );
}
