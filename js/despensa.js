// Mi Despensa: productos que hay en casa (refrigerador, congelador y despensa) con su fecha de vencimiento.
// Se guarda solo en este dispositivo (localStorage). Los productos se escanean con el mismo
// escáner y la misma base de datos (Open Food Facts) que usa la lista de compras.

const CLAVE_DESPENSA = 'miDespensa_v1';
const UBICACIONES_DESPENSA = {
  congelador: { nombre: 'Congelador', icono: '❄️' },
  refrigerador: { nombre: 'Refrigerador', icono: '🧊' },
  despensa: { nombre: 'Despensa', icono: '🥫' }
};
const DIAS_AVISO_PRONTO = 3;
const DIAS_AVISO_SEMANA = 7;

let productosDespensa = [];
let productoDespensaEditando = null; // { id|null, barcode, imagen }

// ---------- Guardado ----------

// Como clasificarProducto, pero lácteos y carnes tienen prioridad: "Yoghurt frutilla"
// es un lácteo (va en una repisa), no una fruta (no va al cajón de verduras).
function categoriaDespensa(nombre) {
  const texto = String(nombre).replace(/yoghurt/gi, 'yogurt');
  const prioritarias = CATEGORIAS.filter(c => c.id === 'lacteos' || c.id === 'carnes');
  return prioritarias.find(c => c.regex.test(texto)) || clasificarProducto(texto);
}

function esImagenOpenFoodFacts(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'https:' && /(^|\.)openfoodfacts\.org$/.test(u.hostname);
  } catch (e) {
    return false;
  }
}

function esFechaISOValida(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const [a, m, d] = valor.split('-').map(Number);
  const f = new Date(a, m - 1, d);
  return f.getFullYear() === a && f.getMonth() === m - 1 && f.getDate() === d;
}

function sanearProductoDespensa(p) {
  if (!p || typeof p !== 'object') return null;
  const nombre = String(p.nombre || '').trim().slice(0, 120);
  if (!nombre) return null;
  const id = Number(p.id);
  return {
    id: Number.isFinite(id) ? id : nuevoIdProducto(),
    nombre,
    barcode: /^[0-9A-Za-z-]{1,32}$/.test(String(p.barcode || '')) ? String(p.barcode) : '',
    imagen: esImagenOpenFoodFacts(p.imagen) ? String(p.imagen) : '',
    ubicacion: UBICACIONES_DESPENSA[p.ubicacion] ? p.ubicacion : 'despensa',
    vence: esFechaISOValida(p.vence) ? p.vence : '',
    cantidad: limitarCantidad(p.cantidad),
    categoriaId: (CATEGORIAS.find(c => c.id === p.categoriaId) || categoriaDespensa(nombre)).id,
    agregado: Number(p.agregado) || Date.now()
  };
}

function cargarDespensa() {
  try {
    const crudo = JSON.parse(localStorage.getItem(CLAVE_DESPENSA) || '[]');
    productosDespensa = (Array.isArray(crudo) ? crudo : []).map(sanearProductoDespensa).filter(Boolean);
  } catch (e) {
    productosDespensa = [];
  }
}

function guardarDespensa() {
  try {
    localStorage.setItem(CLAVE_DESPENSA, JSON.stringify(productosDespensa));
  } catch (e) {
    mostrarToast('⚠️ No se pudo guardar tu despensa en este dispositivo');
  }
  actualizarBadgeDespensa();
}

// ---------- Fechas ----------

function fechaHoyISO() {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
}

function sumarDiasISO(dias) {
  const f = new Date();
  f.setDate(f.getDate() + dias);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}

function diasParaVencer(vence) {
  if (!esFechaISOValida(vence)) return null;
  const [a, m, d] = vence.split('-').map(Number);
  const hoy = new Date();
  const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((new Date(a, m - 1, d) - inicioHoy) / 86400000);
}

