// Pedidos de la tienda (igual que Mi cuenta en la web): cada pedido con su barra de pasos
// (Preparando -> En camino -> Entregado), cancelar si paga al recibir y todavía no está listo, y mientras va
// "En camino" el mapa con el repartidor moviéndose en vivo (OpenStreetMap, sin cuenta ni clave de Google).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { io } from 'socket.io-client';
import { API_URL } from '../config';
import { leerToken, miCuenta } from '../api';
import { Boton, Etiqueta, MensajeError, Tarjeta, fecha, soles, Text } from '../componentes';
import { colores, alCambiarPaleta } from '../tema';

const TEXTO_PASO = { 'Por recoger': 'Listo para recoger', 'Por enviar': 'Preparando', 'En camino': 'En camino', Entregado: 'Entregado' };
const enCamino = (p) => p.tipo_entrega === 'Delivery' && p.entrega === 'En camino';

// "En vivo" si la última ubicación es de hace menos de 90 s; si no, hace cuánto fue
function textoVivo(en) {
  const d = new Date(en);
  if (isNaN(d)) return 'Esperando su ubicación…';
  const hora = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
  const seg = (Date.now() - d.getTime()) / 1000;
  if (seg < 90) return `En vivo · ${hora}`;
  const min = Math.round(seg / 60);
  return `Última ubicación hace ${min < 60 ? `${min} min` : `más de ${Math.floor(min / 60)} h`} (${hora}). Puede estar sin señal.`;
}

// Barra de pasos: los hechos con ✓, el actual resaltado
function Pasos({ p }) {
  const actual = p.pasos.indexOf(p.entrega);
  const texto = (paso) => (paso === 'Por enviar' && p.listo ? 'Listo, sale pronto' : TEXTO_PASO[paso] || paso);
  return (
    <View style={estilos.pasos}>
      {p.pasos.map((paso, i) => (
        <View key={paso} style={estilos.paso}>
          <View style={estilos.pasoFila}>
            <View style={[estilos.linea, i === 0 && { opacity: 0 }, i <= actual && estilos.lineaHecha]} />
            <View style={[estilos.punto, i <= actual && estilos.puntoHecho, i === actual && estilos.puntoActual]}>
              <Text style={[estilos.puntoTexto, i <= actual && { color: '#fff' }]}>{i <= actual ? '✓' : i + 1}</Text>
            </View>
            <View style={[estilos.linea, i === p.pasos.length - 1 && { opacity: 0 }, i < actual && estilos.lineaHecha]} />
          </View>
          <Text style={[estilos.pasoTexto, i === actual && { color: colores.rosaOscuro, fontWeight: '800' }]}>{texto(paso)}</Text>
        </View>
      ))}
    </View>
  );
}

