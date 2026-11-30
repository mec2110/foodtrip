-- FoodTrip: estructura de la base de datos (Cloudflare D1 / SQLite)
-- Se ejecuta una sola vez, desde la consola de D1 en el panel de Cloudflare.

CREATE TABLE IF NOT EXISTS lugares (
  id        TEXT PRIMARY KEY,
  nombre    TEXT NOT NULL,
  zona      TEXT NOT NULL,
  tipo      TEXT,
  direccion TEXT,
  cats      TEXT NOT NULL,          -- lista JSON: ["desayuno","merienda"]
  ig        TEXT,                   -- link de Instagram (opcional)
  autor     TEXT,                   -- huella anónima del dispositivo que lo cargó
  base      INTEGER NOT NULL DEFAULT 0,  -- 1 = lista inicial (solo la edita la administradora)
  creado    INTEGER NOT NULL,
  editado   INTEGER
);

CREATE TABLE IF NOT EXISTS feedback (
  id         TEXT PRIMARY KEY,
  lugar      TEXT NOT NULL,
  apto       TEXT NOT NULL CHECK (apto IN ('si','parcial','no')),
  acc        INTEGER CHECK (acc BETWEEN 1 AND 5),       -- puntaje de accesibilidad
  servicio   INTEGER CHECK (servicio BETWEEN 1 AND 5),  -- puntaje de servicio
  comida     INTEGER CHECK (comida BETWEEN 1 AND 5),    -- puntaje de comida
  checks     TEXT,                                      -- detalle JSON (rampa, baño, etc.)
  fecha      TEXT,
  firma      TEXT,
  comentario TEXT,
  destacados TEXT,
  precio INTEGER,
  autor      TEXT,
  creado     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_lugar ON feedback(lugar);

CREATE TABLE IF NOT EXISTS zonas (v TEXT PRIMARY KEY, autor TEXT, creado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tipos (v TEXT PRIMARY KEY, autor TEXT, creado INTEGER NOT NULL);
