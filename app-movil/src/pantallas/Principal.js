// Pantalla principal después de ingresar: saludo, selector de cuenta (para apoderados con varios hijos),
// contenido de la pestaña elegida y la barra de pestañas abajo, como en las apps de siempre.
// Deslizar hacia abajo vuelve a pedir los datos al servidor.
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Inicio from './Inicio';
import Rutina from './Rutina';
import Clases from './Clases';
import Progreso from './Progreso';
import { colores } from '../tema';

const PESTANAS = [
  { id: 'inicio', texto: 'Inicio', icono: '⌂' },
  { id: 'rutina', texto: 'Rutina', icono: '☰' },
  { id: 'clases', texto: 'Clases', icono: '◷' },
  { id: 'progreso', texto: 'Progreso', icono: '▲' }
];

export default function Principal({ datos, actualizar, cambiarCuenta, salir }) {
  const [pestana, setPestana] = useState('inicio');
  const [refrescando, setRefrescando] = useState(false);
  const [aviso, setAviso] = useState(0); // al cambiar, Clases y Progreso vuelven a cargar sus datos
  const bordes = useSafeAreaInsets();      // espacio de la barra de estado y de los botones del celular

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
          <Text style={estilos.subtitulo}>GIRL FIT · Mi cuenta</Text>
        </View>
        <Pressable onPress={confirmarSalida} style={estilos.salir}><Text style={estilos.textoSalir}>Salir</Text></Pressable>
      </View>

      {datos.cuentas && datos.cuentas.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={estilos.cuentas} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
          {datos.cuentas.map(c => (
            <Pressable key={c.id} onPress={() => cambiarCuenta(c.id)} style={[estilos.cuenta, c.id === datos.id && estilos.cuentaActiva]}>
              <Text style={[estilos.textoCuenta, c.id === datos.id && { color: '#fff' }]}>{c.nombre.split(' ')[0]}{c.menor ? ' (menor)' : ''}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <ScrollView
        contentContainerStyle={estilos.contenido}
        refreshControl={<RefreshControl refreshing={refrescando} onRefresh={refrescar} colors={[colores.rosa]} tintColor={colores.rosa} />}
      >
        {pestana === 'inicio' ? <Inicio datos={datos} /> : null}
        {pestana === 'rutina' ? <Rutina datos={datos} /> : null}
        {pestana === 'clases' ? <Clases clienteId={datos.id} recargarAviso={aviso} /> : null}
        {pestana === 'progreso' ? <Progreso clienteId={datos.id} recargarAviso={aviso} /> : null}
      </ScrollView>

      <View style={[estilos.barra, { paddingBottom: Math.max(bordes.bottom, 8) }]}>
        {PESTANAS.map(p => (
          <Pressable key={p.id} onPress={() => setPestana(p.id)} style={estilos.boton} accessibilityRole="tab" accessibilityState={{ selected: pestana === p.id }}>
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
  cuentas: { flexGrow: 0, marginBottom: 8 },
  cuenta: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: colores.borde },
  cuentaActiva: { backgroundColor: colores.rosa, borderColor: colores.rosa },
  textoCuenta: { color: colores.rosaOscuro, fontWeight: '700' },
  contenido: { padding: 16, paddingBottom: 30 },
  barra: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colores.borde, paddingTop: 8 },
  boton: { flex: 1, alignItems: 'center' },
  icono: { fontSize: 20, color: colores.gris },
  textoPestana: { fontSize: 12, color: colores.gris, marginTop: 2, fontWeight: '600' },
  activo: { color: colores.rosa }
});
