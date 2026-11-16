// =============================================
// GIRL FIT - App de las clientas (React Native + Expo)
// =============================================
// Punto de entrada. Al abrir la app:
//   - si el celular tiene un token guardado, pide la cuenta al servidor y muestra la pantalla Principal;
//   - si no hay token (o el servidor dice que ya no vale), muestra la pantalla de Ingreso.
// Usa la misma API que "Mi cuenta" de la página web (backend/src/routes/publicoRoutes.js).
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts, Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black } from '@expo-google-fonts/nunito';
import { miCuenta, leerToken, borrarToken } from './src/api';
import Ingreso from './src/pantallas/Ingreso';
import Principal from './src/pantallas/Principal';
import { Esqueleto, EsqueletoPantalla, PantallaSinConexion, ProveedorAvisos, useEsqueleto } from './src/componentes';
import { programarMembresia } from './src/notificaciones';
import { ProveedorSubidas } from './src/subidas';
import { colores } from './src/tema';

export default function App() {
  // estado: 'cargando' | 'ingreso' | 'cuenta' | 'sin-conexion'
  const [estado, setEstado] = useState('cargando');
  const [datos, setDatos] = useState(null);
  const [mensaje, setMensaje] = useState({ titulo: '', texto: '' });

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

  // Al abrir la app: ¿hay token guardado?
  useEffect(() => {
    (async () => {
      const token = await leerToken();
      if (token) await cargarCuenta();
      else setEstado('ingreso');
    })();
  }, [cargarCuenta]);

  // Sin conexión: se reintenta sola cada 15 s (la clienta no tiene que hacer nada)
  useEffect(() => {
    if (estado !== 'sin-conexion') return undefined;
    const t = setInterval(() => cargarCuenta(), 15000);
    return () => clearInterval(t);
  }, [estado, cargarCuenta]);

  async function salir() {
    await miCuenta.salir().catch(() => {}); // el servidor anula el token
    await borrarToken();
    cache.current = {};
    setDatos(null);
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
        <View style={estilos.app}>
          {!fuentesListas && !errorFuentes ? null : (
            <>
              {estado === 'cargando' ? <CargaInicial /> : null}

              {estado === 'ingreso' ? (
                <Ingreso alIngresar={(d) => { cache.current[d.id] = d; programarMembresia(d); setDatos(d); setEstado('cuenta'); }} />
              ) : null}

              {estado === 'cuenta' && datos ? (
                <Principal datos={datos} cambiando={cambiando} actualizar={() => cargarCuenta(datos.id)} cambiarCuenta={cargarCuenta} salir={salir} />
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

const estilos = StyleSheet.create({
  app: { flex: 1, backgroundColor: colores.fondo }
});
