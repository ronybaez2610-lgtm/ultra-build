# Ultra Build

Tu día, a tu ritmo. App personal y privada de progreso: sueño, agua, comidas, agenda adaptativa y entrenamiento.
Se instala en el celular y en la notebook (es una PWA), funciona sin internet y sincroniza con Supabase.

Hecha a partir del documento de diseño **Ultra Build 1.0**, por etapas.

## Etapa 1 · Hoy (esta versión)

- **Acceso privado**: una sola cuenta. La primera que entra queda como dueña y ninguna otra puede leer ni escribir nada.
- **Primer arranque en 3 pasos** (objetivos, realidad, equipo) con la opción «Empezar sin completar».
- **Hoy**: la próxima acción (prioriza la sesión del día), sesión, agua, proteína y sueño, «+ 250 ml» con «Deshacer» y «+ Comida».
- **Inicio del día y sueño**: «Me desperté» y «Ya me levanté» por separado, otra hora si abrís la app más tarde, tiempo despierto de noche, «Seguí durmiendo», siesta aparte, energía y molestias. Muestra cómo se calcula (23:55 a 08:10 menos 25 min = 7 h 50 min) y a qué hora conviene dormirse.
- **Agenda adaptativa**: comidas relativas a la hora en que te levantás, clases y partidos protegidos con margen de traslado, la sesión en el hueco más cercano a tu hora preferida, versión de 20 min si no caben 32, mover o saltar. Al corregir la hora solo cambia lo futuro sin confirmar.
- **Agua**: vasos de 150, 250 y 500 ml (mantené presionado para cambiar el tamaño), otra cantidad, tereré y otras bebidas con subtotal propio, meta o «solo registrar».
- **Comidas**: lista de platos paraguayos y alimentos comunes con valores estimados, tus propios alimentos, «escribir sin pesar», repetir una comida, proteína que falta repartida entre las comidas que quedan, calorías y macros opcionales.
- **Equipo**: barra, discos, mancuernas, mochila y barra de dominadas. Muestra los pesos que realmente podés armar (solo montajes simétricos).
- **Progreso**: últimos 7 días (sueño, agua, proteína, sesión) y peso con media de 7 días.
- **Datos**: estado de sincronización, exportar todo en JSON, modo privado y cerrar sesión.
- **Atajos del ícono**: mantené presionado el ícono instalado → «+250 ml», «Me levanté», «Comida», «Agenda».

## Puesta en marcha (una sola vez)

### 1. La base de datos

Ya está creada en Supabase: proyecto **ultra-build** (región São Paulo), con las tablas, la seguridad por fila y el dueño único.
Si alguna vez hay que recrearla, en **SQL Editor** corré en orden `supabase/migrations/001_inicio.sql` y `002_reclamo_por_dominio.sql`.

### 2. Cerrar el registro público

1. En el proyecto **ultra-build**, andá a **Authentication** → **Sign In / Providers**.
2. Desactivá **Allow new users to sign up**.
3. Tocá **Save changes**.

### 3. Crear tu usuario

1. Andá a **Authentication** → **Users** → **Add user** → **Create new user**.
2. En **Email** poné tu usuario seguido de `@ultrabuild.local`, por ejemplo `lolo@ultrabuild.local`. Para entrar a la app alcanza con escribir `lolo`.
3. Escribí una contraseña segura.
4. Dejá marcado **Auto Confirm User** y tocá **Create user**.

Solo una cuenta `@ultrabuild.local` puede quedar como dueña, y queda la primera que entra a la app.

### 4. Publicarla con GitHub Pages

1. En el repositorio `ultra-build`, andá a **Settings** → **Pages**.
2. En **Source** elegí **Deploy from a branch**.
3. En **Branch** elegí `main` y la carpeta **`/docs`**, y tocá **Save**.
4. Esperá uno o dos minutos. La app queda en: **https://ronybaez2610-lgtm.github.io/ultra-build/**

### 5. Instalarla

- **Android:** abrí la dirección en Chrome → menú ⋮ → **Instalar app** o **Agregar a la pantalla principal**.
- **Notebook:** en Chrome o Edge tocá el ícono de instalar que aparece a la derecha de la barra de direcciones.

## Sin internet

Todo se guarda primero en el dispositivo y se sube solo cuando vuelve la conexión, en orden y sin duplicarse.
El punto de color arriba a la derecha indica el estado: verde = sincronizado, naranja = guardado en este dispositivo, rojo = requiere revisión.
Para entrar la primera vez hace falta internet.

## Desarrollo

```bash
npm install
npm run dev      # servidor local
npm test         # pruebas de reglas y sincronización
npm run build    # compila a docs/, que es lo que publica GitHub Pages
```

- `src/domain/`: reglas puras con pruebas (horarios, sueño, agua, comidas, discos, platos paraguayos).
- `src/lib/`: datos locales (IndexedDB con Dexie), cola de cambios y sincronización con Supabase.
- `src/screens/`: pantallas. `src/ui/`: componentes.
- `tests/`: casos A01 a A09, B02, B03 y B08 del documento, más pruebas de sincronización.
- `supabase/migrations/`: la base de datos.

## Seguridad

- La clave **publicable** de `src/config.ts` es pública a propósito. Lo que protege los datos son las reglas de seguridad por fila: cada tabla exige que el registro sea tuyo y que seas la cuenta dueña.
- No hay datos personales en el código: tus datos viven solo en tu base de Supabase y en tus dispositivos.

## Próximas etapas

2. **Entrenar**: plantillas de las 4 sesiones, series reales, RIR, descanso con temporizador, montaje de discos, dolor y guardado local; grabar una serie para revisar la técnica.
3. **Aprender**: reglas para subir peso con su explicación, tablero de progreso, récords y metas con hitos.
4. **Rutina diaria**: recetas, avisos, hábitos, simulador de «tengo 20 minutos», estudio y modo exámenes, ajustes por calor.
5. **Extras**: finanzas personales, foto de la comida, importar el sueño del celular y asistente con IA.
