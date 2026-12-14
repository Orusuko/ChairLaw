# Generador de Horarios de Descanso — C. VIP

Aplicación web para generar, visualizar y exportar horarios de descanso de empleados. Incluye importación desde PDFs del sistema C. VIP.

---

## Requisitos

- Node.js ≥ 18
- npm ≥ 9

## Instalación

```bash
npm install
npm run dev
```

La app abre en `http://localhost:5173`.

---

## Importar horarios desde PDF (C. VIP)

### Flujo principal (directo en la web, sin instalar nada)

1. Abre la app en el navegador (local o GitHub Pages).
2. En el panel izquierdo, haz clic en **↑ Importar VIP**.
3. Selecciona el tab **PDF** (activo por defecto).
4. Sube el PDF del horario — la app lo lee automáticamente.
5. Elige el día que quieres importar en el selector de fecha.
6. Opcional: marca **"Reemplazar empleados actuales"** si quieres limpiar la lista antes de importar.
7. Haz clic en **Generar descansos**.

Los empleados aparecerán en la lista, el modo **Masivo** se activará automáticamente y verás la tabla y timeline de descansos calculados.

### Flujo alternativo — CLI local (respaldo)

Si prefieres procesar el PDF localmente (requiere Node.js y opcionalmente `pdftotext`):

```bash
# Opción A: texto ya extraído
node scripts/parse-vip-pdf.mjs horario.txt --txt --out semana26.json

# Opción B: PDF directo (requiere pdftotext de poppler-utils)
node scripts/parse-vip-pdf.mjs horario_semana26.pdf --out semana26.json
```

Luego importa el JSON desde el tab **JSON** del panel de importación.

El script crea un archivo `.json` con el siguiente esquema:

```json
{
  "type": "vip_horario",
  "version": 1,
  "location_code": "GC0001",
  "location_name": "C. VIP Galerías...",
  "week": 26,
  "period_start": "2026-06-25",
  "period_end": "2026-07-01",
  "generated_at": "2026-06-28T10:00:00",
  "dates": ["2026-06-25", "2026-06-26", "..."],
  "shifts": [
    {
      "ps": "123456",
      "nombre": "APELLIDO NOMBRE",
      "fecha": "2026-06-28",
      "entry": "08:30",
      "exit": "16:30",
      "area_raw": "COMANDEROS",
      "area": "COMANDEROS"
    }
  ],
  "warnings": []
}
```

### Paso 3 — Importar en la UI

1. Abre la aplicación en el navegador.
2. En el panel izquierdo, haz clic en **↑ Importar VIP**.
3. Selecciona el modo **JSON (CLI)**.
4. Sube el `.json` generado o pégalo en el campo de texto.
5. Haz clic en **Parsear**.
6. Elige la fecha del día que quieres importar.
7. Haz clic en **Importar empleados**.

Los empleados aparecerán en la lista con sus horarios y los descansos se calcularán automáticamente.

### Importar texto PDF directamente (tab Texto)

1. Ejecuta: `pdftotext -layout -enc UTF-8 horario.pdf horario.txt`
2. Abre la app → **Importar VIP** → tab **Texto**.
3. Sube el `.txt` o pega el texto extraído → **Parsear** → elige fecha → **Generar descansos**.

---

## Áreas disponibles

| ID en Cine          | Variantes reconocidas en PDF                    |
| ------------------- | ----------------------------------------------- |
| `COMANDEROS`        | COMANDEROS                                      |
| `CORREDORES`        | CORREDORES                                      |
| `TAQUILLA`          | TAQUILLA                                        |
| `ARQUILLAS`         | ARQUILLAS                                       |
| `COCINA`            | COCINA                                          |
| `BAÑOS`             | BAÑOS, BANOS                                    |
| `LIMPIEZA PROFUNDA` | LIMPIEZA PROFUNDA                               |
| `SALAS`             | SALAS, **LIMPIEZA ENTRE FUNCIONES**             |
| `DULCERIA`          | DULCERIA, DULCERÍA                              |
| `APOYO`             | **APOYO OTRAS AREAS**, APOYO OTRAS ÁREAS, APOYO |

---

## Reglas de descanso

| Duración del turno | Ley Silla 1 & 2 | Break        |
| ------------------ | --------------- | ------------ |
| < 5 h              | Sin descanso    | Sin descanso |
| = 5 h (exactas)    | 10 min c/u      | Sin descanso |
| 5:01 – 6:00 h      | 12 min c/u      | Sin descanso |
| 6:01 – 7:00 h      | 15 min c/u      | 20 min       |
| > 7 h              | 15 min c/u      | 30 min       |

---

## Scripts disponibles

| Comando                                 | Descripción                  |
| --------------------------------------- | ---------------------------- |
| `npm run dev`                           | Servidor de desarrollo       |
| `npm run build`                         | Build de producción          |
| `npm run preview`                       | Previsualización del build   |
| `node scripts/parse-vip-pdf.mjs --help` | Ayuda del CLI de importación |

---

## Arquitectura del módulo de importación

```
src/import/
├── types.ts          — Interfaces VipShift, VipHorario, ImportResult
├── timeParse.ts      — Conversión AM/PM → 24 h
├── areaMap.ts        — Mapeo de áreas del PDF al catálogo
├── parseVipText.ts   — Parser de texto extraído por pdftotext
├── parseVipJson.ts   — Validador/normalizador del JSON
├── mapToEmployees.ts — Conversión de VipHorario a Employee[]
└── index.ts          — Re-exportaciones públicas

scripts/
└── parse-vip-pdf.mjs — CLI Node.js (sin transpilación, funciona con Node ≥ 18)
```
