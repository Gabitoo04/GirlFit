// Piezas que se repiten en varias pantallas. En React cada pieza es una función que recibe "props" (datos)
// y devuelve lo que se dibuja. Así se escribe una vez y se usa en muchos lugares.
// Rediseño de Claude Design: letra Nunito, tarjetas blancas sin borde, esqueletos de carga, avisos ("toasts") y
// pantalla/aviso de sin conexión.
import { createContext, forwardRef, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Easing, Keyboard, Pressable, StyleSheet, Text as TextoRN, TextInput as CampoRN, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colores, fuente, radio, alCambiarPaleta } from './tema';

// ---------- Texto con Nunito ----------
// Mismo uso que el Text de React Native: el fontWeight del estilo se cambia por la familia de Nunito de ese peso
// (en Android, una fuente propia no cambia de grosor con fontWeight).
function conNunito(style) {
  const plano = StyleSheet.flatten(style) || {};
  const { fontWeight, ...resto } = plano;
  return [resto, { fontFamily: fuente(fontWeight) }];
}
export const Text = forwardRef(function Text({ style, ...props }, ref) {
  return <TextoRN ref={ref} {...props} style={conNunito(style)} />;
});
export const TextInput = forwardRef(function TextInput({ style, ...props }, ref) {
  return <CampoRN ref={ref} {...props} style={conNunito(style)} />;
});

// Tarjeta blanca (sin borde) con título opcional
export function Tarjeta({ titulo, children, style }) {
  return (
    <View style={[estilos.tarjeta, style]}>
      {titulo ? <Text style={estilos.tituloTarjeta}>{titulo}</Text> : null}
      {children}
    </View>
  );
}

// Botón rosado tipo píldora (o con borde si "secundario"). Mientras "cargando", un indicador y el texto de espera.
export function Boton({ texto, onPress, cargando, secundario, deshabilitado, textoCargando, icono, style }) {
  const inactivo = cargando || deshabilitado;
  const color = secundario ? colores.rosa : '#fff';
  return (
    <Pressable
      onPress={onPress}
      disabled={inactivo}
      accessibilityRole="button"
      style={({ pressed }) => [estilos.boton, secundario && estilos.botonSecundario, (pressed || inactivo) && { opacity: 0.7 }, style]}
    >
      {cargando ? <ActivityIndicator color={color} /> : icono ? <Ionicons name={icono} size={18} color={color} /> : null}
      {!cargando || textoCargando ? <Text style={[estilos.textoBoton, secundario && { color: colores.rosa }]}>{cargando ? textoCargando : texto}</Text> : null}
    </Pressable>
  );
}

// Etiqueta de color (Vigente, Por vencer, Reservada, etc.)
export function Etiqueta({ texto, tipo = 'ok' }) {
  const tonos = {
    ok: [colores.verdeSuave, colores.verde],
    aviso: [colores.ambarSuave, colores.ambar],
    error: [colores.rojoSuave, colores.rojo],
    neutro: [colores.rosaSuave, colores.rosaOscuro]
  };
  const [fondo, color] = tonos[tipo] || tonos.neutro;
  return <Text style={[estilos.etiqueta, { backgroundColor: fondo, color }]}>{texto}</Text>;
}

// Mensaje de error rojo (solo se dibuja si hay texto)
export function MensajeError({ texto }) {
  return texto ? <Text style={estilos.error}>{texto}</Text> : null;
}

