// Piezas que se repiten en varias pantallas. En React cada pieza es una función que recibe "props" (datos)
// y devuelve lo que se dibuja. Así se escribe una vez y se usa en muchos lugares.
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio } from './tema';

// Tarjeta blanca con título, como las de Mi cuenta en la web
export function Tarjeta({ titulo, children }) {
  return (
    <View style={estilos.tarjeta}>
      {titulo ? <Text style={estilos.tituloTarjeta}>{titulo}</Text> : null}
      {children}
    </View>
  );
}

// Botón rosado (o con borde si "secundario"). Muestra un indicador mientras "cargando" es true.
export function Boton({ texto, onPress, cargando, secundario, deshabilitado }) {
  const inactivo = cargando || deshabilitado;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactivo}
      style={({ pressed }) => [estilos.boton, secundario && estilos.botonSecundario, (pressed || inactivo) && { opacity: 0.7 }]}
    >
      {cargando
        ? <ActivityIndicator color={secundario ? colores.rosa : '#fff'} />
        : <Text style={[estilos.textoBoton, secundario && { color: colores.rosa }]}>{texto}</Text>}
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

// "2026-10-20" -> "20/10/2026"
export const fecha = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '-');
export const soles = (n) => 'S/ ' + Number(n || 0).toFixed(2);

const estilos = StyleSheet.create({
  tarjeta: { backgroundColor: colores.tarjeta, borderRadius: radio, padding: 18, marginBottom: 14, borderWidth: 1, borderColor: colores.borde },
  tituloTarjeta: { fontSize: 13, fontWeight: '800', color: colores.rosa, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 10 },
  boton: { backgroundColor: colores.rosa, borderRadius: 30, paddingVertical: 14, alignItems: 'center', marginTop: 12 },
  botonSecundario: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colores.rosa },
  textoBoton: { color: '#fff', fontWeight: '700', fontSize: 16 },
  etiqueta: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, fontWeight: '700', fontSize: 13, overflow: 'hidden' },
  error: { backgroundColor: colores.rojoSuave, color: colores.rojo, padding: 10, borderRadius: 10, marginTop: 12, fontSize: 14 }
});
