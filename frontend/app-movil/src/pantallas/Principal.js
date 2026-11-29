// Pantalla principal después de ingresar: cabecera que cambia según la pestaña (con la inicial para salir y, en
// Tienda, la bolsa), selector de cuenta (apoderados con varios hijos), aviso si no hay internet, el contenido de la
// pestaña elegida y la barra de pestañas flotante abajo (una "píldora" separada del borde).
// Deslizar hacia abajo vuelve a pedir los datos al servidor.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AvisoSinConexion, Text } from '../componentes';
import { segundosRestantes, useSubidas } from '../subidas';
import Inicio from './Inicio';
import Rutina from './Rutina';
import Clases from './Clases';
import Progreso from './Progreso';
import Tienda from './Tienda';
import MiPerfil, { Avatar } from './MiPerfil';
import { leerToken } from '../api';
import { alTocarAviso } from '../notificaciones';
import { colores, alCambiarPaleta } from '../tema';
import { API_URL, VERSION } from '../config';
import { io } from 'socket.io-client';

// Íconos de Ionicons (vienen con Expo): el relleno para la pestaña elegida y el de línea para las demás
const PESTANAS = [
  { id: 'inicio', texto: 'Inicio', icono: 'home' },
  { id: 'rutina', texto: 'Rutina', icono: 'barbell' },
  { id: 'clases', texto: 'Clases', icono: 'calendar' },
  { id: 'progreso', texto: 'Progreso', icono: 'trending-up' },
  { id: 'tienda', texto: 'Tienda', icono: 'bag-handle' }
];
const ALTO_BARRA = 66; // alto de la píldora: el contenido deja ese espacio al final para que no quede tapado

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const hoyTexto = () => { const d = new Date(); return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; };

// Pestaña elegida y si Mi perfil estaba abierto: sobreviven cuando la app se vuelve a dibujar al cambiar la paleta
const recordado = { pestana: 'inicio', perfil: false };

