// Página de invitación para listas compartidas: /l/CODIGO?n=Nombre
// WhatsApp, Telegram, Facebook, etc. no ejecutan JavaScript al generar la vista previa,
// así que esta función devuelve meta-etiquetas Open Graph con el nombre de la lista y luego
// lleva a la persona a la app (/?id=CODIGO), que es la que realmente abre la lista.
// El nombre viaja en el propio enlace (?n=) porque la base de datos exige sesión para leerlo.

const SITIO = 'https://www.listadecompras.website';
const IMAGEN = `${SITIO}/og-invitacion.jpg`;
const LARGO_MAXIMO_NOMBRE = 60;

function escaparHtml(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function limpiarNombre(valor) {
  const crudo = Array.isArray(valor) ? valor[0] : valor;
  const nombre = String(crudo || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const caracteres = Array.from(nombre); // respeta emojis al recortar
  if (caracteres.length <= LARGO_MAXIMO_NOMBRE) return nombre;
  return caracteres.slice(0, LARGO_MAXIMO_NOMBRE - 1).join('').trim() + '…';
}

module.exports = (req, res) => {
  const idCrudo = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const id = String(idCrudo || '').trim().toUpperCase();

  if (!/^[A-Z0-9]{6}$/.test(id)) {
    res.statusCode = 302;
    res.setHeader('Location', '/');
    res.end();
    return;
  }

  const nombre = limpiarNombre(req.query.n);
  const destino = `/?id=${id}`;
  const urlCanonica = `${SITIO}/l/${id}${nombre ? `?n=${encodeURIComponent(nombre)}` : ''}`;

  const titulo = nombre
    ? `🛒 Te invitaron a la lista «${nombre}»`
    : '🛒 Te invitaron a una lista de compras compartida';
  const descripcion = nombre
    ? `Toca para abrir «${nombre}» y editarla en tiempo real con quien te la compartió. Código: ${id}. Gratis y sin registrarte.`
    : `Toca para abrir la lista y editarla en tiempo real con quien te la compartió. Código: ${id}. Gratis y sin registrarte.`;
  const alt = 'Invitación a una lista de compras compartida en vivo en Mis Listas';

  const t = escaparHtml(titulo);
  const d = escaparHtml(descripcion);
  const u = escaparHtml(urlCanonica);
  const a = escaparHtml(alt);

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${t}</title>
<meta name="description" content="${d}">
<meta name="robots" content="noindex, follow">
<meta name="theme-color" content="#6366f1">
<link rel="icon" href="/icon-512.png" type="image/png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Mis Listas de Compras">
<meta property="og:locale" content="es_CL">
<meta property="og:url" content="${u}">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:image" content="${IMAGEN}">
<meta property="og:image:secure_url" content="${IMAGEN}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${a}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${IMAGEN}">
<meta name="twitter:image:alt" content="${a}">
<meta http-equiv="refresh" content="0; url=${destino}">
<script>location.replace(${JSON.stringify(destino)});</script>
<style>body{font-family:system-ui,sans-serif;background:#4f46e5;color:#fff;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;text-align:center;padding:24px}a{color:#fff;font-weight:700}</style>
</head>
<body>
<p>Abriendo ${nombre ? `«${escaparHtml(nombre)}»` : 'la lista compartida'}…<br><a href="${destino}">Toca aquí si no se abre</a></p>
</body>
</html>`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=86400');
  res.end(html);
};
