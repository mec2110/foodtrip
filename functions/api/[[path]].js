// MorFan — API en Cloudflare Pages Functions + D1
// Rutas (todas bajo /api):
//   GET    /api/data              -> lugares, opiniones, zonas y tipos
//   POST   /api/lugares           -> sumar lugar
//   PUT    /api/lugares/:id       -> editar lugar (quien lo cargó o la administradora)
//   DELETE /api/lugares/:id       -> borrar lugar y sus opiniones (ídem)
//   POST   /api/feedback          -> cargar opinión (si el dispositivo ya opinó sobre ese lugar, la actualiza)
//   DELETE /api/feedback/:id      -> borrar opinión (quien la cargó o la administradora)
//   POST   /api/zonas | /api/tipos -> sumar zona o tipo de lugar
//   POST   /api/lugares/:id/ig   -> sumar el Instagram si el lugar no lo tiene (cualquiera; avisa por mail)
//   DELETE /api/zonas/:v | /api/tipos/:v -> borrar (quien lo creó o la administradora, si no se usa)
//   GET    /api/data?c=ID         -> lo mismo, pero solo de esa comunidad (hay que ser miembro)
//   POST   /api/comunidades       -> crear comunidad (devuelve el token de invitación)
//   GET    /api/invitacion/TOKEN  -> nombre de la comunidad antes de unirse
//   POST   /api/unirse            -> unirse con el token de invitación
//   DELETE /api/comunidades/:id   -> salir de la comunidad
//   POST   /api/lugares/:id/unir  -> (administradora) unir un lugar duplicado con otro: pasa opiniones y fotos
//   PUT    /api/fotos?feedback=ID&cat=entrada -> subir la foto de una opinión (cuerpo: la imagen ya achicada)
//   GET    /api/foto/:id          -> ver una foto (guardada en R2, binding FOTOS)
//   DELETE /api/fotos/:id         -> borrar foto (quien la subió o la administradora)
//   POST   /api/fotos/:id/denuncia -> denunciar una foto (con 3 denuncias se oculta)
//   POST   /api/feedback/:id/denuncia -> denunciar una opinión (con 3 denuncias se oculta y te avisa por mail)
//   POST   /api/feedback/:id/restaurar -> (administradora) volver a mostrar una opinión denunciada
//   POST   /api/sugerencias       -> comentario sobre la app (solo lo lee la administradora)
//   GET    /api/sugerencias       -> listar comentarios (solo administradora)
//   DELETE /api/sugerencias/:id   -> borrar un comentario (solo administradora)
//
// Fotos: 1 por opinión, hasta 2 por tipo y 6 por lugar (las más viejas se reemplazan).
//
// Comunidades: los lugares con columna "comunidad" solo los ven sus miembros, con sus opiniones.
// La lista pública nunca incluye lugares de comunidades.
//
// Identidad: cada navegador manda un identificador anónimo en el encabezado X-Device.
// En la base se guarda solo una huella (hash) de ese identificador, nunca el valor original.
// Administradora: si el encabezado X-Admin-Key coincide con la variable de entorno ADMIN_KEY,
// puede editar o borrar cualquier cosa.

const CATS = ["heladeria", "desayuno", "brunch", "almuerzo", "merienda", "cena"];
const APTO = ["si", "parcial", "no"];
const CHECKS = ["entrada", "puerta", "circulacion", "mesas", "bano", "vereda"];

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const error = (msg, status = 400) => json({ error: msg }, status);

const txt = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
// Para textos largos: respeta los saltos de línea (hasta una línea en blanco seguida) y solo limpia espacios de más.
const txtLargo = (v, max) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").split("\n").map(l => l.replace(/[ \t\f\v\u00a0]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "");
const nota = v => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
const nuevoId = p => p + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

