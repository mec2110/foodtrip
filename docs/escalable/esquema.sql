-- MorFan · Esquema escalable (versión 2)
-- -------------------------------------------------------------
-- Para qué sirve este archivo: describe la ESTRUCTURA de la base de datos
-- (qué tablas hay y qué columnas tiene cada una). No tiene datos.
-- Los datos iniciales del catálogo están en catalogo.json.
--
-- Todavía NO está aplicado en la app: es la base acordada para cuando
-- MorFan sume rubros además de comida. Se aplica en 4 pasos (ver README.md).
--
-- Cómo leerlo:
--   CREATE TABLE nombre (...)  -> crea una tabla, como una hoja de cálculo.
--   TEXT / INTEGER / REAL      -> tipo de dato: texto, número entero, número con decimales.
--   PRIMARY KEY                -> el identificador único de cada fila.
--   REFERENCES otra(id)        -> "esta columna apunta a una fila de otra tabla".
--   -- texto                   -> comentario: la base lo ignora, es para personas.
-- -------------------------------------------------------------

-- =============================================================
-- 1. CATÁLOGO · lo carga, edita y apaga la administradora
-- =============================================================

-- Rubros: Comida, Recitales, Playas, Miradores, Salud, Deporte, Vía pública...
CREATE TABLE IF NOT EXISTS rubros (
  id      TEXT PRIMARY KEY,          -- "comida", "recitales" (corto, sin espacios)
  nombre  TEXT NOT NULL,             -- "Comida"
  icono   TEXT,                      -- nombre del ícono o ilustración
  orden   INTEGER DEFAULT 0,         -- en qué orden aparece en la app
  activo  INTEGER DEFAULT 1          -- 1 = se ve en la app, 0 = apagado
);

-- Tipos de lugar dentro de cada rubro: Pizzería, Bar · Estadio, Teatro · Balneario...
CREATE TABLE IF NOT EXISTS tipos (
  id      TEXT PRIMARY KEY,          -- "pizzeria"
  rubro   TEXT NOT NULL REFERENCES rubros(id),
  nombre  TEXT NOT NULL,             -- "Pizzería"
  orden   INTEGER DEFAULT 0,
  activo  INTEGER DEFAULT 1
);

-- Criterios de accesibilidad: las preguntas del formulario de opinar.
-- Algunos sirven para todos los rubros (entrada, baño) y otros son propios
-- (pasarela hasta el agua en una playa, intérprete de señas en un recital).
CREATE TABLE IF NOT EXISTS criterios (
  id        TEXT PRIMARY KEY,        -- "entrada"
  pregunta  TEXT NOT NULL,           -- "¿Cómo es la entrada?"
  corto     TEXT NOT NULL,           -- "entrada" (para el resumen de la tarjeta)
  opciones  TEXT NOT NULL,           -- JSON: [{"v":"sin","texto":"No tiene escalones","nivel":"si"}, ...]
  orden     INTEGER DEFAULT 0,
  activo    INTEGER DEFAULT 1
);

-- Qué criterios se preguntan en cada rubro (un criterio puede ir en varios).
CREATE TABLE IF NOT EXISTS criterios_rubro (
  criterio  TEXT NOT NULL REFERENCES criterios(id),
  rubro     TEXT NOT NULL REFERENCES rubros(id),
  PRIMARY KEY (criterio, rubro)
);

-- Puntajes de 1 a 5 de cada rubro: Comida y Servicio · Visibilidad y Sonido...
-- La accesibilidad general se puntúa siempre, en todos los rubros.
CREATE TABLE IF NOT EXISTS puntajes (
  id      TEXT PRIMARY KEY,          -- "comida"
  rubro   TEXT REFERENCES rubros(id),-- vacío = vale para todos los rubros
  nombre  TEXT NOT NULL,             -- "Comida"
  orden   INTEGER DEFAULT 0,
  activo  INTEGER DEFAULT 1
);

-- Momentos y etiquetas: Desayuno, Cena · Tranquilo, Pet friendly, Sin TACC...
CREATE TABLE IF NOT EXISTS etiquetas (
  id      TEXT PRIMARY KEY,          -- "tacc"
  rubro   TEXT REFERENCES rubros(id),-- vacío = vale para todos los rubros
  grupo   TEXT NOT NULL,             -- "momento", "ambiente", "comida", "practico"
  nombre  TEXT NOT NULL,             -- "Sin TACC (celíacos)"
  icono   TEXT,
  orden   INTEGER DEFAULT 0,
  activo  INTEGER DEFAULT 1
);

-- Zonas en niveles: país › provincia › partido o comuna › barrio.
-- Cada zona apunta a la que la contiene ("padre"), así se puede filtrar
-- por "todo Morón" o solo por "Haedo".
CREATE TABLE IF NOT EXISTS zonas (
  id      TEXT PRIMARY KEY,          -- "ar-ba-moron-haedo"
  padre   TEXT REFERENCES zonas(id),
  nivel   TEXT NOT NULL,             -- "pais", "provincia", "partido", "comuna", "barrio"
  nombre  TEXT NOT NULL              -- "Haedo"
);

