// =============================================
// GIRL FIT - App de las clientas (React Native + Expo)
// =============================================
// Punto de entrada. Al abrir la app:
//   - si el celular tiene un token guardado, pide la cuenta al servidor y muestra la pantalla Principal;
//   - si no hay token (o el servidor dice que ya no vale), muestra la pantalla de Ingreso.
// Usa la misma API que "Mi cuenta" de la página web (backend/src/routes/publicoRoutes.js).
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { miCuenta, leerToken, borrarToken } from './src/api';
import Ingreso from './src/pantallas/Ingreso';
import Principal from './src/pantallas/Principal';
import { Boton } from './src/componentes';
import { colores } from './src/tema';

export default function App() {
  // estado: 'cargando' | 'ingreso' | 'cuenta' | 'sin-conexion'
  const [estado, setEstado] = useState('cargando');
  const [datos, setDatos] = useState(null);
  const [mensaje, setMensaje] = useState('');

  // Pide al servidor el resumen de una cuenta (la primera si no se indica)
  const cargarCuenta = useCallback(async (clienteId) => {
    try {
      const d = await miCuenta.resumen(clienteId);
      setDatos(d);
      setEstado('cuenta');
    } catch (e) {
      if (e.estado === 401 || e.estado === 403) { // el token venció o lo anularon: volver a ingresar
        await borrarToken();
        setEstado('ingreso');
      } else {
        setMensaje(e.message);
        setEstado('sin-conexion');
      }
    }
  }, []);

  // Al abrir la app: ¿hay token guardado?
  useEffect(() => {
    (async () => {
      const token = await leerToken();
      if (token) await cargarCuenta();
      else setEstado('ingreso');
    })();
  }, [cargarCuenta]);

  async function salir() {
    await miCuenta.salir().catch(() => {}); // el servidor anula el token
    await borrarToken();
    setDatos(null);
    setEstado('ingreso');
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View style={estilos.app}>
        {estado === 'cargando' ? (
          <View style={estilos.centro}>
            <Image source={require('./assets/icon.png')} style={estilos.logo} />
            <ActivityIndicator color={colores.rosa} size="large" />
          </View>
        ) : null}

        {estado === 'ingreso' ? (
          <Ingreso alIngresar={(d) => { setDatos(d); setEstado('cuenta'); }} />
        ) : null}

        {estado === 'cuenta' && datos ? (
          <Principal datos={datos} actualizar={() => cargarCuenta(datos.id)} cambiarCuenta={cargarCuenta} salir={salir} />
        ) : null}

        {estado === 'sin-conexion' ? (
          <View style={[estilos.centro, { padding: 30 }]}>
            <Text style={estilos.titulo}>Sin conexión</Text>
            <Text style={estilos.texto}>{mensaje}</Text>
            <Boton texto="Reintentar" onPress={() => { setEstado('cargando'); cargarCuenta(); }} />
          </View>
        ) : null}
      </View>
    </SafeAreaProvider>
  );
}

const estilos = StyleSheet.create({
  app: { flex: 1, backgroundColor: colores.fondo },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 140, height: 140, borderRadius: 32, marginBottom: 24 },
  titulo: { fontSize: 24, fontWeight: '900', color: colores.rosaOscuro, marginBottom: 8 },
  texto: { fontSize: 15, color: colores.gris, textAlign: 'center' }
});