async function huella(device, sal) {
  if (!device || device.length < 16 || device.length > 100) return null;
  const data = new TextEncoder().encode((sal || "foodtrip") + ":" + device);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

// Código anónimo y estable por dispositivo, solo para la administradora (no identifica a la persona)
function codigoPersona(autor) {
  if (!autor) return "";
  let h = 0;
  for (const ch of String(autor)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h.toString(36).toUpperCase().padStart(5, "0").slice(-5);
}

function igValido(v) {
  const s = txt(v, 200);
  return /^https?:\/\/[^\s]+$/i.test(s) ? s : "";
}

// ---------- Duplicados ----------
const VACIAS = new Set("av avda avenida calle pje pasaje bv blvd boulevard al nro n no numero gral general dr de del la el los las y".split(" "));
const norm = s => String(s || "").replace(/['’`´]/g, "").replace(/(\d)[.,](?=\d{3}\b)/g, "$1").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const tokens = s => norm(s).split(" ").filter(t => t && !VACIAS.has(t));
function mismaDireccion(a, b) {
  const ta = tokens(a), tb = tokens(b);
  if (!ta.length || !tb.length) return false;
  const na = ta.filter(t => /^\d+$/.test(t)), nb = tb.filter(t => /^\d+$/.test(t));
  const pa = ta.filter(t => !/^\d+$/.test(t)), pb = tb.filter(t => !/^\d+$/.test(t));
  if (!na.length || !nb.length) return false;
  return na.some(n => nb.includes(n)) && pa.some(w => w.length > 2 && pb.includes(w));
}
function mismoNombre(a, b) {
  const G = new Set("parrilla pizzeria pizza cafe cafeteria bar resto restaurante restaurant heladeria helados bodegon cerveceria panaderia confiteria rotiseria casa".split(" "));
  const x = tokens(a).filter(t => !G.has(t)).join(" "), y = tokens(b).filter(t => !G.has(t)).join(" ");
  return !!x && !!y && (x === y || (x.length >= 5 && y.length >= 5 && (x.includes(y) || y.includes(x))));
}
const esDuplicado = (n, l) => mismaDireccion(n.direccion, l.direccion) || (mismoNombre(n.nombre, l.nombre) && (norm(n.zona) === norm(l.zona) || !norm(n.direccion) || !norm(l.direccion)));

function lugarDesdeBody(b, extra = []) {
  const nombre = txt(b.nombre, 60);
  const zona = txt(b.zona, 40);
  const tipo = txt(b.tipo, 40);
  const direccion = txt(b.direccion, 80);
  const cats = Array.isArray(b.cats) ? [...new Set(b.cats.filter(c => CATS.includes(c) || extra.includes(c)))] : [];
  if (!nombre) return { err: "Falta el nombre del lugar." };
  if (!zona) return { err: "Falta la zona." };
  if (!direccion) return { err: "Falta la dirección (calle y número)." };
  if (!cats.length) return { err: "Marcá al menos un momento del día." };
  return { nombre, zona, tipo, direccion, cats: JSON.stringify(cats), ig: igValido(b.ig) };
}

// Crea las tablas de comunidades la primera vez (una sola vez por instancia).
let migrado = false;
async function migrar(db) {
  if (migrado) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS comunidades (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, token TEXT NOT NULL UNIQUE, autor TEXT, creado INTEGER)"),
    db.prepare("CREATE TABLE IF NOT EXISTS miembros (comunidad TEXT NOT NULL, autor TEXT NOT NULL, creado INTEGER, PRIMARY KEY (comunidad, autor))"),
    // Visitas anónimas: un código por dispositivo (ya es un hash), el día y la ciudad aproximada que da Cloudflare.
    db.prepare("CREATE TABLE IF NOT EXISTS disp (h TEXT PRIMARY KEY, primero TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS visitas (dia TEXT NOT NULL, h TEXT NOT NULL, ciudad TEXT, region TEXT, PRIMARY KEY (dia, h))"),
    db.prepare("CREATE TABLE IF NOT EXISTS ubic (h TEXT PRIMARY KEY, area TEXT, lugar TEXT, dia TEXT)"),
    // Novedades para el resumen diario por mail (en vez de un mail por cada cosa)
    db.prepare("CREATE TABLE IF NOT EXISTS dup_ok (a TEXT NOT NULL, b TEXT NOT NULL, PRIMARY KEY (a, b))"),
    db.prepare("CREATE TABLE IF NOT EXISTS novedades (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, tipo TEXT NOT NULL, texto TEXT NOT NULL)"),
    // Ajustes que maneja la administradora (por ahora: qué momentos se muestran y en qué orden)
    db.prepare("CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT NOT NULL)"),
    // De dónde llegó cada dispositivo la primera vez (QR o link con ?ref=)
    db.prepare("CREATE TABLE IF NOT EXISTS origen (h TEXT PRIMARY KEY, ref TEXT NOT NULL, dia TEXT NOT NULL)"),
  ]);
  try { await db.prepare("ALTER TABLE lugares ADD COLUMN desde TEXT").run(); } catch (e) { /* ya existe */ }
  try { await db.prepare("ALTER TABLE lugares ADD COLUMN comunidad TEXT").run(); } catch (e) { /* ya existe */ }
  try { await db.prepare("ALTER TABLE feedback ADD COLUMN destacados TEXT").run(); } catch (e) { /* ya existe */ }
  try { await db.prepare("ALTER TABLE feedback ADD COLUMN precio INTEGER").run(); } catch (e) { /* ya existe */ }
  await db.prepare("CREATE TABLE IF NOT EXISTS fotos (id TEXT PRIMARY KEY, lugar TEXT NOT NULL, feedback TEXT NOT NULL, cat TEXT NOT NULL, autor TEXT, creado INTEGER, denuncias INTEGER DEFAULT 0, oculta INTEGER DEFAULT 0)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS fotos_lugar ON fotos(lugar)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS denuncias_foto (foto TEXT NOT NULL, autor TEXT NOT NULL, creado INTEGER, PRIMARY KEY (foto, autor))").run();
  try { await db.prepare("ALTER TABLE feedback ADD COLUMN oculta INTEGER DEFAULT 0").run(); } catch (e) { /* ya existe */ }
  try { await db.prepare("ALTER TABLE feedback ADD COLUMN denuncias INTEGER DEFAULT 0").run(); } catch (e) { /* ya existe */ }
  await db.prepare("CREATE TABLE IF NOT EXISTS denuncias_feedback (feedback TEXT NOT NULL, autor TEXT NOT NULL, creado INTEGER, PRIMARY KEY (feedback, autor))").run();
  for (const c of ["lat REAL", "lng REAL", "geo INTEGER DEFAULT 0"]) { try { await db.prepare(`ALTER TABLE lugares ADD COLUMN ${c}`).run(); } catch (e) { /* ya existe */ } }
  await db.prepare("CREATE TABLE IF NOT EXISTS sugerencias (id TEXT PRIMARY KEY, texto TEXT NOT NULL, autor TEXT, creado INTEGER)").run();
  // Una sola vez: antes "vegano" significaba "veganas o vegetarianas"; se pasa a "vegetariano" (lo seguro para ambos casos)
  await db.prepare("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)").run();
  try { // el resumen diario arranca desde ahora (no manda nada viejo)
    await db.batch([
      db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('resumen-dia', ?)").bind(new Date(Date.now() - 3 * 3600e3 - 86400e3).toISOString().slice(0, 10)),
      db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('resumen-ts', ?)").bind(String(Date.now())),
    ]);
  } catch (e) { /* nada */ }
  const hecho = await db.prepare("SELECT v FROM meta WHERE k='dieta-v2'").first();
  if (!hecho) {
    await db.batch([
      db.prepare("UPDATE feedback SET destacados=REPLACE(destacados,'\"vegano\"','\"vegetariano\"') WHERE destacados LIKE '%\"vegano\"%'"),
      db.prepare("INSERT OR IGNORE INTO meta (k,v) VALUES ('dieta-v2','1')"),
    ]);
  }
  await db.prepare("CREATE INDEX IF NOT EXISTS lugares_comunidad ON lugares(comunidad)").run();
  try {
    const v = await db.prepare("SELECT v FROM meta WHERE k='geo-v'").first();
    if (!v || v.v !== "3") {
      const donde = v ? " WHERE zona LIKE '%caba%'" : ""; // de v2 a v3: solo hay que rehacer CABA
      await db.batch([db.prepare("UPDATE lugares SET geo=0, lat=NULL, lng=NULL" + donde), db.prepare("INSERT OR REPLACE INTO meta (k,v) VALUES ('geo-v','3')")]);
    }
  } catch (e) { /* sin cambios */ }
  // Una opinión por dispositivo y lugar: se queda la más reciente; las fotos de las anteriores pasan a esa
  try {
    const u = await db.prepare("SELECT v FROM meta WHERE k='fb-unico'").first();
    if (!u) {
      const dup = await db.prepare("SELECT autor, lugar FROM feedback WHERE autor IS NOT NULL GROUP BY autor, lugar HAVING COUNT(*) > 1").all();
      let borradas = 0;
      for (const d of dup.results) {
        const fs = (await db.prepare("SELECT id FROM feedback WHERE autor=? AND lugar=? ORDER BY creado DESC").bind(d.autor, d.lugar).all()).results;
        const queda = fs[0].id, viejas = fs.slice(1).map(x => x.id);
        for (const v of viejas) {
          await db.batch([db.prepare("UPDATE fotos SET feedback=? WHERE feedback=?").bind(queda, v), db.prepare("DELETE FROM feedback WHERE id=?").bind(v)]);
          borradas++;
        }
      }
      await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS feedback_unica ON feedback(autor, lugar)").run();
      await db.prepare("INSERT OR REPLACE INTO meta (k,v) VALUES ('fb-unico',?)").bind(String(borradas)).run();
    }
  } catch (e) { /* sin cambios */ }
  // Lugares sumados a una comunidad desde la lista pública: recuerdan su lugar de origen para compartir opiniones
  try { await db.prepare("ALTER TABLE lugares ADD COLUMN origen TEXT").run(); } catch (e) { /* ya existe */ }
  try {
    const o = await db.prepare("SELECT v FROM meta WHERE k='origen-v'").first();
    if (!o) {
      const pubs = (await db.prepare("SELECT id,nombre,zona,direccion FROM lugares WHERE comunidad IS NULL").all()).results;
      const coms = (await db.prepare("SELECT id,nombre,zona,direccion FROM lugares WHERE comunidad IS NOT NULL AND origen IS NULL").all()).results;
      let n = 0;
      for (const c of coms) {
        const m = pubs.find(p => norm(p.nombre) === norm(c.nombre) && (norm(p.direccion) === norm(c.direccion) || norm(p.zona) === norm(c.zona)));
        if (m) { await db.prepare("UPDATE lugares SET origen=? WHERE id=?").bind(m.id, c.id).run(); n++; }
      }
      await db.prepare("INSERT OR REPLACE INTO meta (k,v) VALUES ('origen-v',?)").bind(String(n)).run();
    }
  } catch (e) { /* sin cambios */ }
  migrado = true;
}
const DESTACADOS = ["tranquilo","ruidoso","charlar","musica","tacc","vegano","vegetariano","abundante","chicos","pet","grupos","estac","reserva","tarde"];
const limpiarDest = v => JSON.stringify(Array.isArray(v) ? [...new Set(v.filter(k => DESTACADOS.includes(k)))] : []);
const precioOk = v => [1, 2, 3].includes(Number(v)) ? Number(v) : null;
// Lee qué momentos se muestran y en qué orden. Si nunca se configuró, devuelve null (se ven todos).
async function leerMomentos(db) {
  try {
    const r = await db.prepare("SELECT v FROM config WHERE k = 'momentos'").first();
    return r ? JSON.parse(r.v) : null;
  } catch (e) { return null; }
}

// Momentos que agrega la administradora (además de los 6 fijos). Se guardan en config 'momentos' con nombre e ícono.
const ICONOS_MOM = ["copa", "porcion", "hoja", "estrella", "corazon", "taza"];
const ID_MOM = /^m-[a-z0-9-]{1,24}$/;
const MAX_MOM_PROPIOS = 8;
async function idsMomentosPropios(db) {
  return ((await leerMomentos(db)) || []).filter(m => m && m.nombre && ID_MOM.test(m.id)).map(m => m.id);
}
// Links extra del menú (Instagram, una nota, etc.). Se guardan en config 'links'.
const MAX_LINKS = 8;
async function leerLinks(db) {
  try {
    const r = await db.prepare("SELECT v FROM config WHERE k = 'links'").first();
    return r ? JSON.parse(r.v) : [];
  } catch (e) { return []; }
}
const urlLink = v => {
  const u = txt(v, 300);
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(u)) return u;
  try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch (e) { return ""; }
};

const CATS_FOTO = ["entrada", "bano", "salon", "plato"];
const TIPOS_IMG = ["image/webp", "image/jpeg"];
const MAX_FOTO = 700 * 1024;
const idFoto = () => { const a = new Uint8Array(18); crypto.getRandomValues(a); return "p" + [...a].map(b => b.toString(16).padStart(2, "0")).join(""); };
// Borra de R2 y de la base las fotos que cumplan la condición
async function borrarFotos(db, env, where, ...args) {
  const r = await db.prepare(`SELECT id FROM fotos WHERE ${where}`).bind(...args).all();
  const ids = r.results.map(x => x.id);
  if (!ids.length) return;
  if (env.FOTOS) await env.FOTOS.delete(ids);
  await db.prepare(`DELETE FROM fotos WHERE ${where}`).bind(...args).run();
}
const tokenNuevo = () => {
  const a = new Uint8Array(12); crypto.getRandomValues(a);
  return [...a].map(b => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
};
const esMiembro = async (db, com, yo) =>
  !!yo && !!(await db.prepare("SELECT 1 FROM miembros WHERE comunidad=? AND autor=?").bind(com, yo).first());

// Aviso por mail a la administradora (opcional): necesita los secretos RESEND_API_KEY y MAIL_ADMIN.
// Sin dominio propio, Resend solo deja enviar al mail de la cuenta, que es justo lo que necesitamos.

// ---------- Zona de quien participa (anónima) y resumen diario ----------
async function desdeDonde(db, yo, request) {
  try {
    const u = yo ? await db.prepare("SELECT area, lugar FROM ubic WHERE h=?").bind(yo).first() : null;
    if (u && u.area && u.area !== "Otra") return `${u.lugar ? u.lugar + " · " : ""}${u.area === "CABA" ? "CABA" : "zona " + u.area.toLowerCase()} (por «Cerca mío»)`;
    if (u && u.area === "Otra") return "fuera del AMBA (por «Cerca mío»)";
  } catch (e) { /* sin dato */ }
  const c = (request && request.cf) || {};
  return c.city ? `${c.city} (según la conexión, aproximado)` : "sin dato";
}
async function anotarOpinion(db, yo, request, lugar, b, editada) {
  try {
    const l = await db.prepare("SELECT nombre, comunidad FROM lugares WHERE id=?").bind(lugar).first();
    if (!l || l.comunidad) return; // las de comunidades son privadas
    const APT = { si: "accesible", parcial: "accesible con ayuda", no: "no accesible" };
    const notas = [["Acc.", b.acc], ["Servicio", b.servicio], ["Comida", b.comida]].filter(x => x[1]).map(x => `${x[0]} ${x[1]}`).join(" · ");
    await anotar(db, "opinion", `${l.nombre}${editada ? " (editó su opinión)" : ""}: ${APT[b.apto] || b.apto || ""}${notas ? " · " + notas : ""}${b.comentario ? "\n  «" + String(b.comentario).slice(0, 300) + "»" : ""}\n  Persona ${codigoPersona(yo)} · Desde: ${await desdeDonde(db, yo, request)}`);
  } catch (e) { /* no frena la opinión */ }
}
async function anotar(db, tipo, texto) {
  try { await db.prepare("INSERT INTO novedades (ts, tipo, texto) VALUES (?, ?, ?)").bind(Date.now(), tipo, texto).run(); } catch (e) { /* no frena la acción */ }
}
const diaAR = (ms = Date.now()) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);
const horaAR = (ms = Date.now()) => new Date(ms - 3 * 3600e3).getUTCHours();
let ultimoChequeoResumen = 0;
// Manda el resumen del día a partir de las 23 h (o el del día anterior si quedó pendiente). Una sola vez por día.
async function resumenSiToca(env, db, forzar = false) {
  if (!forzar && Date.now() - ultimoChequeoResumen < 10 * 60e3) return { ok: true, motivo: "chequeado hace poco" };
  ultimoChequeoResumen = Date.now();
  const hoy = diaAR(), objetivo = horaAR() >= 23 ? hoy : diaAR(Date.now() - 86400e3);
  const m = await db.prepare("SELECT k, v FROM meta WHERE k IN ('resumen-dia','resumen-ts')").all();
  const meta = Object.fromEntries(m.results.map(r => [r.k, r.v]));
  if (meta["resumen-dia"] && meta["resumen-dia"] >= objetivo) return { ok: true, motivo: "ya enviado", dia: meta["resumen-dia"] };
  const desde = Number(meta["resumen-ts"]) || Date.now() - 86400e3, hasta = Date.now();
  // Reservar el día antes de mandar, para que dos pedidos a la vez no manden dos mails
  const res = await db.prepare("INSERT INTO meta (k, v) VALUES ('resumen-dia', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE meta.v IS NULL OR meta.v < excluded.v").bind(objetivo).run();
  if (!res.meta || !res.meta.changes) return { ok: true, motivo: "ya enviado" };
  await db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('resumen-ts', ?)").bind(String(hasta)).run();
  const diaDesde = diaAR(desde);
  const [nov, vis, nuevas, zonas, ciudades] = await db.batch([
    db.prepare("SELECT tipo, texto, ts FROM novedades WHERE ts > ? AND ts <= ? ORDER BY ts").bind(desde, hasta),
    db.prepare("SELECT COUNT(DISTINCT h) AS n FROM visitas WHERE dia >= ? AND dia <= ?").bind(diaDesde, objetivo),
    db.prepare("SELECT COUNT(*) AS n FROM disp WHERE primero >= ? AND primero <= ?").bind(diaDesde, objetivo),
    db.prepare("SELECT area, COALESCE(lugar,'') AS lugar, COUNT(*) AS n FROM ubic WHERE dia >= ? AND dia <= ? GROUP BY area, lugar ORDER BY n DESC").bind(diaDesde, objetivo),
    db.prepare("SELECT COALESCE(ciudad,'Sin dato') AS ciudad, COUNT(DISTINCT h) AS n FROM visitas WHERE dia >= ? AND dia <= ? GROUP BY ciudad ORDER BY n DESC LIMIT 15").bind(diaDesde, objetivo),
  ]);
  const comN = (await db.prepare("SELECT COUNT(*) AS n FROM comunidades WHERE creado > ? AND creado <= ?").bind(desde, hasta).first())?.n || 0;
  const unidos = (await db.prepare("SELECT COUNT(*) AS n FROM miembros m JOIN comunidades c ON c.id = m.comunidad WHERE m.creado > ? AND m.creado <= ? AND m.autor <> c.autor").bind(desde, hasta).first())?.n || 0;
  const personas = vis.results[0]?.n || 0, nuevasN = nuevas.results[0]?.n || 0, items = nov.results;
  if (!personas && !items.length && !comN && !unidos) return { ok: true, motivo: "sin novedades", dia: objetivo };
  const TIT = { lugar: "Lugares nuevos", opinion: "Opiniones", ig: "Instagram sumados", comentario: "Comentarios sobre la app", denuncia: "Denuncias" };
  const grupos = {};
  for (const it of items) (grupos[it.tipo] = grupos[it.tipo] || []).push(it);
  const hora = ts => new Date(ts).toLocaleTimeString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hour12: false });
  let t = `Visitas: ${personas} ${personas === 1 ? "persona" : "personas"} (${nuevasN} ${nuevasN === 1 ? "nueva" : "nuevas"}).\n`;
  if (zonas.results.length) t += "Zonas (por «Cerca mío»): " + zonas.results.map(z => `${z.lugar || z.area}${z.area !== "CABA" && z.lugar ? " (" + z.area.toLowerCase() + ")" : ""} ${z.n}`).join(" · ") + "\n";
  if (comN || unidos) t += `Comunidades: ${comN} ${comN === 1 ? "creada" : "creadas"} y ${unidos} ${unidos === 1 ? "persona se sumó" : "personas se sumaron"} por invitación.\n`;
  if (ciudades.results.length) t += "Ciudad según la conexión: " + ciudades.results.map(c => `${c.ciudad} ${c.n}`).join(" · ") + "\n";
  for (const k of Object.keys(TIT)) if (grupos[k]) t += `\n${TIT[k]} (${grupos[k].length})\n` + grupos[k].map(it => `— ${hora(it.ts)} h · ${it.texto}`).join("\n\n") + "\n";
  if (!items.length) t += "\nNo hubo lugares, opiniones ni comentarios nuevos.\n";
  const fechaTxt = new Date(Date.parse(objetivo + "T15:00:00Z")).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", weekday: "long", day: "numeric", month: "numeric" });
  await avisarPorMail(env, t, `Resumen de MorFan · ${fechaTxt}`, "Lo de cada día te llega en un solo mail, a las 23 h. El detalle está en la app, en modo administradora («Visitas», «Lugares nuevos», «Ver comentarios sobre la app»).");
  return { ok: true, enviado: objetivo, novedades: items.length, personas, ...(env.RESEND_API_KEY ? {} : { texto: t }) };
}

