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

## Instalar en CasaOS

1. Copia el proyecto al servidor (por ejemplo `git clone` en `/DATA/AppData/sara-sio-web/src`).
2. Edita `docker-compose.yml` y cambia **`ADMIN_PASSWORD`** (mínimo 8 caracteres).
   Revisa el puerto (`8080`) y las rutas de los volúmenes si quieres otras.
3. Por SSH, desde la carpeta del proyecto:
   ```bash
   docker compose up -d --build
   ```
   La app aparecerá en el panel de CasaOS. También se puede importar el compose desde
   *App Store → + → Instalar app personalizada*, pero ahí hay que construir antes la
   imagen (`docker build -t sara-sio-web .`), porque CasaOS no compila desde código.
4. Abre `http://IP-DEL-SERVIDOR:8080` (web) y `http://IP-DEL-SERVIDOR:8080/admin` (panel).
   Usuario: `sara` (o el de `ADMIN_USER`) y la contraseña del paso 2.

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
| Portada y biografía | Foto de portada, frase, retrato, párrafos de la biografía y repertorio |
| Galería | Subida múltiple de fotos, pie, crédito del fotógrafo, formato y orden |
| Vídeos | Se pega el enlace de YouTube; título, subtítulo y crédito |
| Agenda | Actuaciones; se ordenan solas por fecha y pasan a «Past» cuando la fecha ya ha pasado |
| Contacto | Email, agencia, dossier de prensa (PDF) y redes sociales |
| Créditos | Créditos extra (portada, diseño web…); los de fotos y vídeos salen solos |
| Mi cuenta | Cambiar la contraseña |

Detalles:
- Las fotos se reducen en el navegador antes de subirlas (máx. 2400 px, JPG), así que
  se pueden subir directamente las del fotógrafo o las del móvil.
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
a partir de los campos `credit` de las fotos y los vídeos, más la lista `credits` del
perfil. Las entradas con nombre vacío se ignoran. Al ampliar una foto de la galería se
ve también su crédito individual.

## Pendiente / ideas

- Borrar del disco las fotos que ya no se usan (ahora quitar una foto de la galería no
  borra el archivo).
- Exportar la agenda a `.ics` y añadir datos estructurados `schema.org/Event` para SEO.
- Formulario de contacto.
