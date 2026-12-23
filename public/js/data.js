/**
 * Capa de datos.
 *
 * Hoy lee archivos JSON estáticos de /data. Cuando exista el panel de
 * administración (usuario de la cantante), basta con cambiar `BASE_URL`
 * o la función `get` para que apunte a la API: el resto de la web no cambia.
 *
 * Colecciones: profile, concerts, videos, gallery, press
 */
const DataStore = (() => {
  const BASE_URL = 'data/';
  const cache = {};

  async function get(name) {
    if (cache[name]) return cache[name];
    const res = await fetch(`${BASE_URL}${name}.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`No se pudo cargar ${name} (${res.status})`);
    cache[name] = await res.json();
    return cache[name];
  }

  /** Conciertos ordenados y separados en próximos / pasados. */
  async function concerts() {
    const list = await get('concerts');
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const sorted = [...list].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    return {
      all: sorted,
      upcoming: sorted.filter(c => c.date >= today),
      past: sorted.filter(c => c.date < today).reverse(),
    };
  }

  return { get, concerts };
})();
