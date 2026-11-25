// =============================================
// GIRL FIT - Módulo Productos (inventario, modo venta y tienda)
// =============================================
// Migrado de frontend/panel/js/productos.js. Mismas rutas, mismos datos enviados y mismos mensajes.
//   - Inventario: tabla con foto, precios (oferta vigente/vencida), stock, "Agotado" y "Stock bajo".
//   - Modo Venta: tarjetas + carrito + venta (POST /api/ventas). El perfil Cliente/Usuario ve siempre la tienda.
//   - Fotos: se reducen en el navegador (reducirFoto) y se envían como data URL junto con el producto.
// Eliminar = borrado lógico en el servidor (el producto se oculta).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Offcanvas from 'react-bootstrap/Offcanvas';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { api } from '../nucleo/api';
import { AccionesFila, BotonesGuardar, Buscador, EstadoVacio, FiltrosRapidos, TarjetasCargando } from '../componentes/Ui.jsx';
import { advertencia, confirmar, toast } from '../nucleo/avisos';
import { errorDe } from '../nucleo/validar';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { reducirFoto } from '../nucleo/util';
import './Productos.css';
import ProductosCombos from './ProductosCombos.jsx';
import BuscadorCliente from '../componentes/BuscadorCliente.jsx';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';
import FinOferta, { errorFinOferta, finOfertaACampo, textoFinOferta } from '../componentes/FinOferta.jsx';
import { PartesPago, partesIniciales, errorPartes, partesParaEnviar, CampoOperacion, errorOperacion, necesitaOperacion } from '../componentes/PagoEnPartes.jsx';

// Estilos de la tienda (los tenía la página antigua dentro del propio HTML)
const ESTILOS = `
.product-card { background: var(--gf-cream); border-radius: 12px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.05); transition: transform 0.3s ease; height: 100%; display: flex; flex-direction: column; }
body.dark-theme .product-card { background: #2a2a2c; }
.product-card:hover { transform: translateY(-5px); }
.product-img { width: 100%; height: 200px; object-fit: contain; background: #fff; padding: 10px; }
body.dark-theme .product-img { background: #333335; }
.cart-btn { position: fixed; bottom: 30px; right: 30px; background: var(--gf-pink); color: #333; width: 60px; height: 60px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 1.5rem; box-shadow: 0 5px 20px rgba(241,146,185,0.4); cursor: pointer; z-index: 1000; transition: transform 0.2s; }
.cart-btn:hover { transform: scale(1.1); }
.cart-badge { position: absolute; top: -5px; right: -5px; background: #333; color: #fff; font-size: 0.8rem; width: 24px; height: 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: bold; }
`;

const CATEGORIAS = [
  { valor: 'Suplementos', texto: 'Suplementos / Proteínas' },
  { valor: 'Ropa Deportiva', texto: 'Ropa Deportiva' },
  { valor: 'Accesorios', texto: 'Accesorios' },
  { valor: 'Bebidas', texto: 'Bebidas / Hidratación' },
  { valor: 'Snacks', texto: 'Snacks Saludables' }
];
// "Otra": se escribe el nombre de la categoría (Toallas, Shakers...); la tienda muestra ese nombre, no "Otro"
const OTRA = '__otra';
const clave = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const VACIO = {
  id: null, nombre: '', categoria: 'Suplementos', estado: 'Activo', descripcion: '',
  precio: '', precio_oferta: '', oferta_hasta: '', descuento_socias: '0', stock: '', stock_minimo: '5'
};
const dinero = (n) => Number(n).toFixed(2);

// Datos que a veces llegan como texto JSON y a veces ya convertidos
function leerJSON(valor, defecto) {
  if (typeof valor !== 'string') return valor;
  try { return JSON.parse(valor); } catch (e) { return defecto; }
}
const fotosDe = (p) => {
  let urls = leerJSON(p.imagenes || [], []);
  if (!Array.isArray(urls)) urls = [];
  if (!urls.length && p.imagen) urls = [p.imagen];
  return urls;
};
// Error de la API con el mensaje del servidor, o el de siempre si no hubo respuesta
const mensajeDe = (e, porDefecto) => (e.estado ? (e.datos && e.datos.error) || porDefecto : 'Error de conexión');

// Texto de la fila del inventario (lo que buscaba filtrarTabla en el panel antiguo)
function textoFila(p) {
  const minimo = p.stock_minimo ?? 5;
  const aviso = p.estado === 'Activo' && p.stock <= 0 ? ' Agotado' : p.estado === 'Activo' && p.stock <= minimo ? ' Stock bajo Quedan pocos' : '';
  const oferta = p.precio_oferta ? ` Oferta: S/. ${dinero(p.precio_oferta)}${p.oferta_hasta ? ' hasta ' + textoFinOferta(p.oferta_hasta) : ''}` : '';
  return `${p.nombre} ${p.categoria} ${p.presentacion} S/. ${dinero(p.precio)}${oferta} ${p.stock}${aviso} ${p.estado}`.toLowerCase();
}

