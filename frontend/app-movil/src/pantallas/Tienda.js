// Tienda dentro de la app: arriba dos partes, "Productos" (catálogo y carrito) y "Mis pedidos" (seguimiento).
// La socia ya entró con su DNI y contraseña, así que no vuelve a escribir sus datos ni el código del correo: el
// servidor le aplica su descuento de socia y registra el pedido a nombre de la cuenta elegida.
// Pago: al recibir (solo delivery) se registra directo; con tarjeta o Yape se abre el mismo formulario seguro de la
// web (Mercado Pago) dentro de un WebView, en /app/pago.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { leerToken, miCuenta } from '../api';
import { Boton, Cargando, MensajeError, Segmentado, Tarjeta, soles, Text, TextInput, useAviso, useTeclado } from '../componentes';
import { colores, radio, alCambiarPaleta } from '../tema';
import { API_URL } from '../config';
import Pedidos from './Pedidos';

// Clave del intento de pago: el servidor la usa para no registrar dos veces el mismo pedido (doble toque o reintento)
const nuevaClave = () => Array.from({ length: 32 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
const CELULAR = /^9\d{8}$/;

// Mapa para marcar el punto de entrega (Leaflet + OpenStreetMap en un WebView): tocar el mapa o arrastrar el pin
// avisa a la app con {lat, lng}; la app lo mueve con window.ponerEn(lat, lng) cuando encuentra la dirección escrita.
const HTML_ELEGIR = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css">
<style>html,body,#m{height:100%;margin:0}.pin{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:18px;border:3px solid #fff;background:#AD5577;box-shadow:0 2px 6px rgba(0,0,0,.35)}</style>
</head><body><div id="m"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>
<script>
var mapa=L.map('m').setView([-12.0464,-77.0428],12),pin=null;
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(mapa);
var icono=L.divIcon({className:'',html:'<div class="pin">🏠</div>',iconSize:[34,34],iconAnchor:[17,34]});
function avisar(ll){window.ReactNativeWebView.postMessage(JSON.stringify({lat:+ll.lat.toFixed(6),lng:+ll.lng.toFixed(6)}));}
function poner(ll){if(!pin){pin=L.marker(ll,{icon:icono,draggable:true}).addTo(mapa);pin.on('dragend',function(){avisar(pin.getLatLng());});}else pin.setLatLng(ll);}
mapa.on('click',function(e){poner(e.latlng);avisar(e.latlng);});
window.ponerEn=function(lat,lng){poner(L.latLng(lat,lng));mapa.setView([lat,lng],17);};
</script></body></html>`;

function Campo({ etiqueta, ...props }) {
  return (
    <View style={{ marginTop: 10 }}>
      <Text style={estilos.etiqueta}>{etiqueta}</Text>
      <TextInput style={estilos.input} placeholderTextColor="#aaa" {...props} />
    </View>
  );
}

// Dos o más opciones en fila; la elegida en rosa
function Opciones({ valor, opciones, alCambiar }) {
  return (
    <View style={{ gap: 8, marginTop: 6 }}>
      {opciones.map(o => {
        const activa = valor === o.id;
        return (
          <Pressable key={o.id} onPress={() => alCambiar(o.id)} style={[estilos.opcion, activa && estilos.opcionActiva]} accessibilityRole="radio" accessibilityState={{ checked: activa }}>
            <Ionicons name={activa ? 'radio-button-on' : 'radio-button-off'} size={20} color={activa ? colores.rosa : colores.gris} />
            <View style={{ flex: 1 }}>
              <Text style={[estilos.opcionTexto, activa && { color: colores.rosaOscuro }]}>{o.texto}</Text>
              {o.detalle ? <Text style={estilos.gris}>{o.detalle}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// Distritos a los que llega el delivery (panel: Delivery -> Configuración), como fichas para tocar
// textoCosto(d): el costo del envío a ese distrito, o '' si todos cuestan lo mismo
function Distritos({ valor, distritos, alCambiar, textoCosto = () => '' }) {
  return (
    <View style={{ marginTop: 10 }}>
      <Text style={estilos.etiqueta}>Distrito</Text>
      <View style={estilos.fichas}>
        {distritos.map(d => {
          const activa = valor === d;
          return (
            <Pressable key={d} onPress={() => alCambiar(d)} style={[estilos.ficha, activa && estilos.fichaActiva]} accessibilityRole="radio" accessibilityState={{ checked: activa }}>
              <Text style={[estilos.fichaTexto, activa && { color: '#fff' }]}>{d}{textoCosto(d) ? ` · ${textoCosto(d)}` : ''}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// Vuelto del delivery: montos con los que podría pagar en efectivo (el billete que cubre el total), máx. S/ 200 de vuelto
function billetesPara(total) {
  const t = Math.round(Number(total) * 100);
  const montos = [10, 20, 50, 100, 200].map(b => Math.ceil(t / (b * 100)) * b * 100).filter(m => m > t && m - t <= 20000);
  return [...new Set(montos)].sort((a, b) => a - b).slice(0, 4).map(m => m / 100);
}

// Compara distritos sin tildes ni mayúsculas ("Monsefu" = "Monsefú")
const claveDistrito = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// ¿Lo escrito es la misma calle que la del punto del mapa? ("San Pedro 450" y "San Pedro" sí; "San Pedro" y "Av. México" no)
const nombreCalle = (t) => claveDistrito(t).replace(/\b(av|avenida|jr|jiron|ca|calle|psje|pasaje|mz|lt)\b\.?/g, ' ').replace(/[^a-zñ ]/g, ' ').replace(/\s+/g, ' ').trim();
const mismaCalle = (escrita, delMapa) => { const a = nombreCalle(escrita), b = nombreCalle(delMapa); return !!a && !!b && (a.includes(b) || b.includes(a)); };

function Cantidad({ valor, alMenos, alMas, maximo }) {
  return (
    <View style={estilos.cantidad}>
      <Pressable onPress={alMenos} hitSlop={8} style={estilos.botonCantidad} accessibilityLabel="Quitar uno"><Ionicons name="remove" size={18} color={colores.rosa} /></Pressable>
      <Text style={estilos.numeroCantidad}>{valor}</Text>
      <Pressable onPress={alMas} disabled={valor >= maximo} hitSlop={8} style={[estilos.botonCantidad, valor >= maximo && { opacity: 0.35 }]} accessibilityLabel="Agregar uno"><Ionicons name="add" size={18} color={colores.rosa} /></Pressable>
    </View>
  );
}

function TarjetaProducto({ p, enCarrito, agregar, cambiar }) {
  return (
    <View style={estilos.producto}>
      <View style={estilos.fotoProducto}>
        {p.imagen ? <Image source={{ uri: p.imagen }} style={estilos.foto} resizeMode="cover" /> : <Ionicons name="bag-handle-outline" size={36} color={colores.rosa} />}
        {p.precio_normal ? <Text style={estilos.oferta}>OFERTA</Text> : null}
        {p.descuento_socias > 0 ? <Text style={estilos.socias}>Socias -{p.descuento_socias}%</Text> : null}
      </View>
      <Text style={estilos.categoria} numberOfLines={1}>{p.categoria || ''}{p.presentacion ? ' · ' + p.presentacion : ''}</Text>
      <Text style={estilos.nombreProducto} numberOfLines={2}>{p.nombre}</Text>
      <View style={{ flex: 1 }} />
      {enCarrito ? (
        <View>
          <Text style={estilos.precio}>{soles(p.precio)}</Text>
          <Cantidad valor={enCarrito} maximo={p.stock} alMenos={() => cambiar(p.id, -1)} alMas={() => cambiar(p.id, 1)} />
        </View>
      ) : (
        <View style={estilos.filaPrecio}>
          <View style={{ flex: 1 }}>
            {p.precio_normal ? <Text style={estilos.precioNormal}>{soles(p.precio_normal)}</Text> : null}
            <Text style={estilos.precio}>{soles(p.precio)}</Text>
          </View>
          <Pressable onPress={() => agregar(p.id)} style={({ pressed }) => [estilos.agregar, pressed && { opacity: 0.7 }]} accessibilityLabel={`Agregar ${p.nombre}`}>
            <Ionicons name="add" size={20} color="#fff" />
          </Pressable>
        </View>
      )}
    </View>
  );
}

// Formulario de pago (tarjeta o Yape) de la web en un WebView. Recibe el pedido antes de cargar y devuelve el
// resultado con postMessage: { ok, datos } · { pendiente } · { cancelado }. También lo usa Renovar (pago.url).
export function PagoEnLinea({ pago, alTerminar }) {
  const bordes = useSafeAreaInsets();
  const [token, setToken] = useState(null);
  useEffect(() => { leerToken().then(setToken); }, []);
  const inicial = token ? `window.GF_PAGO=${JSON.stringify({ ...pago, token })};true;` : '';
  return (
    <Modal visible animationType="slide" onRequestClose={() => alTerminar({ cancelado: true })}>
      <View style={{ flex: 1, backgroundColor: colores.fondo, paddingTop: bordes.top }}>
        <View style={estilos.cabeceraModal}>
          <Text style={estilos.tituloModal}>Pago en línea</Text>
          <Pressable onPress={() => alTerminar({ cancelado: true })} hitSlop={10}><Ionicons name="close" size={26} color={colores.texto} /></Pressable>
        </View>
        {token ? (
          <WebView
            source={{ uri: API_URL + '/app/pago' }}
            injectedJavaScriptBeforeContentLoaded={inicial}
            onMessage={(e) => { try { alTerminar(JSON.parse(e.nativeEvent.data)); } catch (err) { /* mensaje ajeno */ } }}
            javaScriptEnabled
            domStorageEnabled
            setSupportMultipleWindows={false}
            startInLoadingState
            renderLoading={() => <ActivityIndicator color={colores.rosa} style={{ marginTop: 40 }} />}
          />
        ) : <ActivityIndicator color={colores.rosa} style={{ marginTop: 40 }} />}
      </View>
    </Modal>
  );
}

// Carrito y pedido: productos y cantidades, cómo lo recibe, cómo paga y el total que calcula el servidor
function Carrito({ visible, cerrar, clienteId, datos, productos, carrito, cambiar, vaciar, alPedir }) {
  const bordes = useSafeAreaInsets();
  const teclado = useTeclado(); // la dirección, la referencia y el celular no quedan tapados por el teclado
  const [delivery, setDelivery] = useState(null);
  const [entrega, setEntrega] = useState('Recojo');
  const [pagoAlRecibir, setPagoAlRecibir] = useState(false);
  const [pagaCon, setPagaCon] = useState(''); // '' = exacto o con Yape/Plin/tarjeta; un monto; 'otro' = lo escribe
  const [pagaConOtro, setPagaConOtro] = useState('');
  const [envio, setEnvio] = useState({ direccion: '', distrito: '', referencia: '', celular: datos.celular || '' });
  const [punto, setPunto] = useState(null);
  const [ayudaMapa, setAyudaMapa] = useState('Si quieres, toca el mapa en tu casa para que el repartidor llegue más rápido. Con la dirección escrita basta.');
  const [cotizacion, setCotizacion] = useState(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [pago, setPago] = useState(null);
  const clave = useRef(null);
  const mapa = useRef(null);
  const pinPropio = useRef(false); // si ella marcó el punto, escribir la dirección ya no lo mueve
  const [sugerencias, setSugerencias] = useState([]); // direcciones sugeridas mientras escribe
  const [ubicando, setUbicando] = useState(false);
  const esperaSug = useRef(null);
  const consultaSug = useRef(0);
  const centro = useRef(null); // la sede del gimnasio: ahí abre el mapa

  useEffect(() => { if (visible) miCuenta.delivery().then(setDelivery).catch(() => setDelivery({ activo: false })); }, [visible]);
  useEffect(() => { if (visible && !centro.current) miCuenta.centroMapa().then(c => { centro.current = c; }).catch(() => {}); }, [visible]);
  useEffect(() => () => clearTimeout(esperaSug.current), []);
  const moverPin = (lat, lng) => { if (mapa.current) mapa.current.injectJavaScript(`window.ponerEn(${Number(lat)},${Number(lng)});true;`); };
  // Al abrir el mapa sin punto marcado, se centra en el gimnasio (no en Lima)
  const alCargarMapa = () => {
    const c = centro.current;
    if (!punto && c && isFinite(c.lat) && mapa.current) mapa.current.injectJavaScript(`mapa.setView([${Number(c.lat)},${Number(c.lng)}],14);true;`);
  };

  const distritos = (delivery && Array.isArray(delivery.distritos)) ? delivery.distritos : [];
  // El distrito que trae el mapa, con el nombre de la lista; '' si el delivery no llega ahí
  const enZona = (t) => { const k = claveDistrito(t); return (k && distritos.find(d => claveDistrito(d) === k)) || ''; };
  const fueraDeZona = (t) => `Ese punto queda en ${t}: por ahora el delivery llega solo a ${distritos.join(', ')}. Puedes recoger tu pedido en el gimnasio.`;

  const lineas = carrito.map(i => ({ ...i, p: productos.find(x => x.id === i.id) })).filter(i => i.p);
  const cuerpoBase = () => ({
    carrito: lineas.map(i => ({ id: i.id, cantidad: i.cantidad })),
    entrega,
    ...(entrega === 'Delivery' ? { envio: { ...envio, ...(punto || {}) }, contraentrega: pagoAlRecibir } : {})
  });

  // El total lo calcula el servidor (descuento de socia y envío): se vuelve a pedir al cambiar el carrito o la entrega
  // (el distrito también: el envío puede costar distinto según el distrito)
  const llaveCotizar = JSON.stringify([carrito, entrega, entrega === 'Delivery' ? envio.distrito : '']);
  useEffect(() => {
    if (!visible || !carrito.length) { setCotizacion(null); return; }
    let vigente = true;
    setCotizacion(null);
    miCuenta.cotizarTienda(clienteId, { carrito: carrito.map(i => ({ id: i.id, cantidad: i.cantidad })), entrega, ...(entrega === 'Delivery' ? { envio: { distrito: envio.distrito } } : {}) })
      .then(q => { if (vigente) { setCotizacion(q); setError(''); } })
      .catch(e => { if (vigente) setError(e.message); });
    return () => { vigente = false; };
  }, [visible, llaveCotizar, clienteId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al elegir el distrito se busca la dirección en el mapa (si ella no marcó el punto)
  useEffect(() => { if (envio.distrito) ubicarDireccion(); }, [envio.distrito]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cualquier cambio en el pedido es un intento nuevo
  useEffect(() => { clave.current = null; }, [llaveCotizar, pagoAlRecibir]);

  // reemplazar: con "Usar mi ubicación" se ponen la calle y el distrito de ese punto aunque ya hubiera algo escrito
  async function alMarcar(p, { reemplazar = false } = {}) {
    pinPropio.current = true;
    setPunto(p);
    setSugerencias([]);
    setAyudaMapa('Buscando la dirección de ese punto…');
    try {
      const d = await miCuenta.direccionDe(p.lat, p.lng);
      const dist = enZona(d.distrito);
      // El pin manda: si quedó en otra calle u otro distrito, se ponen los de ese punto. Si es la misma calle, se
      // respeta lo que escribió (por ejemplo, el número de su casa)
      setEnvio(e => {
        const otraCalle = d.direccion && !mismaCalle(e.direccion, d.direccion);
        const otroDistrito = dist && dist !== e.distrito;
        return {
          ...e,
          direccion: (reemplazar || otraCalle || !e.direccion) && d.direccion ? d.direccion : e.direccion,
          distrito: (reemplazar || otroDistrito || !e.distrito) && dist ? dist : e.distrito,
          referencia: e.referencia || d.zona || ''
        };
      });
      if (d.distrito && !dist) { setAyudaMapa(fueraDeZona(d.distrito)); return; }
      setAyudaMapa(!d.direccion && !d.distrito ? 'Punto marcado. No encontramos la dirección: escríbela arriba.'
        : d.direccion && !/\d/.test(d.direccion) ? '¡Listo! Agrega el número de tu casa o dpto. y revisa que el pin esté en tu puerta.'
          : '¡Listo! Revisa que la dirección esté bien. Puedes arrastrar el pin si no quedó exacto.');
    } catch (e) { setAyudaMapa('Punto marcado. Escribe la dirección arriba.'); }
  }

  // "Usar mi ubicación actual": el GPS del celular (pide permiso solo esta vez) y se llenan la calle y el distrito
  async function usarMiUbicacion() {
    setUbicando(true);
    setAyudaMapa('Buscando tu ubicación…');
    try {
      const permiso = await Location.requestForegroundPermissionsAsync();
      if (permiso.status !== 'granted') { setAyudaMapa('Sin permiso de ubicación: escribe tu calle o toca el mapa en tu casa.'); setUbicando(false); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const p = { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) };
      moverPin(p.lat, p.lng);
      await alMarcar(p, { reemplazar: true });
      const precision = Math.round(pos.coords.accuracy || 0);
      if (precision > 100) setAyudaMapa(`Tu ubicación es aproximada (unos ${precision >= 1000 ? `${Math.round(precision / 100) / 10} km` : `${precision} m`}). Arrastra el pin hasta tu casa.`);
    } catch (e) { setAyudaMapa('No pudimos leer tu ubicación: activa el GPS o toca el mapa en tu casa.'); }
    setUbicando(false);
  }

  // Sugerencias mientras escribe la calle (como las apps de delivery)
  function escribirDireccion(t) {
    setEnvio(e => ({ ...e, direccion: t }));
    clearTimeout(esperaSug.current);
    if (t.replace(/[^a-záéíóúñ0-9]/gi, '').length < 3) { setSugerencias([]); return; }
    esperaSug.current = setTimeout(async () => {
      const n = ++consultaSug.current;
      try {
        const r = await miCuenta.sugerirDireccion(t, punto);
        if (n === consultaSug.current) setSugerencias(Array.isArray(r) ? r : []);
      } catch (e) { if (n === consultaSug.current) setSugerencias([]); }
    }, 300);
  }
  function elegirSugerencia(x) {
    consultaSug.current++;
    setSugerencias([]);
    setEnvio(e => ({ ...e, direccion: x.direccion || e.direccion, distrito: enZona(x.distrito) || e.distrito, referencia: e.referencia || x.zona || '' }));
    if (x.distrito && !enZona(x.distrito)) { setAyudaMapa(fueraDeZona(x.distrito)); return; }
    if (isFinite(x.lat) && isFinite(x.lng)) {
      pinPropio.current = true;
      setPunto({ lat: x.lat, lng: x.lng });
      moverPin(x.lat, x.lng);
      setAyudaMapa(x.exacto ? 'Ubicamos tu dirección. Revisa que el pin esté en tu casa; si no, arrástralo.'
        : /\d/.test(x.direccion) ? 'Ubicamos tu calle: arrastra el pin hasta tu casa (o toca el mapa en el lugar exacto).'
          : '¡Listo! Agrega el número de tu casa y mueve el pin hasta la puerta.');
    }
  }

  async function ubicarDireccion() {
    if (pinPropio.current || envio.direccion.trim().length < 4 || !envio.distrito.trim()) return;
    setAyudaMapa('Buscando tu dirección en el mapa…');
    try {
      const r = await miCuenta.buscarDireccion(envio.direccion.trim(), envio.distrito.trim());
      if (r && r.punto && !pinPropio.current) {
        setPunto({ lat: r.punto.lat, lng: r.punto.lng });
        moverPin(r.punto.lat, r.punto.lng);
        setAyudaMapa(r.exacto ? 'Ubicamos tu dirección. Revisa que el pin esté en tu casa; si no, arrástralo.' : 'Ubicamos tu calle, no el número exacto: arrastra el pin hasta tu casa.');
      } else setAyudaMapa('No encontramos esa dirección en el mapa: toca el mapa en tu casa.');
    } catch (e) { setAyudaMapa('No encontramos esa dirección en el mapa: toca el mapa en tu casa.'); }
  }

  function revisar() {
    if (!lineas.length) return 'Tu carrito está vacío.';
    if (entrega !== 'Delivery') return '';
    if (envio.direccion.trim().length < 8) return 'Escribe la dirección completa (calle, número y, si tiene, departamento).';
    if (!envio.distrito.trim()) return 'Elige tu distrito.';
    if (!CELULAR.test(envio.celular.trim())) return 'El celular para la entrega debe tener 9 dígitos y empezar con 9.';
    // El punto del mapa es opcional: solo ayuda al repartidor. Con la dirección escrita basta.
    return '';
  }

  function terminado(r) {
    vaciar();
    setPunto(null); pinPropio.current = false; clave.current = null;
    alPedir(r);
  }

  async function pedir() {
    const problema = revisar();
    if (problema) { setError(problema); return; }
    if (!cotizacion) return;
    setError('');
    clave.current = clave.current || nuevaClave();
    const cuerpo = { ...cuerpoBase(), clave: clave.current };
    if (entrega === 'Delivery' && pagoAlRecibir) {
      const con = pagaCon === 'otro' ? Number(String(pagaConOtro).replace(',', '.')) : Number(pagaCon) || null;
      if (pagaCon === 'otro' && !(con >= cotizacion.total)) { setError(`Escribe con cuánto pagarás: el total es ${soles(cotizacion.total)}.`); return; }
      if (con) cuerpo.paga_con = con;
      setEnviando(true);
      try {
        const r = await miCuenta.pedirTienda(clienteId, cuerpo);
        terminado({ comprobante: r.comprobante, monto: r.monto, alRecibir: true, pagaCon: con });
      } catch (e) { setError(e.message); }
      setEnviando(false);
      return;
    }
    setPago({ cuerpo: { ...cuerpo, cliente_id: clienteId }, monto: cotizacion.total, concepto: 'Pedido tienda GIRL FIT', email: datos.correo || '' });
  }

  function finPago(r) {
    setPago(null);
    if (!r || r.cancelado) return;
    if (r.pendiente) { Alert.alert('Pago en revisión', (r.datos && (r.datos.mensaje || r.datos.error)) || 'Mercado Pago está revisando tu pago. Te avisaremos por correo.'); terminado(null); return; }
    if (r.ok) { terminado({ comprobante: r.datos.comprobante, monto: r.datos.monto, delivery: entrega === 'Delivery' }); return; }
    if (!r.mostrado) setError((r.datos && r.datos.error) || 'No se pudo completar el pago. Inténtalo de nuevo.');
  }

  const opcionesEntrega = [{ id: 'Recojo', texto: 'Lo recojo en el gimnasio', detalle: 'Gratis · en recepción con tu DNI' }];
  // El envío puede costar distinto según el distrito (panel: Delivery -> Configuración)
  const costoDe = (d) => { const c = (delivery && delivery.costos_distrito) || {}; return c[d] !== undefined ? c[d] : delivery.costo; };
  const costos = delivery ? [...new Set(distritos.map(costoDe))] : [];
  const textoCosto = (d) => (costos.length > 1 ? (costoDe(d) > 0 ? soles(costoDe(d)) : 'Gratis') : '');
  if (delivery && delivery.activo) {
    const minimo = costos.length ? Math.min(...costos) : delivery.costo;
    const precio = costos.length > 1 ? `Desde ${soles(minimo)} según el distrito` : (minimo > 0 ? soles(minimo) : 'Gratis');
    opcionesEntrega.push({
      id: 'Delivery', texto: 'Delivery a domicilio',
      detalle: `${precio}${delivery.gratis_desde && Math.max(...costos, 0) > 0 ? ` · gratis desde ${soles(delivery.gratis_desde)}` : ''}`
    });
  }
  const alRecibir = entrega === 'Delivery' && pagoAlRecibir;
  const totalPedido = cotizacion ? cotizacion.total : 0;
  // Si cambia el total, el monto elegido ya no sirve: vuelve a "exacto"
  useEffect(() => { setPagaCon(''); setPagaConOtro(''); }, [totalPedido]);
  const conOtro = Number(String(pagaConOtro).replace(',', '.'));
  const vueltoOtro = pagaCon === 'otro' && conOtro > totalPedido ? Math.round((conOtro - totalPedido) * 100) / 100 : 0;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={cerrar}>
      <View style={{ flex: 1, backgroundColor: colores.fondo, paddingTop: bordes.top }}>
        <View style={estilos.cabeceraModal}>
          <Text style={estilos.tituloModal}>Tu carrito</Text>
          <Pressable onPress={cerrar} hitSlop={10} accessibilityLabel="Cerrar"><Ionicons name="close" size={26} color={colores.texto} /></Pressable>
        </View>
        <ScrollView ref={teclado.ref} onScroll={teclado.onScroll} scrollEventThrottle={16} keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 30 + bordes.bottom + (Platform.OS === 'android' ? teclado.abajo : 0) }}>
          <Tarjeta titulo="Productos">
            {!lineas.length ? <Text style={estilos.gris}>Tu carrito está vacío.</Text> : null}
            {lineas.map(i => (
              <View key={i.id} style={estilos.linea}>
                <View style={{ flex: 1 }}>
                  <Text style={estilos.nombreLinea} numberOfLines={2}>{i.p.nombre}</Text>
                  <Text style={estilos.gris}>{soles(i.p.precio)} c/u</Text>
                </View>
                <Cantidad valor={i.cantidad} maximo={i.p.stock} alMenos={() => cambiar(i.id, -1)} alMas={() => cambiar(i.id, 1)} />
              </View>
            ))}
          </Tarjeta>

          {lineas.length ? (
            <Tarjeta titulo="¿Cómo lo recibes?">
              {delivery ? <Opciones valor={entrega} opciones={opcionesEntrega} alCambiar={setEntrega} /> : <ActivityIndicator color={colores.rosa} />}
              {entrega === 'Delivery' ? (
                <View>
                  <Boton texto="Usar mi ubicación actual" textoCargando="Buscando tu ubicación…" cargando={ubicando} icono="locate" secundario onPress={usarMiUbicacion} style={{ marginTop: 12 }} />
                  <Text style={[estilos.gris, { textAlign: 'center', marginTop: 6 }]}>o escribe tu calle y elige de la lista</Text>
                  <Campo etiqueta="Dirección (calle, número, dpto.)" value={envio.direccion} maxLength={200} placeholder="Ej.: Av. Las Palmeras 123, dpto. 201" autoCorrect={false}
                    onChangeText={escribirDireccion} onEndEditing={() => setTimeout(ubicarDireccion, 300)} />
                  {sugerencias.length ? (
                    <View style={estilos.sugerencias}>
                      {sugerencias.map((x, i) => (
                        <Pressable key={`${x.titulo}-${i}`} onPress={() => elegirSugerencia(x)} style={({ pressed }) => [estilos.sugerencia, pressed && { backgroundColor: colores.rosaSuave }, i === sugerencias.length - 1 && { borderBottomWidth: 0 }]}
                          accessibilityRole="button" accessibilityLabel={`${x.titulo}, ${x.detalle}`}>
                          <Ionicons name="location-outline" size={18} color={colores.rosa} style={{ marginTop: 2 }} />
                          <View style={{ flex: 1 }}>
                            <Text style={estilos.sugerenciaTitulo} numberOfLines={1}>{x.titulo}</Text>
                            <Text style={estilos.gris} numberOfLines={2}>{x.detalle}</Text>
                          </View>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  <Distritos valor={envio.distrito} distritos={distritos} textoCosto={textoCosto} alCambiar={d => setEnvio(e => ({ ...e, distrito: d }))} />
                  <Text style={[estilos.gris, { marginTop: 4 }]}>El delivery llega solo a estos distritos.</Text>
                  <Campo etiqueta="Referencia (opcional)" value={envio.referencia} maxLength={200} placeholder="Ej.: frente al parque"
                    onChangeText={t => setEnvio(e => ({ ...e, referencia: t }))} />
                  <Campo etiqueta="Celular para la entrega" value={envio.celular} maxLength={9} keyboardType="number-pad" placeholder="9XXXXXXXX"
                    onChangeText={t => setEnvio(e => ({ ...e, celular: t.replace(/\D/g, '') }))} />
                  <Text style={[estilos.etiqueta, { marginTop: 14 }]}>Ubicación en el mapa <Text style={estilos.gris}>(opcional, para guiar al repartidor)</Text></Text>
                  <View style={estilos.mapa}>
                    <WebView ref={mapa} originWhitelist={['*']} source={{ html: HTML_ELEGIR }} javaScriptEnabled nestedScrollEnabled setSupportMultipleWindows={false} onLoadEnd={alCargarMapa}
                      onMessage={(e) => { try { const p = JSON.parse(e.nativeEvent.data); if (isFinite(p.lat) && isFinite(p.lng)) alMarcar(p); } catch (err) { /* nada */ } }} />
                  </View>
                  <Text style={[estilos.gris, { marginTop: 6 }]}>{ayudaMapa}</Text>
                  <Text style={[estilos.etiqueta, { marginTop: 14 }]}>¿Cómo pagas?</Text>
                  <Opciones valor={pagoAlRecibir ? 'recibir' : 'linea'} alCambiar={(v) => setPagoAlRecibir(v === 'recibir')} opciones={[
                    { id: 'linea', texto: 'Ahora, con tarjeta o Yape' },
                    { id: 'recibir', texto: 'Al recibir', detalle: 'Efectivo, Yape, Plin o tarjeta al repartidor' }
                  ]} />
                </View>
              ) : <Text style={[estilos.gris, { marginTop: 10 }]}>Pagas ahora con tarjeta o Yape y lo recoges en recepción con tu DNI.</Text>}
            </Tarjeta>
          ) : null}

          {lineas.length ? (
            <Tarjeta titulo="Resumen">
              {!cotizacion && !error ? <ActivityIndicator color={colores.rosa} /> : null}
              {cotizacion ? (
                <View style={{ gap: 6 }}>
                  {cotizacion.socia ? <View style={estilos.filaResumen}><Text style={estilos.textoVerde}>Precio de socia: ahorras</Text><Text style={estilos.textoVerde}>{soles(cotizacion.descuento)}</Text></View> : null}
                  <View style={estilos.filaResumen}><Text style={estilos.texto}>Productos</Text><Text style={estilos.texto}>{soles(cotizacion.subtotal)}</Text></View>
                  {(cotizacion.combos || []).map(c => (
                    <View key={c.id} style={estilos.filaResumen}><Text style={[estilos.textoVerde, { flex: 1 }]}>{c.nombre}{c.veces > 1 ? ` ×${c.veces}` : ''}</Text><Text style={estilos.textoVerde}>−{soles(c.descuento)}</Text></View>
                  ))}
                  <View style={estilos.filaResumen}>
                    <Text style={estilos.texto}>{entrega === 'Delivery' ? 'Envío' : 'Recojo en el gimnasio'}</Text>
                    <Text style={estilos.texto}>{cotizacion.envio > 0 ? soles(cotizacion.envio) : 'Gratis'}</Text>
                  </View>
                  <View style={[estilos.filaResumen, estilos.filaTotal]}><Text style={estilos.total}>Total</Text><Text style={estilos.total}>{soles(cotizacion.total)}</Text></View>
                </View>
              ) : null}
              {cotizacion && alRecibir ? (
                <View style={{ marginTop: 12 }}>
                  <Text style={estilos.etiqueta}>¿Con cuánto pagas?</Text>
                  <Text style={estilos.gris}>Si pagas en efectivo con un billete más grande, el repartidor lleva tu vuelto.</Text>
                  <View style={estilos.fichas}>
                    {[{ id: '', texto: 'Exacto o con Yape/Plin/tarjeta' }, ...billetesPara(cotizacion.total).map(m => ({ id: String(m), texto: soles(m) })), { id: 'otro', texto: 'Otro monto' }].map(o => {
                      const activa = pagaCon === o.id;
                      return (
                        <Pressable key={o.id || 'exacto'} onPress={() => setPagaCon(o.id)} style={[estilos.ficha, activa && estilos.fichaActiva]} accessibilityRole="radio" accessibilityState={{ checked: activa }}>
                          <Text style={[estilos.fichaTexto, activa && { color: '#fff' }]}>{o.texto}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {pagaCon === 'otro' ? <Campo etiqueta="Pagaré con (S/)" value={pagaConOtro} maxLength={7} keyboardType="decimal-pad" placeholder="Ej.: 200"
                    onChangeText={t => setPagaConOtro(t.replace(/[^\d.,]/g, ''))} /> : null}
                  {pagaCon && pagaCon !== 'otro' ? <Text style={[estilos.texto, { marginTop: 6 }]}>Vuelto: <Text style={{ fontWeight: '700' }}>{soles(Math.round((Number(pagaCon) - cotizacion.total) * 100) / 100)}</Text></Text> : null}
                  {vueltoOtro ? <Text style={[estilos.texto, { marginTop: 6 }]}>Vuelto: <Text style={{ fontWeight: '700' }}>{soles(vueltoOtro)}</Text></Text> : null}
                </View>
              ) : null}
              <MensajeError texto={error} />
              <Boton texto={cotizacion ? (alRecibir ? `Hacer el pedido · pagas ${soles(cotizacion.total)} al recibir` : `Pagar ${soles(cotizacion.total)}`) : 'Calculando…'}
                cargando={enviando} deshabilitado={!cotizacion} onPress={pedir} />
            </Tarjeta>
          ) : null}
        </ScrollView>
      </View>
      {pago ? <PagoEnLinea pago={pago} alTerminar={finPago} /> : null}
    </Modal>
  );
}

export default function Tienda({ clienteId, datos, recargarAviso, alCambiarBolsa, abrirBolsa }) {
  const [parte, setParte] = useState('productos');
  const [productos, setProductos] = useState(null);
  const [error, setError] = useState('');
  const [carrito, setCarrito] = useState([]); // [{ id, cantidad }]
  const [abierto, setAbierto] = useState(false);
  const [categoria, setCategoria] = useState('Todas');
  const [combos, setCombos] = useState([]); // combos con descuento vigentes (el carrito los aplica solo)
  const aviso = useAviso();

  const cargar = useCallback(async () => {
    try {
      const [lista, cs] = await Promise.all([miCuenta.productos(), miCuenta.combos().catch(() => [])]);
      setProductos(lista);
      setCombos(cs);
      setError('');
      // Lo que ya no está disponible sale del carrito y las cantidades no pasan del stock
      setCarrito(c => c.filter(i => lista.some(p => p.id === i.id)).map(i => ({ ...i, cantidad: Math.min(i.cantidad, lista.find(p => p.id === i.id).stock) })).filter(i => i.cantidad > 0));
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar, recargarAviso]);
  // El carrito es de cada cuenta: al cambiar de hija/cuenta se vacía
  useEffect(() => { setCarrito([]); }, [clienteId]);

  const agregar = (id) => { setCarrito(c => (c.some(i => i.id === id) ? c : [...c, { id, cantidad: 1 }])); aviso('Agregado a tu bolsa'); };
  // Combo: pone todos sus productos en la bolsa (el descuento lo calcula el servidor en el resumen)
  const agregarCombo = (combo) => {
    const falta = combo.productos.find(p => { const prod = (productos || []).find(x => x.id === p.id); const ya = (carrito.find(i => i.id === p.id) || { cantidad: 0 }).cantidad; return !prod || ya + p.cantidad > prod.stock; });
    if (falta) { aviso(`No hay más unidades de ${falta.nombre}`); return; }
    setCarrito(c => {
      const nuevo = c.map(i => ({ ...i }));
      combo.productos.forEach(p => { const i = nuevo.find(x => x.id === p.id); if (i) i.cantidad += p.cantidad; else nuevo.push({ id: p.id, cantidad: p.cantidad }); });
      return nuevo;
    });
    aviso(`${combo.nombre} agregado: ahorras ${soles(combo.descuento)}`);
  };
  const cambiar = (id, d) => setCarrito(c => c.map(i => {
    if (i.id !== id) return i;
    const p = (productos || []).find(x => x.id === id);
    return { ...i, cantidad: Math.max(0, Math.min(i.cantidad + d, p ? p.stock : i.cantidad)) };
  }).filter(i => i.cantidad > 0));

  function alPedir(r) {
    setAbierto(false);
    setParte('pedidos');
    cargar();
    if (!r) return;
    const detalle = r.alRecibir
      ? `Pagas ${soles(r.monto)} al recibirlo${r.pagaCon > r.monto ? ` con ${soles(r.pagaCon)} (vuelto ${soles(Math.round((r.pagaCon - r.monto) * 100) / 100)})` : ''}. Te avisamos cuando salga y cuando llegue.`
      : r.delivery
        ? `Pagaste ${soles(r.monto)}. Te lo llevamos a tu dirección: síguelo aquí en Mis pedidos.`
        : `Pagaste ${soles(r.monto)}. Recógelo en recepción presentando tu DNI.`;
    Alert.alert(r.alRecibir ? '¡Pedido recibido!' : '¡Pedido confirmado!', `${r.comprobante ? `Pedido ${r.comprobante}. ` : ''}${detalle}`);
  }

  const unidades = carrito.reduce((s, i) => s + i.cantidad, 0);
  // Contador de la bolsa en la cabecera; tocar la bolsa abre el carrito
  useEffect(() => { if (alCambiarBolsa) alCambiarBolsa(unidades); }, [unidades, alCambiarBolsa]);
  const primeraVez = useRef(true);
  useEffect(() => {
    if (primeraVez.current) { primeraVez.current = false; return; }
    if (unidades) setAbierto(true); else { setParte('productos'); aviso('Tu bolsa está vacía'); }
  }, [abrirBolsa]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = carrito.reduce((s, i) => { const p = (productos || []).find(x => x.id === i.id); return s + (p ? p.precio * i.cantidad : 0); }, 0);
  const categorias = ['Todas', ...new Set((productos || []).map(p => p.categoria).filter(Boolean))];
  const visibles = (productos || []).filter(p => categoria === 'Todas' || p.categoria === categoria);
  const combosVisibles = combos.filter(c => c.disponible && c.productos.every(p => (productos || []).some(x => x.id === p.id)));

  return (
    <View>
      <Segmentado opciones={[['productos', 'Productos'], ['pedidos', 'Mis pedidos']]} valor={parte} alCambiar={setParte} />

      {parte === 'pedidos' ? <Pedidos clienteId={clienteId} recargarAviso={recargarAviso} /> : (
        <View>
          {unidades ? (
            <Pressable onPress={() => setAbierto(true)} style={({ pressed }) => [estilos.barraCarrito, pressed && { opacity: 0.85 }]}>
              <Ionicons name="bag-handle" size={22} color={colores.amarillo} />
              <Text style={estilos.textoBarraCarrito}>{unidades} {unidades === 1 ? 'producto' : 'productos'} · {soles(total)}</Text>
              <Text style={estilos.verCarrito}>Ver carrito ›</Text>
            </Pressable>
          ) : null}
          <MensajeError texto={error} />
          <Cargando listo={!!productos || !!error} tipo="tienda">
          {productos && !productos.length ? <Tarjeta titulo="Productos"><Text style={estilos.gris}>Pronto tendremos productos disponibles.</Text></Tarjeta> : null}
          {combosVisibles.length ? (
            <View style={{ marginBottom: 12 }}>
              <Text style={estilos.tituloCombos}>Combos con descuento</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {combosVisibles.map(c => (
                  <View key={c.id} style={estilos.combo}>
                    <Text style={estilos.nombreProducto} numberOfLines={2}>{c.nombre}</Text>
                    <Text style={estilos.gris} numberOfLines={3}>{c.productos.map(p => `${p.cantidad} × ${p.nombre}`).join(' + ')}</Text>
                    <View style={[estilos.filaPrecio, { marginTop: 8 }]}>
                      <Text style={estilos.precioNormal}>{soles(c.precio_normal)}</Text>
                      <Text style={estilos.precio}>{soles(c.precio_combo)}</Text>
                    </View>
                    <Text style={estilos.ahorroCombo}>Ahorras {soles(c.descuento)}</Text>
                    <Pressable onPress={() => agregarCombo(c)} style={({ pressed }) => [estilos.botonCombo, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                      <Text style={estilos.textoBotonCombo}>Agregar combo</Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : null}
          {categorias.length > 2 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
              {categorias.map(c => (
                <Pressable key={c} onPress={() => setCategoria(c)} style={[estilos.chip, categoria === c && estilos.chipActivo]}>
                  <Text style={[estilos.textoChip, categoria === c && { color: '#fff' }]}>{c}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <View style={estilos.grilla}>
            {visibles.map(p => (
              <TarjetaProducto key={p.id} p={p} enCarrito={(carrito.find(i => i.id === p.id) || {}).cantidad} agregar={agregar} cambiar={cambiar} />
            ))}
          </View>
          {productos && productos.some(p => p.descuento_socias > 0) ? (
            <Text style={[estilos.gris, { textAlign: 'center', marginTop: 4 }]}>Con tu membresía vigente, el precio de socia se aplica solo en el carrito.</Text>
          ) : null}
          </Cargando>
        </View>
      )}

      {abierto && productos ? (
        <Carrito visible clienteId={clienteId} datos={datos} productos={productos} carrito={carrito} cambiar={cambiar}
          vaciar={() => setCarrito([])} cerrar={() => setAbierto(false)} alPedir={alPedir} />
      ) : null}
    </View>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  sugerencias: { marginTop: 4, borderWidth: 1, borderColor: '#EEE7DF', borderRadius: 14, backgroundColor: '#fff', overflow: 'hidden' },
  sugerencia: { flexDirection: 'row', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: '#F3EEE8' },
  sugerenciaTitulo: { fontSize: 15, fontWeight: '800', color: colores.texto },
  gris: { color: colores.gris, fontSize: 13 },
  texto: { color: colores.texto, fontSize: 14 },
  textoVerde: { color: colores.verde, fontSize: 14, fontWeight: '700' },
  barraCarrito: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colores.texto, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 12 },
  textoBarraCarrito: { color: '#fff', fontWeight: '800', flex: 1 },
  verCarrito: { color: '#fff', fontWeight: '700' },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: '#fff' },
  chipActivo: { backgroundColor: colores.texto },
  textoChip: { color: colores.rosaOscuro, fontWeight: '700', fontSize: 13 },
  grilla: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  tituloCombos: { fontSize: 16, fontWeight: '900', color: colores.texto, marginBottom: 8 },
  combo: { width: 220, backgroundColor: '#fff', borderRadius: 20, padding: 12, borderWidth: 2, borderColor: colores.rosaSuave },
  ahorroCombo: { alignSelf: 'flex-start', marginTop: 6, fontSize: 12, fontWeight: '800', color: '#7A5200', backgroundColor: '#FFF1D0', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  botonCombo: { marginTop: 10, backgroundColor: colores.rosa, borderRadius: 18, paddingVertical: 8, alignItems: 'center' },
  textoBotonCombo: { color: '#fff', fontWeight: '800' },
  producto: { width: '48.5%', backgroundColor: '#fff', borderRadius: 20, marginBottom: 12, padding: 10 },
  fotoProducto: { aspectRatio: 1, borderRadius: 14, backgroundColor: colores.rosaSuave, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 8 },
  foto: { width: '100%', height: '100%' },
  oferta: { position: 'absolute', top: 8, left: 8, backgroundColor: colores.amarillo, color: colores.rosaProfundo, fontSize: 11, fontWeight: '900', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  categoria: { fontSize: 11, color: colores.gris, textTransform: 'uppercase', fontWeight: '700' },
  socias: { position: 'absolute', bottom: 8, left: 8, fontSize: 11, fontWeight: '800', color: colores.verde, backgroundColor: colores.verdeSuave, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  nombreProducto: { fontSize: 14, fontWeight: '800', color: colores.texto, marginTop: 2, marginBottom: 6 },
  precioNormal: { fontSize: 12, color: colores.gris, textDecorationLine: 'line-through' },
  precio: { fontSize: 15, fontWeight: '900', color: colores.rosaOscuro },
  agregar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colores.rosa, alignItems: 'center', justifyContent: 'center' },
  filaPrecio: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  cantidad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1.5, borderColor: colores.rosa, borderRadius: 20, paddingHorizontal: 6, paddingVertical: 4, minWidth: 104, marginTop: 6 },
  botonCantidad: { padding: 3 },
  numeroCantidad: { fontWeight: '900', color: colores.rosaOscuro, fontSize: 15, minWidth: 24, textAlign: 'center' },
  cabeceraModal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colores.borde, backgroundColor: '#fff' },
  tituloModal: { fontSize: 20, fontWeight: '900', color: colores.texto },
  linea: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colores.borde },
  nombreLinea: { fontWeight: '800', color: colores.texto, fontSize: 14 },
  etiqueta: { fontSize: 13, fontWeight: '700', color: colores.texto, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: colores.borde, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colores.texto, backgroundColor: '#fff' },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: colores.borde, borderRadius: 14, padding: 12 },
  opcionActiva: { borderColor: colores.rosa, backgroundColor: colores.rosaSuave },
  fichas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  ficha: { borderWidth: 1.5, borderColor: colores.borde, borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14 },
  fichaActiva: { borderColor: colores.rosa, backgroundColor: colores.rosa },
  fichaTexto: { fontSize: 14, color: colores.texto },
  opcionTexto: { fontWeight: '800', color: colores.texto, fontSize: 14 },
  mapa: { height: 240, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: colores.borde },
  filaResumen: { flexDirection: 'row', justifyContent: 'space-between' },
  filaTotal: { borderTopWidth: 1, borderTopColor: colores.borde, paddingTop: 8, marginTop: 4 },
  total: { fontSize: 18, fontWeight: '900', color: colores.rosaOscuro }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
