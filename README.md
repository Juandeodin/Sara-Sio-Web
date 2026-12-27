# Sara Sío · Soprano — Web oficial

Web en inglés de la soprano Sara Sío con **panel de edición** (`/admin`) para que
ella misma actualice biografía, galería, vídeos, agenda, contacto y créditos.

- Web pública: HTML, CSS y JavaScript sin frameworks.
- Servidor: Node.js **sin dependencias externas** (solo módulos de Node).
- Contenido en archivos JSON y fotos en una carpeta: sin base de datos.
- Pensado para correr en **Docker sobre CasaOS**.

## Estructura

```
public/                 Lo que se sirve al público
  index.html            Portada, biografía, galería, vídeos, agenda, contacto (+ créditos en el pie)
  calendar.html         Calendario completo (próximos / anteriores, filtro por año)
  css/  js/             Estilos y lógica de la web
  assets/img/           Imágenes incluidas de serie (opcional)
  admin/                Panel de edición (index.html, admin.css, admin.js)
server/
  server.js             Servidor HTTP + API (login, guardar, subir archivos)
  schema.js             Validación de todo lo que se guarda
data/                   Contenido INICIAL (solo se copia la primera vez)
Dockerfile, docker-compose.yml, docker-entrypoint.sh
```

En ejecución, el servidor usa dos carpetas persistentes:

| Carpeta (contenedor) | Contenido |
|---|---|
| `/app/storage/data`  | `profile.json`, `concerts.json`, `videos.json`, `gallery.json`, credenciales (`.auth.json`) y `backups/` |
| `/app/storage/media` | Fotos y PDFs subidos desde el panel (se sirven en `/media/...`) |

## Imagen Docker

GitHub Actions ([.github/workflows/docker.yml](.github/workflows/docker.yml)) construye la
imagen en cada push a `main` y la publica en GitHub Container Registry, para
`amd64` y `arm64`:

```
ghcr.io/juandeodin/sara-sio-web:latest
```

También se publica `:sha-xxxxxxx` por cada commit y `:1.2.3` al crear una etiqueta `v1.2.3`
(útil para volver a una versión anterior). La primera vez, el paquete se crea como
**privado**: en GitHub › Packages › sara-sio-web › Package settings, cámbialo a
**Public** para que CasaOS pueda descargarlo sin credenciales (o haz `docker login ghcr.io`
en el servidor con un token con permiso `read:packages`).

## Instalar en CasaOS

1. Copia [docker-compose.yml](docker-compose.yml) al servidor y cambia **`ADMIN_PASSWORD`**
   (mínimo 8 caracteres). Revisa el puerto (`8080`) y las rutas de los volúmenes.
2. Instálalo de una de estas formas:
   - CasaOS: *App Store → + → Instalar app personalizada → Importar* y pega el compose.
   - Por SSH, en la carpeta del compose: `docker compose up -d`
3. Abre `http://IP-DEL-SERVIDOR:8080` (web) y `http://IP-DEL-SERVIDOR:8080/admin` (panel).
   Usuario: `sara` (o el de `ADMIN_USER`) y la contraseña del paso 1.

Para actualizar tras nuevos cambios en el código: `docker compose pull && docker compose up -d`
(o «Actualizar» en CasaOS).

En el primer arranque se copia el contenido de ejemplo de `data/`. A partir de ahí
manda lo que haya en el volumen: **reconstruir o actualizar el contenedor no borra
nada** de lo que Sara haya editado o subido.

### Publicarla en Internet (HTTPS)

El contenedor sirve HTTP. Para un dominio público, ponlo detrás de un proxy con HTTPS:
Nginx Proxy Manager, Caddy o Cloudflare Tunnel, todos disponibles en CasaOS. El
servidor detecta HTTPS mediante la cabecera `X-Forwarded-Proto` y entonces marca la
cookie de sesión como `Secure`. Si el contenedor se expone directamente sin proxy, pon
`TRUST_PROXY: "false"`.

### Variables de entorno

| Variable | Por defecto | Para qué |
|---|---|---|
| `ADMIN_USER` | `sara` | Usuario del panel |
| `ADMIN_PASSWORD` | — | Contraseña inicial (solo se aplica si aún no hay credenciales) |
| `RESET_ADMIN_PASSWORD` | `false` | `true` = volver a aplicar `ADMIN_PASSWORD` (si Sara olvida la suya) |
| `PORT` | `8080` | Puerto interno |
| `MAX_UPLOAD_MB` | `25` | Tamaño máximo por archivo |
| `PUID` / `PGID` | `1000` | Dueño de las carpetas de datos (usuario estándar de CasaOS) |
| `TRUST_PROXY` | `true` | Confiar en `X-Forwarded-*` del proxy |

## El panel (`/admin`)

El panel está en español; lo que Sara escribe se publica tal cual en la web, en inglés.

| Sección | Qué se edita |
|---|---|
| Portada y biografía | Foto de portada, textos de la portada (nombre, voz, frase: contenido, posición, alineación y tamaño), retrato (con su encuadre), párrafos de la biografía y repertorio |
| Títulos | Texto pequeño y título de cada sección (y de la página del calendario) y su tamaño; vacío = no aparece |
| Galería | Subida múltiple de fotos, encuadre, pie, crédito del fotógrafo, formato y orden |
| Vídeos | Se pega el enlace de YouTube; título, subtítulo y crédito |
| Agenda | Actuaciones; se ordenan solas por fecha y pasan a «Past» cuando la fecha ya ha pasado |
| Contacto | Email, agencia, dossier de prensa (PDF) y redes sociales |
| Créditos | Los créditos del pie de la web (fotografía, vídeo, diseño web…), añadidos a mano |
| Mi cuenta | Cambiar la contraseña |

