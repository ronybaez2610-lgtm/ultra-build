import type { FoodLike, FoodUnit, Nutrients } from './nutrition';

/**
 * Alimentos que vienen con la app. Valores por 100 g, estimados a partir de
 * tablas de composición (USDA y TACO) y de recetas caseras típicas.
 * Cada casa cocina distinto: para tus platos, creá tu propio alimento.
 */
export interface BuiltinFood extends FoodLike {
  id: string;
  name: string;
  group: 'paraguayo' | 'proteina' | 'lacteo' | 'cereal' | 'legumbre' | 'fruta' | 'verdura' | 'otro';
  basis: '100g';
  units: FoodUnit[];
  note?: string;
}

type Row = [slug: string, name: string, group: BuiltinFood['group'], kcal: number, protein: number, carbs: number, fat: number, fiber: number | null, units: [string, number][], note?: string];

const ROWS: Row[] = [
  // Platos y comidas paraguayas
  ['chipa', 'Chipa', 'paraguayo', 340, 9, 45, 14, 0.5, [['unidad', 60]]],
  ['sopa-paraguaya', 'Sopa paraguaya', 'paraguayo', 260, 9, 24, 14, 1.5, [['porción', 150]]],
  ['chipa-guasu', 'Chipa guasu', 'paraguayo', 220, 8, 22, 11, 1.5, [['porción', 150]]],
  ['mbeju', 'Mbejú', 'paraguayo', 330, 8, 42, 15, 0.5, [['unidad', 110]]],
  ['mandioca', 'Mandioca hervida', 'paraguayo', 125, 0.6, 30.1, 0.3, 1.6, [['porción', 150], ['trozo', 80]]],
  ['vori-vori', 'Vorí vorí con pollo', 'paraguayo', 95, 6, 10, 3.5, 0.8, [['plato', 400]]],
  ['soo-josopy', "So'o josopy", 'paraguayo', 120, 8, 6, 7, 0.5, [['plato', 350]]],
  ['empanada-carne', 'Empanada de carne', 'paraguayo', 290, 11, 27, 16, 1.2, [['unidad', 110]]],
  ['empanada-pollo', 'Empanada de pollo', 'paraguayo', 270, 11, 27, 13, 1.2, [['unidad', 110]]],
  ['pastel-mandio', "Pastel mandi'o", 'paraguayo', 250, 7, 27, 13, 1, [['unidad', 100]]],
  ['tortilla', 'Tortilla paraguaya', 'paraguayo', 300, 9, 25, 18, 0.5, [['unidad', 80]]],
  ['arroz-quesu', 'Arroz quesú', 'paraguayo', 180, 7, 20, 8, 0.3, [['plato', 300]]],
  ['guiso-fideo', 'Guiso de fideo con carne', 'paraguayo', 140, 8, 18, 4, 1, [['plato', 350]]],
  ['arroz-pollo', 'Arroz con pollo casero', 'paraguayo', 150, 10, 18, 4.5, 0.8, [['plato', 300]]],
  ['milanesa-carne', 'Milanesa de carne', 'paraguayo', 280, 19, 13, 17, 0.6, [['unidad', 150]]],
  ['milanesa-pollo', 'Milanesa de pollo', 'paraguayo', 250, 20, 12, 13, 0.5, [['unidad', 150]]],
  ['asado', 'Asado vacuno', 'paraguayo', 290, 25, 0, 21, 0, [['porción', 200]]],
  ['chorizo', 'Chorizo asado', 'paraguayo', 330, 18, 2, 28, 0, [['unidad', 100]]],
  ['queso-paraguay', 'Queso Paraguay', 'paraguayo', 280, 18, 2, 22, 0, [['feta', 30]]],
  ['cocido', 'Cocido con leche y azúcar', 'paraguayo', 55, 1.6, 8.5, 1.6, 0, [['taza', 250]]],
  ['lomito', 'Lomito (sándwich)', 'paraguayo', 230, 14, 18, 11, 1, [['unidad', 300]]],
  // Proteínas
  ['huevo', 'Huevo', 'proteina', 143, 12.6, 0.7, 9.5, 0, [['unidad', 50]]],
  ['pechuga', 'Pechuga de pollo cocida', 'proteina', 165, 31, 0, 3.6, 0, [['porción', 150]]],
  ['muslo', 'Muslo de pollo cocido con piel', 'proteina', 230, 25, 0, 14, 0, [['unidad', 100]]],
  ['pollo-asado', 'Pollo asado con piel', 'proteina', 220, 26, 0, 12, 0, [['porción', 200]]],
  ['carne-magra', 'Carne vacuna magra cocida', 'proteina', 220, 27, 0, 12, 0, [['porción', 150]]],
  ['carne-molida', 'Carne molida cocida', 'proteina', 250, 25, 0, 16, 0, [['porción', 120]]],
  ['atun', 'Atún al agua (escurrido)', 'proteina', 116, 25.5, 0, 0.8, 0, [['lata', 120]]],
  ['whey', 'Proteína en polvo (whey)', 'proteina', 390, 78, 8, 6, 0, [['medida', 30]], 'Revisá la etiqueta de tu marca.'],
  // Lácteos
  ['leche-entera', 'Leche entera', 'lacteo', 61, 3.2, 4.8, 3.3, 0, [['taza', 250], ['vaso', 200]]],
  ['leche-descremada', 'Leche descremada', 'lacteo', 35, 3.4, 5, 0.1, 0, [['taza', 250], ['vaso', 200]]],
  ['yogur', 'Yogur bebible', 'lacteo', 80, 3, 13, 1.5, 0, [['vaso', 200]]],
  ['dulce-leche', 'Dulce de leche', 'lacteo', 315, 6.8, 55, 7.4, 0, [['cucharada', 20]]],
  // Cereales y harinas
  ['avena', 'Avena en copos', 'cereal', 379, 13.2, 67.7, 6.5, 10.1, [['media taza', 40], ['cucharada', 10]]],
  ['pan', 'Pan felipe o francés', 'cereal', 280, 9, 56, 2.5, 2.5, [['unidad', 60]]],
  ['arroz', 'Arroz blanco cocido', 'cereal', 128, 2.5, 28.1, 0.2, 1.6, [['taza', 160], ['plato', 250]]],
  ['fideos', 'Fideos cocidos', 'cereal', 158, 5.8, 31, 0.9, 1.8, [['plato', 250]]],
  ['galletitas', 'Galletitas de agua', 'cereal', 420, 10, 70, 11, 3, [['unidad', 8]]],
  ['pizza', 'Pizza', 'cereal', 266, 11, 33, 10, 2.3, [['porción', 110]]],
  ['hamburguesa', 'Hamburguesa con pan', 'cereal', 250, 13, 25, 11, 1.5, [['unidad', 200]]],
  ['sandwich-mixto', 'Sándwich de jamón y queso', 'cereal', 260, 13, 28, 10, 1.5, [['unidad', 120]]],
  // Legumbres y tubérculos
  ['poroto', 'Poroto cocido', 'legumbre', 127, 8.7, 22.8, 0.5, 6.4, [['taza', 170]]],
  ['lentejas', 'Lentejas cocidas', 'legumbre', 116, 9, 20, 0.4, 7.9, [['taza', 200]]],
  ['mani', 'Maní tostado', 'legumbre', 585, 24, 21, 50, 8, [['puñado', 30]]],
  ['mantequilla-mani', 'Mantequilla de maní', 'legumbre', 588, 25, 20, 50, 6, [['cucharada', 16]]],
  ['papa', 'Papa hervida', 'verdura', 87, 1.9, 20, 0.1, 1.8, [['unidad', 150]]],
  ['batata', 'Batata hervida', 'verdura', 76, 1.4, 17.7, 0.1, 2.5, [['unidad', 150]]],
  ['ensalada', 'Ensalada de lechuga y tomate', 'verdura', 18, 1, 3.5, 0.2, 1.5, [['plato', 150]]],
  // Frutas
  ['banana', 'Banana', 'fruta', 89, 1.1, 22.8, 0.3, 2.6, [['unidad', 120]]],
  ['manzana', 'Manzana', 'fruta', 52, 0.3, 13.8, 0.2, 2.4, [['unidad', 150]]],
  ['naranja', 'Naranja', 'fruta', 47, 0.9, 11.8, 0.1, 2.4, [['unidad', 150]]],
  ['jugo-naranja', 'Jugo de naranja natural', 'fruta', 45, 0.7, 10.4, 0.2, 0.2, [['vaso', 250]]],
  // Otros
  ['azucar', 'Azúcar', 'otro', 387, 0, 100, 0, 0, [['cucharadita', 5]]],
  ['aceite', 'Aceite', 'otro', 884, 0, 0, 100, 0, [['cucharada', 13]]],
];

function slugUnit(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '-')
    .toLowerCase();
}

export const BUILTIN_FOODS: BuiltinFood[] = ROWS.map(([slug, name, group, kcal, protein, carbs, fat, fiber, units, note]) => {
  const nutrients: Nutrients = { kcal, protein_g: protein, carbs_g: carbs, fat_g: fat, fiber_g: fiber };
  return {
    id: `builtin:${slug}`,
    name,
    group,
    basis: '100g',
    nutrients,
    units: units.map(([label, g]) => ({ key: slugUnit(label), label, g })),
    note,
  };
});

export const BUILTIN_BY_ID = new Map(BUILTIN_FOODS.map((f) => [f.id, f]));

export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}
