# Auditoría del design system de MorFan

**Fecha:** 18 de diciembre de 2026 · **Alcance:** `public/index.html` (código publicado) y el archivo de Figma.
**Objetivo:** saber qué tenemos y qué falta para que el design system sea agéntico, es decir, que un agente de IA pueda usarlo y cuidarlo siguiendo reglas escritas.

## Resumen

MorFan tiene una base sólida (paleta definida, modo oscuro, escala de espacios y buena accesibilidad), pero **el sistema vive más en la cabeza y en Figma que en el código**. Hay muchos valores escritos a mano que no pasan por los tokens, y no hay contratos ni revisiones automáticas. El trabajo que sigue es ordenar, no rehacer.

## Lo que ya está

| Área | Estado | Detalle |
|---|---|---|
| Paleta y modo oscuro | ✅ | Unos 40 tokens en `:root` con `light-dark()`, y tema claro, oscuro o automático. |
| Espacios | ✅ | Escala de 7 pasos: `--s1` a `--s7` (4 a 48 px). |
| Tipografía | ✅ en Figma | Inter, con escala documentada en Figma (de 10 a 22 px). |
| Accesibilidad | ✅ | `lang="es-AR"`, 107 `aria-label`, 10 `role="status"` y 3 `aria-live`, foco visible, `prefers-reduced-motion` y `prefers-reduced-transparency`, ninguna imagen sin `alt`. |
| Documentación visual | ✅ | Página «FoodTrip · Design System» en Figma y sección del caso en Behance. |
| Componentes | ⚠️ implícitos | Tarjeta de lugar, botones, chips, buscador, ventanas (26 `<dialog>`), barra inferior, sellos. Existen como clases CSS, sin una ficha que diga cómo usarlos. |

## Lo que falta

### 1. Tokens en un solo nivel y valores sueltos
- Los tokens mezclan niveles: hay primitivos (`--tomato`, `--pastas`), semánticos (`--pri`, `--ok`) y alias heredados del nombre FoodTrip (`--clay`, `--capu`, `--sage`, `--mus`) que hoy apuntan a otros colores.
- **300 colores en hexadecimal escritos a mano** en el CSS (96 distintos) frente a 326 usos de `var(--…)`. Los más repetidos son `#fff` (68), `#fecf77` (40) y `#14284a` (19): ya tienen token, pero no se usa.
- **272 espacios en px sueltos** (por ejemplo, 8 px 53 veces y 10 px 35 veces) frente a 51 usos de `--s1`…`--s7`. Varios no están en la escala (2, 5, 6, 10, 14 y 22 px).
- **22 tamaños de letra distintos** en el CSS (de 8 a 34 px, con medios puntos como 11,5 y 13,5), contra los 8 de la escala de Figma.
- **26 radios de borde distintos** (los más usados son 8 px, 999 px y 12 px). No hay tokens de radio.
- **13 cortes de pantalla distintos** (de 380 a 900 px). El principal es 760 px.

### 2. Sin contratos por componente
No hay una ficha por componente que diga partes, variantes, estados, tokens que usa y reglas de accesibilidad. Un agente no puede saber qué puede cambiar sin romper algo.

### 3. Reglas dispersas
Las reglas existen («rojo sobre azul nunca», «no inventar datos», «pedir OK antes de cambios masivos»), pero estaban repartidas en conversaciones y en Figma. Este primer paso las junta en `AGENTS.md`. Falta el registro de decisiones (ADR) con el porqué de cada una.

### 4. Sin revisiones automáticas
Las pruebas se hacen a mano (Playwright en local). No hay checks que se corran solos en cada cambio: contraste, etiquetas, colores fuera de los tokens, tamaños fuera de la escala.

### 5. Figma y código no están conectados
Las variables de Figma y los tokens del CSS no comparten nombres. Las pantallas de Figma se actualizan a mano después de cada cambio.

## Prioridades

| # | Qué | Por qué primero | Quién decide |
|---|---|---|---|
| 1 | `AGENTS.md` y esta auditoría | Sin reglas escritas, cada agente improvisa | ✅ Hecho |
| 2 | Tokens en 3 niveles (primitivo → semántico → componente), con los mismos nombres en el CSS y en las variables de Figma | Es la base de todo y de los temas por rubro | La dueña aprueba nombres y escala |
| 3 | Reducir la escala tipográfica a 8 tamaños y los radios a 4 | Hoy hay 22 tamaños y 26 radios | La dueña aprueba la escala final |
| 4 | Contratos de los 6 componentes principales: tarjeta de lugar, botón, chip, buscador, ventana y barra inferior | Son los que más se tocan | Diseño |
| 5 | ADR con las reglas del agente | Deja escrito el porqué | La dueña |
| 6 | Checks automáticos (colores y espacios fuera de los tokens, contraste, `aria-label`) | Evitan que el sistema se desordene de nuevo | Se arman y se muestran |
| 7 | MCP propio | Recién sirve cuando haya un equipo prototipando | Más adelante |

## Cómo se midió

Conteos automáticos sobre el CSS de `public/index.html` (commit `85a9fd8`): variables de `:root`, colores hexadecimales, valores de `font-size`, `border-radius`, `padding`, `margin` y `gap`, y `@media`. Los atributos de accesibilidad se contaron sobre el archivo completo. Son números para ordenar prioridades, no una revisión pantalla por pantalla.
