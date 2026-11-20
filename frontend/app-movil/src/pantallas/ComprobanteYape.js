// Hoja inferior para pagar con Yape un pago pendiente: muestra a qué número yapear y el monto, la socia escribe el
// número de operación, elige la captura y se sube con su avance. Tres pasos: elegir -> subiendo -> listo.
// Sin internet la subida queda en pausa y sigue sola al volver. Mientras sube, tocar el fondo no la cierra.
import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Image, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import NetInfo from '@react-native-community/netinfo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { miCuenta } from '../api';
import { Boton, MensajeError, Text, TextInput, soles } from '../componentes';
import { segundosRestantes, subirArchivo } from '../subidas';
import { colores, alCambiarPaleta } from '../tema';

const mb = (b) => (b / 1048576).toFixed(1);
const numeroBonito = (n) => String(n || '').replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');

export default function ComprobanteYape({ pago, clienteId, cerrar }) {
  const bordes = useSafeAreaInsets();
  const [paso, setPaso] = useState('elegir'); // elegir | subiendo | listo
  const [yape, setYape] = useState(null);     // { numero, titular } del gimnasio
  const [operacion, setOperacion] = useState('');
  const [foto, setFoto] = useState(null);     // asset elegido
  const [avance, setAvance] = useState({ enviados: 0, total: 0, bytesPorSeg: 0 });
  const [pausa, setPausa] = useState(false);
  const [error, setError] = useState('');
  const subida = useRef(null);
  const muestras = useRef([]);
  const entrada = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(entrada, { toValue: 1, duration: 280, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }).start();
    miCuenta.contactoGimnasio().then(c => setYape({ numero: c.yape_numero || '', titular: c.yape_titular || '' })).catch(() => setYape({ numero: '', titular: '' }));
    return () => { if (subida.current) subida.current.abortar(); };
  }, [entrada]);

  async function elegir() {
    const permiso = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) { Alert.alert('Sin permiso', 'Para subir la captura, permite que GIRL FIT vea tus fotos en los ajustes del celular.'); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, exif: false });
    if (!r.canceled && r.assets && r.assets[0]) {
      if (r.assets[0].fileSize && r.assets[0].fileSize > 12 * 1048576) { setError('La imagen pesa más de 12 MB. Elige otra captura.'); return; }
      setFoto(r.assets[0]); setError('');
    }
  }

  async function enviar() {
    const op = operacion.replace(/\s/g, '');
    if (!/^[A-Za-z0-9]{4,40}$/.test(op)) { setError('Escribe el número de operación que sale en tu Yape.'); return; }
    if (!foto) { setError('Elige la captura de tu Yape.'); return; }
    setError('');
    setPaso('subiendo');
    muestras.current = [];
    for (;;) {
      const tarea = subirArchivo({
        uri: foto.uri, ruta: `/api/publico/mi-cuenta/pagos/${pago.id}/comprobante-yape?cliente=${clienteId}&operacion=${encodeURIComponent(op)}`,
        alAvanzar: (enviados, total) => {
          const ahora = Date.now();
          muestras.current = [...muestras.current, { t: ahora, b: enviados }].filter(m => ahora - m.t <= 5000);
          const a = muestras.current[0], z = muestras.current[muestras.current.length - 1];
          const s = (z.t - a.t) / 1000;
          setAvance({ enviados, total, bytesPorSeg: s > 0.3 ? (z.b - a.b) / s : 0 });
        }
      });
      subida.current = tarea;
      try {
        await tarea.promesa;
        subida.current = null;
        setPaso('listo');
        return;
      } catch (e) {
        subida.current = null;
        if (e.abortada) return; // se cerró la hoja
        if (!e.red) { setError(e.message); setPaso('elegir'); return; }
        // Sin internet: en pausa hasta que vuelva y se reintenta solo
        setPausa(true);
        await new Promise((listo) => {
          const quitar = NetInfo.addEventListener((est) => {
            if (est.isConnected !== false && est.isInternetReachable !== false) { quitar(); listo(); }
          });
        });
        setPausa(false);
        muestras.current = [];
      }
    }
  }

  const subiendo = paso === 'subiendo';
  const porcentaje = avance.total ? Math.round((avance.enviados / avance.total) * 100) : 0;
  const seg = segundosRestantes(Math.max(0, avance.total - avance.enviados), avance.bytesPorSeg);

  return (
    <Modal visible transparent animationType="none" onRequestClose={() => { if (!subiendo) cerrar(); }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={estilos.fondo} onPress={() => { if (!subiendo) cerrar(); }} accessibilityLabel="Cerrar" />
      <Animated.View style={[estilos.hoja, { paddingBottom: bordes.bottom + 20, transform: [{ translateY: entrada.interpolate({ inputRange: [0, 1], outputRange: [500, 0] }) }] }]}>
        <View style={estilos.manija} />

        {paso === 'elegir' ? (
          <View>
            <Text style={estilos.titulo}>Pagar con Yape</Text>
            <Text style={estilos.gris}>{pago.concepto}</Text>
            <View style={estilos.yape}>
              <Text style={estilos.monto}>{soles(pago.monto)}</Text>
              {yape && yape.numero ? (
                <Text style={estilos.textoYape}>Yapea al <Text style={estilos.numero}>{numeroBonito(yape.numero)}</Text>{yape.titular ? `\n${yape.titular}` : ''}</Text>
              ) : <Text style={estilos.textoYape}>{yape ? 'Pide en recepción el número de Yape del gimnasio.' : 'Cargando…'}</Text>}
            </View>
            <Text style={estilos.etiqueta}>Número de operación</Text>
            <TextInput style={estilos.campo} value={operacion} onChangeText={setOperacion} keyboardType="number-pad" maxLength={40} placeholder="Sale en tu Yape, debajo del monto" placeholderTextColor="#aaa" />
            <Pressable onPress={elegir} style={({ pressed }) => [estilos.zona, pressed && { opacity: 0.7 }]} accessibilityRole="button">
              {foto ? (
                <View style={estilos.elegida}>
                  <Image source={{ uri: foto.uri }} style={estilos.miniatura} />
                  <View style={{ flex: 1 }}>
                    <Text style={estilos.nombreArchivo} numberOfLines={1}>{foto.fileName || 'Captura del Yape'}</Text>
                    <Text style={estilos.gris}>{foto.fileSize ? `${mb(foto.fileSize)} MB · ` : ''}Toca para cambiarla</Text>
                  </View>
                </View>
              ) : (
                <>
                  <Ionicons name="cloud-upload-outline" size={30} color={colores.rosa} />
                  <Text style={estilos.textoZona}>Elegir captura del váucher</Text>
                  <Text style={estilos.gris}>JPG o PNG · hasta 12 MB</Text>
                </>
              )}
            </Pressable>
            <MensajeError texto={error} />
            <Boton texto="Enviar comprobante" icono="send" onPress={enviar} deshabilitado={!foto || !operacion.trim()} />
          </View>
        ) : null}

        {subiendo ? (
          <View>
            <Text style={estilos.titulo}>{pausa ? 'En pausa' : 'Subiendo tu comprobante'}</Text>
            <View style={[estilos.elegida, { marginTop: 14 }]}>
              <Image source={{ uri: foto.uri }} style={estilos.miniatura} />
              <View style={{ flex: 1 }}>
                <Text style={estilos.nombreArchivo} numberOfLines={1}>{foto.fileName || 'Captura del Yape'}</Text>
                <Text style={estilos.gris}>Op. {operacion}</Text>
              </View>
              <Text style={estilos.porcentaje}>{porcentaje}%</Text>
            </View>
            <View style={estilos.barra}><View style={[estilos.barraLlena, pausa && { backgroundColor: colores.inactivo }, { width: `${porcentaje}%` }]} /></View>
            <Text style={[estilos.gris, { marginTop: 8 }]}>
              {pausa ? 'En pausa · sin conexión. Seguirá sola al volver.' : avance.total ? `${mb(avance.enviados)} de ${mb(avance.total)} MB${seg ? ` · quedan ${seg} s` : ''}` : 'Preparando…'}
            </Text>
          </View>
        ) : null}

        {paso === 'listo' ? (
          <View style={{ alignItems: 'center' }}>
            <View style={estilos.check}><Ionicons name="checkmark" size={34} color="#fff" /></View>
            <Text style={[estilos.titulo, { textAlign: 'center' }]}>¡Comprobante enviado!</Text>
            <Text style={[estilos.gris, { textAlign: 'center', marginTop: 4 }]}>Recepción lo revisa en menos de 24 h. Cuando lo apruebe, verás tu pago como cobrado aquí en Pagos.</Text>
            <Boton texto="Listo" onPress={cerrar} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : null}
      </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  fondo: { flex: 1, backgroundColor: 'rgba(46,46,46,.4)' },
  hoja: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 10 },
  manija: { width: 40, height: 5, borderRadius: 3, backgroundColor: colores.borde, alignSelf: 'center', marginBottom: 14 },
  titulo: { fontSize: 20, fontWeight: '900', color: colores.texto },
  gris: { fontSize: 13.5, color: colores.gris },
  yape: { backgroundColor: colores.fondo, borderRadius: 16, padding: 14, marginVertical: 14 },
  monto: { fontSize: 26, fontWeight: '900', color: colores.rosaOscuro },
  textoYape: { fontSize: 14, color: colores.texto, marginTop: 2, fontWeight: '600' },
  numero: { fontWeight: '900', color: colores.rosaProfundo },
  etiqueta: { fontSize: 13.5, fontWeight: '700', color: colores.texto, marginBottom: 6 },
  campo: { borderWidth: 1.5, borderColor: colores.borde, borderRadius: 14, padding: 12, fontSize: 16, color: colores.texto, marginBottom: 12 },
  zona: { minHeight: 150, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colores.rosaLogo, backgroundColor: colores.fondo, alignItems: 'center', justifyContent: 'center', padding: 14, gap: 4 },
  textoZona: { fontSize: 15, fontWeight: '800', color: colores.rosaOscuro },
  elegida: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch' },
  miniatura: { width: 54, height: 72, borderRadius: 10, backgroundColor: colores.rosaSuave },
  nombreArchivo: { fontSize: 14.5, fontWeight: '800', color: colores.texto },
  porcentaje: { fontSize: 14, fontWeight: '800', color: colores.rosaOscuro },
  barra: { height: 8, borderRadius: 4, backgroundColor: colores.rosaSuave, overflow: 'hidden', marginTop: 14 },
  barraLlena: { height: 8, borderRadius: 4, backgroundColor: colores.rosa },
  check: { width: 64, height: 64, borderRadius: 32, backgroundColor: colores.verde, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
