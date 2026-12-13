import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Card, Progress, Screen, Toggle } from '../ui/components';
import { Icon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useCtx, useDaySummary, useNowMin, useSettings, useToday } from '../state/data';
import { db, live, type MealRow } from '../lib/db';
import { removeMeal, saveMeal, saveSettings } from '../lib/repo';
import { addDays, nowISO } from '../lib/time';
import { uuid } from '../lib/ids';
import { fmtInt, fmtNum, timeOfInstant } from '../lib/format';
import { remainingProtein, sumNutrients } from '../domain/nutrition';
import { MEAL_NAMES, type MealLabel } from '../domain/schedule';

export function mealSummary(m: MealRow): string {
  return m.items.map((i) => i.name).join(', ') || 'Sin detalle';
}

export function useRecentMeals(days = 21): MealRow[] {
  const today = useToday();
  return (
    useLiveQuery(async () => {
      const rows = live(await db.meals.where('local_date').between(addDays(today, -days), today, true, true).toArray()).sort((a, b) =>
        b.occurred_at.localeCompare(a.occurred_at),
      );
      const seen = new Set<string>();
      const out: MealRow[] = [];
      for (const m of rows) {
        const sig = `${m.label}|${m.items.map((i) => `${i.name}:${i.qty}${i.unit}`).join(',')}`;
        if (!m.items.length || seen.has(sig)) continue;
        seen.add(sig);
        out.push(m);
      }
      return out;
    }, [today, days]) ?? []
  );
}

export function Eat() {
  const today = useToday();
  const s = useDaySummary(today);
  const settings = useSettings();
  const ctx = useCtx();
  const nav = useNavigate();
  const toast = useToast();
  const recents = useRecentMeals().slice(0, 4);

  const totals = useMemo(() => sumNutrients(s.meals.flatMap((m) => m.items)), [s.meals]);
  const goal = s.proteinGoal;
  const nowMin = useNowMin(today) ?? 0;
  const order: MealLabel[] = ['desayuno', 'almuerzo', 'merienda', 'cena'];
  // Solo las comidas que todavía quedan por delante en la agenda de hoy.
  const pending = s.schedule.started
    ? s.schedule.items.filter((i) => i.kind === 'meal' && i.status === 'proposed' && i.end > nowMin).map((i) => i.meal as MealLabel)
    : order.filter((l) => !s.meals.some((m) => m.label === l) && (l !== 'merienda' || settings.schedule.snackEnabled));
  const plan = goal ? remainingProtein(goal, s.protein, pending) : null;

  async function repeat(m: MealRow) {
    if (!ctx) return;
    const row = await saveMeal(ctx, { id: uuid(), label: m.label, occurred_at: nowISO(), items: m.items.map((i) => ({ ...i, id: uuid() })), note: null });
    toast.show(`${MEAL_NAMES[m.label]} registrado`, { label: 'Deshacer', run: () => void removeMeal(row.id) });
  }

  return (
    <Screen kicker="COMIDAS" title={goal ? (plan && plan.remaining > 0 ? `Quedan ${fmtInt(plan.remaining)} g` : 'Meta de proteína cumplida') : 'Lo que comí hoy'}>
      <Card tone="review">
        <div className="card-head">
          <span>Proteína{goal ? ' para tu meta de hoy' : ''}</span>
          <span className="num">
            {fmtNum(s.protein, 0)}
            {goal ? ` de ${fmtInt(goal)} g` : ' g'}
          </span>
        </div>
        {goal ? <Progress value={s.protein} max={goal} tone="review" label="Proteína" /> : null}
        <p className="small muted">
          {s.meals.length} {s.meals.length === 1 ? 'comida registrada' : 'comidas registradas'}
          {s.proteinPartial ? ' · el total es parcial: hay valores desconocidos' : ''}
        </p>
        {plan && plan.remaining > 0 && plan.split.length > 0 && (
          <p className="small">
            Para lo que queda: {plan.split.map((p) => `${fmtInt(p.grams)} g en ${MEAL_NAMES[p.label].toLowerCase()}`).join(', ')}. Al registrar se recalcula.
          </p>
        )}
        {!goal && (
          <button className="link small" onClick={() => nav('/mas/metas')}>
            Definir una meta de proteína
          </button>
        )}
      </Card>

      {settings.showMacros && (
        <div className="stats four">
          <div className="stat">
            <span className="stat-label">Calorías</span>
            <span className="stat-value num">{fmtInt(totals.totals.kcal)}</span>
            {totals.partial.kcal && <span className="stat-sub">parcial</span>}
          </div>
          <div className="stat">
            <span className="stat-label">Carbohidratos</span>
            <span className="stat-value num">{fmtInt(totals.totals.carbs_g)} g</span>
          </div>
          <div className="stat">
            <span className="stat-label">Grasas</span>
            <span className="stat-value num">{fmtInt(totals.totals.fat_g)} g</span>
          </div>
          <div className="stat">
            <span className="stat-label">Fibra</span>
            <span className="stat-value num">{fmtInt(totals.totals.fiber_g)} g</span>
          </div>
        </div>
      )}

      <Card>
        {s.meals.length === 0 ? (
          <p className="muted small">Todavía no registraste comidas hoy.</p>
        ) : (
          <ul className="list">
            {s.meals.map((m) => {
              const p = sumNutrients(m.items);
              return (
                <li key={m.id}>
                  <button className="row-btn meal-row" onClick={() => nav(`/comer/${m.id}`)}>
                    <span className="num muted">{timeOfInstant(m.occurred_at, m.tz)}</span>
                    <span className="meal-main">
                      <strong>{MEAL_NAMES[m.label]}</strong>
                      <small className="muted">{mealSummary(m)}</small>
                    </span>
                    <span className="num">
                      {fmtNum(p.totals.protein_g, 0)} g{p.partial.protein_g ? '*' : ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {recents.length > 0 && (
        <div className="stack">
          {recents.map((m) => (
            <Button key={m.id} variant="ghost" block icon="undo" onClick={() => repeat(m)}>
              Repetir {MEAL_NAMES[m.label].toLowerCase()}: {mealSummary(m)}
            </Button>
          ))}
        </div>
      )}

      <Button variant="primary" block icon="plus" onClick={() => nav(`/comer/nueva?fecha=${today}`)}>
        Registrar otra comida
      </Button>

      <Card>
        <Toggle
          label="Ver calorías y macros"
          hint="La vista simple prioriza proteína y porciones."
          checked={settings.showMacros}
          onChange={(v) => ctx && saveSettings(ctx.ownerId, { ...settings, showMacros: v })}
        />
        <button className="row-btn" onClick={() => nav('/comer/alimentos')}>
          <Icon name="book" size={20} />
          <span>Mis alimentos y la lista paraguaya</span>
          <Icon name="right" size={18} />
        </button>
      </Card>
    </Screen>
  );
}