// Página del mapa (Leaflet dentro de un WebView). La app le pasa el destino y la ubicación del repartidor con
// window.mover(...); el mapa se encuadra solo la primera vez para que la clienta pueda moverlo después.
const HTML_MAPA = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css">
<style>html,body,#m{height:100%;margin:0}.pin{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:18px;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)}.casa{background:#AD5577}.rep{background:#1E7A46}</style>
</head><body><div id="m"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>
<script>
var mapa=L.map('m',{zoomControl:true}).setView([-12.0464,-77.0428],12);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(mapa);
function icono(c,t){return L.divIcon({className:'',html:'<div class="pin '+c+'">'+t+'</div>',iconSize:[34,34],iconAnchor:[17,34]});}
var casa=null,rep=null,encuadrado=false;
window.mover=function(d){
  if(d.destino){if(!casa)casa=L.marker([d.destino.lat,d.destino.lng],{icon:icono('casa','🏠')}).addTo(mapa);}
  if(d.ubicacion){var p=[d.ubicacion.lat,d.ubicacion.lng];if(!rep)rep=L.marker(p,{icon:icono('rep','🛵')}).addTo(mapa);else rep.setLatLng(p);}
  if(!encuadrado){var pts=[];if(casa)pts.push(casa.getLatLng());if(rep)pts.push(rep.getLatLng());
    if(pts.length===2){mapa.fitBounds(L.latLngBounds(pts),{padding:[40,40]});encuadrado=true;}
    else if(pts.length===1){mapa.setView(pts[0],15);if(rep)encuadrado=true;}}
};
window.ReactNativeWebView.postMessage('listo');
</script></body></html>`;

// Mapa en vivo de un pedido "En camino": se suscribe por WebSocket (con el token de la app) y, por si el socket
// se corta, vuelve a pedir el seguimiento cada 20 s
function MapaPedido({ pedido }) {
  const web = useRef(null);
  const listo = useRef(false);
  const ultimo = useRef(null);
  const [seg, setSeg] = useState(null);
  const [token, setToken] = useState(null);
  const [, setTic] = useState(0);

  const enviar = useCallback((d) => {
    ultimo.current = { ...(ultimo.current || {}), ...d };
    if (listo.current && web.current) web.current.injectJavaScript(`window.mover(${JSON.stringify(ultimo.current)});true;`);
  }, []);

  useEffect(() => {
    let vivo = true;
    const aplicar = (s) => {
      if (!vivo || !s || s.error) return;
      setSeg(prev => ({ ...(prev || {}), ...s }));
      enviar({ destino: s.destino, ubicacion: s.ubicacion });
    };
    let socket = null;
    leerToken().then((t) => {
      if (!vivo) return;
      setToken(t);
      socket = io(API_URL + '/delivery', { transports: ['websocket'], auth: { token: t } });
      socket.on('connect', () => socket.emit('seguir', { venta_id: pedido.id }));
      socket.on('seguimiento', (s) => { if (s && s.id === pedido.id) aplicar(s); });
      socket.on('ubicacion', (u) => {
        if (!u || u.venta_id !== pedido.id) return;
        aplicar({ ubicacion: { lat: u.lat, lng: u.lng, en: u.en } });
      });
    });
    miCuenta.seguimiento(pedido.id).then(aplicar).catch(() => {});
    const respaldo = setInterval(() => miCuenta.seguimiento(pedido.id).then(aplicar).catch(() => {}), 20000);
    const reloj = setInterval(() => setTic(n => n + 1), 30000); // "hace X min" avanza solo
    return () => { vivo = false; clearInterval(respaldo); clearInterval(reloj); if (socket) socket.disconnect(); };
  }, [pedido.id, enviar]);

  const r = seg && seg.repartidor;
  return (
    <View style={{ marginTop: 12 }}>
      <View style={estilos.rep}>
        {r && r.tiene_foto && token
          ? <Image style={estilos.repFoto} source={{ uri: `${API_URL}/api/publico/mi-cuenta/repartidor/${r.id}/foto?v=${r.foto_version || 0}`, headers: { Authorization: `Bearer ${token}` } }} />
          : <View style={[estilos.repFoto, estilos.repSinFoto]}><Text style={{ fontSize: 22 }}>{r ? '🛵' : '🚚'}</Text></View>}
        <View style={{ flex: 1 }}>
          {r ? (
            <Text style={estilos.texto}><Text style={{ fontWeight: '800' }}>{r.nombre}</Text> te lo lleva · {r.vehiculo}{r.placa ? ' ' + r.placa : ''}</Text>
          ) : <Text style={estilos.texto}><Text style={{ fontWeight: '800' }}>{pedido.repartidor || 'Otra persona'}</Text> te lo lleva</Text>}
          <Text style={estilos.gris}>
            {r ? (seg.ubicacion ? textoVivo(seg.ubicacion.en) : 'Esperando su ubicación…') : seg ? 'No tenemos su ubicación en vivo: en el mapa ves tu punto de entrega.' : 'Cargando…'}
          </Text>
        </View>
      </View>
      <View style={estilos.mapa}>
        <WebView
          ref={web}
          originWhitelist={['*']}
          source={{ html: HTML_MAPA }}
          onMessage={(e) => { if (e.nativeEvent.data === 'listo') { listo.current = true; if (ultimo.current) enviar({}); } }}
          javaScriptEnabled
          nestedScrollEnabled
          setSupportMultipleWindows={false}
        />
      </View>
    </View>
  );
}

// Foto que tomó el repartidor al entregar: se abre al tocar (así no se descarga si no la quiere ver)
function FotoEntrega({ pedido }) {
  const [abierta, setAbierta] = useState(false);
  const [token, setToken] = useState(null);
  useEffect(() => { if (abierta && !token) leerToken().then(setToken); }, [abierta, token]);
  return (
    <View style={{ marginTop: 8 }}>
      <Pressable onPress={() => setAbierta(a => !a)} hitSlop={6}>
        <Text style={estilos.enlace}>📷 {abierta ? 'Ocultar la foto de la entrega' : 'Ver la foto de la entrega'}</Text>
      </Pressable>
      {abierta && token ? (
        <Image style={estilos.fotoEntrega} resizeMode="cover"
          source={{ uri: `${API_URL}/api/publico/mi-cuenta/pedidos/${pedido.id}/foto-entrega`, headers: { Authorization: `Bearer ${token}` } }} />
      ) : null}
    </View>
  );
}

export default function Pedidos({ clienteId, recargarAviso }) {
  const [pedidos, setPedidos] = useState(null);
  const [contacto, setContacto] = useState(null);
  const [error, setError] = useState('');
  const [cancelando, setCancelando] = useState(null);

  const cargar = useCallback(async () => {
    try {
      setPedidos(await miCuenta.pedidos(clienteId));
      setError('');
    } catch (e) { setError(e.message); }
  }, [clienteId]);
  useEffect(() => { cargar(); }, [cargar, recargarAviso]);

  // WhatsApp o teléfono del gimnasio (Gestión de Tienda) para dudas de un pedido que todavía no llega
  useEffect(() => {
    miCuenta.contactoGimnasio().then((c) => {
      const tel = String(c.telefono || '').replace(/[^\d+ ]/g, '').trim();
      if (/^https:\/\/(wa\.me|api\.whatsapp\.com|whatsapp\.com)\//.test(c.whatsapp || '')) setContacto({ url: c.whatsapp, texto: 'Escríbenos por WhatsApp' });
      else if (tel.replace(/\D/g, '').length >= 6) setContacto({ url: 'tel:' + tel.replace(/[^\d+]/g, ''), texto: `Llámanos al ${tel}` });
    }).catch(() => {});
  }, []);

  function cancelar(p) {
    Alert.alert('¿Cancelar este pedido?', `${p.comprobante || 'Pedido'} · ${soles(p.total)}`, [
      { text: 'No', style: 'cancel' },
      {
        text: 'Sí, cancelar', style: 'destructive', onPress: async () => {
          setCancelando(p.id);
          try { await miCuenta.cancelarPedido(p.id); await cargar(); } catch (e) { Alert.alert('No se pudo cancelar', e.message); }
          setCancelando(null);
        }
      }
    ]);
  }

  if (!pedidos && !error) return <ActivityIndicator color={colores.rosa} style={{ marginTop: 40 }} />;
  return (
    <View>
      <MensajeError texto={error} />
      {pedidos && !pedidos.length ? (
        <Tarjeta titulo="Mis pedidos"><Text style={estilos.gris}>Todavía no tienes pedidos. Cuando compres en Productos, aquí verás cómo va tu pedido.</Text></Tarjeta>
      ) : null}
      {(pedidos || []).map((p) => (
        <Tarjeta key={p.id}>
          <View style={estilos.cabecera}>
            <Text style={estilos.nombre}>{p.comprobante || 'Pedido'} · {fecha(p.fecha)}</Text>
            <Text style={estilos.total}>{soles(p.total)}</Text>
          </View>
          {p.costo_envio > 0 ? <Text style={estilos.gris}>Incluye envío de {soles(p.costo_envio)}</Text> : null}
          <Text style={[estilos.gris, { marginTop: 4 }]}>{p.productos}</Text>
          <Pasos p={p} />
          <Text style={estilos.texto}>
            {p.tipo_entrega === 'Delivery' ? `📍 ${p.direccion_envio || ''}${p.distrito_envio ? ', ' + p.distrito_envio : ''}` : '🏪 Recógelo en recepción con tu DNI'}
          </Text>
          {p.contraentrega && p.estado_pago === 'Pendiente' ? <View style={{ marginTop: 6 }}><Etiqueta texto={`Pagas ${soles(p.total)} al recibir${p.vuelto > 0 ? ` · con ${soles(p.paga_con)} (vuelto ${soles(p.vuelto)})` : ''}`} tipo="aviso" /></View> : null}
          {p.con_foto && p.entrega === 'Entregado' ? <FotoEntrega pedido={p} /> : null}
          {contacto && p.entrega !== 'Entregado' ? (
            <Pressable onPress={() => Linking.openURL(contacto.url).catch(() => {})} hitSlop={6}>
              <Text style={estilos.enlace}>¿Dudas con tu pedido? {contacto.texto}</Text>
            </Pressable>
          ) : null}
          {p.cancelable ? <Boton texto="Cancelar pedido" secundario cargando={cancelando === p.id} onPress={() => cancelar(p)} /> : null}
          {enCamino(p) ? <MapaPedido pedido={p} /> : null}
        </Tarjeta>
      ))}
    </View>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  cabecera: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  nombre: { fontSize: 16, fontWeight: '800', color: colores.texto, flex: 1 },
  total: { fontSize: 16, fontWeight: '800', color: colores.rosaOscuro },
  texto: { fontSize: 14, color: colores.texto },
  gris: { color: colores.gris, fontSize: 14 },
  enlace: { color: colores.rosa, fontWeight: '700', fontSize: 14, marginTop: 8 },
  pasos: { flexDirection: 'row', marginVertical: 14 },
  paso: { flex: 1, alignItems: 'center' },
  pasoFila: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  linea: { flex: 1, height: 3, backgroundColor: colores.borde },
  lineaHecha: { backgroundColor: colores.rosa },
  punto: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#fff', borderWidth: 2, borderColor: colores.borde, alignItems: 'center', justifyContent: 'center' },
  puntoHecho: { backgroundColor: colores.rosa, borderColor: colores.rosa },
  puntoActual: { backgroundColor: colores.rosaOscuro, borderColor: colores.rosaOscuro },
  puntoTexto: { fontSize: 13, fontWeight: '800', color: colores.gris },
  pasoTexto: { fontSize: 12, color: colores.gris, marginTop: 6, textAlign: 'center' },
  rep: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  repFoto: { width: 46, height: 46, borderRadius: 23 },
  fotoEntrega: { width: '100%', height: 220, borderRadius: 12, marginTop: 8, backgroundColor: '#eee' },
  repSinFoto: { backgroundColor: colores.rosaSuave, alignItems: 'center', justifyContent: 'center' },
  mapa: { height: 260, borderRadius: 14, overflow: 'hidden', marginTop: 10, borderWidth: 1, borderColor: colores.borde }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
