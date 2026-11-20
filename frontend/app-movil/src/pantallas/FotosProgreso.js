// Fotos de progreso (dentro de Progreso): la socia elige varias fotos y se suben de a una con su avance
// ("Subiendo 3 de 8", porcentaje y tiempo que falta). Son privadas: solo las ve ella.
// Cuadrícula de 4 columnas: las ya guardadas, la que se está subiendo (con una mini barra) y las que esperan su turno.
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { leerToken, miCuenta } from '../api';
import { API_URL } from '../config';
import { Boton, MensajeError, Tarjeta, Text, useAviso } from '../componentes';
import { segundosRestantes, useSubidas } from '../subidas';
import { colores, alCambiarPaleta } from '../tema';

const MAX_POR_VEZ = 20;
const fechaCorta = (f) => String(f || '').slice(0, 10).split('-').reverse().join('/');

// Bloque con el avance de la subida (o "En pausa" sin internet)
export function AvanceSubida({ s }) {
  const pausa = s.estado === 'pausa';
  const enCurso = Math.min(s.total, (s.terminadas || 0) + 1);
  const porcentaje = s.total ? Math.round((((s.terminadas || 0) + (pausa ? 0 : s.progresoArchivo)) / s.total) * 100) : 0;
  const seg = segundosRestantes(s.faltanBytes, s.bytesPorSeg);
  return (
    <View style={estilos.avance}>
      <View style={estilos.filaAvance}>
        <Text style={estilos.tituloAvance}>{pausa ? `En pausa · ${enCurso} de ${s.total}` : `Subiendo ${enCurso} de ${s.total}`}</Text>
        <Text style={estilos.porcentaje}>{porcentaje}%</Text>
      </View>
      <View style={estilos.barra}><View style={[estilos.barraLlena, pausa && { backgroundColor: colores.inactivo }, { width: `${porcentaje}%` }]} /></View>
      <View style={estilos.filaAvance}>
        <Text style={estilos.gris}>{pausa ? 'Sin conexión. Se reanuda sola al volver el internet.' : seg ? `Quedan unos ${seg} s` : 'Calculando el tiempo…'}</Text>
        <Pressable onPress={s.cancelar} hitSlop={8}><Text style={estilos.cancelar}>Cancelar</Text></Pressable>
      </View>
    </View>
  );
}

