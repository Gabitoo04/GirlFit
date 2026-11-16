// Tienda dentro de la app: arriba dos partes, "Productos" (catálogo y carrito) y "Mis pedidos" (seguimiento).
// La socia ya entró con su DNI y contraseña, así que no vuelve a escribir sus datos ni el código del correo: el
// servidor le aplica su descuento de socia y registra el pedido a nombre de la cuenta elegida.
// Pago: al recibir (solo delivery) se registra directo; con tarjeta o Yape se abre el mismo formulario seguro de la
// web (Mercado Pago) dentro de un WebView, en /app/pago.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { leerToken, miCuenta } from '../api';
import { Boton, MensajeError, Tarjeta, soles } from '../componentes';
import { colores, radio } from '../tema';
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
      </View>
      <View style={{ padding: 10, flex: 1 }}>
        <Text style={estilos.categoria} numberOfLines={1}>{p.categoria || ''}{p.presentacion ? ' · ' + p.presentacion : ''}</Text>
        {p.descuento_socias > 0 ? <Text style={estilos.socias}>Socias -{p.descuento_socias}%</Text> : null}
        <Text style={estilos.nombreProducto} numberOfLines={2}>{p.nombre}</Text>
        <View style={{ flex: 1 }} />
        {p.precio_normal ? <Text style={estilos.precioNormal}>{soles(p.precio_normal)}</Text> : null}
        <Text style={estilos.precio}>{soles(p.precio)}</Text>
        {enCarrito ? (
          <Cantidad valor={enCarrito} maximo={p.stock} alMenos={() => cambiar(p.id, -1)} alMas={() => cambiar(p.id, 1)} />
        ) : (
          <Pressable onPress={() => agregar(p.id)} style={({ pressed }) => [estilos.agregar, pressed && { opacity: 0.7 }]}>
            <Ionicons name="add" size={16} color="#fff" />
            <Text style={estilos.textoAgregar}>Agregar</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

// Formulario de pago (tarjeta o Yape) de la web en un WebView. Recibe el pedido antes de cargar y devuelve el
// resultado con postMessage: { ok, datos } · { pendiente } · { cancelado }.
function PagoEnLinea({ pago, alTerminar }) {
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
  const [delivery, setDelivery] = useState(null);
  const [entrega, setEntrega] = useState('Recojo');
  const [pagoAlRecibir, setPagoAlRecibir] = useState(false);
  const [envio, setEnvio] = useState({ direccion: '', distrito: '', referencia: '', celular: datos.celular || '' });
  const [punto, setPunto] = useState(null);
  const [ayudaMapa, setAyudaMapa] = useState('Toca el mapa en tu casa, o escribe la dirección y el distrito para ubicarla.');
  const [cotizacion, setCotizacion] = useState(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [pago, setPago] = useState(null);
  const clave = useRef(null);
  const mapa = useRef(null);
  const pinPropio = useRef(false); // si ella marcó el punto, escribir la dirección ya no lo mueve

  useEffect(() => { if (visible) miCuenta.delivery().then(setDelivery).catch(() => setDelivery({ activo: false })); }, [visible]);

  const lineas = carrito.map(i => ({ ...i, p: productos.find(x => x.id === i.id) })).filter(i => i.p);
  const cuerpoBase = () => ({
    carrito: lineas.map(i => ({ id: i.id, cantidad: i.cantidad })),
    entrega,
    ...(entrega === 'Delivery' ? { envio: { ...envio, ...(punto || {}) }, contraentrega: pagoAlRecibir } : {})
  });

  // El total lo calcula el servidor (descuento de socia y envío): se vuelve a pedir al cambiar el carrito o la entrega
  const llaveCotizar = JSON.stringify([carrito, entrega]);
  useEffect(() => {
    if (!visible || !carrito.length) { setCotizacion(null); return; }
    let vigente = true;
    setCotizacion(null);
    miCuenta.cotizarTienda(clienteId, { carrito: carrito.map(i => ({ id: i.id, cantidad: i.cantidad })), entrega })
      .then(q => { if (vigente) { setCotizacion(q); setError(''); } })
      .catch(e => { if (vigente) setError(e.message); });
    return () => { vigente = false; };
  }, [visible, llaveCotizar, clienteId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cualquier cambio en el pedido es un intento nuevo
  useEffect(() => { clave.current = null; }, [llaveCotizar, pagoAlRecibir]);

  async function alMarcar(p) {
    pinPropio.current = true;
    setPunto(p);
    setAyudaMapa('Buscando la dirección de ese punto…');
    try {
      const d = await miCuenta.direccionDe(p.lat, p.lng);
      setEnvio(e => ({ ...e, direccion: e.direccion || d.direccion || '', distrito: e.distrito || d.distrito || '', referencia: e.referencia || d.zona || '' }));
      setAyudaMapa('¡Listo! Revisa que la dirección esté bien. Puedes arrastrar el pin si no quedó exacto.');
    } catch (e) { setAyudaMapa('Punto marcado. Escribe la dirección arriba.'); }
  }

  async function ubicarDireccion() {
    if (pinPropio.current || envio.direccion.trim().length < 4 || !envio.distrito.trim()) return;
    setAyudaMapa('Buscando tu dirección en el mapa…');
    try {
      const r = await miCuenta.buscarDireccion(envio.direccion.trim(), envio.distrito.trim());
      if (r && r.punto && !pinPropio.current) {
        setPunto({ lat: r.punto.lat, lng: r.punto.lng });
        if (mapa.current) mapa.current.injectJavaScript(`window.ponerEn(${Number(r.punto.lat)},${Number(r.punto.lng)});true;`);
        setAyudaMapa(r.exacto ? 'Ubicamos tu dirección. Revisa que el pin esté en tu casa; si no, arrástralo.' : 'Ubicamos tu calle, no el número exacto: arrastra el pin hasta tu casa.');
      } else setAyudaMapa('No encontramos esa dirección en el mapa: toca el mapa en tu casa.');
    } catch (e) { setAyudaMapa('No encontramos esa dirección en el mapa: toca el mapa en tu casa.'); }
  }

  function revisar() {
    if (!lineas.length) return 'Tu carrito está vacío.';
    if (entrega !== 'Delivery') return '';
    if (envio.direccion.trim().length < 8) return 'Escribe la dirección completa (calle, número y, si tiene, departamento).';
    if (!envio.distrito.trim()) return 'Escribe el distrito.';
    if (!CELULAR.test(envio.celular.trim())) return 'El celular para la entrega debe tener 9 dígitos y empezar con 9.';
    if (!punto) return 'Marca en el mapa el punto exacto de entrega, así el repartidor llega sin perderse.';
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
      setEnviando(true);
      try {
        const r = await miCuenta.pedirTienda(clienteId, cuerpo);
        terminado({ comprobante: r.comprobante, monto: r.monto, alRecibir: true });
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
  if (delivery && delivery.activo) {
    opcionesEntrega.push({
      id: 'Delivery', texto: 'Delivery a domicilio',
      detalle: `${delivery.costo > 0 ? soles(delivery.costo) : 'Gratis'}${delivery.gratis_desde && delivery.costo > 0 ? ` · gratis desde ${soles(delivery.gratis_desde)}` : ''}`
    });
  }
  const alRecibir = entrega === 'Delivery' && pagoAlRecibir;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={cerrar}>
      <View style={{ flex: 1, backgroundColor: colores.fondo, paddingTop: bordes.top }}>
        <View style={estilos.cabeceraModal}>
          <Text style={estilos.tituloModal}>Tu carrito</Text>
          <Pressable onPress={cerrar} hitSlop={10} accessibilityLabel="Cerrar"><Ionicons name="close" size={26} color={colores.texto} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 + bordes.bottom }} keyboardShouldPersistTaps="handled">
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
                  <Campo etiqueta="Dirección (calle, número, dpto.)" value={envio.direccion} maxLength={200}
                    onChangeText={t => setEnvio(e => ({ ...e, direccion: t }))} onEndEditing={ubicarDireccion} />
                  <Campo etiqueta="Distrito" value={envio.distrito} maxLength={80}
                    onChangeText={t => setEnvio(e => ({ ...e, distrito: t }))} onEndEditing={ubicarDireccion} />
                  <Campo etiqueta="Referencia (opcional)" value={envio.referencia} maxLength={200} placeholder="Ej.: frente al parque"
                    onChangeText={t => setEnvio(e => ({ ...e, referencia: t }))} />
                  <Campo etiqueta="Celular para la entrega" value={envio.celular} maxLength={9} keyboardType="number-pad" placeholder="9XXXXXXXX"
                    onChangeText={t => setEnvio(e => ({ ...e, celular: t.replace(/\D/g, '') }))} />
                  <Text style={[estilos.etiqueta, { marginTop: 14 }]}>Punto exacto de entrega</Text>
                  <View style={estilos.mapa}>
                    <WebView ref={mapa} originWhitelist={['*']} source={{ html: HTML_ELEGIR }} javaScriptEnabled nestedScrollEnabled setSupportMultipleWindows={false}
                      onMessage={(e) => { try { const p = JSON.parse(e.nativeEvent.data); if (isFinite(p.lat) && isFinite(p.lng)) alMarcar(p); } catch (err) { /* nada */ } }} />
                  </View>
                  <Text style={[estilos.gris, { marginTop: 6 }]}>{ayudaMapa}</Text>
                  <Text style={[estilos.etiqueta, { marginTop: 14 }]}>¿Cómo pagas?</Text>
                  <Opciones valor={pagoAlRecibir ? 'recibir' : 'linea'} alCambiar={(v) => setPagoAlRecibir(v === 'recibir')} opciones={[
                    { id: 'linea', texto: 'Ahora, con tarjeta o Yape' },
                    { id: 'recibir', texto: 'Al recibir', detalle: 'Efectivo, Yape o Plin al repartidor' }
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
                  <View style={estilos.filaResumen}>
                    <Text style={estilos.texto}>{entrega === 'Delivery' ? 'Envío' : 'Recojo en el gimnasio'}</Text>
                    <Text style={estilos.texto}>{cotizacion.envio > 0 ? soles(cotizacion.envio) : 'Gratis'}</Text>
                  </View>
                  <View style={[estilos.filaResumen, estilos.filaTotal]}><Text style={estilos.total}>Total</Text><Text style={estilos.total}>{soles(cotizacion.total)}</Text></View>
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

export default function Tienda({ clienteId, datos, recargarAviso }) {
  const [parte, setParte] = useState('productos');
  const [productos, setProductos] = useState(null);
  const [error, setError] = useState('');
  const [carrito, setCarrito] = useState([]); // [{ id, cantidad }]
  const [abierto, setAbierto] = useState(false);
  const [categoria, setCategoria] = useState('Todas');

  const cargar = useCallback(async () => {
    try {
      const lista = await miCuenta.productos();
      setProductos(lista);
      setError('');
      // Lo que ya no está disponible sale del carrito y las cantidades no pasan del stock
      setCarrito(c => c.filter(i => lista.some(p => p.id === i.id)).map(i => ({ ...i, cantidad: Math.min(i.cantidad, lista.find(p => p.id === i.id).stock) })).filter(i => i.cantidad > 0));
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar, recargarAviso]);
  // El carrito es de cada cuenta: al cambiar de hija/cuenta se vacía
  useEffect(() => { setCarrito([]); }, [clienteId]);

  const agregar = (id) => setCarrito(c => (c.some(i => i.id === id) ? c : [...c, { id, cantidad: 1 }]));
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
      ? `Pagas ${soles(r.monto)} al recibirlo. Te avisamos cuando salga y cuando llegue.`
      : r.delivery
        ? `Pagaste ${soles(r.monto)}. Te lo llevamos a tu dirección: síguelo aquí en Mis pedidos.`
        : `Pagaste ${soles(r.monto)}. Recógelo en recepción presentando tu DNI.`;
    Alert.alert(r.alRecibir ? '¡Pedido recibido!' : '¡Pedido confirmado!', `${r.comprobante ? `Pedido ${r.comprobante}. ` : ''}${detalle}`);
  }

  const unidades = carrito.reduce((s, i) => s + i.cantidad, 0);
  const total = carrito.reduce((s, i) => { const p = (productos || []).find(x => x.id === i.id); return s + (p ? p.precio * i.cantidad : 0); }, 0);
  const categorias = ['Todas', ...new Set((productos || []).map(p => p.categoria).filter(Boolean))];
  const visibles = (productos || []).filter(p => categoria === 'Todas' || p.categoria === categoria);

  return (
    <View>
      <View style={estilos.partes} accessibilityRole="tablist">
        {[['productos', 'Productos'], ['pedidos', 'Mis pedidos']].map(([id, texto]) => (
          <Pressable key={id} onPress={() => setParte(id)} style={[estilos.parte, parte === id && estilos.parteActiva]} accessibilityRole="tab" accessibilityState={{ selected: parte === id }}>
            <Text style={[estilos.textoParte, parte === id && { color: '#fff' }]}>{texto}</Text>
          </Pressable>
        ))}
      </View>

      {parte === 'pedidos' ? <Pedidos clienteId={clienteId} recargarAviso={recargarAviso} /> : (
        <View>
          {unidades ? (
            <Pressable onPress={() => setAbierto(true)} style={({ pressed }) => [estilos.barraCarrito, pressed && { opacity: 0.85 }]}>
              <Ionicons name="cart" size={22} color="#fff" />
              <Text style={estilos.textoBarraCarrito}>{unidades} {unidades === 1 ? 'producto' : 'productos'} · {soles(total)}</Text>
              <Text style={estilos.verCarrito}>Ver carrito ›</Text>
            </Pressable>
          ) : null}
          <MensajeError texto={error} />
          {!productos && !error ? <ActivityIndicator color={colores.rosa} style={{ marginTop: 40 }} /> : null}
          {productos && !productos.length ? <Tarjeta titulo="Productos"><Text style={estilos.gris}>Pronto tendremos productos disponibles.</Text></Tarjeta> : null}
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
        </View>
      )}

      {abierto && productos ? (
        <Carrito visible clienteId={clienteId} datos={datos} productos={productos} carrito={carrito} cambiar={cambiar}
          vaciar={() => setCarrito([])} cerrar={() => setAbierto(false)} alPedir={alPedir} />
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  gris: { color: colores.gris, fontSize: 13 },
  texto: { color: colores.texto, fontSize: 14 },
  textoVerde: { color: colores.verde, fontSize: 14, fontWeight: '700' },
  partes: { flexDirection: 'row', backgroundColor: '#fff', borderRadius: 26, padding: 4, marginBottom: 14, borderWidth: 1, borderColor: colores.borde },
  parte: { flex: 1, paddingVertical: 9, borderRadius: 22, alignItems: 'center' },
  parteActiva: { backgroundColor: colores.rosa },
  textoParte: { fontWeight: '800', color: colores.rosaOscuro },
  barraCarrito: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colores.rosaOscuro, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 14 },
  textoBarraCarrito: { color: '#fff', fontWeight: '800', flex: 1 },
  verCarrito: { color: '#fff', fontWeight: '700' },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: colores.borde },
  chipActivo: { backgroundColor: colores.rosa, borderColor: colores.rosa },
  textoChip: { color: colores.rosaOscuro, fontWeight: '700', fontSize: 13 },
  grilla: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  producto: { width: '48.5%', backgroundColor: '#fff', borderRadius: radio, marginBottom: 12, borderWidth: 1, borderColor: colores.borde, overflow: 'hidden' },
  fotoProducto: { height: 130, backgroundColor: colores.rosaSuave, alignItems: 'center', justifyContent: 'center' },
  foto: { width: '100%', height: '100%' },
  oferta: { position: 'absolute', top: 8, left: 8, backgroundColor: colores.rojo, color: '#fff', fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  categoria: { fontSize: 11, color: colores.gris, textTransform: 'uppercase', fontWeight: '700' },
  socias: { alignSelf: 'flex-start', marginTop: 4, fontSize: 11, fontWeight: '800', color: colores.verde, backgroundColor: colores.verdeSuave, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  nombreProducto: { fontSize: 14, fontWeight: '800', color: colores.texto, marginTop: 4, marginBottom: 6 },
  precioNormal: { fontSize: 12, color: colores.gris, textDecorationLine: 'line-through' },
  precio: { fontSize: 16, fontWeight: '900', color: colores.rosaOscuro, marginBottom: 8 },
  agregar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colores.rosa, borderRadius: 20, paddingVertical: 8 },
  textoAgregar: { color: '#fff', fontWeight: '800', fontSize: 13 },
  cantidad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1.5, borderColor: colores.rosa, borderRadius: 20, paddingHorizontal: 6, paddingVertical: 4, minWidth: 104 },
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
  opcionTexto: { fontWeight: '800', color: colores.texto, fontSize: 14 },
  mapa: { height: 240, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: colores.borde },
  filaResumen: { flexDirection: 'row', justifyContent: 'space-between' },
  filaTotal: { borderTopWidth: 1, borderTopColor: colores.borde, paddingTop: 8, marginTop: 4 },
  total: { fontSize: 18, fontWeight: '900', color: colores.rosaOscuro }
});
