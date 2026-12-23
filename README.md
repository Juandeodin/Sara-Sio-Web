# Sara Sío · Soprano — Web oficial

Web estática en inglés: HTML, CSS y JavaScript sin frameworks ni compilación.
Todo el contenido (biografía, galería, vídeos, agenda, contacto y créditos) vive en
archivos JSON dentro de `data/`, separado del diseño. Así, en una fase posterior,
la cantante podrá tener su propio usuario y editar ese contenido desde un panel
sin tocar el código.

## Estructura

```
index.html          Inicio: portada, biografía, galería, vídeos, agenda, contacto (+ créditos en el pie)
calendar.html       Calendario completo (próximos / anteriores, filtro por año)
css/styles.css      Estilos
js/data.js          Capa de datos (único punto que sabe de dónde vienen los datos)
js/ui.js            Utilidades compartidas (cabecera, plantillas de agenda...)
js/main.js          Lógica de la portada
js/calendar.js      Lógica del calendario
data/*.json         Contenido editable
assets/img/         Fotos (hero.jpg, portrait.jpg, gallery/01.jpg...)
```

## Ver la web en local

Los JSON se cargan con `fetch`, que no funciona abriendo el archivo con doble clic
(`file://`). Sirve la carpeta con cualquier servidor estático:

```bash
npx serve .            # o
python -m http.server  # o la extensión "Live Server" de VS Code
```

## Editar contenido (hoy, a mano)

| Archivo | Qué contiene |
|---|---|
| `data/profile.json`  | Lema, biografía (párrafos), repertorio, contacto, redes y créditos extra (`credits`) |
| `data/concerts.json` | Actuaciones. `date` en formato `AAAA-MM-DD`; se separan solas en próximas/pasadas |
| `data/videos.json`   | Vídeos de YouTube (`youtubeId` = lo que va tras `v=` en la URL) y `credit` |
| `data/gallery.json`  | Fotos: ruta, pie, crédito y `orientation` (`portrait` / `landscape`) |

Imágenes esperadas: `assets/img/hero.jpg` (horizontal, mín. 2000 px),
`assets/img/portrait.jpg` (vertical 4:5) y `assets/img/gallery/NN.jpg`.
Mientras falten se muestra un marcador elegante en su lugar.

> Los textos actuales son **de ejemplo** y hay que sustituirlos.

## Fase 2: usuario para la cantante (pendiente)

La web ya está preparada: cada colección tiene `id` y la carga pasa siempre por
`js/data.js`. Opciones, de más simple a más completa:

1. **Decap CMS + Netlify/GitHub** (recomendada para empezar): panel en `/admin`
   con login, formularios para conciertos, fotos y vídeos, y subida de imágenes.
   Guarda directamente los mismos `data/*.json` en el repositorio, así que no hace
   falta servidor ni base de datos y no hay que cambiar el frontend.
2. **Supabase** (auth, base de datos y almacenamiento de fotos): se sustituye
   `DataStore.get()` por llamadas a su API y se añade una página `admin.html`.
3. **Backend propio pequeño** (PHP o Node) con login que escriba los JSON:
   útil si el hosting es compartido.

Otras mejoras previstas: versión en español si se necesitara, exportación `.ics` de la
agenda, datos estructurados `schema.org/Event` para SEO y un formulario de contacto.

## Créditos

El pie de página muestra automáticamente una línea de créditos
(«Photography: … · Video: …») a partir de los campos `credit` de
`gallery.json` y `videos.json`, más la lista `credits` de `profile.json`
(para la foto de portada, el retrato, el diseño web…; `type` en inglés, p. ej. "Photography"). Las entradas con
`name` vacío se ignoran. Al ampliar una foto de la galería se ve también
su crédito individual.
