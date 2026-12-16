# MorFan escalable · la base para sumar más rubros

Este documento guarda lo que acordamos para que MorFan pueda medir la accesibilidad de **todo**, no solo de dónde comer: recitales, playas, miradores, salud, deporte y hasta las rampas de la calle.

Todavía **no está aplicado** en la app. Es el plano para cuando lo necesitemos.

- Pizarrón con el diagrama: https://claude.ai/artifact/Rkk45tSYwpcbFiZztm31mx
- Estructura de la base de datos: [`esquema.sql`](esquema.sql)
- Datos iniciales del catálogo: [`catalogo.json`](catalogo.json)

---

## La idea en una frase

Hoy "comida" está **escrita en el código**: los tipos de lugar, los momentos y las preguntas de accesibilidad son fijos. La propuesta es que pasen a ser **datos** que la administradora carga, edita y apaga desde el panel. Así, sumar un rubro nuevo no requiere programar: la app lee el catálogo y arma sola el formulario de opinar, los filtros y los resúmenes.

## Por qué SQL + JSON (y no React)

Son tres cosas distintas que se usan juntas:

| Qué | Para qué sirve | En MorFan |
|---|---|---|
| **SQL** | Describe la *estructura* de la base de datos: qué tablas hay y qué columnas tiene cada una. Es el idioma de las bases de datos. | `esquema.sql`. Cloudflare D1 (nuestra base) habla SQL. |
| **JSON** | Guarda *datos* en un formato de texto que entienden todos los lenguajes. | `catalogo.json`: la lista de rubros, tipos, criterios y puntajes. |
| **React** | Es una herramienta para construir *pantallas* (la interfaz). No guarda datos. | No lo usamos: la app está hecha con HTML y JavaScript simples, que alcanzan. |

Una analogía: **SQL es el plano de un placard** (cuántos estantes y cajones tiene), **JSON es la lista de lo que va adentro** (qué ropa, en qué cajón) y **React sería la forma de decorar la puerta**. Para guardar "nuestra base" lo correcto es SQL + JSON.

## Las tres partes del modelo

### 1. Catálogo · lo maneja la administradora
- **Rubros**: Comida, Vía pública, Recitales, Playas, Miradores, Salud, Deporte. Cada uno se prende o apaga.
- **Tipos**: Pizzería, Bar · Estadio, Teatro · Balneario...
- **Criterios de accesibilidad**: las preguntas del formulario. Hay comunes (entrada, baño) y propias (pasarela en una playa, plataforma en un recital). Cada criterio tiene sus opciones y cada opción dice si cuenta como accesible, con ayuda o no accesible.
- **Puntajes** de 1 a 5: Accesibilidad para todos; Comida y Servicio para comida; Visibilidad y Sonido para recitales.
- **Etiquetas**: momentos (desayuno, cena) y destacados (tranquilo, pet friendly, sin TACC).
- **Zonas** en niveles: país › provincia › partido o comuna › barrio.

### 2. Contenido · lo carga la comunidad
- **Lugares**: de un rubro, un tipo y una zona.
- **Opiniones**: apto general, fecha, comentario.
- **Respuestas**: una por cada criterio contestado. Esto reemplaza el campo `checks` de hoy y es la pieza clave: un criterio nuevo es una fila más, no una columna nueva.
- **Valores**: uno por cada puntaje dado.
- **Fotos**: siguen en R2, ahora asociadas al criterio que muestran (entrada, baño, rampa).

### 3. Personas
Comunidades, miembros y listas, igual que hoy. El pasaporte no se guarda: se calcula de las opiniones.

## Un ejemplo de punta a punta

Cuando alguien opina sobre Sinfín Bodegón:

1. La app busca en el catálogo los criterios del rubro **comida** y arma las preguntas.
2. La persona elige en la entrada *"Tiene escalón y la rampa la ponen a pedido"*.
3. Se guarda una fila en `respuestas`: `opinion = X, criterio = entrada, valor = pedido`.
4. Como esa opción tiene `nivel = parcial`, el resumen de la tarjeta dice *"Tiene escalón y rampa portátil: pedila al llegar"*.

Si mañana activamos **Playas**, el mismo formulario va a preguntar por la pasarela y la silla anfibia, sin cambiar código.

## Cómo migramos sin romper nada

1. Crear las tablas del catálogo y cargar Comida tal como está hoy. La app no cambia.
2. Pasar el `checks` de cada opinión a filas de `respuestas` (un script, una sola vez).
3. Panel de administradora para rubros, criterios y puntajes; la app arma filtros y formulario desde ahí.
4. Activar el segundo rubro (por ejemplo, Vía pública).

## Preguntas abiertas

- ¿Sumamos cuentas con mail para que las opiniones no dependan de un solo celu?
- Las rampas de la calle, ¿son lugares con punto en el mapa o reportes de una esquina con fecha?
- ¿Qué rubro activamos segundo?

## Glosario

- **Tabla**: como una hoja de cálculo; cada fila es un registro.
- **Columna**: un dato de cada fila (nombre, dirección...).
- **Clave primaria (`PRIMARY KEY`)**: el identificador único de cada fila.
- **Referencia (`REFERENCES`)**: una columna que apunta a una fila de otra tabla. Así un lugar "sabe" de qué rubro es.
- **Índice (`INDEX`)**: como el índice de un libro; hace más rápidas las búsquedas.
- **Migración**: el paso de una estructura de base de datos a otra, cuidando no perder datos.