// Grupo de opciones en fila (filtros, partes de una pestaña): la elegida resaltada
export function Segmentado({ opciones, valor, alCambiar }) {
  return (
    <View style={estilos.segmentado} accessibilityRole="tablist">
      {opciones.map(([id, texto]) => (
        <Pressable key={id} onPress={() => alCambiar(id)} style={[estilos.parte, valor === id && estilos.parteActiva]} accessibilityRole="tab" accessibilityState={{ selected: valor === id }}>
          <Text style={[estilos.textoParte, valor === id && { color: '#fff' }]}>{texto}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// "2026-10-20" -> "20/10/2026"
export const fecha = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '-');
export const soles = (n) => 'S/ ' + Number(n || 0).toFixed(2);

// ---------- Esqueletos de carga ----------
// Un bloque rosado con un brillo que lo recorre (1.4 s, ida y vuelta suave). Todos comparten la misma animación.
const brillo = new Animated.Value(0);
let animando = false;
function iniciarBrillo() {
  if (animando) return;
  animando = true;
  Animated.loop(Animated.timing(brillo, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true })).start();
}
export function Esqueleto({ ancho = '100%', alto = 14, redondo = 8, style }) {
  const [w, setW] = useState(0);
  useEffect(iniciarBrillo, []);
  const x = brillo.interpolate({ inputRange: [0, 1], outputRange: [-w, w] });
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[{ width: ancho, height: alto, borderRadius: redondo, backgroundColor: colores.skeleton, overflow: 'hidden' }, style]}>
      {w ? (
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: x }] }]}>
          <LinearGradient colors={[colores.skeleton, colores.skeletonBrillo, colores.skeleton]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const Fila = () => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 }}>
    <Esqueleto ancho={38} alto={38} redondo={19} />
    <View style={{ flex: 1, gap: 7 }}><Esqueleto ancho="70%" alto={12} /><Esqueleto ancho="40%" alto={10} /></View>
  </View>
);
const SegmentoFalso = () => <Esqueleto alto={46} redondo={24} style={{ marginBottom: 12 }} />;

// Esqueleto con la forma de cada pestaña: inicio, rutina, clases, progreso o tienda
export function EsqueletoPantalla({ tipo }) {
  if (tipo === 'inicio') {
    return (
      <View>
        <Tarjeta>
          <Esqueleto ancho={70} alto={22} redondo={11} />
          <Esqueleto ancho="55%" alto={20} style={{ marginTop: 14 }} />
          <Esqueleto ancho={90} alto={50} redondo={12} style={{ marginTop: 14 }} />
          <Esqueleto alto={8} style={{ marginTop: 16 }} />
          <Esqueleto alto={50} redondo={25} style={{ marginTop: 16 }} />
        </Tarjeta>
        <Tarjeta><Esqueleto ancho="40%" alto={14} />{[0, 1, 2, 3].map(i => <Fila key={i} />)}</Tarjeta>
      </View>
    );
  }
  if (tipo === 'progreso') {
    return (
      <View>
        <Tarjeta><Esqueleto ancho="50%" alto={18} /><Esqueleto alto={36} redondo={18} style={{ marginTop: 14 }} /><Esqueleto alto={50} redondo={25} style={{ marginTop: 14 }} /></Tarjeta>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>{[0, 1, 2].map(i => <Esqueleto key={i} alto={76} redondo={18} style={{ flex: 1 }} ancho={undefined} />)}</View>
        <Tarjeta>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 130 }}>
            {[40, 70, 55, 90, 30, 75, 60, 85].map((h, i) => <Esqueleto key={i} ancho={undefined} alto={`${h}%`} redondo={8} style={{ flex: 1 }} />)}
          </View>
        </Tarjeta>
      </View>
    );
  }
  if (tipo === 'tienda') {
    return (
      <View>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>{[70, 90, 80].map((a, i) => <Esqueleto key={i} ancho={a} alto={32} redondo={16} />)}</View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {[0, 1, 2, 3].map(i => (
            <View key={i} style={[estilos.tarjeta, { width: '48.5%', padding: 10, borderRadius: 20 }]}>
              <Esqueleto alto={undefined} redondo={14} style={{ aspectRatio: 1 }} />
              <Esqueleto ancho="80%" alto={12} style={{ marginTop: 10 }} />
              <Esqueleto ancho="45%" alto={14} style={{ marginTop: 8 }} />
            </View>
          ))}
        </View>
      </View>
    );
  }
  // rutina y clases: segmentado (o tira) + 3 tarjetas
  return (
    <View>
      {tipo === 'clases'
        ? <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>{[0, 1, 2, 3, 4].map(i => <Esqueleto key={i} ancho={54} alto={64} redondo={18} />)}</View>
        : <SegmentoFalso />}
      {[0, 1, 2].map(i => (
        <Tarjeta key={i}>
          <Esqueleto ancho="60%" alto={18} />
          <Esqueleto ancho="40%" alto={12} style={{ marginTop: 10 }} />
          <Esqueleto alto={6} style={{ marginTop: 14 }} />
          <Esqueleto alto={46} redondo={23} style={{ marginTop: 14 }} />
        </Tarjeta>
      ))}
    </View>
  );
}

