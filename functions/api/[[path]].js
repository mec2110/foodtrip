// FoodTrip — API en Cloudflare Pages Functions + D1
// Rutas (todas bajo /api):
//   GET    /api/data              -> lugares, opiniones, zonas y tipos
//   POST   /api/lugares           -> sumar lugar
//   PUT    /api/lugares/:id       -> editar lugar (quien lo cargó o la administradora)
//   DELETE /api/lugares/:id       -> borrar lugar y sus opiniones (ídem)
//   POST   /api/feedback          -> cargar opinión
//   DELETE /api/feedback/:id      -> borrar opinión (quien la cargó o la administradora)
//   POST   /api/zonas | /api/tipos -> sumar zona o tipo de lugar
//   GET    /api/data?c=ID         -> lo mismo, pero solo de esa comunidad (hay que ser miembro)
//   POST   /api/comunidades       -> crear comunidad (devuelve el token de invitación)
//   GET    /api/invitacion/TOKEN  -> nombre de la comunidad antes de unirse
//   POST   /api/unirse            -> unirse con el token de invitación
//   DELETE /api/comunidades/:id   -> salir de la comunidad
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
const nota = v => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
const nuevoId = p => p + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

async function huella(device, sal) {
  if (!device || device.length < 16 || device.length > 100) return null;
  const data = new TextEncoder().encode((sal || "foodtrip") + ":" + device);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

function igValido(v) {
  const s = txt(v, 200);
  return /^https?:\/\/[^\s]+$/i.test(s) ? s : "";
}

function lugarDesdeBody(b) {
  const nombre = txt(b.nombre, 60);
  const zona = txt(b.zona, 40);
  const tipo = txt(b.tipo, 40);
  const direccion = txt(b.direccion, 80);
  const cats = Array.isArray(b.cats) ? [...new Set(b.cats.filter(c => CATS.includes(c)))] : [];
  if (!nombre) return { err: "Falta el nombre del lugar." };
  if (!zona) return { err: "Falta la zona." };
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
  ]);
  try { await db.prepare("ALTER TABLE lugares ADD COLUMN comunidad TEXT").run(); } catch (e) { /* ya existe */ }
  try { await db.prepare("ALTER TABLE feedback ADD COLUMN destacados TEXT").run(); } catch (e) { /* ya existe */ }
  try { await db.prepare("ALTER TABLE feedback ADD COLUMN precio INTEGER").run(); } catch (e) { /* ya existe */ }
  await db.prepare("CREATE INDEX IF NOT EXISTS lugares_comunidad ON lugares(comunidad)").run();
  migrado = true;
}
const DESTACADOS = ["tranquilo","ruidoso","charlar","musica","tacc","vegano","abundante","chicos","pet","grupos","estac","reserva","tarde"];
const limpiarDest = v => JSON.stringify(Array.isArray(v) ? [...new Set(v.filter(k => DESTACADOS.includes(k)))] : []);
const precioOk = v => [1, 2, 3].includes(Number(v)) ? Number(v) : null;
const tokenNuevo = () => {
  const a = new Uint8Array(12); crypto.getRandomValues(a);
  return [...a].map(b => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
};
const esMiembro = async (db, com, yo) =>
  !!yo && !!(await db.prepare("SELECT 1 FROM miembros WHERE comunidad=? AND autor=?").bind(com, yo).first());

export async function onRequest({ request, env, params }) {
  if (!env.DB) return error("Falta conectar la base de datos (binding DB).", 500);
  const db = env.DB;
  await migrar(db);
  const path = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const [recurso, id] = path;
  const metodo = request.method;
  const yo = await huella(request.headers.get("X-Device"), env.SALT);
  const admin = !!env.ADMIN_KEY && request.headers.get("X-Admin-Key") === env.ADMIN_KEY;

  let body = {};
  if (metodo === "POST" || metodo === "PUT") {
    try { body = await request.json(); } catch { return error("Datos inválidos."); }
    if (!yo) return error("Falta el identificador del dispositivo.", 401);
  }
  if (metodo === "DELETE" && !yo && !admin) return error("Falta el identificador del dispositivo.", 401);

  try {
    // ---------- Lectura ----------
    if (metodo === "GET" && recurso === "data") {
      const com = new URL(request.url).searchParams.get("c") || null;
      if (com && !(await esMiembro(db, com, yo))) return error("No sos parte de esa comunidad.", 403);
      const filtro = com ? "comunidad=?" : "comunidad IS NULL";
      const lq = db.prepare(`SELECT id,nombre,zona,tipo,direccion,cats,ig,autor,base,creado FROM lugares WHERE ${filtro} ORDER BY nombre`);
      const fq = db.prepare(`SELECT id,lugar,apto,acc,servicio,comida,checks,fecha,firma,comentario,destacados,precio,autor,creado FROM feedback WHERE lugar IN (SELECT id FROM lugares WHERE ${filtro}) ORDER BY creado DESC`);
      const [l, f, z, t, c] = await db.batch([
        com ? lq.bind(com) : lq,
        com ? fq.bind(com) : fq,
        db.prepare("SELECT v FROM zonas ORDER BY creado"),
        db.prepare("SELECT v FROM tipos ORDER BY creado"),
        db.prepare("SELECT c.id,c.nombre,c.token,c.autor,(SELECT COUNT(*) FROM miembros m2 WHERE m2.comunidad=c.id) AS n FROM comunidades c JOIN miembros m ON m.comunidad=c.id WHERE m.autor=? ORDER BY c.nombre").bind(yo || "-"),
      ]);
      return json({
        admin,
        comunidad: com,
        comunidades: c.results.map(({ autor, ...r }) => ({ ...r, mia: !!yo && autor === yo })),
        lugares: l.results.map(({ autor, ...r }) => ({ ...r, cats: JSON.parse(r.cats || "[]"), mine: !!yo && autor === yo })),
        feedback: f.results.map(({ autor, ...r }) => ({ ...r, checks: JSON.parse(r.checks || "{}"), destacados: JSON.parse(r.destacados || "[]"), mine: !!yo && autor === yo })),
        zonas: z.results.map(r => r.v),
        tipos: t.results.map(r => r.v),
      });
    }

    // ---------- Lugares ----------
    if (recurso === "lugares") {
      if (metodo === "POST") {
        const v = lugarDesdeBody(body);
        if (v.err) return error(v.err);
        const com = body.comunidad ? txt(body.comunidad, 60) : null;
        if (com && !(await esMiembro(db, com, yo))) return error("No sos parte de esa comunidad.", 403);
        const nid = nuevoId("u");
        await db.prepare("INSERT INTO lugares (id,nombre,zona,tipo,direccion,cats,ig,autor,base,creado,comunidad) VALUES (?,?,?,?,?,?,?,?,0,?,?)")
          .bind(nid, v.nombre, v.zona, v.tipo, v.direccion, v.cats, v.ig, yo, Date.now(), com).run();
        return json({ ok: true, id: nid }, 201);
      }
      if ((metodo === "PUT" || metodo === "DELETE") && id) {
        const actual = await db.prepare("SELECT l.autor,l.base,l.comunidad,c.autor AS creador FROM lugares l LEFT JOIN comunidades c ON c.id=l.comunidad WHERE l.id=?").bind(id).first();
        if (!actual) return error("Ese lugar ya no existe.", 404);
        const puede = admin || (!actual.base && actual.autor && actual.autor === yo) || (actual.comunidad && actual.creador && actual.creador === yo);
        if (!puede) return error("Solo puede cambiarlo quien lo cargó o la administradora.", 403);
        if (metodo === "DELETE") {
          await db.batch([
            db.prepare("DELETE FROM feedback WHERE lugar=?").bind(id),
            db.prepare("DELETE FROM lugares WHERE id=?").bind(id),
          ]);
          return json({ ok: true });
        }
        const v = lugarDesdeBody(body);
        if (v.err) return error(v.err);
        await db.prepare("UPDATE lugares SET nombre=?,zona=?,tipo=?,direccion=?,cats=?,ig=?,editado=? WHERE id=?")
          .bind(v.nombre, v.zona, v.tipo, v.direccion, v.cats, v.ig, Date.now(), id).run();
        return json({ ok: true });
      }
    }

    // ---------- Opiniones ----------
    if (recurso === "feedback") {
      if (metodo === "POST") {
        const lugar = txt(body.lugar, 80);
        const lg = lugar && (await db.prepare("SELECT comunidad FROM lugares WHERE id=?").bind(lugar).first());
        if (!lg) return error("No encontramos ese lugar.", 404);
        if (lg.comunidad && !(await esMiembro(db, lg.comunidad, yo))) return error("No sos parte de esa comunidad.", 403);
        if (!APTO.includes(body.apto)) return error("Elegí si es accesible o no.");
        const checks = {};
        if (body.checks && typeof body.checks === "object")
          for (const k of CHECKS) if (body.checks[k] === "si" || body.checks[k] === "no") checks[k] = body.checks[k];
        const fecha = /^\d{4}-\d{2}-\d{2}$/.test(body.fecha || "") ? body.fecha : null;
        const nid = nuevoId("f");
        await db.prepare("INSERT INTO feedback (id,lugar,apto,acc,servicio,comida,checks,fecha,firma,comentario,destacados,precio,autor,creado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(nid, lugar, body.apto, nota(body.acc), nota(body.servicio), nota(body.comida), JSON.stringify(checks),
                fecha, txt(body.firma, 40), txt(body.comentario, 600), limpiarDest(body.destacados), precioOk(body.precio), yo, Date.now()).run();
        return json({ ok: true, id: nid }, 201);
      }
      if (metodo === "PUT" && id) {
        const actual = await db.prepare("SELECT autor FROM feedback WHERE id=?").bind(id).first();
        if (!actual) return error("Esa opinión ya no existe.", 404);
        if (!(actual.autor && actual.autor === yo)) return error("Solo puede editarla quien la cargó.", 403);
        if (!APTO.includes(body.apto)) return error("Elegí si es accesible o no.");
        const checks = {};
        if (body.checks && typeof body.checks === "object")
          for (const k of CHECKS) if (body.checks[k] === "si" || body.checks[k] === "no") checks[k] = body.checks[k];
        const fecha = /^\d{4}-\d{2}-\d{2}$/.test(body.fecha || "") ? body.fecha : null;
        await db.prepare("UPDATE feedback SET apto=?,acc=?,servicio=?,comida=?,checks=?,fecha=?,firma=?,comentario=?,destacados=?,precio=? WHERE id=?")
          .bind(body.apto, nota(body.acc), nota(body.servicio), nota(body.comida), JSON.stringify(checks),
                fecha, txt(body.firma, 40), txt(body.comentario, 600), limpiarDest(body.destacados), precioOk(body.precio), id).run();
        return json({ ok: true });
      }
      if (metodo === "DELETE" && id) {
        const actual = await db.prepare("SELECT autor FROM feedback WHERE id=?").bind(id).first();
        if (!actual) return error("Esa opinión ya no existe.", 404);
        if (!(admin || (actual.autor && actual.autor === yo))) return error("Solo puede borrarla quien la cargó o la administradora.", 403);
        await db.prepare("DELETE FROM feedback WHERE id=?").bind(id).run();
        return json({ ok: true });
      }
    }

    // ---------- Comunidades ----------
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
        // Nadie más en la comunidad: se borra con sus lugares y opiniones.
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

    return error("Ruta no encontrada.", 404);
  } catch (e) {
    return error("Error del servidor. Probá de nuevo en un rato.", 500);
  }
}