Detalles:
- Las fotos se reducen en el navegador antes de subirlas (máx. 2400 px, JPG), así que
  se pueden subir directamente las del fotógrafo o las del móvil.
- **Encuadre**: bajo la foto de portada, el retrato y cada foto de la galería aparecen
  miniaturas con la forma con la que se verá la foto en la web (ordenador, móvil…).
  «Ajustar encuadre» (o pulsar una miniatura) abre una ventana con las vistas en grande:
  cada pantalla tiene su propio encuadre: se arrastra la foto dentro de una vista para
  elegir qué parte se ve en esa pantalla y se ajusta su zoom (hasta 300 %) con la barra o
  la rueda del ratón; la vista seleccionada se resalta en dorado. «Copiar a las demás»
  pone el encuadre de la vista seleccionada en el resto. «Aplicar» lo confirma; «Cancelar»
  o Esc lo descartan. Se guarda como `{ x, y, zoom, tablet, mobile }` en `heroFrame`,
  `portraitFrame` y en el campo `frame` de cada foto: el primer nivel es el de ordenador, y
  `tablet` / `mobile` (`{ x, y, zoom }`), si faltan, usan ese. Al subir una foto nueva el
  encuadre vuelve al centro.
- **Textos de la portada**: se editan el nombre, la voz (p. ej. «Soprano») y la frase;
  un texto vacío no aparece. Se eligen la alineación (izquierda, centro, derecha) y el
  tamaño de cada texto, y su posición arrastrándolos sobre dos vistas a escala de la
  portada (ordenador y móvil, por separado; también con las flechas o con los botones
  «Colocar en»). Se guarda en `heroName`, `heroVoice`, `tagline` y `heroLayout`
  (`{ align, desktop: {x, y}, mobile: {x, y}, nameSize, voiceSize, taglineSize }`, x/y en %).
  La vista de móvil se aplica en pantallas de hasta 700 px de ancho.
- **Títulos de las secciones**: se guardan en `sections` (`{ biography, gallery, videos,
  calendar, contact, calendarPage }`, cada uno `{ eyebrow, title, eyebrowSize, titleSize }`,
  tamaños de 0.5 a 2.5); el título de la biografía sigue en `bioTitle`. Si faltan, se usan
  los textos originales. No cambian los nombres del menú.
- **Espacio entre secciones**: en «Títulos y espacios» se elige, en píxeles, el margen de
  arriba y abajo de cada sección en móvil y en ordenador (0 a 240; por defecto 28 y 68). Se
  guarda en `sectionSpacing` (`{ mobile, desktop }`), en `profile.json`.
- **«View more» de la galería**: en la sección Galería se elige cuántas fotos se ven antes
  del botón «View more» (por defecto 8; 0 = todas, sin botón). Se guarda en `galleryLimit`,
  en `profile.json`. Al ampliar una foto se puede pasar por todas, también las ocultas.
- Los cambios no se publican hasta pulsar **Guardar cambios** (o Ctrl+S). Si se cierra
  la pestaña con cambios pendientes, el navegador avisa.
- Cada guardado crea una copia de seguridad en `data/backups/` (se conservan las 30
  últimas por sección). Para restaurar una, cópiala sobre el JSON correspondiente.

### Seguridad

- Contraseña guardada con hash `scrypt`; sesión en cookie `HttpOnly` + `SameSite=Strict`
  que caduca tras 8 h de inactividad.
- Token CSRF y comprobación de origen en todas las escrituras.
- 5 intentos de acceso fallidos → bloqueo de 15 minutos por IP.
- Todo lo que se guarda pasa por `server/schema.js`: se descartan campos desconocidos y
  se validan fechas, URLs (solo `http(s)`/`mailto`), rutas de archivos e IDs de YouTube.
- Las subidas se identifican por su contenido real (JPG, PNG, WebP o PDF), no por la
  extensión, y se guardan con un nombre nuevo generado por el servidor.
- El panel se sirve con una Content-Security-Policy estricta; la web escapa todo el
  contenido al mostrarlo.

## Desarrollo en local

```bash
ADMIN_PASSWORD=una-contraseña npm start     # o: npm run dev (se reinicia al cambiar el código)
```

Abre `http://localhost:8080`. Los datos y subidas locales van a `storage/` (ignorada por git).

## Créditos en la web

El pie de página muestra una línea de créditos («Photography: … · Video: …») generada
solo a partir de la lista `credits` del perfil, que se edita en la sección Créditos del
panel. Las entradas con nombre vacío se ignoran. El crédito de cada foto no se añade al
pie; solo se ve al ampliar esa foto en la galería.

## Pendiente / ideas

- Borrar del disco las fotos que ya no se usan (ahora quitar una foto de la galería no
  borra el archivo).
- Exportar la agenda a `.ics` y añadir datos estructurados `schema.org/Event` para SEO.
- Formulario de contacto.