// true recién si la carga tarda más de 200 ms: así una respuesta rápida no hace parpadear el esqueleto
// Formularios con teclado (Android, pantalla de borde a borde): la ventana no se achica al abrir el teclado, así que el
// campo de abajo quedaba tapado y no se podía deslizar. Este gancho agrega abajo el alto del teclado (para poder
// deslizar) y sube la vista hasta el campo en foco. Uso: const t = useTeclado();
//   <ScrollView ref={t.ref} onScroll={t.onScroll} scrollEventThrottle={16} contentContainerStyle={[..., { paddingBottom: t.abajo }]}>
export function useTeclado(extra = 24) {
  const ref = useRef(null);
  const posicion = useRef(0);
  const [alto, setAlto] = useState(0);
  useEffect(() => {
    const mostrar = Keyboard.addListener('keyboardDidShow', (e) => {
      const teclado = (e && e.endCoordinates && e.endCoordinates.height) || 0;
      setAlto(teclado);
      // Espera a que se agregue el espacio de abajo y lleva el campo en foco a la parte visible
      setTimeout(() => {
        const campo = CampoRN.State && CampoRN.State.currentlyFocusedInput && CampoRN.State.currentlyFocusedInput();
        if (!campo || !campo.measure || !ref.current) return;
        campo.measure((x, y, ancho, altoCampo, px, py) => {
          const visibleHasta = Dimensions.get('window').height - teclado - 16;
          const sobra = py + altoCampo - visibleHasta;
          if (sobra > 0) ref.current.scrollTo({ y: posicion.current + sobra + 12, animated: true });
        });
      }, 80);
    });
    const ocultar = Keyboard.addListener('keyboardDidHide', () => setAlto(0));
    return () => { mostrar.remove(); ocultar.remove(); };
  }, []);
  const onScroll = useCallback((e) => { posicion.current = e.nativeEvent.contentOffset.y; }, []);
  return { ref, onScroll, abajo: alto + extra };
}

export function useEsqueleto(cargando) {
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    if (!cargando) { setMostrar(false); return undefined; }
    const t = setTimeout(() => setMostrar(true), 200);
    return () => clearTimeout(t);
  }, [cargando]);
  return mostrar;
}

// El contenido entra con un fundido y sube 6 px (0.3 s) cuando llegan los datos
export function Aparecer({ children, style }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 300, easing: Easing.out(Easing.ease), useNativeDriver: true }).start(); }, [v]);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }]}>{children}</Animated.View>;
}

// Mientras carga: nada los primeros 200 ms y luego el esqueleto; cuando llegan los datos, el contenido con su entrada
export function Cargando({ listo, tipo, children }) {
  const esqueleto = useEsqueleto(!listo);
  if (!listo) return esqueleto ? <EsqueletoPantalla tipo={tipo} /> : null;
  return <Aparecer>{children}</Aparecer>;
}

