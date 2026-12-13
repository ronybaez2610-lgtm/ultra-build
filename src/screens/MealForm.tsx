import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Card, NumberInput, Screen, Segmented, Sheet, TextInput, TimeInput, useBack } from '../ui/components';
import { Icon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useCtx, useFoods, useSettings, useToday, useTz } from '../state/data';
import { db, type FoodRow } from '../lib/db';
import { removeMeal, saveMeal, instantForPersonal } from '../lib/repo';
import { engine } from '../lib/backend';
import { uuid } from '../lib/ids';
import { minutesInDay, minutesNow, parseHHMM } from '../lib/time';
import { fmtNum } from '../lib/format';
import { BUILTIN_BY_ID, BUILTIN_FOODS, normalizeText } from '../domain/foods';
import { itemNutrients, sumNutrients, type FoodLike, type MealItem } from '../domain/nutrition';
import { MEAL_NAMES, type MealLabel } from '../domain/schedule';
import { useRecentMeals } from './Eat';

const LABELS: MealLabel[] = ['desayuno', 'almuerzo', 'merienda', 'cena', 'colacion'];

function guessLabel(min: number): MealLabel {
  if (min < 10 * 60 + 30) return 'desayuno';
  if (min < 15 * 60) return 'almuerzo';
  if (min < 19 * 60) return 'merienda';
  return 'cena';
}

export function customToFood(f: FoodRow): FoodLike {
  return {
    basis: f.basis,
    portion_g: f.portion_g,
    portion_label: f.portion_label,
    nutrients: f.nutrients ?? {},
    units: [],
  };
}

interface UnitOption {
  value: string;
  label: string;
}

function unitOptions(food: FoodLike): UnitOption[] {
  const opts: UnitOption[] = (food.units ?? []).map((u) => ({ value: u.key, label: `${u.label} (${u.g} g)` }));
  if (food.basis === 'portion' || food.portion_g) opts.push({ value: 'portion', label: food.portion_label || 'porción' });
  if (food.basis === '100g' || food.portion_g) opts.push({ value: 'g', label: 'gramos' });
  return opts;
}