function estadoVencimiento(vence) {
  const dias = diasParaVencer(vence);
  if (dias === null) return { clase: 'sin-fecha', texto: 'Sin fecha', corto: 'Sin fecha', dias: null };
  if (dias < 0) return { clase: 'vencido', texto: dias === -1 ? 'Venció ayer' : `Venció hace ${-dias} días`, corto: 'Vencido', dias };
  if (dias === 0) return { clase: 'vencido', texto: 'Vence hoy', corto: 'Hoy', dias };
  if (dias === 1) return { clase: 'pronto', texto: 'Vence mañana', corto: 'Mañana', dias };
  if (dias <= DIAS_AVISO_PRONTO) return { clase: 'pronto', texto: `Vence en ${dias} días`, corto: `${dias} días`, dias };
  if (dias <= DIAS_AVISO_SEMANA) return { clase: 'semana', texto: `Vence en ${dias} días`, corto: `${dias} días`, dias };
  const [a, m, d] = vence.split('-').map(Number);
  const f = new Date(a, m - 1, d);
  const fecha = f.toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
  const corto = f.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '') + (a !== new Date().getFullYear() ? ` ${String(a).slice(2)}` : '');
  return { clase: 'ok', texto: `Vence el ${fecha}`, corto, dias };
}

function ordenarPorVencimiento(a, b) {
  const da = diasParaVencer(a.vence);
  const db = diasParaVencer(b.vence);
  if (da === null && db === null) return a.nombre.localeCompare(b.nombre, 'es');
  if (da === null) return 1;
  if (db === null) return -1;
  return da - db;
}

function contarAlertasDespensa() {
  let vencidos = 0, pronto = 0;
  productosDespensa.forEach(p => {
    const e = estadoVencimiento(p.vence);
    if (e.clase === 'vencido') vencidos++;
    else if (e.clase === 'pronto' || e.clase === 'semana') pronto++;
  });
  return { vencidos, pronto };
}

function actualizarBadgeDespensa() {
  const badge = document.getElementById('badgeNavDespensa');
  if (!badge) return;
  const { vencidos, pronto } = contarAlertasDespensa();
  const total = vencidos + pronto;
  badge.textContent = total > 9 ? '9+' : String(total);
  badge.style.display = total > 0 ? 'inline-flex' : 'none';
  badge.classList.toggle('vencido', vencidos > 0);
}

// ---------- Ubicación sugerida ----------

function sugerirUbicacion(nombre, categoriasOFF = []) {
  const tags = (Array.isArray(categoriasOFF) ? categoriasOFF : []).join(' ');
  const texto = `${nombre} ${tags}`.toLowerCase();
  if (/frozen|congelad|helado|ice-cream/.test(texto)) return 'congelador';
  if (/dair|lacte|cheese|queso|yogur|milk|leche fresca|meat|carne|fish|pescado|sausage|ham|jamon|jamón|fresh|egg|huevo|butter|mantequilla|cream|crema/.test(texto)) {
    // La leche larga vida (UHT) y similares van a la despensa hasta abrirse.
    if (/uht|larga vida|long-life|en polvo|powder|condensad/.test(texto)) return 'despensa';
    return 'refrigerador';
  }
  if (['lacteos', 'carnes', 'frescos'].includes(categoriaDespensa(nombre).id)) return 'refrigerador';
  return 'despensa';
}

// ---------- Render de la sección ----------

function iconoCategoriaDespensa(p) {
  return (CATEGORIAS.find(c => c.id === p.categoriaId) || categoriaDespensa(p.nombre)).icono;
}