export default function Principal({ datos, cambiando, actualizar, cambiarCuenta, salir, cambiarPaleta, alEliminar }) {
  const [pestana, setPestana] = useState(recordado.pestana);
  const [perfilAbierto, setPerfilAbierto] = useState(recordado.perfil);
  useEffect(() => { recordado.pestana = pestana; recordado.perfil = perfilAbierto; }, [pestana, perfilAbierto]);
  // Tocar un aviso del gimnasio abre su pestaña (clase nueva -> Clases, rutina nueva -> Rutina, pedido -> Tienda)
  // y el de vencimiento abre además Renovar dentro del Inicio
  useEffect(() => alTocarAviso((p, abrir) => {
    if (!PESTANAS.some(x => x.id === p)) return;
    setPerfilAbierto(false); setPestana(p);
    if (p === 'inicio' && abrir === 'renovar') setAbrirRenovar(n => n + 1);
  }), []);
  const [token, setToken] = useState(null); // para pedir la foto de perfil al servidor
  useEffect(() => { leerToken().then(setToken).catch(() => {}); }, []);
  const [refrescando, setRefrescando] = useState(false);
  const [aviso, setAviso] = useState(0); // al cambiar, las pestañas vuelven a cargar sus datos
  const [sinRed, setSinRed] = useState(false);
  const [bolsa, setBolsa] = useState(0);          // productos en el carrito de la Tienda (contador de la cabecera)
  const [abrirBolsa, setAbrirBolsa] = useState(0); // al cambiar, la Tienda abre el carrito
  const [abrirRenovar, setAbrirRenovar] = useState(0); // al cambiar, el Inicio abre Renovar
  const bordes = useSafeAreaInsets();             // espacio de la barra de estado y de los botones del celular
  const subidas = useSubidas();

  // Tiempo real, igual que la web: el servidor avisa por el canal "/web" qué áreas cambiaron (solo nombres,
  // nunca datos) y la app vuelve a pedir lo suyo con su token. "cuentas" = membresía, rutina, pagos, asistencias;
  // "clases" = clases nuevas o cupos que cambiaron; "pedidos" = un pedido de la tienda cambió de paso; "productos" =
  // precios, ofertas o stock. Al volver a la app desde segundo plano o al volver el internet también se actualiza.
  const actualizarRef = useRef(actualizar);
  actualizarRef.current = actualizar;
  useEffect(() => {
    const socket = io(API_URL + '/web', { transports: ['websocket'] });
    socket.on('actualizado', (d) => {
      const areas = (d && d.areas) || [];
      if (areas.includes('cuentas')) actualizarRef.current();
      if (['cuentas', 'clases', 'pedidos', 'productos', 'ciclo'].some(a => areas.includes(a))) setAviso(n => n + 1);
    });
    const alVolver = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') { actualizarRef.current(); setAviso(n => n + 1); }
    });
    // Sin internet: aviso arriba y se sigue mostrando lo último guardado; al volver, se actualiza solo
    let antes = false;
    const quitarRed = NetInfo.addEventListener((e) => {
      const sin = e.isConnected === false || e.isInternetReachable === false;
      setSinRed(sin);
      if (antes && !sin) { actualizarRef.current(); setAviso(n => n + 1); }
      antes = sin;
    });
    return () => { socket.disconnect(); alVolver.remove(); quitarRed(); };
  }, []);

  async function refrescar() {
    setRefrescando(true);
    await actualizar();
    setAviso(n => n + 1);
    setRefrescando(false);
  }

  function confirmarSalida() {
    Alert.alert(datos.nombre || 'Mi cuenta', `GIRL FIT · versión ${VERSION}\n\n¿Quieres salir de tu cuenta? Tendrás que volver a ingresar con tu DNI y tu contraseña.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: () => { recordado.pestana = 'inicio'; recordado.perfil = false; salir(); } }
    ]);
  }

  const separacion = Math.max(bordes.bottom, 18); // la píldora flota sobre los botones del celular
  const nombre = String(datos.nombre || '').split(' ')[0];
  const primerNombre = nombre.charAt(0).toUpperCase() + nombre.slice(1).toLowerCase();
  const cabecera = {
    inicio: [hoyTexto(), `¡Hola, ${primerNombre}!`],
    rutina: ['Rutina', 'Tu rutina'],
    clases: ['Próximos 30 días', 'Clases'],
    progreso: ['Progreso', 'Tu progreso'],
    tienda: ['GIRL FIT', 'Tienda']
  }[pestana];

  return (
    <View style={[estilos.pantalla, { paddingTop: bordes.top }]}>
      <View style={estilos.cabecera}>
        <View style={{ flex: 1 }}>
          <Text style={estilos.subtitulo}>{cabecera[0]}</Text>
          <Text style={estilos.titulo} numberOfLines={1}>{cabecera[1]}</Text>
        </View>
        {pestana === 'tienda' ? (
          <Pressable onPress={() => setAbrirBolsa(n => n + 1)} hitSlop={8} style={estilos.bolsa} accessibilityLabel={`Ver carrito, ${bolsa} productos`}>
            <Ionicons name="bag-handle-outline" size={24} color={colores.rosaOscuro} />
            {bolsa ? <Text style={estilos.contador}>{bolsa}</Text> : null}
          </Pressable>
        ) : null}
        <Pressable onPress={() => setPerfilAbierto(true)} style={({ pressed }) => [pressed && { opacity: 0.7 }]} accessibilityLabel="Mi perfil">
          <Avatar datos={datos} token={token} tamano={42} />
        </Pressable>
      </View>

      {datos.cuentas && datos.cuentas.length > 1 ? (
        <View style={estilos.cuentas}>
          {datos.cuentas.map(c => {
            const activa = c.id === (cambiando || datos.id); // se marca al instante, sin esperar al servidor
            return (
              <Pressable key={c.id} onPress={() => { if (c.id !== datos.id || cambiando) cambiarCuenta(c.id); }}
                style={({ pressed }) => [estilos.cuenta, activa && estilos.cuentaActiva, pressed && { opacity: 0.6 }]}>
                <Text style={[estilos.textoCuenta, activa && { color: '#fff' }]}>{c.nombre.split(' ')[0]}{c.menor ? ' (menor)' : ''}</Text>
                {cambiando === c.id ? <ActivityIndicator size="small" color="#fff" /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {sinRed ? <AvisoSinConexion /> : null}

      {/* Las cinco pestañas quedan cargadas y solo se muestra la elegida: cambiar de pestaña es inmediato
          y no vuelve a pedir los datos al servidor (para eso está deslizar hacia abajo). Van apiladas una sobre
          otra (la elegida encima): esconderlas con display "none" hacía que Android no volviera a medir su alto
          y la pestaña quedaba cortada. */}
      <View style={estilos.pestanas}>
        {PESTANAS.map(p => {
          const activa = pestana === p.id;
          return (
            <View key={p.id} style={[estilos.capa, activa ? estilos.capaVisible : estilos.capaOculta]}
              pointerEvents={activa ? 'auto' : 'none'} importantForAccessibility={activa ? 'auto' : 'no-hide-descendants'}>
              <ScrollView
                style={estilos.lista}
                contentContainerStyle={[estilos.contenido, { paddingBottom: ALTO_BARRA + separacion + 24 }]}
                refreshControl={<RefreshControl refreshing={activa && refrescando} onRefresh={refrescar} colors={[colores.rosa]} tintColor={colores.rosa} />}
              >
                {p.id === 'inicio' ? <Inicio datos={datos} recargarAviso={aviso} irA={setPestana} abrirRenovar={abrirRenovar} /> : null}
                {p.id === 'rutina' ? <Rutina datos={datos} recargarAviso={aviso} /> : null}
                {p.id === 'clases' ? <Clases clienteId={datos.id} datos={datos} recargarAviso={aviso} /> : null}
                {p.id === 'progreso' ? <Progreso clienteId={datos.id} recargarAviso={aviso} /> : null}
                {p.id === 'tienda' ? <Tienda clienteId={datos.id} datos={datos} recargarAviso={aviso} alCambiarBolsa={setBolsa} abrirBolsa={abrirBolsa} /> : null}
              </ScrollView>
            </View>
          );
        })}
      </View>

      {/* Fotos subiéndose: píldora sobre la barra mientras está en otra pestaña; al tocarla vuelve a Progreso */}
      {subidas.estado !== 'nada' && pestana !== 'progreso' ? (
        <Pressable onPress={() => setPestana('progreso')} style={[estilos.pildora, { bottom: separacion + ALTO_BARRA + 12 }]} accessibilityRole="button">
          <Ionicons name={subidas.estado === 'pausa' ? 'cloud-offline-outline' : 'cloud-upload-outline'} size={20} color={colores.amarillo} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={estilos.textoPildora}>{subidas.estado === 'pausa' ? 'En pausa' : 'Subiendo'} {Math.min(subidas.total, (subidas.terminadas || 0) + 1)} de {subidas.total}</Text>
              {subidas.estado === 'subiendo' && segundosRestantes(subidas.faltanBytes, subidas.bytesPorSeg) ? <Text style={estilos.segPildora}>~{segundosRestantes(subidas.faltanBytes, subidas.bytesPorSeg)} s</Text> : null}
            </View>
            <View style={estilos.barraPildora}><View style={[estilos.barraPildoraLlena, { width: `${Math.round((((subidas.terminadas || 0) + subidas.progresoArchivo) / Math.max(1, subidas.total)) * 100)}%` }]} /></View>
          </View>
        </Pressable>
      ) : null}

      <View style={[estilos.barra, { bottom: separacion }]} accessibilityRole="tablist">
        {PESTANAS.map(p => {
          const activa = pestana === p.id;
          return (
            <Pressable key={p.id} onPress={() => setPestana(p.id)} style={estilos.boton}
              android_ripple={{ color: colores.rosaSuave, borderless: true, radius: 30 }}
              accessibilityRole="tab" accessibilityLabel={p.texto} accessibilityState={{ selected: activa }}>
              {/* Al presionar: onda redonda (Android) y el ícono se achica un poco. Antes bajaba la opacidad y en Android
                  el fondo redondeado se veía cuadrado mientras se presionaba */}
              {({ pressed }) => (<>
              <View style={[estilos.fondoIcono, activa && estilos.fondoActivo, pressed && { transform: [{ scale: 0.9 }] }]}>
                <Ionicons name={activa ? p.icono : p.icono + '-outline'} size={21} color={activa ? colores.rosa : colores.gris} />
              </View>
              <Text style={[estilos.textoPestana, activa && estilos.activo]}>{p.texto}</Text>
              </>)}
            </Pressable>
          );
        })}
      </View>
      <MiPerfil visible={perfilAbierto} datos={datos} token={token} alCerrar={() => setPerfilAbierto(false)} actualizar={actualizar}
        cambiarPaleta={cambiarPaleta} salir={confirmarSalida} alEliminar={() => { recordado.perfil = false; setPerfilAbierto(false); alEliminar(); }} />
    </View>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  subtitulo: { fontSize: 13, color: colores.rosa, fontWeight: '700' },
  titulo: { fontSize: 24, fontWeight: '900', color: colores.texto, letterSpacing: -0.3 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colores.rosaLogo, alignItems: 'center', justifyContent: 'center' },
  inicial: { color: colores.rosaProfundo, fontWeight: '900', fontSize: 18 },
  bolsa: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  contador: { position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colores.amarillo, color: colores.rosaProfundo, fontSize: 11, fontWeight: '900', textAlign: 'center', lineHeight: 18, overflow: 'hidden' },
  cuentas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, marginBottom: 8 },
  cuenta: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: '#fff' },
  cuentaActiva: { backgroundColor: colores.rosa },
  textoCuenta: { color: colores.rosaOscuro, fontWeight: '700' },
  contenido: { paddingHorizontal: 16, paddingTop: 4 },
  pestanas: { flex: 1 },
  capa: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  capaVisible: { opacity: 1, zIndex: 1 },
  capaOculta: { opacity: 0, zIndex: 0 },
  lista: { flex: 1 },
  // Píldora flotante: separada de los bordes, esquinas redondas y sombra suave (elevation en Android, shadow en iOS)
  barra: {
    position: 'absolute', left: 14, right: 14, height: ALTO_BARRA, zIndex: 5,
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: ALTO_BARRA / 2, paddingHorizontal: 6,
    elevation: 10, shadowColor: colores.rosaOscuro, shadowOpacity: 0.28, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }
  },
  boton: { flex: 1, alignItems: 'center', justifyContent: 'center', height: '100%' },
  fondoIcono: { paddingHorizontal: 16, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' }, // píldora
  fondoActivo: { backgroundColor: colores.fondo },
  textoPestana: { fontSize: 11, color: colores.gris, marginTop: 2, fontWeight: '600' },
  activo: { color: colores.rosa, fontWeight: '800' },
  pildora: { position: 'absolute', left: 30, right: 30, zIndex: 6, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colores.texto, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, elevation: 12 },
  textoPildora: { color: '#fff', fontWeight: '800', fontSize: 13.5 },
  segPildora: { color: colores.crema, fontWeight: '700', fontSize: 12.5 },
  barraPildora: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,.2)', overflow: 'hidden', marginTop: 6 },
  barraPildoraLlena: { height: 4, borderRadius: 2, backgroundColor: colores.rosaLogo }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