async function avisarPorMail(env, texto, asunto = "Nuevo comentario sobre MorFan", pie = 'Los ves todos en la app, en modo administradora: "Ver comentarios sobre la app".') {
  if (!env.RESEND_API_KEY || !env.MAIL_ADMIN) return;
  const fecha = new Date().toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" });
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "MorFan <onboarding@resend.dev>",
        to: [env.MAIL_ADMIN],
        subject: asunto,
        text: `${texto}\n\n— Recibido el ${fecha}. ${pie}`,
      }),
    });
  } catch (e) { /* si falla el mail, el comentario igual queda guardado */ }
}


// Ubicación aproximada de cada lugar (para "Más cerca mío"). Usa Nominatim de OpenStreetMap
// respetando su política: 1 consulta por vez, como mucho una cada 2 segundos, User-Agent propio
// y resultado guardado en la base para no repetir. Se apaga con la variable GEO_OFF.
const sinTildes = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function nominatim(params) {
  const u = "https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&countrycodes=ar&" + params;
  const r = await fetch(u, { headers: { "User-Agent": "MorFan/1.0 (https://morfanapp.com)", "Accept-Language": "es" } });
  if (!r.ok) throw new Error("nominatim " + r.status);
  return await r.json();
}
// Un resultado sirve solo si su dirección menciona la zona del lugar (barrio, localidad o partido).
function enZona(res, zona) {
  const base = sinTildes(zona).replace(/\(.*?\)/g, "").trim();
  if (!base) return true;
  const claves = [base];
  if (/\bcaba\b|capital federal/.test(sinTildes(zona))) claves.push("ciudad autonoma de buenos aires");
  const a = res.address || {};
  const partes = [a.suburb, a.neighbourhood, a.quarter, a.city_district, a.town, a.city, a.village, a.municipality, a.county, a.state_district, res.display_name].map(sinTildes);
  return partes.some((t) => t && claves.some((z) => t.includes(z)));
}
async function geocodificar(env, db, l) {
  const dir = String(l.direccion || "").trim(), zonaOrig = String(l.zona || "").trim();
  const zona = /\bcaba\b/i.test(zonaOrig) ? (zonaOrig.replace(/\(.*?\)/g, "").trim().replace(/^caba$/i, "") || "Ciudad Autónoma de Buenos Aires") + (/^caba$/i.test(zonaOrig) ? "" : ", Ciudad Autónoma de Buenos Aires") : zonaOrig;
  let lat = null, lng = null, ok = false;
  const intentos = [];
  if (dir) intentos.push("q=" + encodeURIComponent([dir, zona, "Argentina"].filter(Boolean).join(", ")));
  if (dir && zona) intentos.push("street=" + encodeURIComponent(dir) + "&city=" + encodeURIComponent(zona));
  if (zona) intentos.push("q=" + encodeURIComponent(zona + ", Argentina"));
  try {
    for (let i = 0; i < intentos.length && !ok; i++) {
      if (i) await esperar(1100); // máx. 1 consulta por segundo (política de Nominatim)
      const rs = await nominatim(intentos[i]);
      const r = rs.find((x) => enZona(x, zonaOrig));
      if (r) { lat = +r.lat; lng = +r.lon; ok = true; }
    }
  } catch (e) { return; } // sin conexión o límite: se reintenta más adelante
  await db.prepare("UPDATE lugares SET lat=?, lng=?, geo=1 WHERE id=?").bind(lat, lng, l.id).run();
}
async function geoPendiente(env, db, lote = 1) {
  if (env.GEO_OFF) return;
  const ahora = Date.now();
  const m = await db.prepare("SELECT v FROM meta WHERE k='geo-ultimo'").first().catch(() => null);
  if (m && ahora - Number(m.v) < 4000) return;
  const ls = (await db.prepare("SELECT id,direccion,zona FROM lugares WHERE COALESCE(geo,0)=0 AND ((direccion IS NOT NULL AND direccion<>'') OR (zona IS NOT NULL AND zona<>'')) LIMIT ?").bind(lote).all()).results;
  for (const l of ls) {
    await db.prepare("INSERT OR REPLACE INTO meta (k,v) VALUES ('geo-ultimo',?)").bind(String(Date.now())).run();
    await geocodificar(env, db, l);
    await esperar(1100);
  }
}
export async function onRequest({ request, env, params, waitUntil }) {
  if (!env.DB) return error("Falta conectar la base de datos (binding DB).", 500);
  const db = env.DB;
  await migrar(db);
  const path = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const [recurso, id] = path;
  const metodo = request.method;
  const yo = await huella(request.headers.get("X-Device"), env.SALT);
  const admin = !!env.ADMIN_KEY && request.headers.get("X-Admin-Key") === env.ADMIN_KEY;
  if (waitUntil && recurso !== "resumen") waitUntil(resumenSiToca(env, db).catch(() => {}));

  let body = {};
  const esSubida = metodo === "PUT" && recurso === "fotos" && !id;
  if ((metodo === "POST" || metodo === "PUT") && !esSubida) {
    try { body = await request.json(); } catch { return error("Datos inválidos."); }
    if (!yo) return error("Falta el identificador del dispositivo.", 401);
  }
  if (metodo === "DELETE" && !yo && !admin) return error("Falta el identificador del dispositivo.", 401);
  if (esSubida && !yo) return error("Falta el identificador del dispositivo.", 401);

  try {
    // ---------- Lectura ----------
    if (metodo === "GET" && recurso === "data") {
      const com = new URL(request.url).searchParams.get("c") || null;
      if (com && !(await esMiembro(db, com, yo))) return error("No sos parte de esa comunidad.", 403);
      const filtro = com ? "comunidad=?" : "comunidad IS NULL";
      const lq = db.prepare(`SELECT id,nombre,zona,tipo,direccion,cats,ig,autor,base,creado,lat,lng,origen,desde FROM lugares WHERE ${filtro} ORDER BY nombre`);
      const fq = db.prepare(`SELECT id,lugar,apto,acc,servicio,comida,checks,fecha,firma,comentario,destacados,precio,autor,creado,oculta,denuncias FROM feedback WHERE lugar IN (SELECT id FROM lugares WHERE ${filtro})${admin ? "" : " AND COALESCE(oculta,0)=0"} ORDER BY creado DESC`);
      const pq = db.prepare(`SELECT id,lugar,feedback,cat,autor,creado FROM fotos WHERE oculta=0 AND feedback NOT IN (SELECT id FROM feedback WHERE COALESCE(oculta,0)=1) AND lugar IN (SELECT id FROM lugares WHERE ${filtro}) ORDER BY creado DESC`);
      const [l, f, z, t, c, ph] = await db.batch([
        com ? lq.bind(com) : lq,
        com ? fq.bind(com) : fq,
        db.prepare("SELECT v FROM zonas ORDER BY creado"),
        db.prepare("SELECT v FROM tipos ORDER BY creado"),
        // "otros": cuándo se sumó cada lugar que cargó otra persona (para avisar de novedades en la comunidad)
        db.prepare("SELECT c.id,c.nombre,c.token,c.autor,(SELECT COUNT(*) FROM miembros m2 WHERE m2.comunidad=c.id) AS n,(SELECT GROUP_CONCAT(l.creado) FROM lugares l WHERE l.comunidad=c.id AND COALESCE(l.autor,'')<>?) AS otros FROM comunidades c JOIN miembros m ON m.comunidad=c.id WHERE m.autor=? ORDER BY c.nombre").bind(yo || "-", yo || "-"),
        com ? pq.bind(com) : pq,
      ]);
      if (waitUntil) waitUntil(geoPendiente(env, db, admin ? 8 : 3).catch(() => {}));
      let fbRes = f.results, fotoRes = ph.results;
      if (com) {
        const mapa = {};
        for (const r of l.results) if (r.origen) mapa[r.origen] = r.id;
        const ors = Object.keys(mapa);
        if (ors.length) {
          const qs = ors.map(() => "?").join(",");
          const [fo, po] = await db.batch([
            db.prepare(`SELECT id,lugar,apto,acc,servicio,comida,checks,fecha,firma,comentario,destacados,precio,autor,creado,oculta,denuncias FROM feedback WHERE lugar IN (${qs})${admin ? "" : " AND COALESCE(oculta,0)=0"} ORDER BY creado DESC`).bind(...ors),
            db.prepare(`SELECT id,lugar,feedback,cat,autor,creado FROM fotos WHERE oculta=0 AND feedback NOT IN (SELECT id FROM feedback WHERE COALESCE(oculta,0)=1) AND lugar IN (${qs}) ORDER BY creado DESC`).bind(...ors),
          ]);
          fbRes = fbRes.concat(fo.results.map(r => ({ ...r, lugar: mapa[r.lugar] })));
          fotoRes = fotoRes.concat(po.results.map(r => ({ ...r, lugar: mapa[r.lugar] })));
        }
      }
      return json({
        admin,
        comunidad: com,
        comunidades: c.results.map(({ autor, ...r }) => ({ ...r, mia: !!yo && autor === yo })),
        lugares: l.results.map(({ autor, desde, ...r }) => ({ ...r, ...(admin && desde ? { desde } : {}), cats: JSON.parse(r.cats || "[]"), mine: !!yo && autor === yo, ...(admin && !r.base ? { quien: codigoPersona(autor) } : {}) })),
        feedback: fbRes.map(({ autor, oculta, denuncias, ...r }) => ({ ...r, ...(admin ? { oculta: !!oculta, denuncias: denuncias || 0 } : {}), checks: JSON.parse(r.checks || "{}"), destacados: JSON.parse(r.destacados || "[]"), mine: !!yo && autor === yo })),
        zonas: z.results.map(r => r.v),
        tipos: t.results.map(r => r.v),
        momentos: await leerMomentos(db),
        links: await leerLinks(db),
        fotosOn: !!env.FOTOS,
        fotos: fotoRes.map(({ autor, ...r }) => ({ ...r, mine: !!yo && autor === yo })),
      });
    }

    // ---------- Lugares ----------
    if (recurso === "lugares") {
      if (metodo === "POST" && !id) {
        const v = lugarDesdeBody(body, await idsMomentosPropios(db));
        if (v.err) return error(v.err);
        const com = body.comunidad ? txt(body.comunidad, 60) : null;
        if (com && !(await esMiembro(db, com, yo))) return error("No sos parte de esa comunidad.", 403);
        if (!body.forzar) {
          const r = await db.prepare(`SELECT id,nombre,zona,direccion FROM lugares WHERE ${com ? "comunidad=?" : "comunidad IS NULL"}`).bind(...(com ? [com] : [])).all();
          const dup = r.results.find(l => esDuplicado(v, l));
          if (dup) return json({ error: `Parece que «${dup.nombre}» ya está cargado${dup.direccion ? " en " + dup.direccion : ""}.`, duplicado: dup }, 409);
        }
        const nid = nuevoId("u");
        let origen = null;
        if (com && body.origen) {
          const o = await db.prepare("SELECT id FROM lugares WHERE id=? AND comunidad IS NULL").bind(txt(body.origen, 60)).first();
          if (o) origen = o.id;
        }
        await db.prepare("INSERT INTO lugares (id,nombre,zona,tipo,direccion,cats,ig,autor,base,creado,comunidad,origen) VALUES (?,?,?,?,?,?,?,?,0,?,?,?)")
          .bind(nid, v.nombre, v.zona, v.tipo, v.direccion, v.cats, v.ig, yo, Date.now(), com, origen).run();
        if (waitUntil && v.direccion) waitUntil(geocodificar(env, db, { id: nid, direccion: v.direccion, zona: v.zona }).catch(() => {}));
        if (!com) {
          const n = await db.prepare("SELECT COUNT(*) AS n FROM lugares WHERE autor=? AND comunidad IS NULL").bind(yo).first();
          const momentos = JSON.parse(v.cats || "[]").join(", ");
          const dd = await desdeDonde(db, yo, request);
          await db.prepare("UPDATE lugares SET desde=? WHERE id=?").bind(dd, nid).run();
          await anotar(db, "lugar", `${v.nombre} · ${v.tipo} · ${v.zona} · ${v.direccion || "sin dirección"}${momentos ? "\n  Momentos: " + momentos : ""}${v.ig ? "\n  Instagram: " + v.ig : "\n  Sin Instagram"}\n  Lo cargó la persona ${codigoPersona(yo)} (${n ? n.n : 1} en total) · Desde: ${dd}`);
        }
        return json({ ok: true, id: nid }, 201);
      }
      if (metodo === "POST" && id && path[2] === "unir") {
        if (!admin) return error("Solo la administradora puede unir lugares.", 403);
        const destino = txt(body.destino, 60);
        if (!destino || destino === id) return error("Elegí con qué lugar unirlo.");
        const a = await db.prepare("SELECT id,cats FROM lugares WHERE id=?").bind(id).first();
        const b = await db.prepare("SELECT id,cats FROM lugares WHERE id=?").bind(destino).first();
        if (!a || !b) return error("Alguno de los lugares ya no existe.", 404);
        const cats = JSON.stringify([...new Set([...JSON.parse(a.cats || "[]"), ...JSON.parse(b.cats || "[]")])]);
        await db.batch([
          db.prepare("UPDATE feedback SET lugar=? WHERE lugar=?").bind(destino, id),
          db.prepare("UPDATE fotos SET lugar=? WHERE lugar=?").bind(destino, id),
          db.prepare("UPDATE lugares SET cats=? WHERE id=?").bind(cats, destino),
          db.prepare("DELETE FROM lugares WHERE id=?").bind(id),
        ]);
        return json({ ok: true });
      }
      if ((metodo === "PUT" || metodo === "DELETE") && id) {
        const actual = await db.prepare("SELECT l.autor,l.base,l.comunidad,c.autor AS creador FROM lugares l LEFT JOIN comunidades c ON c.id=l.comunidad WHERE l.id=?").bind(id).first();
        if (!actual) return error("Ese lugar ya no existe.", 404);
        const puede = admin || (!actual.base && actual.autor && actual.autor === yo) || (actual.comunidad && actual.creador && actual.creador === yo);
        if (!puede) return error("Solo puede cambiarlo quien lo cargó o la administradora.", 403);
        if (metodo === "DELETE") {
          await borrarFotos(db, env, "lugar=?", id);
          await db.batch([
            db.prepare("DELETE FROM feedback WHERE lugar=?").bind(id),
            db.prepare("DELETE FROM lugares WHERE id=?").bind(id),
          ]);
          return json({ ok: true });
        }
        const v = lugarDesdeBody(body, await idsMomentosPropios(db));
        if (v.err) return error(v.err);
        await db.prepare("UPDATE lugares SET nombre=?,zona=?,tipo=?,direccion=?,cats=?,ig=?,editado=?,geo=0 WHERE id=?")
          .bind(v.nombre, v.zona, v.tipo, v.direccion, v.cats, v.ig, Date.now(), id).run();
        // La administradora puede fijar la ubicación a mano (por ejemplo, locales en una esquina)
        const la = Number(body.lat), ln = Number(body.lng);
        if (admin && isFinite(la) && isFinite(ln) && la < -21 && la > -56 && ln < -53 && ln > -74) {
          await db.prepare("UPDATE lugares SET lat=?,lng=?,geo=1 WHERE id=?").bind(la, ln, id).run();
        }
        return json({ ok: true });
      }
    }

    // ---------- Opiniones ----------
    if (recurso === "feedback" && metodo === "POST" && id && path[2] === "denuncia") {
      if (!yo) return error("Falta el identificador del dispositivo.", 401);
      const fila = await db.prepare("SELECT autor,lugar,comentario FROM feedback WHERE id=?").bind(id).first();
      if (!fila) return error("Esa opinión ya no existe.", 404);
      if (fila.autor && fila.autor === yo) return error("No podés denunciar tu propia opinión.", 400);
      const nueva = await db.prepare("INSERT OR IGNORE INTO denuncias_feedback (feedback,autor,creado) VALUES (?,?,?)").bind(id, yo, Date.now()).run();
      const n = (await db.prepare("SELECT COUNT(*) AS n FROM denuncias_feedback WHERE feedback=?").bind(id).first()).n;
      await db.prepare("UPDATE feedback SET denuncias=?, oculta=CASE WHEN ?>=3 THEN 1 ELSE COALESCE(oculta,0) END WHERE id=?").bind(n, n, id).run();
      if (nueva.meta && nueva.meta.changes) {
        const l = await db.prepare("SELECT nombre FROM lugares WHERE id=?").bind(fila.lugar).first();
        const aviso = `Denunciaron una opinión sobre ${l ? l.nombre : "un lugar"} (${n} ${n === 1 ? "denuncia" : "denuncias"}${n >= 3 ? ", ya quedó oculta" : ""}).\n\nComentario: ${fila.comentario || "(sin comentario)"}`;
        await anotar(db, "denuncia", aviso.replace(/\n\n/g, " · "));
      }
      return json({ ok: true, oculta: n >= 3 });
    }
    if (recurso === "feedback" && metodo === "POST" && id && path[2] === "restaurar") {
      if (!admin) return error("Solo la administradora puede restaurar opiniones.", 403);
      await db.batch([db.prepare("DELETE FROM denuncias_feedback WHERE feedback=?").bind(id), db.prepare("UPDATE feedback SET oculta=0, denuncias=0 WHERE id=?").bind(id)]);
      return json({ ok: true });
    }
    if (recurso === "feedback") {
      if (metodo === "POST") {
        const lugar = txt(body.lugar, 80);
        const lg = lugar && (await db.prepare("SELECT comunidad FROM lugares WHERE id=?").bind(lugar).first());
        if (!lg) return error("No encontramos ese lugar.", 404);
        if (lg.comunidad && !(await esMiembro(db, lg.comunidad, yo))) return error("No sos parte de esa comunidad.", 403);
        if (!APTO.includes(body.apto)) return error("Elegí si es accesible o no.");
        const checks = {};
        if (body.checks && typeof body.checks === "object")
          for (const k of CHECKS) if (body.checks[k] === "si" || body.checks[k] === "no" || (k === "entrada" && ["sin", "rampa", "pedido"].includes(body.checks[k]))) checks[k] = body.checks[k];
        const fecha = /^\d{4}-\d{2}-\d{2}$/.test(body.fecha || "") ? body.fecha : null;
        // Si este dispositivo ya opinó sobre el lugar, se actualiza esa opinión (una por persona)
        const previa = await db.prepare("SELECT id FROM feedback WHERE autor=? AND lugar=? ORDER BY creado DESC").bind(yo, lugar).first();
        if (previa) {
          await db.prepare("UPDATE feedback SET apto=?,acc=?,servicio=?,comida=?,checks=?,fecha=?,firma=?,comentario=?,destacados=?,precio=? WHERE id=?")
            .bind(body.apto, nota(body.acc), nota(body.servicio), nota(body.comida), JSON.stringify(checks),
                  fecha, txt(body.firma, 40), txtLargo(body.comentario, 1000), limpiarDest(body.destacados), precioOk(body.precio), previa.id).run();
          await anotarOpinion(db, yo, request, lugar, body, true);
          return json({ ok: true, id: previa.id, actualizada: true });
        }
        const nid = nuevoId("f");
        await db.prepare("INSERT INTO feedback (id,lugar,apto,acc,servicio,comida,checks,fecha,firma,comentario,destacados,precio,autor,creado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(nid, lugar, body.apto, nota(body.acc), nota(body.servicio), nota(body.comida), JSON.stringify(checks),
                fecha, txt(body.firma, 40), txtLargo(body.comentario, 1000), limpiarDest(body.destacados), precioOk(body.precio), yo, Date.now()).run();
        await anotarOpinion(db, yo, request, lugar, body, false);
        return json({ ok: true, id: nid }, 201);
      }
      if (metodo === "PUT" && id) {
        const actual = await db.prepare("SELECT autor FROM feedback WHERE id=?").bind(id).first();
        if (!actual) return error("Esa opinión ya no existe.", 404);
        if (!admin && !(actual.autor && actual.autor === yo)) return error("Solo puede editarla quien la cargó.", 403);
        if (!APTO.includes(body.apto)) return error("Elegí si es accesible o no.");
        const checks = {};
        if (body.checks && typeof body.checks === "object")
          for (const k of CHECKS) if (body.checks[k] === "si" || body.checks[k] === "no" || (k === "entrada" && ["sin", "rampa", "pedido"].includes(body.checks[k]))) checks[k] = body.checks[k];
        const fecha = /^\d{4}-\d{2}-\d{2}$/.test(body.fecha || "") ? body.fecha : null;
        await db.prepare("UPDATE feedback SET apto=?,acc=?,servicio=?,comida=?,checks=?,fecha=?,firma=?,comentario=?,destacados=?,precio=? WHERE id=?")
          .bind(body.apto, nota(body.acc), nota(body.servicio), nota(body.comida), JSON.stringify(checks),
                fecha, txt(body.firma, 40), txtLargo(body.comentario, 1000), limpiarDest(body.destacados), precioOk(body.precio), id).run();
        return json({ ok: true });
      }
      if (metodo === "DELETE" && id) {
        const actual = await db.prepare("SELECT autor FROM feedback WHERE id=?").bind(id).first();
        if (!actual) return error("Esa opinión ya no existe.", 404);
        if (!(admin || (actual.autor && actual.autor === yo))) return error("Solo puede borrarla quien la cargó o la administradora.", 403);
        await borrarFotos(db, env, "feedback=?", id);
        await db.prepare("DELETE FROM feedback WHERE id=?").bind(id).run();
        return json({ ok: true });
      }
    }

    // ---------- Fotos ----------
    if (recurso === "foto" && metodo === "GET" && id) {
      if (!env.FOTOS) return error("Las fotos todavía no están activadas.", 503);
      const fila = await db.prepare("SELECT oculta FROM fotos WHERE id=?").bind(id).first();
      if (!fila || fila.oculta) return error("Esa foto no existe.", 404);
      const obj = await env.FOTOS.get(id);
      if (!obj) return error("Esa foto no existe.", 404);
      const h = new Headers();
      obj.writeHttpMetadata(h);
      h.set("Cache-Control", "public, max-age=31536000, immutable");
      return new Response(obj.body, { headers: h });
    }
    if (recurso === "fotos" && esSubida) {
      if (!env.FOTOS) return error("Las fotos todavía no están activadas.", 503);
      const u = new URL(request.url);
      const fb = u.searchParams.get("feedback") || "", cat = u.searchParams.get("cat") || "";
      if (!CATS_FOTO.includes(cat)) return error("Elegí qué muestra la foto.");
      const tipo = (request.headers.get("Content-Type") || "").split(";")[0].trim();
      if (!TIPOS_IMG.includes(tipo)) return error("La foto tiene que ser JPG o WebP.");
      const op = await db.prepare("SELECT f.autor,f.lugar,l.comunidad FROM feedback f JOIN lugares l ON l.id=f.lugar WHERE f.id=?").bind(fb).first();
      if (!op) return error("No encontramos esa opinión.", 404);
      if (op.autor !== yo) return error("Solo podés subir fotos a tus opiniones.", 403);
      if (op.comunidad && !(await esMiembro(db, op.comunidad, yo))) return error("No sos parte de esa comunidad.", 403);
      const hoy = Date.now() - 24 * 3600 * 1000;
      const cuantas = await db.prepare("SELECT COUNT(*) AS n FROM fotos WHERE autor=? AND creado>?").bind(yo, hoy).first();
      if (cuantas && cuantas.n >= 10) return error("Llegaste al máximo de 10 fotos por día. Probá mañana.", 429);
      const datos = await request.arrayBuffer();
      if (!datos.byteLength) return error("La foto está vacía.");
      if (datos.byteLength > MAX_FOTO) return error("La foto es muy pesada.", 413);
      // 1 foto por opinión: si ya tenía, se reemplaza
      await borrarFotos(db, env, "feedback=?", fb);
      const nid = idFoto();
      await env.FOTOS.put(nid, datos, { httpMetadata: { contentType: tipo } });
      await db.prepare("INSERT INTO fotos (id,lugar,feedback,cat,autor,creado) VALUES (?,?,?,?,?,?)").bind(nid, op.lugar, fb, cat, yo, Date.now()).run();
      // Hasta 2 por tipo y 6 por lugar: se borran las más viejas
      await borrarFotos(db, env, "lugar=? AND cat=? AND id NOT IN (SELECT id FROM fotos WHERE lugar=? AND cat=? ORDER BY creado DESC LIMIT 2)", op.lugar, cat, op.lugar, cat);
      await borrarFotos(db, env, "lugar=? AND id NOT IN (SELECT id FROM fotos WHERE lugar=? ORDER BY creado DESC LIMIT 6)", op.lugar, op.lugar);
      return json({ ok: true, id: nid }, 201);
    }
    if (recurso === "fotos" && metodo === "DELETE" && id) {
      const fila = await db.prepare("SELECT autor FROM fotos WHERE id=?").bind(id).first();
      if (!fila) return error("Esa foto ya no existe.", 404);
      if (!(admin || (fila.autor && fila.autor === yo))) return error("Solo puede borrarla quien la subió o la administradora.", 403);
      await borrarFotos(db, env, "id=?", id);
      return json({ ok: true });
    }
    if (recurso === "fotos" && metodo === "POST" && id && path[2] === "denuncia") {
      if (!yo) return error("Falta el identificador del dispositivo.", 401);
      await db.prepare("INSERT OR IGNORE INTO denuncias_foto (foto,autor,creado) VALUES (?,?,?)").bind(id, yo, Date.now()).run();
      const n = await db.prepare("SELECT COUNT(*) AS n FROM denuncias_foto WHERE foto=?").bind(id).first();
      await db.prepare("UPDATE fotos SET denuncias=?, oculta=CASE WHEN ?>=3 THEN 1 ELSE oculta END WHERE id=?").bind(n.n, n.n, id).run();
      return json({ ok: true });
    }

    // ---------- Comunidades ----------
    // ---------- Sugerencias sobre la app ----------
    // ---------- Pares marcados como «no son duplicados» (administradora) ----------
    // Momentos del menú: la administradora elige cuáles se ven y en qué orden
    if (recurso === "momentos" && metodo === "PUT" && id && path[2] === "lugares") {
      // Elegir de una vez qué lugares entran en un momento propio
      if (!admin) return error("Solo la administradora puede cambiar los momentos.", 403);
      if (!(await idsMomentosPropios(db)).includes(id)) return error("Ese momento no existe. Guardalo primero.", 404);
      const elegidos = new Set(Array.isArray(body.lugares) ? body.lugares.filter(x => typeof x === "string").slice(0, 2000) : []);
      const todos = await db.prepare("SELECT id,cats FROM lugares").all();
      const cambios = [];
      for (const l of todos.results) {
        const cats = JSON.parse(l.cats || "[]");
        const tiene = cats.includes(id), va = elegidos.has(l.id);
        if (tiene === va) continue;
        const nuevas = va ? [...cats, id] : cats.filter(c => c !== id);
        cambios.push(db.prepare("UPDATE lugares SET cats=? WHERE id=?").bind(JSON.stringify(nuevas), l.id));
      }
      for (let k = 0; k < cambios.length; k += 50) await db.batch(cambios.slice(k, k + 50));
      return json({ ok: true, cambiados: cambios.length });
    }

    if (recurso === "momentos" && metodo === "PUT") {
      if (!admin) return error("Solo la administradora puede cambiar los momentos.", 403);
      const b = body || {};
      const lista = Array.isArray(b.momentos) ? b.momentos : [];
      const vistos = new Set();
      const limpio = [];
      let propios = 0;
      for (const m of lista) {
        if (!m || typeof m.id !== "string" || vistos.has(m.id)) continue;
        if (CATS.includes(m.id)) {
          vistos.add(m.id);
          limpio.push({ id: m.id, visible: !!m.visible });
        } else if (ID_MOM.test(m.id)) {
          const nombre = txt(m.nombre, 24);
          if (!nombre) return error("Cada momento nuevo necesita un nombre.", 400);
          if (++propios > MAX_MOM_PROPIOS) return error(`Podés agregar hasta ${MAX_MOM_PROPIOS} momentos propios.`, 400);
          vistos.add(m.id);
          limpio.push({ id: m.id, visible: !!m.visible, nombre, icono: ICONOS_MOM.includes(m.icono) ? m.icono : "estrella" });
        }
      }
      for (const id of CATS) if (!vistos.has(id)) limpio.push({ id, visible: true });
      if (!limpio.some(m => m.visible)) return error("Tiene que quedar al menos un momento visible.", 400);
      await db.prepare("INSERT INTO config (k, v) VALUES ('momentos', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(limpio)).run();
      return json({ ok: true, momentos: limpio });
    }

    // Links del menú: la administradora agrega links propios (se ven en el menú y en el pie)
    if (recurso === "links" && metodo === "PUT") {
      if (!admin) return error("Solo la administradora puede cambiar los links.", 403);
      const lista = Array.isArray(body.links) ? body.links : [];
      if (lista.length > MAX_LINKS) return error(`Podés agregar hasta ${MAX_LINKS} links.`, 400);
      const limpio = [];
      for (const l of lista) {
        const texto = txt(l && l.texto, 40);
        const url = urlLink(l && l.url);
        if (!texto) return error("Cada link necesita un texto.", 400);
        if (!url) return error(`El link «${texto}» tiene que empezar con https:// o ser un mailto:.`, 400);
        limpio.push({ texto, url });
      }
      await db.prepare("INSERT INTO config (k, v) VALUES ('links', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(limpio)).run();
      return json({ ok: true, links: limpio });
    }

    if (recurso === "dupok") {
      if (!admin) return error("Solo la administradora.", 403);
      if (metodo === "GET") return json({ pares: (await db.prepare("SELECT a, b FROM dup_ok").all()).results });
      if (metodo === "POST") {
        const [a, b] = [txt(body.a, 60), txt(body.b, 60)].sort();
        if (!a || !b || a === b) return error("Faltan los lugares.");
        await db.prepare("INSERT OR IGNORE INTO dup_ok (a, b) VALUES (?, ?)").bind(a, b).run();
        return json({ ok: true });
      }
    }
    // ---------- Resumen diario (lo dispara un cron de GitHub a las 23:30; también cualquier visita después de las 23) ----------
    if (recurso === "resumen") {
      return json(await resumenSiToca(env, db, true));
    }
    // ---------- Visitas (anónimas) ----------
    if (recurso === "visita" && metodo === "POST") {
      if (admin) { // la administradora no cuenta como visita
        await db.batch([db.prepare("DELETE FROM visitas WHERE h=?").bind(yo), db.prepare("DELETE FROM disp WHERE h=?").bind(yo), db.prepare("DELETE FROM ubic WHERE h=?").bind(yo)]);
        return json({ ok: true, admin: true });
      }
      const dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
      const cf = request.cf || {};
      const ops = [
        db.prepare("INSERT OR IGNORE INTO disp (h, primero) VALUES (?, ?)").bind(yo, dia),
        db.prepare("INSERT OR IGNORE INTO visitas (dia, h, ciudad, region) VALUES (?, ?, ?, ?)").bind(dia, yo, txt(cf.city || "", 60) || null, txt(cf.region || "", 60) || null),
      ];
      const area = ["CABA", "Oeste", "Sur", "Norte", "Otra"].includes(body.area) ? body.area : null;
      const ref = typeof body.ref === "string" && /^[a-z0-9-]{1,30}$/.test(body.ref) ? body.ref : null;
      if (ref) ops.push(db.prepare("INSERT OR IGNORE INTO origen (h, ref, dia) VALUES (?, ?, ?)").bind(yo, ref, dia));
      if (area) ops.push(db.prepare("INSERT OR REPLACE INTO ubic (h, area, lugar, dia) VALUES (?, ?, ?, ?)").bind(yo, area, txt(body.lugar || "", 40) || null, dia));
      await db.batch(ops);
      return json({ ok: true });
    }
    if (recurso === "visitas" && metodo === "GET") {
      if (!admin) return error("Solo la administradora puede ver las visitas.", 403);
      await db.batch([db.prepare("DELETE FROM visitas WHERE h=?").bind(yo), db.prepare("DELETE FROM disp WHERE h=?").bind(yo), db.prepare("DELETE FROM ubic WHERE h=?").bind(yo)]);
      const desde = new Date(Date.now() - 3 * 3600e3 - 29 * 86400e3).toISOString().slice(0, 10);
      const [dias, tot, nuevos, zonas, ciudades, refs] = await db.batch([
        db.prepare("SELECT v.dia, COUNT(*) AS n, SUM(CASE WHEN d.primero = v.dia THEN 1 ELSE 0 END) AS nuevos FROM visitas v JOIN disp d ON d.h = v.h WHERE v.dia >= ? GROUP BY v.dia ORDER BY v.dia DESC").bind(desde),
        db.prepare("SELECT COUNT(DISTINCT h) AS n FROM visitas WHERE dia >= ?").bind(desde),
        db.prepare("SELECT COUNT(*) AS n FROM disp WHERE primero >= ?").bind(desde),
        db.prepare("SELECT area, COALESCE(lugar, '') AS lugar, COUNT(*) AS n FROM ubic WHERE dia >= ? GROUP BY area, lugar ORDER BY n DESC").bind(desde),
        db.prepare("SELECT COALESCE(ciudad, 'Sin dato') AS ciudad, COALESCE(region, '') AS region, COUNT(DISTINCT h) AS n FROM visitas WHERE dia >= ? GROUP BY ciudad, region ORDER BY n DESC LIMIT 40").bind(desde),
        db.prepare("SELECT ref, COUNT(*) AS n FROM origen WHERE dia >= ? GROUP BY ref ORDER BY n DESC").bind(desde),
      ]);
      const hace30 = Date.now() - 30 * 86400e3;
      const com = await db.prepare(`SELECT
          (SELECT COUNT(*) FROM comunidades) AS total,
          (SELECT COUNT(*) FROM comunidades WHERE creado >= ?) AS nuevas,
          (SELECT COUNT(*) FROM (SELECT comunidad FROM miembros GROUP BY comunidad HAVING COUNT(*) >= 2)) AS compartidas,
          (SELECT COUNT(*) FROM miembros) AS miembros,
          (SELECT COUNT(*) FROM lugares WHERE comunidad IS NOT NULL) AS lugares`).bind(hace30).first();
      return json({ desde, dias: dias.results, personas: tot.results[0]?.n || 0, nuevas: nuevos.results[0]?.n || 0, zonas: zonas.results, ciudades: ciudades.results, refs: refs.results, comunidades: com });
    }
    if (recurso === "geo" && metodo === "POST") {
      if (!admin) return error("Solo la administradora puede hacer esto.", 403);
      const ls = (await db.prepare("SELECT id,direccion,zona FROM lugares WHERE COALESCE(geo,0)=0 AND ((direccion IS NOT NULL AND direccion<>'') OR (zona IS NOT NULL AND zona<>'')) LIMIT 4").all()).results;
      for (const l of ls) { await geocodificar(env, db, l); await esperar(1100); }
      await db.prepare("INSERT OR REPLACE INTO meta (k,v) VALUES ('geo-ultimo',?)").bind(String(Date.now())).run();
      const q = await db.prepare("SELECT SUM(CASE WHEN COALESCE(geo,0)=0 THEN 1 ELSE 0 END) AS pend, SUM(CASE WHEN lat IS NOT NULL THEN 1 ELSE 0 END) AS ok, COUNT(*) AS tot FROM lugares").first();
      return json({ pendientes: q.pend || 0, ubicados: q.ok || 0, total: q.tot || 0 });
    }
    if (recurso === "sugerencias" && metodo === "POST") {
      if (!yo) return error("Falta el identificador del dispositivo.", 401);
      const texto = txtLargo(String(body.texto || ""), 1000);
      if (texto.length < 3) return error("Escribí un poco más.");
      const hoy = Date.now() - 24 * 3600 * 1000;
      const n = await db.prepare("SELECT COUNT(*) AS n FROM sugerencias WHERE autor=? AND creado>?").bind(yo, hoy).first();
      if (n && n.n >= 5) return error("Ya mandaste varios comentarios hoy. ¡Gracias! Probá mañana.", 429);
      await db.prepare("INSERT INTO sugerencias (id,texto,autor,creado) VALUES (?,?,?,?)").bind(crypto.randomUUID(), texto, yo, Date.now()).run();
      await anotar(db, "comentario", `${texto}\n  Persona ${codigoPersona(yo)} · Desde: ${await desdeDonde(db, yo, request)}`);
      return json({ ok: true }, 201);
    }
    if (recurso === "sugerencias" && metodo === "GET") {
      if (!admin) return error("Solo la administradora puede ver los comentarios.", 403);
      const r = await db.prepare("SELECT id,texto,creado FROM sugerencias ORDER BY creado DESC LIMIT 300").all();
      return json({ sugerencias: r.results });
    }
    if (recurso === "sugerencias" && metodo === "DELETE" && id) {
      if (!admin) return error("Solo la administradora puede borrar comentarios.", 403);
      await db.prepare("DELETE FROM sugerencias WHERE id=?").bind(id).run();
      return json({ ok: true });
    }

    if (recurso === "comunidades" && metodo === "POST") {
      const nombre = txt(body.nombre, 40);
      if (!nombre) return error("Ponele un nombre a la comunidad.");
      const cuantas = await db.prepare("SELECT COUNT(*) AS n FROM comunidades WHERE autor=?").bind(yo).first();
      if (cuantas && cuantas.n >= 20) return error("Llegaste al máximo de 20 comunidades creadas.", 429);
      const nid = nuevoId("c"), token = tokenNuevo(), ahora = Date.now();
      await db.batch([
        db.prepare("INSERT INTO comunidades (id,nombre,token,autor,creado) VALUES (?,?,?,?,?)").bind(nid, nombre, token, yo, ahora),
        db.prepare("INSERT INTO miembros (comunidad,autor,creado) VALUES (?,?,?)").bind(nid, yo, ahora),
      ]);
      return json({ ok: true, id: nid, token, nombre }, 201);
    }
    if (recurso === "invitacion" && metodo === "GET" && id) {
      const c = await db.prepare("SELECT id,nombre,(SELECT COUNT(*) FROM miembros WHERE comunidad=comunidades.id) AS n FROM comunidades WHERE token=?").bind(id).first();
      if (!c) return error("Ese link de invitación no existe o ya no es válido.", 404);
      return json({ id: c.id, nombre: c.nombre, n: c.n, ya: await esMiembro(db, c.id, yo) });
    }
    if (recurso === "unirse" && metodo === "POST") {
      const c = await db.prepare("SELECT id,nombre FROM comunidades WHERE token=?").bind(txt(body.token, 40)).first();
      if (!c) return error("Ese link de invitación no existe o ya no es válido.", 404);
      await db.prepare("INSERT OR IGNORE INTO miembros (comunidad,autor,creado) VALUES (?,?,?)").bind(c.id, yo, Date.now()).run();
      return json({ ok: true, id: c.id, nombre: c.nombre });
    }
    if (recurso === "comunidades" && metodo === "DELETE" && id) {
      await db.prepare("DELETE FROM miembros WHERE comunidad=? AND autor=?").bind(id, yo).run();
      const quedan = await db.prepare("SELECT COUNT(*) AS n FROM miembros WHERE comunidad=?").bind(id).first();
      if (!quedan || !quedan.n) {
        // Nadie más en la comunidad: se borra con sus lugares, opiniones y fotos.
        await borrarFotos(db, env, "lugar IN (SELECT id FROM lugares WHERE comunidad=?)", id);
        await db.batch([
          db.prepare("DELETE FROM feedback WHERE lugar IN (SELECT id FROM lugares WHERE comunidad=?)").bind(id),
          db.prepare("DELETE FROM lugares WHERE comunidad=?").bind(id),
          db.prepare("DELETE FROM comunidades WHERE id=?").bind(id),
        ]);
      }
      return json({ ok: true });
    }

    // ---------- Zonas y tipos ----------
    if ((recurso === "zonas" || recurso === "tipos") && metodo === "POST") {
      const v = txt(body.v, 40);
      if (!v) return error("Escribí un nombre.");
      const ya = await db.prepare(`SELECT 1 FROM ${recurso} WHERE lower(v)=lower(?)`).bind(v).first();
      if (ya) return error(`"${v}" ya existe.`, 409);
      await db.prepare(`INSERT INTO ${recurso} (v,autor,creado) VALUES (?,?,?)`).bind(v, yo, Date.now()).run();
      return json({ ok: true }, 201);
    }

    // Sumar el Instagram de un lugar que no lo tiene (cualquier persona); avisa por mail a la administradora
    if (recurso === "lugares" && id && path[2] === "ig" && metodo === "POST") {
      if (!yo) return error("Falta el identificador del dispositivo.", 400);
      const b = body || {};
      const m = String(b.ig || "").trim().match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i) || String(b.ig || "").trim().match(/^@?([A-Za-z0-9._]{1,30})$/);
      if (!m || /^(p|reel|reels|stories|explore)$/i.test(m[1])) return error("Pegá el link del perfil del lugar, por ejemplo instagram.com/nombredellugar.", 400);
      const ig = `https://www.instagram.com/${m[1]}/`;
      const l = await db.prepare("SELECT nombre, ig FROM lugares WHERE id=?").bind(id).first();
      if (!l) return error("No encontramos el lugar.", 404);
      if (l.ig) return error("Este lugar ya tiene Instagram.", 409);
      await db.prepare("UPDATE lugares SET ig=? WHERE id=? AND (ig IS NULL OR ig='')").bind(ig, id).run();
      await anotar(db, "ig", `${l.nombre}: ${ig} · Desde: ${await desdeDonde(db, yo, request)}`);
      return json({ ok: true, ig });
    }

    // Borrar zona o tipo (quien lo creó o la administradora), solo si ningún lugar lo usa
    if ((recurso === "zonas" || recurso === "tipos") && metodo === "DELETE" && id) {
      const v = decodeURIComponent(id);
      const fila = await db.prepare(`SELECT autor FROM ${recurso} WHERE v=?`).bind(v).first();
      if (!fila) return error("No existe.", 404);
      if (!admin && (!yo || fila.autor !== yo)) return error("Solo quien lo creó puede borrarlo.", 403);
      const col = recurso === "zonas" ? "zona" : "tipo";
      const usado = await db.prepare(`SELECT 1 FROM lugares WHERE ${col}=? LIMIT 1`).bind(v).first();
      if (usado) return error("Hay lugares que lo usan.", 409);
      await db.prepare(`DELETE FROM ${recurso} WHERE v=?`).bind(v).run();
      return json({ ok: true });
    }

    return error("Ruta no encontrada.", 404);
  } catch (e) {
    return error("Error del servidor. Probá de nuevo en un rato.", 500);
  }
}