// ---------- Sin conexión ----------
// Pantalla completa cuando todavía no hay datos
export function PantallaSinConexion({ titulo = 'Sin conexión', texto = 'No pudimos traer tus datos. Reintentamos sola cada 15 segundos.', alReintentar, reintentando }) {
  return (
    <View style={estilos.sinConexion}>
      <View style={estilos.circuloNube}><Ionicons name="cloud-offline-outline" size={34} color={colores.rosa} /></View>
      <Text style={estilos.tituloSinConexion}>{titulo}</Text>
      <Text style={estilos.textoSinConexion}>{texto}</Text>
      {alReintentar ? <Boton texto="Reintentar" onPress={alReintentar} cargando={reintentando} style={{ alignSelf: 'stretch' }} /> : null}
    </View>
  );
}
// Aviso fijo bajo la cabecera cuando ya hay datos guardados
export function AvisoSinConexion() {
  return (
    <View style={estilos.avisoRed} accessibilityRole="alert">
      <Ionicons name="cloud-offline-outline" size={18} color={colores.amarillo} />
      <Text style={estilos.textoAvisoRed}>Sin conexión. Te mostramos lo último guardado.</Text>
    </View>
  );
}

// ---------- Avisos cortos ("toasts") ----------
// <ProveedorAvisos> envuelve la app; cualquier pantalla llama a useAviso()('Clase reservada')
const ContextoAvisos = createContext(() => {});
export const useAviso = () => useContext(ContextoAvisos);
export function ProveedorAvisos({ children, abajo = 96 }) {
  const [texto, setTexto] = useState('');
  const v = useRef(new Animated.Value(0)).current;
  const reloj = useRef(null);
  const mostrar = useCallback((t) => {
    setTexto(t);
    clearTimeout(reloj.current);
    Animated.timing(v, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    reloj.current = setTimeout(() => Animated.timing(v, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setTexto('')), 2400);
  }, [v]);
  useEffect(() => () => clearTimeout(reloj.current), []);
  return (
    <ContextoAvisos.Provider value={mostrar}>
      {children}
      {texto ? (
        <Animated.View pointerEvents="none" accessibilityLiveRegion="polite"
          style={[estilos.toast, { bottom: abajo, opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
          <Ionicons name="checkmark-circle" size={20} color={colores.rosaLogo} />
          <Text style={estilos.textoToast}>{texto}</Text>
        </Animated.View>
      ) : null}
    </ContextoAvisos.Provider>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  tarjeta: { backgroundColor: colores.tarjeta, borderRadius: radio, padding: 18, marginBottom: 12 },
  tituloTarjeta: { fontSize: 16, fontWeight: '900', color: colores.texto, marginBottom: 12 },
  boton: { flexDirection: 'row', gap: 8, backgroundColor: colores.rosa, borderRadius: 30, minHeight: 50, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  botonSecundario: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colores.rosa },
  textoBoton: { color: '#fff', fontWeight: '800', fontSize: 16 },
  etiqueta: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20, fontWeight: '800', fontSize: 12.5, overflow: 'hidden' },
  error: { backgroundColor: colores.rojoSuave, color: colores.rojo, padding: 12, borderRadius: 12, marginTop: 12, fontSize: 14, fontWeight: '600' },
  segmentado: { flexDirection: 'row', backgroundColor: '#fff', borderRadius: 24, padding: 4, marginBottom: 12 },
  parte: { flex: 1, paddingVertical: 10, borderRadius: 20, alignItems: 'center' },
  parteActiva: { backgroundColor: colores.rosa },
  textoParte: { fontWeight: '800', color: colores.rosaOscuro, fontSize: 14 },
  sinConexion: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  circuloNube: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  tituloSinConexion: { fontSize: 22, fontWeight: '900', color: colores.texto, marginBottom: 6 },
  textoSinConexion: { fontSize: 14.5, color: colores.gris, textAlign: 'center', lineHeight: 21 },
  avisoRed: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colores.texto, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginHorizontal: 16, marginBottom: 8 },
  textoAvisoRed: { color: '#fff', fontSize: 13.5, fontWeight: '700', flex: 1 },
  toast: { position: 'absolute', left: 24, right: 24, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colores.texto, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, zIndex: 20, elevation: 12 },
  textoToast: { color: '#fff', fontWeight: '800', fontSize: 14, flex: 1 }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