export default function FotosProgreso({ clienteId, recargarAviso }) {
  const bordes = useSafeAreaInsets();
  const subidas = useSubidas();
  const aviso = useAviso();
  const [fotos, setFotos] = useState(null);
  const [token, setToken] = useState(null);
  const [error, setError] = useState('');
  const [viendo, setViendo] = useState(null); // foto abierta en grande

  useEffect(() => { leerToken().then(setToken); }, []);
  const cargar = useCallback(async () => {
    try { setFotos(await miCuenta.fotosProgreso(clienteId)); setError(''); } catch (e) { setError(e.message); }
  }, [clienteId]);
  useEffect(() => { cargar(); }, [cargar, recargarAviso, subidas.version]);

  async function agregar() {
    const permiso = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) { Alert.alert('Sin permiso', 'Para subir tus fotos, permite que GIRL FIT vea tus fotos en los ajustes del celular.'); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: MAX_POR_VEZ, quality: 0.7, exif: false });
    if (r.canceled || !r.assets || !r.assets.length) return;
    if (!subidas.agregarFotos(clienteId, r.assets.slice(0, MAX_POR_VEZ))) Alert.alert('Espera un momento', 'Todavía se están subiendo las fotos de otra cuenta.');
  }

  function eliminar(f) {
    Alert.alert('¿Eliminar esta foto?', 'Se borra para siempre.', [
      { text: 'No', style: 'cancel' },
      { text: 'Sí, eliminar', style: 'destructive', onPress: async () => {
        try { await miCuenta.eliminarFoto(clienteId, f.id); setViendo(null); await cargar(); aviso('Foto eliminada'); } catch (e) { Alert.alert('No se pudo eliminar', e.message); }
      } }
    ]);
  }

  const fuente = (f) => ({ uri: `${API_URL}/api/publico/mi-cuenta/fotos-progreso/${f.id}/archivo?cliente=${clienteId}`, headers: { Authorization: `Bearer ${token}` } });
  const mias = subidas.clienteId === clienteId && subidas.estado !== 'nada';
  const pendientes = mias ? subidas.archivos.filter(a => a.estado !== 'hecha') : [];

  return (
    <Tarjeta>
      <View style={estilos.cabecera}>
        <View style={{ flex: 1 }}>
          <Text style={estilos.titulo}>Fotos de progreso</Text>
          <View style={estilos.privado}><Ionicons name="lock-closed" size={12} color={colores.gris} /><Text style={estilos.gris}>Solo tú las ves</Text></View>
        </View>
        <Pressable onPress={agregar} style={({ pressed }) => [estilos.agregar, pressed && { opacity: 0.7 }]} accessibilityRole="button">
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={estilos.textoAgregar}>Agregar</Text>
        </Pressable>
      </View>

      {mias ? <AvanceSubida s={subidas} /> : null}
      <MensajeError texto={error} />

      {fotos && !fotos.length && !pendientes.length ? (
        <Text style={[estilos.gris, { marginTop: 12 }]}>Sube una foto hoy y otra en unas semanas: verás cuánto avanzaste.</Text>
      ) : null}

      <View style={estilos.grilla}>
        {pendientes.map((a, i) => (
          <View key={'p' + i} style={[estilos.celda, a.estado === 'cola' && estilos.enCola]}>
            <Image source={{ uri: a.uri }} style={[estilos.miniatura, a.estado === 'cola' && { opacity: 0.45 }]} />
            {a.estado === 'subiendo' ? (
              <View style={estilos.miniBarra}><View style={[estilos.miniBarraLlena, { width: `${Math.round(subidas.progresoArchivo * 100)}%` }, subidas.estado === 'pausa' && { backgroundColor: colores.inactivo }]} /></View>
            ) : null}
            {a.estado === 'error' ? <View style={estilos.marca}><Ionicons name="alert-circle" size={16} color={colores.rojo} /></View> : null}
          </View>
        ))}
        {(fotos || []).map((f, i) => (
          <Pressable key={f.id} onPress={() => setViendo(f)} style={estilos.celda} accessibilityLabel={`Foto del ${fechaCorta(f.fecha)}`}>
            {token ? <Image source={fuente(f)} style={estilos.miniatura} /> : null}
            {mias && i < subidas.hechas ? <View style={estilos.marca}><Ionicons name="checkmark-circle" size={16} color={colores.verde} /></View> : null}
          </Pressable>
        ))}
      </View>

      <Modal visible={!!viendo} animationType="fade" onRequestClose={() => setViendo(null)}>
        <View style={[estilos.visor, { paddingTop: bordes.top + 8, paddingBottom: bordes.bottom + 12 }]}>
          <View style={estilos.cabeceraVisor}>
            <Text style={estilos.fechaVisor}>{viendo ? fechaCorta(viendo.fecha) : ''}</Text>
            <Pressable onPress={() => setViendo(null)} hitSlop={10} accessibilityLabel="Cerrar"><Ionicons name="close" size={28} color="#fff" /></Pressable>
          </View>
          {viendo && token ? <Image source={fuente(viendo)} style={{ flex: 1 }} resizeMode="contain" /> : null}
          {viendo ? <Boton texto="Eliminar foto" icono="trash-outline" secundario onPress={() => eliminar(viendo)} style={{ marginHorizontal: 20, borderColor: '#fff' }} /> : null}
        </View>
      </Modal>
    </Tarjeta>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titulo: { fontSize: 16, fontWeight: '900', color: colores.texto },
  privado: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  gris: { color: colores.gris, fontSize: 13 },
  agregar: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colores.rosa, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
  textoAgregar: { color: '#fff', fontWeight: '800', fontSize: 14 },
  avance: { backgroundColor: colores.fondo, borderRadius: 16, padding: 14, marginTop: 14, gap: 8 },
  filaAvance: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  tituloAvance: { fontSize: 16, fontWeight: '900', color: colores.texto },
  porcentaje: { fontSize: 13, fontWeight: '800', color: colores.rosaOscuro },
  barra: { height: 8, borderRadius: 4, backgroundColor: '#fff', overflow: 'hidden' },
  barraLlena: { height: 8, borderRadius: 4, backgroundColor: colores.rosa },
  cancelar: { color: colores.rojo, fontWeight: '800', fontSize: 13 },
  grilla: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  celda: { width: '23%', aspectRatio: 3 / 4, borderRadius: 12, overflow: 'hidden', backgroundColor: colores.rosaSuave },
  enCola: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colores.borde, backgroundColor: '#fff' },
  miniatura: { width: '100%', height: '100%' },
  miniBarra: { position: 'absolute', left: 6, right: 6, bottom: 6, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,.8)', overflow: 'hidden' },
  miniBarraLlena: { height: 4, backgroundColor: colores.rosa },
  marca: { position: 'absolute', top: 4, right: 4, backgroundColor: '#fff', borderRadius: 9 },
  visor: { flex: 1, backgroundColor: '#000' },
  cabeceraVisor: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingBottom: 8 },
  fechaVisor: { color: '#fff', fontWeight: '800', fontSize: 16 }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
