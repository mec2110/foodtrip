# Tokens de MorFan

Aprobados el 18 de diciembre de 2026. Los nombres son los mismos en el CSS (`public/index.html`, bloque `:root`) y en las variables de Figma (página «FoodTrip · Design System»).

## Los tres niveles

| Nivel | Qué es | Ejemplo en CSS | Ejemplo en Figma |
|---|---|---|---|
| 1 · Primitivo | El valor en sí. No dice para qué se usa. | `--tomato-600: #a82a17` | `Primitives / tomato/600` |
| 2 · Semántico | Para qué se usa. Cambia en modo oscuro. | `--color-action-primary` | `Color / action/primary` |
| 3 · Componente | Dónde se aplica. | — (por ahora solo en Figma) | `Component / button/primary/bg` |

Regla: el código usa semánticos. Un primitivo solo aparece para definir un semántico.

## Colores semánticos (claro | oscuro)

| Token CSS | Figma | Claro | Oscuro | Uso |
|---|---|---|---|---|
| `--color-bg-page` | `bg/page` | cream-25 | navy-950 | Fondo de pantalla |
| `--color-bg-page-end` | `bg/page-end` | blue-50 | navy-800 | Final del degradado |
| `--color-bg-card` | `bg/card` | white | navy-650 | Tarjetas, ventanas, chips |
| `--color-bg-info` | `bg/info` | blue-100 | blue-500 al 16 % | Avisos informativos |
| `--color-text-primary` | `text/primary` | brown-900 | cream-100 | Texto principal |
| `--color-text-secondary` | `text/secondary` | brown-600 | brown-300 | Texto secundario |
| `--color-text-accent` | `text/accent` | tomato-600 | butter-300 | Links y acentos |
| `--color-text-info` | `text/info` | blue-700 | blue-200 | Texto de avisos |
| `--color-text-on-action` | `text/on-action` | white | navy-800 | Texto sobre botón principal |
| `--color-border-default` | `border/default` | cream-200 | navy-500 | Bordes y divisores |
| `--color-action-primary` | `action/primary` | tomato-600 | butter-300 | Botón principal, chip activo |
| `--color-action-primary-hover` | `action/primary-hover` | tomato-700 | butter-100 | Hover, pestaña activa |
| `--color-action-secondary` | `action/secondary` | tomato-500 | butter-300 | Íconos y acciones secundarias |
| `--color-action-secondary-hover` | `action/secondary-hover` | tomato-600 | butter-400 | Hover secundario |
| `--color-focus-ring` | `focus/ring` | red-800 | butter-300 | Anillo de foco |
| `--color-focus-on-dark` | `focus/on-dark` | butter-300 | butter-300 | Foco sobre fondos azules |
| `--color-status-success` | `status/success` | green-400 | green-400 | Ícono «Accesible» |
| `--color-status-success-text` | `status/success-text` | green-700 | green-300 | Texto «Accesible» |
| `--color-status-warning` | `status/warning` | orange-400 | orange-400 | Ícono «Con ayuda» |
| `--color-status-warning-text` | `status/warning-text` | orange-800 | orange-300 | Texto «Con ayuda» |
| `--color-status-danger` | `status/danger` | red-500 | red-500 | Ícono «No accesible» |
| `--color-status-danger-text` | `status/danger-text` | red-800 | red-300 | Texto «No accesible» |

Regla de color: sobre fondo azul, nunca rojo. Por eso en oscuro las acciones pasan a manteca (butter).

## Espacios, radios y tipografía

| Espacios | | Radios | | Tipografía | |
|---|---|---|---|---|---|
| `--space-xs` | 4 | `--radius-sm` | 8 | `--font-caption` | 10 · puntajes |
| `--space-sm` | 8 | `--radius-md` | 12 | `--font-control` | 12 · botones, chips, buscadores |
| `--space-md` | 12 | `--radius-lg` | 16 · tarjetas | `--font-label` | 13 · etiquetas |
| `--space-lg` | 16 | `--radius-xl` | 24 · ventanas | `--font-secondary` | 14 · texto secundario |
| `--space-xl` | 24 | `--radius-full` | 999 · chips y pastillas | `--font-body` | 15 · texto y comentarios |
| `--space-2xl` | 32 | | | `--font-input` | 16 · solo campos (zoom del iPhone) |
| `--space-3xl` | 48 | | | `--font-title-card` | 18 |
| | | | | `--font-title-screen` | 22 |
| | | | | `--font-display` | 28 |

Los círculos siguen con `border-radius: 50%`.

## Qué cambió en el código (18/12/2026)

- 306 usos de nombres viejos pasaron a los nuevos. Ya no existen `--pri`, `--ink`, `--soft`, `--clay`, `--capu`, `--sage`, `--mus`, `--s1`…`--s7`, etc.
- 165 colores escritos a mano pasaron a primitivos. Quedan 71 (tonos sueltos que no están en la paleta): se revisan en el próximo paso, para pasarlos a un semántico o sumarlos a la paleta.
- 183 tamaños de letra pasaron a la escala de 8. Quedan 5 tamaños grandes sueltos (de 19 a 45 px) en piezas especiales.
- 111 radios pasaron a los 5 tokens.
- 505 espacios pasaron a la escala. Los de 2 px pasaron a 4 px.
- Pendiente: unificar los 13 cortes de pantalla en 4 (`400`, `760`, `761`, `900`), revisando cada pantalla.
