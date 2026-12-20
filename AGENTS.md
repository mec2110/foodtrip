# AGENTS.md · Cómo trabajar en MorFan

Este archivo es para agentes de IA (y personas) que van a tocar MorFan. Leelo entero antes de cambiar algo.

**Dueña del producto y del diseño:** María Eugenia Couto. Las decisiones de diseño, producto y contenido son suyas. Vos proponés, ella decide.

---

## 1. Qué es MorFan

App web para encontrar dónde comer sabiendo antes si el lugar es accesible, según las opiniones de quienes ya fueron (entrada, puerta, espacio entre mesas, altura de las mesas, baño, vereda). También: opciones sin TACC, veganas o vegetarianas, listas «Por visitar», comunidades privadas entre amigos y el Pasaporte MorFan (sellos e insignias por opinar).

- Sitio: https://morfanapp.com (se publicó el 7 de diciembre de 2026)
- Es la **primera parada**: la base está pensada para crecer a otros rubros (recitales, playas y miradores, salud, deportes). Ver `docs/escalable/`.

## 2. Cómo está armado

| Parte | Dónde | Notas |
|---|---|---|
| Front | `public/index.html` | HTML, CSS y JS sin framework, en un solo archivo. No hay paso de build. |
| Servidor | `functions/api/[[path]].js` | Cloudflare Pages Functions. Base D1 (SQLite), fotos en R2, mails con Resend. |
| Base | `schema.sql`, `seed.sql` | Esquema actual. El esquema escalable propuesto está en `docs/escalable/esquema.sql`. |
| Publicación | GitHub `main` → Cloudflare Pages | **Cada push a `main` se publica solo.** No hay entorno de prueba en la nube. |
| Diseño | Figma, archivo `moIhDztEE9TLMBdEtO2Clb` | Páginas «FoodTrip · Design System», «FoodTrip · Prototipos» (flujo igual a la app), «Placas Instagram» y «Behance · Caso MorFan». |
| Design system | `docs/design-system/` | Auditoría, y más adelante tokens, contratos por componente y reglas. |

Dentro de `index.html`, el código principal está en el `<script>` que empieza con un bloque `{ … }` (hay otros scripts chicos antes: mudanza de dominio y tema). Las funciones nuevas van antes del `}` que cierra ese bloque, el último `}` antes de **su** `</script>`.

## 3. Reglas de diseño (no negociables)

### Tokens (detalle en `docs/design-system/tokens.md`)
- Tres niveles, con los mismos nombres en el CSS y en las variables de Figma: **primitivos** (`--tomato-600`), **semánticos** (`--color-action-primary`) y **de componente** (en Figma, colección «Component»).
- En el código usá **siempre los semánticos**. Los primitivos solo se usan para definir semánticos. **No escribas colores en hexadecimal, ni tamaños, radios o espacios en px sueltos** en código nuevo.
- Colores: `--color-bg-page`, `--color-bg-card`, `--color-text-primary`, `--color-text-secondary`, `--color-border-default`, `--color-action-primary` (y `-hover`), `--color-focus-ring`, `--color-status-success` / `-warning` / `-danger` (accesible / con ayuda / no accesible) y sus `-text`.
- Espacios: `--space-xs` 4 · `-sm` 8 · `-md` 12 · `-lg` 16 · `-xl` 24 · `-2xl` 32 · `-3xl` 48 px.
- Radios: `--radius-sm` 8 · `-md` 12 · `-lg` 16 (tarjetas) · `-xl` 24 (ventanas y hojas inferiores) · `-full` 999.
- Modo oscuro: los semánticos usan `light-dark(claro, oscuro)`. Si un token nuevo cambia según el tema, definilo así.

### Color
- **Sobre fondo azul, nunca rojo.** En oscuro, todo lo que en claro es bordó o tomate pasa a manteca `#FECF77` con texto azul `#14284A`.
- La accesibilidad de un lugar **nunca se comunica solo con color**: siempre ícono y texto.