function htmlProductoDespensa(p) {
  const e = estadoVencimiento(p.vence);
  const visual = p.imagen
    ? `<img src="${escapeHtml(p.imagen)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'pantry-emoji',textContent:'${iconoCategoriaDespensa(p)}'}))">`
    : `<span class="pantry-emoji">${iconoCategoriaDespensa(p)}</span>`;
  return `
    <button type="button" class="pantry-item ${e.clase}" onclick="abrirProductoDespensa(${p.id})" aria-label="${escapeHtml(p.nombre)}. ${escapeHtml(e.texto)}${p.cantidad > 1 ? `. ${p.cantidad} unidades` : ''}">
      <span class="pantry-item-visual">${visual}${p.cantidad > 1 ? `<span class="pantry-qty">×${p.cantidad}</span>` : ''}<span class="pantry-dot" aria-hidden="true"></span></span>
      <span class="pantry-item-name">${escapeHtml(p.nombre)}</span>
      <span class="pantry-item-date">${escapeHtml(e.corto)}</span>
    </button>`;
}

// Reparte los productos en repisas: cada repisa muestra hasta "porRepisa" productos y
// siempre se dibujan al menos "minRepisas" repisas para que el mueble se reconozca vacío.
function htmlRepisas(items, { porRepisa = 4, minRepisas = 1, vacio = '' } = {}) {
  const repisas = [];
  for (let i = 0; i < items.length; i += porRepisa) repisas.push(items.slice(i, i + porRepisa));
  while (repisas.length < minRepisas) repisas.push([]);
  return repisas.map((fila, idx) => `
    <div class="pantry-shelf">
      ${fila.map(htmlProductoDespensa).join('')}
      ${fila.length === 0 && idx === 0 && vacio ? `<span class="pantry-shelf-empty">${vacio}</span>` : ''}
    </div>`).join('');
}

function renderizarDespensa() {
  const cont = document.getElementById('contenedorDespensa');
  if (!cont) return;
  const ordenados = [...productosDespensa].sort(ordenarPorVencimiento);
  const congelador = ordenados.filter(p => p.ubicacion === 'congelador');
  const refri = ordenados.filter(p => p.ubicacion === 'refrigerador');
  const cajon = refri.filter(p => p.categoriaId === 'frescos');
  const repisasRefri = refri.filter(p => p.categoriaId !== 'frescos');
  const despensa = ordenados.filter(p => p.ubicacion === 'despensa');

  const { vencidos, pronto } = contarAlertasDespensa();
  const resumen = document.getElementById('resumenDespensa');
  if (resumen) {
    if (productosDespensa.length === 0) {
      resumen.innerHTML = '<span class="pantry-chip">Escanea lo que tienes en casa para saber cuándo vence cada cosa.</span>';
    } else {
      const chips = [`<span class="pantry-chip">${productosDespensa.length} producto${productosDespensa.length === 1 ? '' : 's'}</span>`];
      if (vencidos) chips.push(`<span class="pantry-chip vencido">${vencidos} vencido${vencidos === 1 ? '' : 's'} o vence hoy</span>`);
      if (pronto) chips.push(`<span class="pantry-chip pronto">${pronto} vence${pronto === 1 ? '' : 'n'} esta semana</span>`);
      if (!vencidos && !pronto) chips.push('<span class="pantry-chip ok">Todo al día</span>');
      resumen.innerHTML = chips.join('');
    }
  }

  cont.innerHTML = `
    <section class="fridge" aria-label="Refrigerador">
      <div class="fridge-title"><span>🧊 Refrigerador</span><small>${refri.length + congelador.length}</small></div>
      <div class="fridge-body">
        <div class="fridge-freezer" aria-label="Congelador">
          <span class="fridge-zone-label">❄️ Congelador</span>
          ${htmlRepisas(congelador, { porRepisa: 4, minRepisas: 1, vacio: 'Vacío' })}
          <span class="fridge-handle" aria-hidden="true"></span>
        </div>
        <div class="fridge-main" aria-label="Repisas del refrigerador">
          ${htmlRepisas(repisasRefri, { porRepisa: 4, minRepisas: 3, vacio: 'Sin productos todavía' })}
          <div class="fridge-drawer" aria-label="Cajón de frutas y verduras">
            <span class="fridge-zone-label">🥬 Cajón</span>
            ${htmlRepisas(cajon, { porRepisa: 4, minRepisas: 1 })}
          </div>
          <span class="fridge-handle" aria-hidden="true"></span>
        </div>
      </div>
      <div class="fridge-feet" aria-hidden="true"><span></span><span></span></div>
    </section>

    <section class="cupboard" aria-label="Despensa">
      <div class="fridge-title"><span>🥫 Despensa</span><small>${despensa.length}</small></div>
      <div class="cupboard-body">
        ${htmlRepisas(despensa, { porRepisa: 4, minRepisas: 3, vacio: 'Sin productos todavía' })}
      </div>
    </section>`;
  actualizarBadgeDespensa();
}

