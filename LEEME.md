# MorFan en Cloudflare — guía paso a paso

Esta carpeta tiene todo lo necesario para publicar MorFan en internet, gratis, con Cloudflare Pages y su base de datos D1.

## Qué hay en la carpeta

| Archivo | Para qué sirve |
|---|---|
| `public/index.html` | La app (lo que ve la gente). |
| `functions/api/[[path]].js` | El "servidor": guarda y lee lugares, opiniones, zonas y tipos. |
| `schema.sql` | Crea las tablas de la base de datos. Se usa una sola vez. |
| `seed.sql` | Carga la lista inicial de lugares (sin puntajes). Se usa una sola vez. |
| `LEEME.md` | Esta guía. |
| `AGENTS.md` | Reglas para agentes de IA y personas que trabajan en MorFan: diseño, accesibilidad, datos y qué consultar. |
| `docs/design-system/` | Design system: auditoría (y, más adelante, tokens, contratos por componente y reglas). |

## Cómo funciona

- **Puntajes:** los carga la comunidad después de cada visita, de 1 a 5, en **accesibilidad, servicio y comida**. La app ya no usa puntajes ni reseñas de Google.
- **Sin cuentas:** cada navegador tiene un identificador anónimo. Con eso, cada persona puede editar o borrar **solo lo que cargó**. En la base se guarda una huella cifrada de ese identificador, no el valor original.
- **La Foodlist (corazones y "visitado")** se guarda en el navegador de cada persona. Es privada, pero no se sincroniza entre el celular y la compu.
- **Vos, como administradora,** podés editar y borrar cualquier lugar u opinión con una clave secreta (ver paso 6).
- **Mapa:** el ícono del mapa abre una búsqueda normal en Google Maps con el nombre y la dirección del lugar.

---

## Paso 1. Crear las cuentas (gratis)

1. Una cuenta en **GitHub**: https://github.com/signup
2. Una cuenta en **Cloudflare**: https://dash.cloudflare.com/sign-up

> ¿Por qué GitHub? Cloudflare permite subir sitios arrastrando una carpeta, pero de esa forma **no acepta la carpeta `functions`**, que es el servidor de la app. Conectando GitHub sí funciona, y además cada cambio que hagas se publica solo.

## Paso 2. Subir los archivos a GitHub

1. En GitHub, tocá **New repository** (botón verde o el "+" de arriba a la derecha).
2. Nombre: `foodtrip`. Podés dejarlo **Private** (privado). Tocá **Create repository**.
3. En la pantalla siguiente, tocá el link **uploading an existing file**.
4. Arrastrá **el contenido** de esta carpeta: las carpetas `public` y `functions` y los archivos `schema.sql`, `seed.sql` y `LEEME.md`. Respetá las carpetas: `index.html` tiene que quedar dentro de `public`, y `[[path]].js` dentro de `functions/api`.
5. Abajo, tocá **Commit changes**.

## Paso 3. Crear la base de datos en Cloudflare

1. En el panel de Cloudflare, buscá **D1** (en el menú, dentro de "Storage & Databases" o "Almacenamiento y bases de datos").
2. Tocá **Create database** y ponele de nombre `foodtrip`.
3. Entrá a la base y abrí la pestaña **Console**.
4. Abrí `schema.sql` con cualquier editor de texto, copiá todo, pegalo en la consola y tocá **Execute**.
5. Hacé lo mismo con `seed.sql`. Al final deberías tener 75 lugares (lo podés comprobar ejecutando `SELECT COUNT(*) FROM lugares;`).

## Paso 4. Crear el sitio en Cloudflare Pages

1. En el panel, andá a **Workers & Pages** → **Create** → pestaña **Pages** → **Connect to Git**.
2. Autorizá a Cloudflare a ver tu GitHub y elegí el repositorio `foodtrip`.
3. En la configuración:
   - **Framework preset:** None (ninguno)
   - **Build command:** dejalo **vacío**
   - **Build output directory:** `public`
4. Tocá **Save and Deploy**. En un minuto tenés tu dirección, algo como `https://foodtrip.pages.dev`.

> En este primer intento la app abre pero dice que falta la base de datos. Es normal: se conecta en el paso siguiente.

## Paso 5. Conectar la base de datos y poner tu clave

Dentro del proyecto de Pages, andá a **Settings**:

1. **Bindings** → **Add** → **D1 database**
   - Variable name: `DB` (en mayúsculas, exactamente así)
   - D1 database: `foodtrip`
2. **Variables and Secrets** → **Add**, y cargá dos, de tipo **Secret**:
   - `ADMIN_KEY` → una clave larga que solo sepas vos (por ejemplo, tres palabras y números: `pistacho-rampa-2026-Haedo`).
   - `SALT` → cualquier texto largo y al azar. Sirve para que las huellas anónimas no se puedan adivinar. **No lo cambies después**, porque la gente perdería el permiso de editar lo que ya cargó.
3. Volvé a **Deployments**, abrí el menú "…" del último despliegue y tocá **Retry deployment**, para que tome los cambios.

## Paso 6. Probar y activar tu modo administradora

1. Abrí tu dirección (`https://foodtrip.pages.dev`), elegí una comida y cargá una opinión de prueba.
2. Para activar el modo administradora en tu celular o compu, abrí **una sola vez**:
   `https://foodtrip.pages.dev/?admin=TU_CLAVE`
   La app guarda la clave en ese navegador y la borra de la dirección. Al pie vas a ver "Modo administradora".
3. Para desactivarlo en ese navegador: `https://foodtrip.pages.dev/?admin=`

> No compartas links con `?admin=` adentro.

## Cómo hacer cambios después

- Editás o reemplazás el archivo en GitHub (por ejemplo `public/index.html`) y tocás **Commit changes**. Cloudflare publica la nueva versión sola en un par de minutos.
- Si me pedís cambios en la app, te paso el `index.html` nuevo y lo reemplazás.

## Límites del plan gratis

Para un proyecto como este sobran:

- Visitas a la página: gratis e ilimitadas.
- Pedidos al servidor (`/api`): hasta 100.000 por día.
- Base de datos D1: hasta 500 MB.

## Antes de abrirla a todo el mundo

- **Revisá la lista inicial.** Los nombres y direcciones de `seed.sql` los recopilé de búsquedas públicas, y algunos lugares pueden haber cerrado o cambiado (como pasó con Apolonia en Haedo). Desde el modo administradora los podés editar o borrar en la app.
- **Spam:** hoy cualquiera con el link puede cargar opiniones. Si empiezan a aparecer cosas raras, se puede sumar Cloudflare Turnstile (el "no soy un robot" de Cloudflare, gratis).
- **Términos y privacidad:** si la app se hace pública y crece, conviene una página corta que explique qué se guarda (opiniones, firma opcional, huella anónima del dispositivo) y para qué.
- **Cuentas de usuario:** si más adelante querés que la Foodlist se sincronice entre dispositivos, se puede sumar inicio de sesión (por ejemplo con Google).