### Tipografía
- Inter. Escala de 8 tamaños: `--font-caption` 10 (puntajes) · `--font-control` 12 (botones, chips, buscadores, filtros) · `--font-label` 13 · `--font-secondary` 14 · `--font-body` 15 (texto y comentarios) · `--font-title-card` 18 · `--font-title-screen` 22 · `--font-display` 28. Excepción: `--font-input` 16, solo para campos de formulario (evita el zoom del iPhone).
- En celu (≤ 760 px), el cuerpo de las ventanas informativas (`.dlg.info`) va a 12 px (pedido de la dueña).

### Íconos e ilustraciones
- Íconos de línea, trazo redondeado de 1,8 px sobre grilla de 24 px. El activo de la barra inferior se rellena.
- Ilustraciones dibujadas a mano: contorno marrón, rellenos planos en crema, manteca y tomate, sin degradados.

### Layout
- Celu ≤ 760 px y web ≥ 761 px. En celu, los botones de las ventanas ocupan todo el ancho; en web van a la derecha, con ancho automático (mínimo 120 px).
- Respetá los espacios del sistema entre componentes. «Todo muy pegado» es un error.

## 4. Accesibilidad (obligatoria en cada cambio)

- [ ] Todo botón o ícono tiene un nombre que dice qué hace (`aria-label` en español de Argentina).
- [ ] Contraste de al menos 4,5:1 en texto, en modo claro y oscuro.
- [ ] Se puede usar con teclado, con el foco visible (`--color-focus-ring`) y en orden lógico.
- [ ] Los avisos y cambios de estado se anuncian (`role="status"` o `aria-live`).
- [ ] Nada depende solo del color.
- [ ] Zonas táctiles de al menos 44 × 44 px.
- [ ] Las animaciones respetan `prefers-reduced-motion`.
- [ ] Funciona con el texto del celu agrandado.

## 5. Contenido y tono

- Español de Argentina, con voseo («buscá», «contá»). Cercano, directo, sin tecnicismos.
- «Accesible» en MorFan significa poder entrar, moverse y usar el baño, **no** precio bajo.
- Lenguaje inclusivo con x cuando lo usa la dueña («todxs»).

## 6. Datos

- **No inventes datos.** Ni lugares, ni direcciones, ni cuentas de Instagram, ni números en piezas de comunicación. Si no se puede verificar, se avisa.
- Lugares nuevos: dirección verificada en Google Maps; Instagram solo si está confirmado (etiquetado en la publicación o en sus comentarios).
- Zonas con formato «Barrio (Caba)» o el nombre del partido o localidad.
- Ejemplos en diseños y mockups: usá lugares reales de la app, nunca nombres inventados.

## 7. Seguridad

- Nunca pegues ni escribas claves (Cloudflare, Resend, clave de administradora) en el código, en el chat ni en commits.
- Contraseñas y pagos los maneja la dueña.
- Las opiniones de otras personas solo se editan con aprobación explícita de la dueña.

## 8. Qué podés hacer solo y qué consultar

| Podés hacer solo | Consultá antes |
|---|---|
| Corregir errores evidentes, textos con errores de tipeo, espacios que no respetan el sistema | Colores, tipografías o tokens nuevos |
| Aplicar un cambio que la dueña pidió, en el código y en Figma | Cambiar el flujo, sacar o mover funciones |
| Cargar lugares que la dueña pidió, verificados | Cambios masivos con modo administradora |
| Revisar accesibilidad y proponer mejoras | Editar o borrar contenido de otras personas |
| Actualizar la documentación del design system | Publicar o enviar algo en nombre de la dueña |

## 9. Antes de publicar (push a `main`)

1. Probá el cambio en local, en celu (390 px) y en web, en modo claro y oscuro.
2. Pasá la lista de accesibilidad de la sección 4.
3. Si el cambio es visual, actualizá también Figma (pantallas de «Prototipos» y, si corresponde, el design system).
4. Commit en español, que diga qué cambió para quien usa la app.
5. Contale a la dueña qué cambió, en criollo y en pocas líneas.