// ---------- Escáner ----------

async function buscarProductoOpenFoodFacts(barcode) {
  const campos = 'product_name_es,product_name,generic_name_es,brands,quantity,image_front_small_url,image_front_url,image_small_url,categories_tags';
  const resp = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${campos}`);
  const data = await resp.json();
  if (data.status !== 1 || !data.product) return null;
  const p = data.product;
  let nombre = (p.product_name_es || p.product_name || p.generic_name_es || '').trim();
  const marca = String(p.brands || '').split(',')[0].trim();
  if (nombre && marca && !nombre.toLowerCase().includes(marca.toLowerCase())) nombre = `${nombre} ${marca}`;
  if (!nombre) nombre = marca;
  if (nombre && p.quantity && !nombre.includes(p.quantity)) nombre = `${nombre} ${p.quantity}`.trim();
  const imagen = [p.image_front_small_url, p.image_small_url, p.image_front_url].find(esImagenOpenFoodFacts) || '';
  return { nombre: nombre.slice(0, 120), imagen, categorias: p.categories_tags || [] };
}

function abrirEscanerDespensa() {
  if (typeof Html5Qrcode === 'undefined') {
    mostrarToast('⚠️ El escáner no está disponible. Revisa tu conexión.');
    return;
  }
  registrarEventoGA('pantry_scanner_opened');
  vibrarConfirmacion();
  escanerProcesando = false;
  document.getElementById('scannerOverlay').classList.add('active');
  html5QrcodeScanner = new Html5Qrcode('reader');
  html5QrcodeScanner.start(
    { facingMode: 'environment' },
    { fps: 10, qrbox: { width: 250, height: 150 } },
    async (barcode) => {
      if (escanerProcesando) return;
      escanerProcesando = true;
      vibrarConfirmacion();
      cerrarEscanerBarras(false);
      await procesarCodigoDespensa(barcode);
    },
    () => {}
  ).catch(() => {
    escanerProcesando = false;
    document.getElementById('scannerOverlay').classList.remove('active');
    html5QrcodeScanner = null;
    mostrarToast('⚠️ No se pudo acceder a la cámara');
  });
}

async function procesarCodigoDespensa(barcode) {
  const nombreGuardado = memoriaNombresCodigos[barcode] || '';
  let info = null;
  mostrarToast('🔍 Buscando producto…');
  try {
    info = await buscarProductoOpenFoodFacts(barcode);
  } catch (e) {
    info = null;
  }

  const nombre = nombreGuardado || info?.nombre || '';
  if (nombre) {
    mostrarFeedbackEscaner(true, nombre);
    guardarNombreCodigoEnMemoria(barcode, nombre);
    registrarEventoGA('pantry_product_found', { source: nombreGuardado ? 'memory' : 'database' });
  } else {
    mostrarFeedbackEscaner(false, 'Producto no encontrado');
    registrarEventoGA('pantry_product_not_found');
  }

  // Aunque ya exista uno igual se guarda aparte: pueden ser lotes con distinto vencimiento.
  setTimeout(() => abrirFormularioDespensa({
    nombre,
    barcode,
    imagen: info?.imagen || '',
    ubicacion: sugerirUbicacion(nombre, info?.categorias),
    encontrado: !!nombre
  }), 250);
}

// ---------- Formulario (agregar / editar) ----------

function abrirFormularioDespensa({ id = null, nombre = '', barcode = '', imagen = '', ubicacion = 'despensa', vence = '', cantidad = 1, encontrado = true } = {}) {
  productoDespensaEditando = { id, barcode, imagen };
  const esEdicion = id !== null;
  document.getElementById('despensaFormTitulo').textContent = esEdicion ? 'Producto en casa' : 'Guardar en Mi Despensa';
  document.getElementById('despensaFormAyuda').textContent = esEdicion
    ? 'Cambia la fecha, la cantidad o dónde está guardado.'
    : (encontrado ? 'Revisa los datos y escribe la fecha de vencimiento que aparece en el envase.' : 'No encontramos este código. Escribe el nombre y la fecha de vencimiento.');

  const visual = document.getElementById('despensaFormImagen');
  if (imagen) {
    visual.innerHTML = `<img src="${escapeHtml(imagen)}" alt="" referrerpolicy="no-referrer">`;
  } else {
    visual.innerHTML = `<span>${nombre ? categoriaDespensa(nombre).icono : '📦'}</span>`;
  }

  document.getElementById('despensaNombre').value = nombre;
  document.getElementById('despensaVence').value = vence;
  document.getElementById('despensaVence').min = '';
  document.getElementById('despensaCantidad').value = String(cantidad || 1);
  seleccionarUbicacionDespensa(ubicacion);

  document.getElementById('despensaAccionesEdicion').style.display = esEdicion ? 'grid' : 'none';
  document.getElementById('btnGuardarDespensa').textContent = esEdicion ? 'Guardar cambios' : 'Guardar';

  document.getElementById('despensaItemOverlay').classList.add('active');
  setTimeout(() => {
    const destino = nombre ? document.getElementById('despensaVence') : document.getElementById('despensaNombre');
    if (!esEdicion) destino?.focus();
  }, 120);
}

function abrirAgregarManualDespensa() {
  vibrarConfirmacion();
  abrirFormularioDespensa({ encontrado: false, ubicacion: 'refrigerador' });
  document.getElementById('despensaFormAyuda').textContent = 'Escribe el nombre del producto y su fecha de vencimiento.';
}

function abrirProductoDespensa(id) {
  const p = productosDespensa.find(x => x.id === id);
  if (!p) return;
  vibrarConfirmacion();
  abrirFormularioDespensa({ ...p, encontrado: true });
}

function cerrarFormularioDespensa() {
  document.getElementById('despensaItemOverlay')?.classList.remove('active');
  productoDespensaEditando = null;
}

function seleccionarUbicacionDespensa(ubicacion) {
  document.querySelectorAll('#despensaUbicaciones button').forEach(btn => {
    const activo = btn.dataset.ubicacion === ubicacion;
    btn.classList.toggle('active', activo);
    btn.setAttribute('aria-pressed', activo ? 'true' : 'false');
  });
}

function ubicacionSeleccionadaDespensa() {
  return document.querySelector('#despensaUbicaciones button.active')?.dataset.ubicacion || 'despensa';
}

function fijarVencimientoRapido(dias) {
  document.getElementById('despensaVence').value = sumarDiasISO(dias);
  vibrarConfirmacion();
}

function guardarProductoDespensa() {
  if (!productoDespensaEditando) return;
  const nombre = document.getElementById('despensaNombre').value.trim();
  const vence = document.getElementById('despensaVence').value;
  if (!nombre) {
    mostrarToast('⚠️ Escribe el nombre del producto');
    document.getElementById('despensaNombre').focus();
    return;
  }
  if (vence && !esFechaISOValida(vence)) {
    mostrarToast('⚠️ Revisa la fecha de vencimiento');
    return;
  }

  const datos = sanearProductoDespensa({
    id: productoDespensaEditando.id ?? nuevoIdProducto(),
    nombre,
    barcode: productoDespensaEditando.barcode,
    imagen: productoDespensaEditando.imagen,
    ubicacion: ubicacionSeleccionadaDespensa(),
    vence,
    cantidad: document.getElementById('despensaCantidad').value,
    categoriaId: categoriaDespensa(nombre).id
  });
  if (!datos) return;

  if (productoDespensaEditando.barcode) guardarNombreCodigoEnMemoria(productoDespensaEditando.barcode, nombre);

  const idx = productosDespensa.findIndex(p => p.id === datos.id);
  if (idx >= 0) {
    datos.agregado = productosDespensa[idx].agregado;
    productosDespensa[idx] = datos;
    mostrarToast(`✅ "${nombre}" actualizado`);
  } else {
    productosDespensa.push(datos);
    mostrarToast(`${UBICACIONES_DESPENSA[datos.ubicacion].icono} "${nombre}" guardado en ${UBICACIONES_DESPENSA[datos.ubicacion].nombre.toLowerCase()}`);
    registrarEventoGA('pantry_product_saved', { location: datos.ubicacion, has_date: !!datos.vence });
  }
  guardarDespensa();
  cerrarFormularioDespensa();
  renderizarDespensa();
  feedbackProductoAgregado(false);
}

function sacarProductoDespensa() {
  if (!productoDespensaEditando || productoDespensaEditando.id === null) return;
  const idx = productosDespensa.findIndex(p => p.id === productoDespensaEditando.id);
  if (idx < 0) return;
  const p = productosDespensa[idx];
  if (p.cantidad > 1) {
    p.cantidad -= 1;
    mostrarToast(`➖ Queda${p.cantidad === 1 ? '' : 'n'} ${p.cantidad} de "${p.nombre}"`);
  } else {
    const quitado = productosDespensa.splice(idx, 1)[0];
    mostrarToast(`🗑️ "${quitado.nombre}" sacado de tu despensa`, true, () => {
      productosDespensa.push(quitado);
      guardarDespensa();
      renderizarDespensa();
    });
  }
  guardarDespensa();
  cerrarFormularioDespensa();
  renderizarDespensa();
}

function agregarDespensaAListaCompras() {
  const nombre = document.getElementById('despensaNombre').value.trim();
  if (!nombre) return;
  if (!coleccionListas.length) {
    mostrarToast('⚠️ Primero crea una lista de compras');
    return;
  }
  let lista = coleccionListas.find(l => String(l.id) === String(idListaActiva));
  if (!lista) lista = obtenerUltimaListaVisitada() || coleccionListas[0];
  if (!lista.items) lista.items = [];
  idListaActiva = lista.id; // la sincronización con Firebase escribe en la lista activa

  const existente = lista.items.find(i => i.texto.toLowerCase().trim() === nombre.toLowerCase());
  if (existente && !existente.comprado) {
    mostrarToast(`ℹ️ "${nombre}" ya está en "${lista.nombre}"`);
    return;
  }
  let item;
  if (existente) {
    existente.comprado = false;
    existente.cantidad = 1;
    item = existente;
  } else {
    const cat = categoriaDespensa(nombre);
    const precio = obtenerUltimoPrecio(nombre) || 0;
    item = {
      id: nuevoIdProducto(),
      texto: nombre,
      cantidad: 1,
      precio,
      categoriaId: cat.id,
      icono: cat.icono,
      comprado: false,
      precioOrigen: precio > 0 ? 'estimado' : 'sin-precio'
    };
    lista.items.push(item);
  }
  guardarStorage();
  sincronizarProductoFirebase(item);
  sincronizarMetaListaFirebase(lista);
  registrarEventoGA('pantry_added_to_list');
  mostrarToast(`🛒 "${nombre}" agregado a "${lista.nombre}"`);
  feedbackProductoAgregado(false);
}

document.addEventListener('DOMContentLoaded', () => {
  cargarDespensa();
  actualizarBadgeDespensa();
  document.getElementById('despensaNombre')?.addEventListener('keypress', e => { if (e.key === 'Enter') guardarProductoDespensa(); });
});
