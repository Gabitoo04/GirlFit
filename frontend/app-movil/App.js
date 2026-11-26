// =============================================
// GIRL FIT - App de las clientas (React Native + Expo)
// =============================================
// Punto de entrada. Al abrir la app:
//   - si el celular tiene un token guardado, pide la cuenta al servidor y muestra la pantalla Principal;
//   - si no hay token (o el servidor dice que ya no vale), muestra la pantalla de Ingreso.
// Usa la misma API que "Mi cuenta" de la página web (backend/src/routes/publicoRoutes.js).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts, Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black } from '@expo-google-fonts/nunito';
import { miCuenta, leerToken, borrarToken } from './src/api';
import Ingreso from './src/pantallas/Ingreso';
import Principal from './src/pantallas/Principal';
import { Esqueleto, EsqueletoPantalla, PantallaSinConexion, ProveedorAvisos, useEsqueleto } from './src/componentes';
import { programarMembresia, registrarPush, quitarPush } from './src/notificaciones';
import { useAvisoActualizacion } from './src/actualizacion';
import { ProveedorSubidas } from './src/subidas';
import { colores, alCambiarPaleta, aplicarPaleta, paletaElegida } from './src/tema';

// Paleta elegida en Mi perfil: se guarda también en el celular para aplicarla apenas abre la app
const CLAVE_PALETA = 'girlfit_paleta';