export function MealForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const ctx = useCtx();
  const tz = useTz();
  const today = useToday();
  const settings = useSettings();
  const foods = useFoods();
  const nav = useNavigate();
  const goBack = useBack('/comer');
  const toast = useToast();
  const existing = useLiveQuery(async () => (id ? (await db.meals.get(id)) ?? null : null), [id]);
  const date = existing?.local_date ?? params.get('fecha') ?? today;

  const initialTime = params.get('hora') ? parseHHMM(params.get('hora')!) : date === today ? minutesNow(date, tz) % 1440 : null;
  const [label, setLabel] = useState<MealLabel>((params.get('comida') as MealLabel) || guessLabel(initialTime ?? 720));
  const [time, setTime] = useState<number | null>(initialTime);
  const [items, setItems] = useState<MealItem[]>([]);
  const [picker, setPicker] = useState(false);
  const [freeOpen, setFreeOpen] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    if (!existing || loaded.current) return;
    loaded.current = true;
    setLabel(existing.label);
    setTime(minutesInDay(existing.occurred_at, existing.local_date, existing.tz) % 1440);
    setItems(existing.items);
  }, [existing]);

  const customById = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);

  function resolve(ref: string | null | undefined): FoodLike | null {
    if (!ref) return null;
    if (ref.startsWith('builtin:')) return BUILTIN_BY_ID.get(ref) ?? null;
    const f = customById.get(ref);
    return f ? customToFood(f) : null;
  }

  function addFood(ref: string, name: string) {
    const food = resolve(ref);
    if (!food) return;
    const opts = unitOptions(food);
    const unit = opts[0]?.value ?? 'g';
    const qty = unit === 'g' ? 100 : 1;
    const r = itemNutrients(food, qty, unit);
    const unitLabel = opts.find((o) => o.value === unit)?.label;
    setItems((prev) => [...prev, { id: uuid(), food_ref: ref, name, qty, unit, unit_label: unitLabel, grams: r.grams, nutrients: r.nutrients }]);
    setPicker(false);
  }

  function updateItem(itemId: string, patch: { qty?: number; unit?: string }) {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const food = resolve(it.food_ref);
        const qty = patch.qty ?? it.qty;
        const unit = patch.unit ?? it.unit;
        if (!food) return { ...it, qty };
        const r = itemNutrients(food, qty, unit);
        const unitLabel = unitOptions(food).find((o) => o.value === unit)?.label;
        return { ...it, qty, unit, unit_label: unitLabel, grams: r.grams, nutrients: r.nutrients };
      }),
    );
  }

  const totals = sumNutrients(items);

  async function save() {
    if (!ctx || time == null) return;
    await saveMeal(ctx, {
      id: existing?.id ?? uuid(),
      label,
      occurred_at: instantForPersonal(date, time, existing?.tz ?? tz),
      tz: existing?.tz ?? tz,
      items,
      note: existing?.note ?? null,
    });
    toast.show(existing ? 'Comida actualizada' : `${MEAL_NAMES[label]} registrado`);
    goBack();
  }

  async function del() {
    if (!existing) return;
    await removeMeal(existing.id);
    toast.show('Comida borrada', { label: 'Deshacer', run: () => void engine.restore('meals', existing.id) });
    nav('/comer');
  }

  return (
    <Screen back={true} fallback="/comer" kicker={existing ? 'EDITAR COMIDA' : 'NUEVA COMIDA'} title={MEAL_NAMES[label]}>
      <Card>
        <Segmented label="Comida" value={label} onChange={setLabel} options={LABELS.map((l) => ({ value: l, label: MEAL_NAMES[l] }))} />
        <TimeInput label="Hora" value={time} onChange={setTime} />
      </Card>

      <Card>
        <div className="card-head">
          <h3>Qué comiste</h3>
          <span className="num">
            {fmtNum(totals.totals.protein_g, 0)} g proteína{totals.partial.protein_g && items.length ? ' (parcial)' : ''}
          </span>
        </div>
        {items.length === 0 && <p className="muted small">Agregá alimentos de tu lista o escribilos como texto.</p>}
        <ul className="items">
          {items.map((it) => {
            const food = resolve(it.food_ref);
            const opts = food ? unitOptions(food) : [];
            return (
              <li key={it.id} className="item">
                <div className="item-head">
                  <strong>{it.name}</strong>
                  <button className="icon-btn small" aria-label={`Quitar ${it.name}`} onClick={() => setItems((p) => p.filter((x) => x.id !== it.id))}>
                    <Icon name="x" size={18} />
                  </button>
                </div>
                {food ? (
                  <div className="item-qty">
                    <NumberInput label="Cantidad" value={it.qty} onChange={(v) => v != null && v > 0 && updateItem(it.id, { qty: v })} step={0.5} />
                    <div className="field">
                      <label>Medida</label>
                      <select value={it.unit} onChange={(e) => updateItem(it.id, { unit: e.target.value })}>
                        {opts.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="small muted">{it.text ? 'Escrito a mano' : `${it.qty} ${it.unit_label ?? it.unit}`}</div>
                )}
                <div className="item-nutr small">
                  <span className="num">{it.nutrients.protein_g != null ? `${fmtNum(it.nutrients.protein_g)} g proteína` : 'proteína desconocida'}</span>
                  {settings.showMacros && (
                    <span className="muted num">
                      {' '}
                      · {it.nutrients.kcal != null ? `${fmtNum(it.nutrients.kcal, 0)} kcal` : 'kcal ?'}
                    </span>
                  )}
                  {it.grams != null && <span className="muted num"> · {fmtNum(it.grams, 0)} g</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="row gap wrap">
          <Button variant="secondary" icon="search" onClick={() => setPicker(true)}>
            Agregar alimento
          </Button>
          <Button variant="ghost" icon="edit" onClick={() => setFreeOpen(true)}>
            Escribir sin pesar
          </Button>
        </div>
        {settings.showMacros && items.length > 0 && (
          <p className="small muted num">
            Total: {fmtNum(totals.totals.kcal, 0)} kcal · {fmtNum(totals.totals.carbs_g, 0)} g carbohidratos · {fmtNum(totals.totals.fat_g, 0)} g grasas
          </p>
        )}
      </Card>

      <div className="sticky-actions row gap">
        {existing && (
          <Button variant="danger" icon="trash" onClick={del} aria-label="Borrar comida">
            Borrar
          </Button>
        )}
        <Button variant="primary" block onClick={save} disabled={time == null}>
          Guardar
        </Button>
      </div>

      <FoodPicker open={picker} onClose={() => setPicker(false)} foods={foods} onPick={addFood} />
      <FreeTextItem
        open={freeOpen}
        onClose={() => setFreeOpen(false)}
        onAdd={(name, protein) => {
          setItems((p) => [
            ...p,
            { id: uuid(), food_ref: null, name, qty: 1, unit: 'texto', grams: null, text: name, nutrients: { protein_g: protein, kcal: null, carbs_g: null, fat_g: null, fiber_g: null } },
          ]);
          setFreeOpen(false);
        }}
      />
    </Screen>
  );
}

function FoodPicker({ open, onClose, foods, onPick }: { open: boolean; onClose: () => void; foods: FoodRow[]; onPick: (ref: string, name: string) => void }) {
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const recentMeals = useRecentMeals(30);
  const recentRefs = useMemo(() => {
    const count = new Map<string, { name: string; n: number }>();
    for (const m of recentMeals)
      for (const it of m.items) if (it.food_ref) count.set(it.food_ref, { name: it.name, n: (count.get(it.food_ref)?.n ?? 0) + 1 });
    return [...count.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  }, [recentMeals]);

  const nq = normalizeText(q);
  const custom = foods
    .filter((f) => !nq || normalizeText(`${f.name} ${f.brand ?? ''}`).includes(nq))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name));
  const builtin = BUILTIN_FOODS.filter((f) => !nq || normalizeText(f.name).includes(nq)).slice(0, nq ? 40 : 60);

  return (
    <Sheet open={open} onClose={onClose} title="Agregar alimento">
      <div className="search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: chipa, huevo, arroz…" aria-label="Buscar alimento" />
      </div>
      {!nq && recentRefs.length > 0 && (
        <>
          <div className="label-like">Recientes</div>
          <div className="chips">
            {recentRefs.map(([ref, v]) => (
              <button key={ref} className="chip" onClick={() => onPick(ref, v.name)}>
                {v.name}
              </button>
            ))}
          </div>
        </>
      )}
      {custom.length > 0 && <div className="label-like">Mis alimentos</div>}
      <ul className="list">
        {custom.map((f) => (
          <li key={f.id}>
            <button className="row-btn" onClick={() => onPick(f.id, f.name)}>
              {f.favorite && <Icon name="star" size={16} />}
              <span>
                {f.name}
                {f.brand ? <small className="muted"> · {f.brand}</small> : null}
              </span>
              <span className="muted small num">
                {f.nutrients?.protein_g != null ? `${fmtNum(f.nutrients.protein_g)} g/${f.basis === '100g' ? '100 g' : f.portion_label || 'porción'}` : ''}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="label-like">Lista de la app (valores estimados)</div>
      <ul className="list">
        {builtin.map((f) => (
          <li key={f.id}>
            <button className="row-btn" onClick={() => onPick(f.id, f.name)}>
              <span>{f.name}</span>
              <span className="muted small num">{fmtNum(f.nutrients.protein_g)} g/100 g</span>
            </button>
          </li>
        ))}
      </ul>
      {nq && custom.length === 0 && builtin.length === 0 && <p className="muted small">No encontré «{q}». Podés crearlo o escribirlo sin pesar.</p>}
      <Button variant="ghost" block icon="plus" onClick={() => nav(`/comer/alimento/nuevo${q ? `?nombre=${encodeURIComponent(q)}` : ''}`)}>
        Crear un alimento propio
      </Button>
    </Sheet>
  );
}

function FreeTextItem({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (name: string, protein: number | null) => void }) {
  const [name, setName] = useState('');
  const [protein, setProtein] = useState<number | null>(null);
  return (
    <Sheet open={open} onClose={onClose} title="Escribir sin pesar">
      <TextInput label="Qué comiste" value={name} onChange={setName} placeholder="Ej.: mi plato de guiso" />
      <NumberInput label="Proteína aproximada (opcional)" unit="g" value={protein} onChange={setProtein} min={0} max={300} hint="Si no lo sabés, dejalo vacío: el resumen queda marcado como parcial." />
      <Button
        variant="primary"
        block
        disabled={!name.trim()}
        onClick={() => {
          onAdd(name.trim(), protein);
          setName('');
          setProtein(null);
        }}
      >
        Agregar
      </Button>
    </Sheet>
  );
}
