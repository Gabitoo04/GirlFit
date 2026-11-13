// Pantalla principal después de ingresar: saludo, selector de cuenta (para apoderados con varios hijos),
// contenido de la pestaña elegida y la barra de pestañas abajo, como en las apps de siempre.
// Deslizar hacia abajo vuelve a pedir los datos al servidor.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Inicio from './Inicio';
import Rutina from './Rutina';
import Clases from './Clases';
import Progreso from './Progreso';
import Pedidos from './Pedidos';
import { colores } from '../tema';
import { API_URL, VERSION } from '../config';
import { io } from 'socket.io-client';

const PESTANAS = [
  { id: 'inicio', texto: 'Inicio', icono: '⌂' },
  { id: 'rutina', texto: 'Rutina', icono: '☰' },
  { id: 'clases', texto: 'Clases', icono: '◷' },
  { id: 'progreso', texto: 'Progreso', icono: '▲' },
  { id: 'pedidos', texto: 'Pedidos', icono: '▤' }
];

export default function Principal({ datos, cambiando, actualizar, cambiarCuenta, salir }) {
  const [pestana, setPestana] = useState('inicio');
  const [refrescando, setRefrescando] = useState(false);
  const [aviso, setAviso] = useState(0); // al cambiar, Clases y Progreso vuelven a cargar sus datos
  const bordes = useSafeAreaInsets();      // espacio de la barra de estado y de los botones del celular

  // Tiempo real, igual que la web: el servidor avisa por el canal "/web" qué áreas cambiaron (solo nombres,
  // nunca datos) y la app vuelve a pedir lo suyo con su token. "cuentas" = membresía, rutina, pagos, asistencias;
  // "clases" = clases nuevas o cupos que cambiaron; "pedidos" = un pedido de la tienda cambió de paso. Al volver a la app desde segundo plano también se actualiza.
  const actualizarRef = useRef(actualizar);
  actualizarRef.current = actualizar;
  useEffect(() => {
    const socket = io(API_URL + '/web', { transports: ['websocket'] });
    socket.on('actualizado', (d) => {
      const areas = (d && d.areas) || [];
      if (areas.includes('cuentas')) actualizarRef.current();
      if (areas.includes('cuentas') || areas.includes('clases') || areas.includes('pedidos')) setAviso(n => n + 1);
    });
    const alVolver = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') { actualizarRef.current(); setAviso(n => n + 1); }
    });
    return () => { socket.disconnect(); alVolver.remove(); };
  }, []);

  async function refrescar() {
    setRefrescando(true);
    await actualizar();
    setAviso(n => n + 1);
    setRefrescando(false);
  }

  function confirmarSalida() {
    Alert.alert('¿Salir de tu cuenta?', 'Tendrás que volver a ingresar con tu DNI y un código.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: salir }
    ]);
  }

  const nombre = String(datos.nombre || '').split(' ')[0];
  const primerNombre = nombre.charAt(0).toUpperCase() + nombre.slice(1).toLowerCase();

  return (
    <View style={[estilos.pantalla, { paddingTop: bordes.top }]}>
      <View style={estilos.cabecera}>
        <View style={{ flex: 1 }}>
          <Text style={estilos.saludo}>¡Hola, {primerNombre}!</Text>
          <Text style={estilos.subtitulo}>GIRL FIT · Mi cuenta · v{VERSION}</Text>
        </View>
        <Pressable onPress={confirmarSalida} style={estilos.salir}><Text style={estilos.textoSalir}>Salir</Text></Pressable>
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
                contentContainerStyle={estilos.contenido}
                refreshControl={<RefreshControl refreshing={activa && refrescando} onRefresh={refrescar} colors={[colores.rosa]} tintColor={colores.rosa} />}
              >
                {p.id === 'inicio' ? <Inicio datos={datos} /> : null}
                {p.id === 'rutina' ? <Rutina datos={datos} /> : null}
                {p.id === 'clases' ? <Clases clienteId={datos.id} datos={datos} recargarAviso={aviso} /> : null}
                {p.id === 'progreso' ? <Progreso clienteId={datos.id} recargarAviso={aviso} /> : null}
                {p.id === 'pedidos' ? <Pedidos clienteId={datos.id} recargarAviso={aviso} /> : null}
              </ScrollView>
            </View>
          );
        })}
      </View>

      <View style={[estilos.barra, { paddingBottom: Math.max(bordes.bottom, 8) }]}>
        {PESTANAS.map(p => (
          <Pressable key={p.id} onPress={() => setPestana(p.id)} style={({ pressed }) => [estilos.boton, pressed && { opacity: 0.5 }]} accessibilityRole="tab" accessibilityState={{ selected: pestana === p.id }}>
            <Text style={[estilos.icono, pestana === p.id && estilos.activo]}>{p.icono}</Text>
            <Text style={[estilos.textoPestana, pestana === p.id && estilos.activo]}>{p.texto}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  cabecera: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 12 },
  saludo: { fontSize: 24, fontWeight: '900', color: colores.texto },
  subtitulo: { fontSize: 13, color: colores.rosa, fontWeight: '700' },
  salir: { borderWidth: 1.5, borderColor: colores.rosa, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6 },
  textoSalir: { color: colores.rosa, fontWeight: '700' },
  cuentas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, marginBottom: 8 },
  cuenta: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: colores.borde },
  cuentaActiva: { backgroundColor: colores.rosa, borderColor: colores.rosa },
  textoCuenta: { color: colores.rosaOscuro, fontWeight: '700' },
  contenido: { padding: 16, paddingBottom: 30 },
  pestanas: { flex: 1 },
  capa: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  capaVisible: { opacity: 1, zIndex: 1 },
  capaOculta: { opacity: 0, zIndex: 0 },
  lista: { flex: 1 },
  barra: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colores.borde, paddingTop: 8 },
  boton: { flex: 1, alignItems: 'center' },
  icono: { fontSize: 20, color: colores.gris },
  textoPestana: { fontSize: 12, color: colores.gris, marginTop: 2, fontWeight: '600' },
  activo: { color: colores.rosa }
});