export default function App() {
  // estado: 'cargando' | 'ingreso' | 'cuenta' | 'sin-conexion'
  const [estado, setEstado] = useState('cargando');
  const [datos, setDatos] = useState(null);
  const [mensaje, setMensaje] = useState({ titulo: '', texto: '' });
  useAvisoActualizacion(); // "Hay una nueva versión" si la web ya ofrece un APK más nuevo

  // Cuentas ya abiertas (apoderados con varios hijos): cambiar entre ellas es inmediato y se actualiza por detrás
  const cache = useRef({});
  const ultimoPedido = useRef(0);
  const [cambiando, setCambiando] = useState(null); // id de la cuenta que se está abriendo por primera vez

  // Pide al servidor el resumen de una cuenta (la primera si no se indica)
  const cargarCuenta = useCallback(async (clienteId) => {
    const pedido = ++ultimoPedido.current;           // si tocan rápido, solo vale la respuesta del último toque
    if (clienteId && cache.current[clienteId]) { setDatos(cache.current[clienteId]); setCambiando(null); }
    else if (clienteId) setCambiando(clienteId);
    try {
      const d = await miCuenta.resumen(clienteId);
      cache.current[d.id] = d;
      programarMembresia(d); // avisos de vencimiento en el celular (src/notificaciones.js)
      if (pedido !== ultimoPedido.current) return;
      setDatos(d);
      setCambiando(null);
      setEstado('cuenta');
    } catch (e) {
      if (pedido !== ultimoPedido.current) return;
      setCambiando(null);
      if (e.estado === 401 || e.estado === 403) { // el token venció o lo anularon: volver a ingresar
        cache.current = {};
        await borrarToken();
        setEstado('ingreso');
      } else if (estadoRef.current !== 'cuenta') { // sin conexión al abrir; si ya estaba dentro, sigue con lo que tiene
        setMensaje({ titulo: e.titulo || 'Sin conexión', texto: e.message });
        setEstado('sin-conexion');
      }
    }
  }, []);
  const estadoRef = useRef(estado);
  estadoRef.current = estado;

  // Paleta de colores (Mi perfil): al cambiarla se rearman los estilos (tema.js) y se vuelve a dibujar todo
  const [versionPaleta, setVersionPaleta] = useState(0);
  const cambiarPaleta = useCallback((id) => {
    const antes = paletaElegida();
    if (aplicarPaleta(id) !== antes) setVersionPaleta(v => v + 1); // solo si de verdad cambió
    SecureStore.setItemAsync(CLAVE_PALETA, paletaElegida()).catch(() => {});
  }, []);
  // La de su cuenta manda (por si la eligió en otro celular)
  const paletaCuenta = datos && datos.perfil ? datos.perfil.paleta : null;
  useEffect(() => { if (paletaCuenta && paletaCuenta !== paletaElegida()) cambiarPaleta(paletaCuenta); }, [paletaCuenta, cambiarPaleta]);

  // Al abrir la app: ¿hay token guardado?
  useEffect(() => {
    (async () => {
      const guardada = await SecureStore.getItemAsync(CLAVE_PALETA).catch(() => null);
      if (guardada && guardada !== 'rosa') cambiarPaleta(guardada);
      const token = await leerToken();
      if (token) await cargarCuenta();
      else setEstado('ingreso');
    })();
  }, [cargarCuenta, cambiarPaleta]);

  // Avisos del gimnasio (push): al entrar a la cuenta se registra este celular en el servidor
  useEffect(() => { if (estado === 'cuenta') registrarPush(); }, [estado]);

  // Sin conexión: se reintenta sola cada 15 s (la clienta no tiene que hacer nada)
  useEffect(() => {
    if (estado !== 'sin-conexion') return undefined;
    const t = setInterval(() => cargarCuenta(), 15000);
    return () => clearInterval(t);
  }, [estado, cargarCuenta]);

  async function salir() {
    await quitarPush(); // este celular deja de recibir los avisos de esta cuenta
    await miCuenta.salir().catch(() => {}); // el servidor anula el token
    await volverAlIngreso();
  }
  // Después de salir o de eliminar la cuenta: sin token, con los colores de siempre
  async function volverAlIngreso() {
    await borrarToken();
    cache.current = {};
    setDatos(null);
    cambiarPaleta('rosa');
    setEstado('ingreso');
  }

  // Letra Nunito (pesos 400 a 900). Mientras se carga (un instante) la app espera con el fondo rosado.
  const [fuentesListas, errorFuentes] = useFonts({ Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black });
  const [reintentando, setReintentando] = useState(false);
  async function reintentar() { setReintentando(true); await cargarCuenta(); setReintentando(false); }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <ProveedorAvisos>
        <ProveedorSubidas>
        <View style={estilos.app} key={`paleta-${versionPaleta}`}>
          {!fuentesListas && !errorFuentes ? null : (
            <>
              {estado === 'cargando' ? <CargaInicial /> : null}

              {estado === 'ingreso' ? (
                <Ingreso alIngresar={(d) => {
                  cache.current[d.id] = d; programarMembresia(d); setDatos(d); setEstado('cuenta');
                  // Había pedido eliminar su cuenta y volvió antes de los 30 días: la recuperó
                  if (d.cuenta_recuperada) Alert.alert('¡Bienvenida de vuelta!', 'Recuperaste tu cuenta: ya no se eliminará. Todo sigue como lo dejaste.');
                }} />
              ) : null}

              {estado === 'cuenta' && datos ? (
                <Principal datos={datos} cambiando={cambiando} actualizar={() => cargarCuenta(datos.id)} cambiarCuenta={cargarCuenta} salir={salir}
                  cambiarPaleta={cambiarPaleta} alEliminar={volverAlIngreso} />
              ) : null}

              {estado === 'sin-conexion' ? (
                <PantallaSinConexion titulo={mensaje.titulo || 'Sin conexión'}
                  texto={mensaje.titulo === 'Volvemos en un momento' ? `${mensaje.texto} Reintentamos sola cada 15 segundos.` : 'No pudimos traer tus datos. Reintentamos sola cada 15 segundos.'}
                  alReintentar={reintentar} reintentando={reintentando} />
              ) : null}
            </>
          )}
        </View>
        </ProveedorSubidas>
      </ProveedorAvisos>
    </SafeAreaProvider>
  );
}

// Al abrir con la sesión guardada: la cabecera y el inicio en esqueleto (si tarda más de 200 ms)
function CargaInicial() {
  const bordes = useSafeAreaInsets();
  const mostrar = useEsqueleto(true);
  if (!mostrar) return null;
  return (
    <View style={{ paddingTop: bordes.top + 12, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
        <View style={{ flex: 1, gap: 8 }}><Esqueleto ancho={140} alto={12} /><Esqueleto ancho={200} alto={24} /></View>
        <Esqueleto ancho={42} alto={42} redondo={21} />
      </View>
      <EsqueletoPantalla tipo="inicio" />
    </View>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  app: { flex: 1, backgroundColor: colores.fondo }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