export default function Productos({ sesion, ir, ruta }) {
  const [productos, setProductos] = useState(null); // null = cargando
  const [falla, setFalla] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState('todos'); // todos | bajo | agotados
  const [masAbierto, setMasAbierto] = useState(false); // "Más opciones" del formulario
  const [modoVenta, setModoVenta] = useState(false);
  const [editando, setEditando] = useState(null); // formulario del producto (null = cerrado)
  const [fotos, setFotos] = useState([]);
  const [presentaciones, setPresentaciones] = useState([]); // [{ nombre, precio }]
  const [nuevaPres, setNuevaPres] = useState({ nombre: '', precio: '' });
  const [guardando, setGuardando] = useState(false);
  const [galeria, setGaleria] = useState(null); // producto de la galería abierta
  const [fotoGrande, setFotoGrande] = useState(0);
  const [precioGaleria, setPrecioGaleria] = useState(0);
  const [presGaleria, setPresGaleria] = useState(0); // presentación marcada en la galería
  const [carrito, setCarrito] = useState([]);
  const [carritoAbierto, setCarritoAbierto] = useState(false);
  const [clienteId, setClienteId] = useState('');
  const [metodo, setMetodo] = useState('Yape');
  const [partes, setPartes] = useState(partesIniciales);
  const [operacion, setOperacion] = useState('');
  const [nCombos, setNCombos] = useState(null); // cuántos combos hay (para el filtro "Combos")
  useEffect(() => { api('/api/combos').then(l => setNCombos(l.length)).catch(() => {}); }, []);
  const [cotizacion, setCotizacion] = useState(null); // total del servidor para la clienta elegida (descuento de socia)
  const [pagando, setPagando] = useState(false);
  const archivoFotos = useRef(null);

  const perfil = String((sesion && sesion.perfil) || '').toLowerCase();
  const esCliente = perfil === 'usuario' || perfil === 'cliente';
  const verTienda = esCliente || modoVenta;

  // productos?vender=1 entra directo a vender (botón "Venta rápida" del Dashboard)
  useEffect(() => {
    if (new URLSearchParams(String(ruta || '').split('?')[1] || '').get('vender')) setModoVenta(true);
  }, [ruta]);

  const cargar = useCallback(async () => {
    try {
      const data = await api('/api/productos');
      setProductos((Array.isArray(data) ? data : []).filter(p => p.estado !== 'Eliminado'));
      setFalla('');
    } catch (e) { setFalla(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['productos'], cargar);


  // ---------- Crear / editar ----------
  const abrirNuevo = () => {
    setEditando({ ...VACIO });
    setPresentaciones([]);
    setNuevaPres({ nombre: '', precio: '' });
    setFotos([]);
    setMasAbierto(false);
  };
  const abrirEditar = (p) => {
    const pres = leerJSON(p.precios_presentacion || {}, {});
    setEditando({
      ...VACIO, id: p.id, nombre: p.nombre, categoria: p.categoria, estado: p.estado, descripcion: p.descripcion || '',
      precio: String(p.precio ?? ''), precio_oferta: p.precio_oferta ? String(p.precio_oferta) : '',
      oferta_hasta: finOfertaACampo(p.oferta_hasta), oferta_original: p.oferta_hasta || '',
      descuento_socias: String(p.descuento_socias ?? 0),
      stock: String(p.stock ?? ''), stock_minimo: String(p.stock_minimo ?? 5)
    });
    setPresentaciones(Object.entries(pres && typeof pres === 'object' ? pres : {}).map(([nombre, precio]) => ({ nombre, precio: Number(precio) || 0 })));
    setNuevaPres({ nombre: '', precio: '' });
    setFotos([...new Set(fotosDe(p))]);
    // Si ya tiene descripción, oferta o presentaciones, se muestran abiertas
    setMasAbierto(!!(p.descripcion || p.precio_oferta || p.oferta_hasta || Number(p.descuento_socias) > 0 || Object.keys(pres && typeof pres === 'object' ? pres : {}).length));
  };
  const poner = (campo) => (valor) => setEditando(e => ({ ...e, [campo]: valor }));
  // Las de siempre + las propias que ya usa algún producto + "Otra (escribe el nombre)"
  const opcionesCategoria = useMemo(() => {
    const propias = [...new Set((productos || []).map(p => p.categoria).filter(c => c && !CATEGORIAS.some(x => clave(x.valor) === clave(c))))].sort();
    return [...CATEGORIAS, ...propias.map(c => ({ valor: c, texto: c })), { valor: OTRA, texto: 'Otra (escribe el nombre)' }];
  }, [productos]);

  function agregarPresentacion() {
    const nombre = nuevaPres.nombre.trim();
    const precio = parseFloat(nuevaPres.precio);
    if (!nombre || Number.isNaN(precio)) return advertencia('Presentación', 'Ingresa un nombre de presentación y un precio válido.');
    // El mismo nombre reemplaza el precio anterior
    setPresentaciones(l => (l.some(x => x.nombre === nombre) ? l.map(x => (x.nombre === nombre ? { nombre, precio } : x)) : [...l, { nombre, precio }]));
    setNuevaPres({ nombre: '', precio: '' });
  }

  async function elegirFotos(ev) {
    const archivos = Array.from(ev.target.files);
    if (!archivos.length) return;
    for (const archivo of archivos) {
      if (!archivo.type.startsWith('image/')) continue;
      try {
        const foto = await reducirFoto(archivo, { lado: 800, calidad: 0.8 });
        setFotos(f => [...f, foto]);
      } catch (err) { toast(err.message, 'warning'); }
    }
    if (archivoFotos.current) archivoFotos.current.value = ''; // permite volver a elegir las mismas
  }

  async function guardar(ev) {
    ev.preventDefault();
    const f = editando;
    { const e = errorDe('nombreCosa', f.nombre, true); if (e) return advertencia('Nombre del producto', e); }
    { const e = errorFinOferta(f.oferta_hasta, f.oferta_original); if (e) return advertencia('Fin de la oferta', e); }
    if (f.categoria === OTRA && String(f.categoria_otra || '').trim().length < 2) return advertencia('Categoría', 'Escribe el nombre de la categoría (por ejemplo, Toallas).');
    const precios = Object.fromEntries(presentaciones.map(x => [x.nombre, x.precio]));
    const cuerpo = {
      nombre: f.nombre, categoria: f.categoria === OTRA ? String(f.categoria_otra || '').trim() : f.categoria, descripcion: f.descripcion,
      precios_presentacion: precios, presentacion: Object.keys(precios).join(', '),
      precio: f.precio, precio_oferta: f.precio_oferta || null, oferta_hasta: f.oferta_hasta || null,
      descuento_socias: f.descuento_socias === '' ? 0 : f.descuento_socias,
      stock: f.stock, stock_minimo: f.stock_minimo, estado: f.estado,
      imagen: fotos.length > 0 ? fotos[0] : null, imagenes: fotos
    };
    setGuardando(true);
    try {
      await api(f.id ? `/api/productos/${f.id}` : '/api/productos', { metodo: f.id ? 'PUT' : 'POST', cuerpo });
      setEditando(null);
      cargar();
      toast(f.id ? 'Producto actualizado' : 'Producto creado');
    } catch (e) { toast(mensajeDe(e, 'Error al guardar (Archivo muy grande)'), 'error'); }
    setGuardando(false);
  }

  async function eliminar(id) {
    const si = await confirmar({ titulo: '¿Ocultar este producto?', texto: 'Dejará de verse y de venderse; se conserva el historial.', boton: 'Sí, ocultar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/productos/${id}`, { metodo: 'DELETE' });
      cargar();
      toast('Producto ocultado');
    } catch (e) { toast('No se pudo ocultar el producto', 'error'); }
  }

  // Pausar o volver a poner a la venta (web, app y recepción): estado Activo / Inactivo
  async function cambiarVenta(p) {
    const nuevo = p.estado === 'Activo' ? 'Inactivo' : 'Activo';
    setProductos(l => l.map(x => (x.id === p.id ? { ...x, estado: nuevo } : x)));
    try {
      await api(`/api/productos/${p.id}`, { metodo: 'PUT', cuerpo: { estado: nuevo } });
      toast(nuevo === 'Activo' ? 'Ahora se vende en la web, la app y recepción' : 'Pausado: ya no se ve ni se vende');
    } catch (e) {
      setProductos(l => l.map(x => (x.id === p.id ? { ...x, estado: p.estado } : x)));
      toast(e.message || 'No se pudo cambiar', 'error');
    }
  }

  // ---------- Galería del producto ----------
  function verGaleria(p) {
    const precios = leerJSON(p.precios_presentacion || {}, {});
    const claves = precios && typeof precios === 'object' ? Object.keys(precios) : [];
    setPrecioGaleria(claves.length ? parseFloat(precios[claves[0]]) : parseFloat(p.precio_vigente !== undefined ? p.precio_vigente : p.precio));
    setFotoGrande(0);
    setPresGaleria(0);
    setGaleria(p);
  }

  // ---------- Carrito ----------
  function agregarAlCarrito(p, precio) {
    setCarrito(c => (c.some(x => x.id === p.id)
      ? c.map(x => (x.id === p.id ? { ...x, cantidad: x.cantidad + 1 } : x))
      : [...c, { id: p.id, nombre: p.nombre, precio, cantidad: 1 }]));
    toast(p.nombre + ' agregado al carrito');
  }
  const total = carrito.reduce((s, x) => s + x.precio * x.cantidad, 0);
  const cantidadCarrito = carrito.reduce((s, x) => s + x.cantidad, 0);
  // Con la clienta elegida, el servidor dice si es socia (membresía vigente) y el total con su descuento
  useEffect(() => {
    if (!carritoAbierto || !carrito.length) { setCotizacion(null); return undefined; }
    let vigente = true;
    api('/api/ventas/cotizar', { metodo: 'POST', cuerpo: { cliente_id: clienteId || null, carrito: carrito.map(x => ({ id: x.id, cantidad: x.cantidad })) } })
      .then(d => { if (vigente) setCotizacion(d); })
      .catch(() => { if (vigente) setCotizacion(null); });
    return () => { vigente = false; };
  }, [carritoAbierto, carrito, clienteId]);
  const totalCobrar = cotizacion ? cotizacion.total : total;
  const tieneDescuentos = carrito.some(x => { const p = (productos || []).find(y => y.id === x.id); return p && Number(p.descuento_socias) > 0; });

  async function pagar() {
    if (!clienteId) return toast('Selecciona el cliente de la venta', 'warning');
    const enPartes = metodo === 'Mixto';
    if (enPartes) { const error = errorPartes(totalCobrar, partes); if (error) return toast(error, 'warning'); }
    const errOp = errorOperacion(metodo, operacion);
    if (errOp) return toast(errOp, 'warning');
    setPagando(true);
    try {
      await api('/api/ventas', { metodo: 'POST', cuerpo: { cliente_id: clienteId, carrito: carrito.map(x => ({ id: x.id, cantidad: x.cantidad })), metodo_pago: metodo, ...(necesitaOperacion(metodo) ? { operacion } : {}), ...(enPartes ? { partes: partesParaEnviar(partes) } : {}) } });
      setCarrito([]);
      setPartes(partesIniciales());
      setOperacion('');
      setCarritoAbierto(false);
      toast('¡Compra realizada con éxito!');
      cargar(); // stock al día
    } catch (e) { toast(mensajeDe(e, 'Error al procesar pago'), 'error'); }
    setPagando(false);
  }

  // ---------- Pantalla ----------
  const q = busqueda.toLowerCase();
  const lista = productos || [];
  const agotado = (p) => p.estado === 'Activo' && p.stock <= 0;
  const bajo = (p) => p.estado === 'Activo' && p.stock > 0 && p.stock <= (p.stock_minimo ?? 5);
  const nAgotados = lista.filter(agotado).length;
  const nBajos = lista.filter(bajo).length;
  const nVenta = lista.filter(p => p.estado === 'Activo').length;
  const nOcultos = lista.filter(p => p.estado === 'Inactivo').length;
  const filas = lista.filter(p => textoFila(p).includes(q) && (filtro === 'agotados' ? agotado(p) : filtro === 'bajo' ? bajo(p) : filtro === 'venta' ? p.estado === 'Activo' : filtro === 'ocultos' ? p.estado === 'Inactivo' : true));
  const tarjetas = lista
    .filter(p => p.estado === 'Activo' && p.stock > 0 && (modoVenta || p.categoria === 'Suplementos'))
    .filter(p => p.nombre.toLowerCase().includes(q));
  const titulo = esCliente ? 'Tienda de Suplementos' : modoVenta ? 'Venta de Productos' : 'Inventario de Productos';

  const acciones = (
    <>
      {!esCliente && !modoVenta ? (
        <button type="button" className="btn btn-outline-dark fw-bold" id="btn-nuevo-prod" onClick={abrirNuevo}><i className="fas fa-plus me-2"></i> Nuevo producto</button>
      ) : null}
      <button type="button" className="btn btn-gym fw-bold" id="btn-modo-venta" onClick={() => setModoVenta(m => !m)}>
        {modoVenta ? <><i className="fas fa-boxes me-2"></i> Ver inventario</> : <><i className="fas fa-cash-register me-2"></i> Vender productos</>}
      </button>
    </>
  );

  const galeriaFotos = galeria ? fotosDe(galeria) : [];
  const galeriaPres = galeria ? leerJSON(galeria.precios_presentacion || {}, {}) : {};
  const galeriaClaves = galeriaPres && typeof galeriaPres === 'object' ? Object.keys(galeriaPres) : [];

  const pagProductos = usePaginaLocal(filas);
  return (
    <Pagina titulo={titulo} icono={verTienda ? 'fa-cash-register' : 'fa-box'} sesion={sesion} ir={ir} acciones={acciones}
      ayuda={verTienda ? 'Toca el + de un producto para agregarlo al carrito y cobrar.' : 'Aquí ves el stock, cambias precios y vendes los productos del gimnasio.'}>
      <style>{ESTILOS}</style>

      <div className="mb-3 d-flex flex-wrap align-items-center gap-3">
        <Buscador id="buscador-productos" placeholder="Buscar producto por nombre o categoría" valor={busqueda} alCambiar={setBusqueda} ancho={400} />
        {!verTienda ? (
          <FiltrosRapidos valor={filtro} alCambiar={setFiltro} opciones={[
            { id: 'todos', texto: 'Todos' },
            { id: 'bajo', texto: 'Stock bajo', n: nBajos, tipo: 'aviso' },
            { id: 'agotados', texto: 'Agotados', n: nAgotados, tipo: 'error' },
            { id: 'venta', texto: 'A la venta', n: nVenta },
            { id: 'ocultos', texto: 'Pausados', n: nOcultos },
            { id: 'combos', texto: 'Combos', n: nCombos ?? undefined }
          ]} />
        ) : null}
      </div>

      {!verTienda && filtro === 'combos' ? <ProductosCombos productos={productos} alContar={setNCombos} /> : null}
      {!verTienda && filtro !== 'combos' ? (
        <div id="admin-view">
          <div className="prod-grilla" id="tabla-productos">
            {falla ? <div className="text-danger text-center py-4">Error al cargar: {falla}</div>
              : productos === null ? <TarjetasCargando cantidad={8} />
                : !productos.length ? <EstadoVacio icono="fa-box-open" texto="Aún no hay productos" detalle="Agrega el primero para empezar a venderlo." accion={{ texto: 'Nuevo producto', icono: 'fa-plus', onClick: abrirNuevo }} />
                  : !filas.length ? <EstadoVacio icono="fa-search" texto="No se encontró ningún producto" detalle="Prueba con otro nombre o quita el filtro." />
                    : pagProductos.filas.map(p => {
                      const minimo = p.stock_minimo ?? 5;
                      const activo = p.estado === 'Activo';
                      const sinStock = p.stock <= 0;
                      const pocos = !sinStock && p.stock <= minimo;
                      const colorStock = sinStock || pocos ? 'error' : 'ok';
                      const descuento = p.en_oferta && p.precio_oferta ? Math.round((1 - Number(p.precio_oferta) / Number(p.precio)) * 100) : 0;
                      return (
                        <article key={p.id} className={`prod-tarjeta${activo ? '' : ' pausado'}`} data-producto={p.id}>
                          <button type="button" className="prod-foto" onClick={() => verGaleria(p)} title="Ver fotos">
                            {p.imagen ? <img src={p.imagen} alt="" /> : <i className="fas fa-box"></i>}
                            {descuento > 0 ? <span className="prod-oferta">-{descuento}%</span> : null}
                            {!activo ? <span className="prod-pausa">Pausado</span> : null}
                          </button>
                          <div className="prod-info">
                            <span className="prod-nombre">{p.nombre}</span>
                            <span className="prod-cat">{p.categoria}{p.presentacion ? ` · ${p.presentacion}` : ''}</span>
                          </div>
                          <div className="prod-precio-fila">
                            <span className="prod-precio">S/ {dinero(p.en_oferta && p.precio_oferta ? p.precio_oferta : p.precio)}
                              {p.en_oferta && p.precio_oferta ? <s>S/ {dinero(p.precio)}</s> : null}</span>
                            <span className={`prod-stock ${colorStock}`}>{sinStock ? 'Agotado' : pocos ? `Quedan ${p.stock} · reponer` : `${p.stock} en stock`}</span>
                          </div>
                          <div className="prod-barra"><span className={colorStock} style={{ width: `${Math.min(100, Math.max(sinStock ? 0 : 6, p.stock / Math.max(1, minimo * 3) * 100))}%` }}></span></div>
                          {Number(p.descuento_socias) > 0 ? <span className="prod-socias" title="Descuento para socias con membresía vigente">Socias -{p.descuento_socias}%</span> : null}
                          <div className="prod-pie">
                            <label className="prod-switch" title="Si lo pausas, no se ve en la web ni en la app y no se vende en recepción">
                              <input type="checkbox" checked={activo} onChange={() => cambiarVenta(p)} aria-label={`${p.nombre} a la venta`} />
                              <span className="prod-switch-pista"></span>
                              <span>A la venta</span>
                            </label>
                            <AccionesFila acciones={[{ texto: 'Editar', icono: 'fa-edit', clase: 'btn-outline-dark', onClick: () => abrirEditar(p) }]}
                              menu={[{ texto: 'Ocultar', icono: 'fa-eye-slash', peligro: true, onClick: () => eliminar(p.id) }]} />
                          </div>
                        </article>
                      );
                    })}
          </div>
          <ControlesPagina lista={pagProductos} />
        </div>
      ) : verTienda ? (
        <div id="cliente-view">
          <div className="row g-4" id="tienda-grid">
            {!lista.filter(p => p.estado === 'Activo' && p.stock > 0 && (modoVenta || p.categoria === 'Suplementos')).length ? (
              <div className="col-12 text-center text-muted py-5"><i className="fas fa-box-open fa-3x mb-3"></i><p>No hay productos disponibles por el momento.</p></div>
            ) : tarjetas.map(p => {
              const precioActivo = p.precio_vigente !== undefined ? p.precio_vigente : p.precio;
              return (
                <div className="col-lg-3 col-md-4 col-sm-6 p-item" key={p.id}>
                  <div className="product-card">
                    <img src={p.imagen || 'imagenes/logo.png'} className="product-img" alt={p.nombre} style={{ width: '100%', height: 200, objectFit: 'contain', backgroundColor: '#fff', padding: 10, borderBottom: '1px solid #eee' }} />
                    <div className="p-3 d-flex flex-column flex-grow-1">
                      <span className="badge bg-dark mb-2 align-self-start">{p.presentacion}</span>
                      <h5 className="fw-bold mb-1">{p.nombre}</h5>
                      <p className="text-muted mb-0" style={{ fontSize: '0.85em' }}>Stock: {p.stock} unid.</p>
                      {Number(p.descuento_socias) > 0 ? <small className="text-primary fw-bold" title="Para socias con membresía vigente">Socias: -{p.descuento_socias}%</small> : null}
                      <div className="mt-auto pt-3 d-flex justify-content-between align-items-center">
                        <div>
                          {p.en_oferta ? <span className="text-muted text-decoration-line-through me-2" style={{ fontSize: '0.9em' }}>S/.{dinero(p.precio)}</span> : null}
                          <span className="fs-5 fw-bold" style={{ color: 'var(--gf-pink)' }}>S/. {dinero(precioActivo)}</span>
                        </div>
                        <button type="button" className="btn btn-sm btn-dark rounded-circle" style={{ width: 40, height: 40, flexShrink: 0 }} title="Añadir al carrito" onClick={() => agregarAlCarrito(p, Number(precioActivo))}>
                          <i className="fas fa-plus"></i>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="cart-btn" onClick={() => setCarritoAbierto(true)}>
            <i className="fas fa-shopping-cart"></i>
            <div className="cart-badge" id="cart-count">{cantidadCarrito}</div>
          </div>
        </div>
      ) : null}

      {/* Crear / editar producto */}
      <Offcanvas show={!!editando} onHide={() => setEditando(null)} placement="end" className="prod-panel">
        {editando ? (
          <form id="formProducto" onSubmit={guardar} className="d-flex flex-column h-100">
            <Offcanvas.Header closeButton className="prod-panel-cabecera"><Offcanvas.Title as="h5" className="fw-bold">{editando.id ? 'Editar producto' : 'Nuevo producto'}</Offcanvas.Title></Offcanvas.Header>
            <Offcanvas.Body className="flex-grow-1">
              <p className="prod-seccion">Básico</p>
              <Campo etiqueta="Nombre del producto *" id="prod_nombre" valor={editando.nombre} alCambiar={poner('nombre')} obligatorio placeholder="Ej.: Proteína Whey 2 kg" clase="mb-3" />

              <div className="row">
                <div className="col-md-6">
                  <Selector etiqueta="Categoría *" id="prod_categoria" valor={editando.categoria} alCambiar={poner('categoria')} opciones={opcionesCategoria} required clase="mb-3" />
                  {editando.categoria === OTRA ? <Campo etiqueta="Nombre de la categoría *" id="prod_categoria_otra" valor={editando.categoria_otra || ''} alCambiar={poner('categoria_otra')} obligatorio maxLength={40} placeholder="Ej.: Toallas" clase="mb-3" /> : null}
                </div>
                <div className="col-md-3 col-6"><CampoNumero etiqueta="Precio (S/) *" id="prod_precio" valor={editando.precio} alCambiar={poner('precio')} decimales={2} min={0} obligatorio placeholder="0.00" clase="mb-3" /></div>
                <div className="col-md-3 col-6"><CampoNumero etiqueta="Stock (unidades) *" id="prod_stock" valor={editando.stock} alCambiar={poner('stock')} min={0} max={99999} obligatorio placeholder="0" clase="mb-3" /></div>
              </div>

              <div className="mb-3">
                <label className="form-label d-block text-start" htmlFor="prod_imagen_file">Foto del producto (puedes elegir varias)</label>
                <input type="file" className="form-control" id="prod_imagen_file" ref={archivoFotos} accept="image/png, image/jpeg, image/webp" multiple onChange={elegirFotos} />
                {fotos.length ? (
                  <div id="prod_img_gallery" className="mt-3 d-flex gap-2 flex-wrap" style={{ justifyContent: 'center' }}>
                    {fotos.map((foto, i) => (
                      <div key={i} style={{ position: 'relative', height: 80, width: 80, backgroundColor: '#fff', border: '1px solid #ddd', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 2, overflow: 'hidden' }}>
                        <img src={foto} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 8, boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }} />
                        <button type="button" className="btn btn-danger btn-sm p-0" style={{ position: 'absolute', top: -5, right: -5, width: 22, height: 22, borderRadius: '50%', fontSize: 11, fontWeight: 'bold', lineHeight: 1, zIndex: 100, cursor: 'pointer' }}
                          title="Quitar esta foto" aria-label="Quitar esta foto" onClick={() => setFotos(l => l.filter((_, j) => j !== i))}>X</button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              <details className="prod-mas" open={masAbierto} onToggle={e => setMasAbierto(e.currentTarget.open)}>
                <summary>Más opciones (descripción, ofertas, descuento para socias, tamaños)</summary>

                <div className="mb-3">
                  <label className="form-label" htmlFor="prod_descripcion">Descripción breve</label>
                  <textarea className="form-control" id="prod_descripcion" rows={2} placeholder="Ej.: Proteína de alta calidad..." value={editando.descripcion} onChange={e => poner('descripcion')(e.target.value)}></textarea>
                </div>

                <div className="row">
                  <div className="col-md-4"><Selector etiqueta="Estado" id="prod_estado" valor={editando.estado} alCambiar={poner('estado')} opciones={['Activo', 'Inactivo']} required clase="mb-3" /></div>
                  <div className="col-md-8">
                    <CampoNumero etiqueta="Avisarme cuando queden ___ o menos" id="prod_stock_minimo" valor={editando.stock_minimo} alCambiar={poner('stock_minimo')} min={0} max={9999} title="Al llegar a esta cantidad, los administradores reciben un aviso por correo" clase="mb-3" />
                  </div>
                </div>

                <div className="row">
                  <div className="col-md-5"><CampoNumero etiqueta="Precio de oferta (S/)" id="prod_precio_oferta" valor={editando.precio_oferta} alCambiar={poner('precio_oferta')} decimales={2} min={0} placeholder="Opcional" clase="mb-3" /></div>
                  <div className="col-md-7"><FinOferta id="prod_oferta_hasta" valor={editando.oferta_hasta} alCambiar={poner('oferta_hasta')} original={editando.oferta_original} /></div>
                </div>
                <div className="row">
                  <div className="col-md-6">
                    <CampoNumero etiqueta="% de descuento para socias" id="prod_descuento_socias" valor={editando.descuento_socias} alCambiar={poner('descuento_socias')} min={0} max={15}
                      title="Solo para quien tiene una membresía vigente (máximo 15%). 0 = sin descuento" clase="mb-1" />
                    <small className="text-muted d-block mb-3">De 0 a 15. Lo paga con descuento solo quien tiene una membresía vigente; las demás pagan el precio normal.</small>
                  </div>
                </div>

                <div className="card mb-2 border-0 bg-light">
                  <div className="card-body p-3">
                    <label className="form-label fw-bold">Tamaños o presentaciones (ej.: Pote 2 kg)</label>
                    <div className="d-flex flex-wrap gap-2 mb-2">
                      <Campo id="new_pres_name" valor={nuevaPres.nombre} alCambiar={v => setNuevaPres(n => ({ ...n, nombre: v }))} className="form-control form-control-sm" placeholder="Ej.: Pote 2 kg" clase="flex-grow-1" />
                      <CampoNumero id="new_pres_price" valor={nuevaPres.precio} alCambiar={v => setNuevaPres(n => ({ ...n, precio: v }))} decimales={2} min={0} className="form-control form-control-sm" placeholder="S/ Precio" style={{ width: 100 }} clase="" />
                      <button type="button" className="btn btn-outline-dark btn-sm fw-bold" onClick={agregarPresentacion}>+ Agregar</button>
                    </div>
                    <div id="lista_presentaciones" className="d-flex flex-column gap-2 mt-2">
                      {!presentaciones.length ? <span className="text-muted small">Si el producto viene en un solo tamaño, no necesitas agregar nada.</span>
                        : presentaciones.map((x, i) => (
                          <div key={x.nombre} className="d-flex justify-content-between bg-white border p-2 rounded align-items-center shadow-sm">
                            <span className="fw-bold text-dark">{x.nombre}</span>
                            <div>
                              <span className="monto me-3">S/ {dinero(x.precio)}</span>
                              <button type="button" className="btn btn-sm btn-outline-danger border-0" title="Quitar este tamaño" aria-label="Quitar este tamaño" onClick={() => setPresentaciones(l => l.filter((_, j) => j !== i))}><i className="fas fa-trash"></i></button>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </details>
              <p className="small text-muted mb-0 mt-2">* Obligatorio</p>
            </Offcanvas.Body>
            <div className="prod-panel-pie">
              <BotonesGuardar alCancelar={() => setEditando(null)} guardando={guardando} />
            </div>
          </form>
        ) : null}
      </Offcanvas>

      {/* Carrito de compras */}
      <Modal show={carritoAbierto} onHide={() => setCarritoAbierto(false)} centered>
        <Modal.Header closeButton><Modal.Title className="fw-bold fs-5"><i className="fas fa-shopping-cart me-2"></i>Tu Carrito</Modal.Title></Modal.Header>
        <Modal.Body>
          <div id="carrito-items" className="mb-3">
            {!carrito.length ? <p className="text-center text-muted my-4">El carrito está vacío</p>
              : carrito.map((item, i) => (
                <div className="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom" key={item.id}>
                  <div>
                    <strong>{item.nombre}</strong><br />
                    <small className="text-muted">{item.cantidad} x S/. {dinero(item.precio)}</small>
                  </div>
                  <div className="d-flex align-items-center gap-3">
                    <span>S/. {dinero(item.precio * item.cantidad)}</span>
                    <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setCarrito(c => c.filter((_, j) => j !== i))}><i className="fas fa-times"></i></button>
                  </div>
                </div>
              ))}
          </div>
          <hr />
          <div className="d-flex justify-content-between fw-bold fs-5 mb-3">
            <span>Total a pagar:</span>
            <span id="carrito-total" style={{ color: 'var(--gf-pink)' }}>
              {cotizacion && (cotizacion.descuento > 0 || cotizacion.descuento_combos > 0) ? <s className="text-muted fs-6 me-2">S/. {dinero(total)}</s> : null}S/. {dinero(totalCobrar)}
            </span>
          </div>
          {cotizacion && cotizacion.combos && cotizacion.combos.length ? (
            <div id="carrito-combos" className="alert alert-warning py-2 small">
              {cotizacion.combos.map(c => <div key={c.id}><i className="fas fa-layer-group me-1"></i>{c.nombre}{c.veces > 1 ? ` ×${c.veces}` : ''}: <b>−S/. {dinero(c.descuento)}</b></div>)}
            </div>
          ) : null}
          <BuscadorCliente id="carrito_cliente" etiqueta="Cliente" valor={clienteId} alCambiar={(v) => setClienteId(v)} />
          {cotizacion && cotizacion.socia && cotizacion.descuento > 0
            ? <div id="carrito-socia" className="alert alert-success py-2 small"><i className="fas fa-id-card me-1"></i>Socia con membresía vigente: ahorra <b>S/. {dinero(cotizacion.descuento)}</b></div>
            : (clienteId && tieneDescuentos && cotizacion ? <div id="carrito-socia" className="alert alert-light border py-2 small">No tiene membresía vigente: paga el precio normal.</div> : null)}
          <Selector etiqueta={<b>Método de Pago</b>} id="carrito_metodo" valor={metodo} alCambiar={setMetodo} clase="mb-3"
            opciones={[{ valor: 'Yape', texto: 'Yape' }, { valor: 'Plin', texto: 'Plin' }, { valor: 'Tarjeta', texto: 'POS (Tarjeta)' }, { valor: 'Efectivo', texto: 'Efectivo en Recepción' }, { valor: 'Mixto', texto: 'En partes (2 o más métodos)' }]} />
          {metodo === 'Mixto' ? <PartesPago idBase="carrito_parte" total={totalCobrar} partes={partes} alCambiar={setPartes} /> : null}
          <CampoOperacion id="carrito_operacion" metodo={metodo} valor={operacion} alCambiar={setOperacion} />
        </Modal.Body>
        <Modal.Footer>
          <button type="button" className="btn btn-secondary" onClick={() => setCarritoAbierto(false)}>Seguir Viendo</button>
          <button type="button" className="btn btn-gym text-white fw-bold" id="btn-pagar-carrito" disabled={!carrito.length || pagando} onClick={pagar}>{pagando ? 'Procesando...' : 'Comprar Ahora'}</button>
        </Modal.Footer>
      </Modal>

      {/* Galería del producto */}
      <Modal show={!!galeria} onHide={() => setGaleria(null)} centered size="lg">
        {galeria ? (
          <>
            <Modal.Header closeButton className="bg-light border-0 pb-0"></Modal.Header>
            <Modal.Body className="p-4 pt-2">
              <div className="row">
                <div className="col-md-6 mb-4 mb-md-0">
                  <div id="galeriaImagenes" className="d-flex flex-column gap-3">
                    {!galeriaFotos.length ? (
                      <div className="p-5 text-center w-100" style={{ border: '1px solid #ddd', borderRadius: 8 }}><i className="fas fa-box fa-4x text-muted"></i><p className="mt-2">Sin imagen</p></div>
                    ) : (
                      <>
                        <div style={{ width: '100%', border: '1px solid #ddd', borderRadius: 8, overflow: 'hidden', background: '#fff', textAlign: 'center' }}>
                          <img id="imgPrincipalModal" src={galeriaFotos[fotoGrande] || galeriaFotos[0]} alt="Principal" style={{ width: '100%', height: 'auto', maxHeight: 350, objectFit: 'contain', padding: 10 }} />
                        </div>
                        {galeriaFotos.length > 1 ? (
                          <div className="d-flex gap-2 mt-3 overflow-auto justify-content-center">
                            {galeriaFotos.map((url, i) => (
                              <div key={i} className="galeria-miniatura" onClick={() => setFotoGrande(i)}
                                style={{ width: 70, height: 70, border: '2px solid #ddd', borderRadius: 6, overflow: 'hidden', cursor: 'pointer', background: '#fff', flexShrink: 0, transition: '0.2s' }}>
                                <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 2 }} />
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
                <div className="col-md-6">
                  <span className="badge bg-secondary mb-2" id="galeriaCategoria" style={{ fontSize: '0.85rem' }}>{galeria.categoria}</span>
                  <h3 className="fw-bold text-dark mb-3" id="galeriaNombre" style={{ lineHeight: 1.2 }}>{galeria.nombre}</h3>
                  <div className="d-flex align-items-baseline mb-3">
                    <span className="text-muted me-3">Precio Regular</span>
                    <span className="fs-4 fw-bold text-gym" id="galeriaPrecio">S/ {dinero(precioGaleria)}</span>
                  </div>
                  <div className="mb-4">
                    <ul className="text-muted small" style={{ paddingLeft: '1.2rem', lineHeight: 1.6 }} id="galeriaDescripcion">
                      {galeria.descripcion
                        ? galeria.descripcion.split('\n').filter(l => l.trim().length > 0).map((l, i) => <li key={i}>{l}</li>)
                        : <li>Sin descripción</li>}
                    </ul>
                  </div>
                  {galeriaClaves.length ? (
                    <div className="mb-3" id="galeriaOpcionesContainer">
                      <p className="fw-bold mb-2">Elige la presentación</p>
                      <div className="d-flex flex-wrap gap-2" id="galeriaOpcionesBotones">
                        {galeriaClaves.map((k, idx) => (
                          <span key={k}>
                            <input type="radio" className="btn-check" name="galeriaPresOptions" id={`gpo_${idx}`} value={k} autoComplete="off"
                              checked={presGaleria === idx}
                              onChange={() => { setPresGaleria(idx); setPrecioGaleria(parseFloat(galeriaPres[k])); }} />
                            <label className="btn btn-outline-primary rounded-pill px-4" htmlFor={`gpo_${idx}`}>{k}</label>
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </Modal.Body>
          </>
        ) : null}
      </Modal>
    </Pagina>
  );
}
