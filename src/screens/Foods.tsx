import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Card, NumberInput, Screen, Segmented, TextInput, Toggle, useBack } from '../ui/components';
import { Icon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useCtx, useFoods } from '../state/data';
import { db } from '../lib/db';
import { removeFood, saveFood } from '../lib/repo';
import { engine } from '../lib/backend';
import { uuid } from '../lib/ids';
import { fmtNum } from '../lib/format';
import { BUILTIN_FOODS } from '../domain/foods';
import type { Nutrients } from '../domain/nutrition';

const GROUP_NAMES: Record<string, string> = {
  paraguayo: 'Comidas paraguayas',
  proteina: 'Proteínas',
  lacteo: 'Lácteos',
  cereal: 'Cereales, panes y harinas',
  legumbre: 'Legumbres y maní',
  verdura: 'Verduras y tubérculos',
  fruta: 'Frutas',
  otro: 'Otros',
};

export function Foods() {
  const foods = useFoods();
  const nav = useNavigate();
  const groups = Object.keys(GROUP_NAMES);
  return (
    <Screen back="/comer" kicker="COMER" title="Alimentos">
      <Button variant="primary" block icon="plus" onClick={() => nav('/comer/alimento/nuevo')}>
        Crear alimento propio
      </Button>
      <Card>
        <h3>Mis alimentos</h3>
        {foods.length === 0 ? (
          <p className="small muted">Guardá tus platos con tus porciones: «mi plato de arroz con pollo», tu proteína en polvo, tu chipa de la esquina.</p>
        ) : (
          <ul className="list">
            {foods.map((f) => (
              <li key={f.id}>
                <button className="row-btn" onClick={() => nav(`/comer/alimento/${f.id}`)}>
                  {f.favorite && <Icon name="star" size={16} />}
                  <span>{f.name}</span>
                  <span className="muted small num">
                    {f.nutrients?.protein_g != null ? `${fmtNum(f.nutrients.protein_g)} g/${f.basis === '100g' ? '100 g' : f.portion_label || 'porción'}` : 'sin proteína'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="small muted">
        La lista de la app trae valores estimados por 100 g a partir de tablas de composición (USDA y TACO) y recetas caseras típicas. Cada casa cocina distinto: si un plato
        tuyo es diferente, creá tu versión.
      </p>
      {groups.map((g) => (
        <Card key={g}>
          <h3>{GROUP_NAMES[g]}</h3>
          <ul className="list compact">
            {BUILTIN_FOODS.filter((f) => f.group === g).map((f) => (
              <li key={f.id}>
                <span>
                  {f.name}
                  <small className="muted"> · {f.units.map((u) => `${u.label} ${u.g} g`).join(', ')}</small>
                </span>
                <span className="small num muted">
                  {fmtNum(f.nutrients.protein_g)} g prot · {fmtNum(f.nutrients.kcal, 0)} kcal
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </Screen>
  );
}

export function FoodForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const ctx = useCtx();
  const nav = useNavigate();
  const goBack = useBack('/comer/alimentos');
  const toast = useToast();
  const existing = useLiveQuery(async () => (id ? (await db.foods.get(id)) ?? null : null), [id]);
  const [name, setName] = useState(params.get('nombre') ?? '');
  const [brand, setBrand] = useState('');
  const [basis, setBasis] = useState<'100g' | 'portion'>('portion');
  const [portionLabel, setPortionLabel] = useState('porción');
  const [portionG, setPortionG] = useState<number | null>(null);
  const [n, setN] = useState<Nutrients>({});
  const [favorite, setFavorite] = useState(true);
  const loaded = useRef(false);

  useEffect(() => {
    if (!existing || loaded.current) return;
    loaded.current = true;
    setName(existing.name);
    setBrand(existing.brand ?? '');
    setBasis(existing.basis);
    setPortionLabel(existing.portion_label ?? 'porción');
    setPortionG(existing.portion_g ?? null);
    setN(existing.nutrients ?? {});
    setFavorite(existing.favorite);
  }, [existing]);

  const setK = (k: keyof Nutrients) => (v: number | null) => setN((p) => ({ ...p, [k]: v }));
  const per = basis === '100g' ? 'por 100 g' : `por ${portionLabel || 'porción'}`;

  async function save() {
    if (!ctx || !name.trim()) return;
    await saveFood(ctx, {
      id: existing?.id ?? uuid(),
      name: name.trim(),
      brand: brand.trim() || null,
      basis,
      portion_label: portionLabel.trim() || null,
      portion_g: portionG,
      nutrients: n,
      source: 'manual',
      favorite,
      version: (existing?.version ?? 0) + 1,
    });
    toast.show('Alimento guardado');
    goBack();
  }

  async function del() {
    if (!existing) return;
    await removeFood(existing.id);
    toast.show('Alimento borrado', { label: 'Deshacer', run: () => void engine.restore('foods', existing.id) });
    nav('/comer/alimentos');
  }

  return (
    <Screen back={true} fallback="/comer/alimentos" kicker="ALIMENTO PROPIO" title={existing ? 'Editar alimento' : 'Nuevo alimento'}>
      <Card>
        <TextInput label="Nombre" value={name} onChange={setName} placeholder="Ej.: Mi arroz con pollo" />
        <TextInput label="Marca (opcional)" value={brand} onChange={setBrand} />
        <div className="field">
          <span className="label-like">Los valores son</span>
          <Segmented
            label="Base de los valores"
            value={basis}
            onChange={setBasis}
            options={[
              { value: 'portion', label: 'Por porción' },
              { value: '100g', label: 'Por 100 g' },
            ]}
          />
        </div>
        <div className="grid2">
          <TextInput label="Nombre de la porción" value={portionLabel} onChange={setPortionLabel} placeholder="mi plato, una unidad…" />
          <NumberInput label="Peso de la porción" unit="g" value={portionG} onChange={setPortionG} min={1} max={5000} hint="Opcional" />
        </div>
      </Card>
      <Card>
        <h3>Nutrientes {per}</h3>
        <p className="small muted">Dejá vacío lo que no sabés: queda como desconocido y el total se marca parcial.</p>
        <div className="grid2">
          <NumberInput label="Proteína" unit="g" value={n.protein_g ?? null} onChange={setK('protein_g')} min={0} max={1000} />
          <NumberInput label="Calorías" unit="kcal" value={n.kcal ?? null} onChange={setK('kcal')} min={0} max={10000} />
          <NumberInput label="Carbohidratos" unit="g" value={n.carbs_g ?? null} onChange={setK('carbs_g')} min={0} max={1000} />
          <NumberInput label="Grasas" unit="g" value={n.fat_g ?? null} onChange={setK('fat_g')} min={0} max={1000} />
          <NumberInput label="Fibra" unit="g" value={n.fiber_g ?? null} onChange={setK('fiber_g')} min={0} max={500} />
        </div>
        <Toggle label="Favorito" hint="Aparece primero al buscar" checked={favorite} onChange={setFavorite} />
      </Card>
      <div className="sticky-actions row gap">
        {existing && (
          <Button variant="danger" icon="trash" onClick={del}>
            Borrar
          </Button>
        )}
        <Button variant="primary" block disabled={!name.trim()} onClick={save}>
          Guardar
        </Button>
      </div>
    </Screen>
  );
}