-- =============================================================
-- 2. CONTENIDO · lo carga la comunidad
-- =============================================================

CREATE TABLE IF NOT EXISTS lugares (
  id         TEXT PRIMARY KEY,
  rubro      TEXT NOT NULL REFERENCES rubros(id),
  tipo       TEXT REFERENCES tipos(id),
  zona       TEXT REFERENCES zonas(id),
  nombre     TEXT NOT NULL,
  direccion  TEXT,
  lat        REAL,
  lng        REAL,
  ig         TEXT,
  datos      TEXT,                   -- JSON con datos propios del rubro (ej. {"bandera":"verde"})
  comunidad  TEXT,                   -- si es un lugar privado de una comunidad
  origen     TEXT,                   -- de qué lugar público se copió
  autor      TEXT,
  creado     INTEGER
);

-- Momentos/etiquetas asignados a un lugar (ej. Erminda -> cena).
CREATE TABLE IF NOT EXISTS lugar_etiquetas (
  lugar     TEXT NOT NULL REFERENCES lugares(id),
  etiqueta  TEXT NOT NULL REFERENCES etiquetas(id),
  PRIMARY KEY (lugar, etiqueta)
);

CREATE TABLE IF NOT EXISTS opiniones (
  id          TEXT PRIMARY KEY,
  lugar       TEXT NOT NULL REFERENCES lugares(id),
  apto        TEXT,                  -- "si", "parcial" (con ayuda), "no"
  fecha       TEXT,                  -- cuándo fue la visita (AAAA-MM-DD)
  firma       TEXT,
  comentario  TEXT,
  precio      INTEGER,
  autor       TEXT,
  creado      INTEGER,
  oculta      INTEGER DEFAULT 0,
  denuncias   INTEGER DEFAULT 0
);

-- Una fila por cada criterio que se respondió en una opinión.
-- Esto reemplaza el JSON "checks" de hoy y es lo que permite sumar
-- criterios nuevos sin tocar la tabla de opiniones.
CREATE TABLE IF NOT EXISTS respuestas (
  opinion   TEXT NOT NULL REFERENCES opiniones(id),
  criterio  TEXT NOT NULL REFERENCES criterios(id),
  valor     TEXT NOT NULL,           -- uno de los "v" de criterios.opciones
  PRIMARY KEY (opinion, criterio)
);

-- Una fila por cada puntaje de 1 a 5 que se dio en una opinión.
CREATE TABLE IF NOT EXISTS valores (
  opinion  TEXT NOT NULL REFERENCES opiniones(id),
  puntaje  TEXT NOT NULL REFERENCES puntajes(id),
  valor    INTEGER NOT NULL CHECK (valor BETWEEN 1 AND 5),
  PRIMARY KEY (opinion, puntaje)
);

-- Etiquetas destacadas en una opinión (Tranquilo, Pet friendly...).
CREATE TABLE IF NOT EXISTS opinion_etiquetas (
  opinion   TEXT NOT NULL REFERENCES opiniones(id),
  etiqueta  TEXT NOT NULL REFERENCES etiquetas(id),
  PRIMARY KEY (opinion, etiqueta)
);

-- Las fotos siguen en R2; esta tabla guarda a qué lugar y opinión pertenecen.
CREATE TABLE IF NOT EXISTS fotos (
  id         TEXT PRIMARY KEY,
  lugar      TEXT NOT NULL REFERENCES lugares(id),
  opinion    TEXT REFERENCES opiniones(id),
  criterio   TEXT REFERENCES criterios(id),   -- de qué es la foto: entrada, baño, rampa...
  autor      TEXT,
  creado     INTEGER,
  oculta     INTEGER DEFAULT 0,
  denuncias  INTEGER DEFAULT 0
);

-- =============================================================
-- 3. PERSONAS · comunidades y listas (igual que hoy)
-- =============================================================

CREATE TABLE IF NOT EXISTS comunidades (
  id      TEXT PRIMARY KEY,
  nombre  TEXT NOT NULL,
  token   TEXT NOT NULL UNIQUE,      -- el link para invitar
  autor   TEXT,
  creado  INTEGER
);

CREATE TABLE IF NOT EXISTS miembros (
  comunidad  TEXT NOT NULL REFERENCES comunidades(id),
  autor      TEXT NOT NULL,
  creado     INTEGER,
  PRIMARY KEY (comunidad, autor)
);

-- Índices: aceleran las búsquedas más comunes (como el índice de un libro).
CREATE INDEX IF NOT EXISTS i_lugares_rubro ON lugares(rubro, zona);
CREATE INDEX IF NOT EXISTS i_opiniones_lugar ON opiniones(lugar);
CREATE INDEX IF NOT EXISTS i_respuestas_criterio ON respuestas(criterio, valor);
