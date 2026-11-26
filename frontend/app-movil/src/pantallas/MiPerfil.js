// Mi perfil: foto (la ve ella y el personal de GIRL FIT), colores de la app (paletas), sus datos, términos y
// condiciones, cerrar sesión y eliminar la cuenta (como en Facebook: queda desactivada 30 días; si vuelve a
// ingresar antes, la recupera; después se borran sus datos).
// Se abre tocando el avatar de la cabecera (Principal.js).
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { leerToken, miCuenta } from '../api';
import { API_URL, VERSION } from '../config';
import { Boton, MensajeError, Tarjeta, Text, TextInput, useAviso, useTeclado } from '../componentes';
import { subirArchivo } from '../subidas';
import { colores, alCambiarPaleta, ORDEN_PALETAS, PALETAS, paletaElegida, radio } from '../tema';
import { avisosActivados, cambiarAvisos } from '../notificaciones';

const fechaLarga = (texto) => String(texto || '').slice(0, 10).split('-').reverse().join('/');

// Avatar redondo: la foto si tiene (pedida con su token) o la inicial. Lo usa también la cabecera.
export function Avatar({ datos, tamano = 42, token }) {
  const v = datos && datos.perfil ? datos.perfil.foto_version : null;
  const inicial = String((datos && datos.nombre) || '?').trim().charAt(0).toUpperCase() || '?';
  const redondo = { width: tamano, height: tamano, borderRadius: tamano / 2 };
  if (v && token) {
    return <Image source={{ uri: `${API_URL}/api/publico/mi-cuenta/perfil/foto?cliente=${datos.id}&v=${v}`, headers: { Authorization: `Bearer ${token}` } }}
      style={[redondo, { backgroundColor: colores.rosaSuave }]} accessibilityLabel="Tu foto de perfil" />;
  }
  return (
    <View style={[redondo, { backgroundColor: colores.rosaLogo, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: colores.rosaProfundo, fontWeight: '900', fontSize: tamano * 0.42 }}>{inicial}</Text>
    </View>
  );
}

export default function MiPerfil({ visible, datos, token, alCerrar, actualizar, cambiarPaleta, salir, alEliminar }) {
  const bordes = useSafeAreaInsets();
  const aviso = useAviso();
  const [subiendo, setSubiendo] = useState(false);
  const [eliminando, setEliminando] = useState(false); // ventana para eliminar la cuenta
  const [editando, setEditando] = useState(false); // ventana para cambiar correo y celular
  const paleta = paletaElegida();
  // Avisos del gimnasio (clase nueva, pedido en camino, rutina nueva...): se apagan o prenden aquí
  const [avisos, setAvisos] = useState(true);
  useEffect(() => { avisosActivados().then(setAvisos); }, []);
  async function alternarAvisos(si) {
    setAvisos(si);
    const ok = await cambiarAvisos(si);
    if (si && !ok) {
      setAvisos(false);
      Alert.alert('No se pudieron activar', 'Permite las notificaciones de GIRL FIT en los ajustes del celular y vuelve a intentarlo.');
    }
  }

  async function elegirFoto() {
    const permiso = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) { Alert.alert('Permiso necesario', 'Para elegir tu foto, permite el acceso a tus fotos en los ajustes del celular.'); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8, exif: false });
    if (r.canceled || !r.assets || !r.assets[0]) return;
    setSubiendo(true);
    try {
      await subirArchivo({ uri: r.assets[0].uri, ruta: `/api/publico/mi-cuenta/perfil/foto?cliente=${datos.id}`, tipo: r.assets[0].mimeType || 'image/jpeg' }).promesa;
      await actualizar();
      aviso && aviso('Foto de perfil actualizada');
    } catch (e) {
      Alert.alert('No se pudo subir', e.message || 'Inténtalo de nuevo.');
    } finally { setSubiendo(false); }
  }

  function quitarFoto() {
    Alert.alert('Quitar foto', 'Tu foto dejará de verse en la app y en recepción.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Quitar', style: 'destructive', onPress: async () => {
        try { await miCuenta.quitarFotoPerfil(datos.id); await actualizar(); } catch (e) { Alert.alert('No se pudo quitar', e.message); }
      } }
    ]);
  }

  async function elegirPaleta(id) {
    if (id === paleta) return;
    cambiarPaleta(id); // se ve al instante; se guarda en su cuenta por detrás
    try { await miCuenta.guardarPaleta(datos.id, id); } catch (e) { /* sin internet: queda en este celular */ }
  }

  const abrir = (pagina) => WebBrowser.openBrowserAsync(`${API_URL}/paginaweb/pages/${pagina}.html`, { toolbarColor: colores.rosa, controlsColor: '#ffffff' });
  const tieneFoto = !!(datos.perfil && datos.perfil.foto_version);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={alCerrar}>
      <View style={[estilos.pantalla, { paddingTop: bordes.top }]}>
        <View style={estilos.cabecera}>
          <Text style={estilos.titulo}>Mi perfil</Text>
          <Pressable onPress={alCerrar} hitSlop={10} accessibilityLabel="Cerrar Mi perfil" style={estilos.cerrar}>
            <Ionicons name="close" size={26} color={colores.texto} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: bordes.bottom + 32, gap: 14 }}>
          {/* Foto */}
          <Tarjeta>
            <View style={{ alignItems: 'center', gap: 10 }}>
              <View>
                <Avatar datos={datos} token={token} tamano={104} />
                {subiendo ? <View style={estilos.subiendo}><ActivityIndicator color="#fff" /></View> : null}
              </View>
              <Text style={estilos.nombre}>{datos.nombre}</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Boton texto={tieneFoto ? 'Cambiar foto' : 'Poner foto'} icono="camera-outline" onPress={elegirFoto} cargando={subiendo} textoCargando="Subiendo…" style={{ paddingHorizontal: 18 }} />
                {tieneFoto ? <Boton texto="Quitar" secundario onPress={quitarFoto} style={{ paddingHorizontal: 18 }} /> : null}
              </View>
              <Text style={estilos.nota}>Tu foto la ves tú y el personal de GIRL FIT, para reconocerte en recepción. No se publica.</Text>
            </View>
          </Tarjeta>

          {/* Paletas */}
          <Tarjeta titulo="Colores de tu app">
            <View style={estilos.paletas}>
              {ORDEN_PALETAS.map(id => {
                const p = PALETAS[id];
                const elegida = id === paleta;
                return (
                  <Pressable key={id} onPress={() => elegirPaleta(id)} style={({ pressed }) => [estilos.paleta, elegida && { borderColor: p.rosa }, pressed && { opacity: 0.7 }]}
                    accessibilityRole="radio" accessibilityState={{ checked: elegida }} accessibilityLabel={`Paleta ${p.nombre}`}>
                    <View style={estilos.muestras}>
                      <View style={[estilos.muestra, { backgroundColor: p.rosa }]} />
                      <View style={[estilos.muestra, { backgroundColor: p.rosaLogo }]} />
                      <View style={[estilos.muestra, { backgroundColor: p.fondo, borderWidth: 1, borderColor: p.borde }]} />
                    </View>
                    <Text style={[estilos.nombrePaleta, elegida && { color: p.rosaOscuro, fontWeight: '800' }]}>{p.nombre}</Text>
                    {elegida ? <Ionicons name="checkmark-circle" size={18} color={p.rosa} style={estilos.check} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </Tarjeta>

          {/* Avisos del gimnasio */}
          <Tarjeta titulo="Avisos">
            <View style={estilos.filaAvisos}>
              <View style={{ flex: 1 }}>
                <Text style={estilos.tituloAvisos}>Avisos del gimnasio</Text>
                <Text style={estilos.textoAvisos}>Clases nuevas, cambios en tus reservas, tu pedido en camino y rutinas nuevas.</Text>
              </View>
              <Switch value={avisos} onValueChange={alternarAvisos} trackColor={{ true: colores.rosa, false: colores.separador }} thumbColor="#fff"
                accessibilityLabel="Avisos del gimnasio" />
            </View>
          </Tarjeta>

          {/* Datos */}
          <Tarjeta titulo="Tus datos">
            {[['person-outline', 'Nombre', datos.nombre], ['card-outline', 'DNI', datos.documento || '-'],
              ...(datos.apoderado ? [['people-outline', 'Apoderado', datos.apoderado.nombre], ['mail-outline', 'Correo', datos.apoderado.correo || 'Sin correo']]
                : [['mail-outline', 'Correo', datos.correo || 'Sin correo'], ['call-outline', 'Celular', datos.celular || 'Sin celular']])].map(([icono, k, texto]) => (
              <View key={k} style={estilos.dato}>
                <Ionicons name={icono} size={18} color={colores.rosa} />
                <Text style={estilos.claveDato}>{k}</Text>
                <Text style={estilos.textoDato}>{texto}</Text>
              </View>
            ))}
            {datos.apoderado
              ? <Text style={estilos.nota}>Los datos de contacto son los de tu apoderado. Para cambiarlos, acércate a recepción.</Text>
              : <Boton texto="Cambiar mi correo o celular" secundario onPress={() => setEditando(true)} style={{ marginTop: 8 }} />}
            <Text style={[estilos.nota, { marginTop: 6 }]}>Tu nombre y tu DNI solo se corrigen en recepción.</Text>
          </Tarjeta>

          {/* Legal y sesión */}
          <Tarjeta>
            <Pressable onPress={() => abrir('terminos')} style={estilos.enlace}><Ionicons name="document-text-outline" size={18} color={colores.rosa} /><Text style={estilos.textoEnlace}>Términos y condiciones</Text></Pressable>
            <Pressable onPress={() => abrir('privacidad')} style={estilos.enlace}><Ionicons name="shield-checkmark-outline" size={18} color={colores.rosa} /><Text style={estilos.textoEnlace}>Política de privacidad</Text></Pressable>
            <Pressable onPress={salir} style={estilos.enlace}><Ionicons name="log-out-outline" size={18} color={colores.texto} /><Text style={[estilos.textoEnlace, { color: colores.texto }]}>Cerrar sesión</Text></Pressable>
          </Tarjeta>

          <Pressable onPress={() => setEliminando(true)} style={estilos.eliminar} accessibilityRole="button">
            <Ionicons name="trash-outline" size={16} color={colores.rojo} />
            <Text style={estilos.textoEliminar}>Eliminar mi cuenta</Text>
          </Pressable>
          <Text style={[estilos.nota, { textAlign: 'center' }]}>GIRL FIT · versión {VERSION}</Text>
        </ScrollView>
        <EliminarCuenta visible={eliminando} datos={datos} alCerrar={() => setEliminando(false)} alEliminar={alEliminar} />
        <EditarDatos visible={editando} datos={datos} alCerrar={() => setEditando(false)} alGuardar={() => { setEditando(false); aviso('Datos actualizados'); if (actualizar) actualizar(); }} />
      </View>
    </Modal>
  );
}

// Ventana para cambiar el correo y el celular. Si cambia el correo, le llega un código al correo nuevo para
// confirmar que es suyo (con ese correo entra a Mi cuenta y recupera su contraseña).
function EditarDatos({ visible, datos, alCerrar, alGuardar }) {
  const [correo, setCorreo] = useState('');
  const [celular, setCelular] = useState('');
  const [codigo, setCodigo] = useState('');
  const [paso, setPaso] = useState('datos'); // datos | codigo
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    if (visible) { setCorreo(datos.correo || ''); setCelular(datos.celular || ''); setCodigo(''); setPaso('datos'); setError(''); }
  }, [visible, datos.correo, datos.celular]);
  const limpio = correo.trim().toLowerCase();
  const cambiaCorreo = limpio !== String(datos.correo || '').toLowerCase();
  const correoOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(limpio);
  const celularOk = /^9\d{8}$/.test(celular);

  async function guardar(verificacion) {
    await miCuenta.guardarDatos(datos.id, { correo: limpio, telefono: celular, verificacion });
    alGuardar();
  }
  async function continuar() {
    setError(''); setEnviando(true);
    try {
      if (paso === 'datos') {
        if (cambiaCorreo) { await miCuenta.pedirCodigoCorreo(limpio); setPaso('codigo'); }
        else await guardar();
      } else {
        const v = await miCuenta.verificarCorreo(limpio, codigo);
        await guardar(v.verificacion);
      }
    } catch (e) { setError(e.message || 'No se pudo guardar.'); }
    finally { setEnviando(false); }
  }

  // Android: la ventana sube por encima del teclado (si no, tapaba los campos)
  const teclado = useTeclado(0);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={alCerrar}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[estilos.fondoVentana, Platform.OS === 'android' && { paddingBottom: 20 + teclado.abajo }]}>
        <View style={estilos.ventana}>
          <Text style={estilos.tituloVentana}>{paso === 'datos' ? 'Cambiar mis datos' : 'Revisa tu correo'}</Text>
          {paso === 'datos' ? (
            <>
              <Text style={estilos.etiqueta}>Correo</Text>
              <TextInput value={correo} onChangeText={setCorreo} keyboardType="email-address" autoCapitalize="none" autoComplete="email" style={estilos.campo} placeholder="tu@correo.com" placeholderTextColor={colores.inactivo} />
              <Text style={estilos.notaIzq}>Con este correo entras y recuperas tu contraseña. Si lo cambias, te enviaremos un código para confirmarlo.</Text>
              <Text style={estilos.etiqueta}>Celular</Text>
              <TextInput value={celular} onChangeText={(t) => setCelular(t.replace(/\D/g, '').slice(0, 9))} keyboardType="number-pad" maxLength={9} style={estilos.campo} placeholder="9XXXXXXXX" placeholderTextColor={colores.inactivo} />
            </>
          ) : (
            <>
              <Text style={estilos.textoVentana}>Enviamos un código de 6 números a <Text style={{ fontWeight: '800' }}>{limpio}</Text>. Escríbelo aquí:</Text>
              <TextInput value={codigo} onChangeText={(t) => setCodigo(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} autoComplete="sms-otp"
                style={[estilos.campo, { fontSize: 24, letterSpacing: 8, textAlign: 'center', fontWeight: '800' }]} placeholder="000000" placeholderTextColor={colores.inactivo} />
            </>
          )}
          {error ? <MensajeError texto={error} /> : null}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            <Boton texto={paso === 'codigo' ? 'Atrás' : 'Cancelar'} secundario onPress={paso === 'codigo' ? () => { setPaso('datos'); setError(''); } : alCerrar} style={{ flex: 1 }} />
            <Boton texto={paso === 'codigo' ? 'Confirmar' : cambiaCorreo ? 'Continuar' : 'Guardar'} onPress={continuar} cargando={enviando}
              deshabilitado={paso === 'datos' ? !(correoOk && celularOk) : codigo.length !== 6} style={{ flex: 1 }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Ventana para eliminar la cuenta: explica qué pasa, pide la contraseña y que escriba ELIMINAR
function EliminarCuenta({ visible, datos, alCerrar, alEliminar }) {
  const [clave, setClave] = useState('');
  const [palabra, setPalabra] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { if (!visible) { setClave(''); setPalabra(''); setError(''); } }, [visible]);
  const membresia = datos.membresia && datos.membresia.situacion !== 'Vencida' ? datos.membresia : null;
  const listo = clave.length > 0 && palabra.trim().toUpperCase() === 'ELIMINAR';

  async function confirmar() {
    setError('');
    setEnviando(true);
    try {
      const r = await miCuenta.eliminarCuenta(clave);
      alCerrar();
      const texto = r.tipo === 'apoderado'
        ? 'Se eliminó tu acceso a Mi cuenta. Las cuentas de las menores a tu cargo siguen en el gimnasio; para eliminarlas, acércate a recepción.'
        : `Tu cuenta quedó desactivada y se borrará el ${fechaLarga(r.se_borra_el)}.\n\nSi cambias de opinión, vuelve a ingresar con tu DNI y contraseña antes de esa fecha y la recuperas tal como estaba.`;
      Alert.alert('Cuenta eliminada', texto, [{ text: 'Entendido', onPress: alEliminar }]);
    } catch (e) {
      setError(e.message || 'No se pudo eliminar la cuenta.');
    } finally { setEnviando(false); }
  }

  // Android: la ventana sube por encima del teclado (si no, tapaba los campos)
  const teclado = useTeclado(0);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={alCerrar}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[estilos.fondoVentana, Platform.OS === 'android' && { paddingBottom: 20 + teclado.abajo }]}>
        <View style={estilos.ventana}>
          <Text style={estilos.tituloVentana}>Eliminar mi cuenta</Text>
          <Text style={estilos.textoVentana}>
            Tu cuenta quedará desactivada 30 días. Si vuelves a ingresar antes, la recuperas. Pasado ese plazo se borran tus datos, tus fotos y tu registro de rostro y huella.
          </Text>
          {membresia ? <Text style={[estilos.textoVentana, { color: colores.rojo, fontWeight: '700' }]}>Tienes {membresia.plan} hasta el {fechaLarga(membresia.vence)}: al borrarse la cuenta se pierde, sin devolución.</Text> : null}
          <Text style={estilos.etiqueta}>Tu contraseña</Text>
          <TextInput value={clave} onChangeText={setClave} secureTextEntry autoCapitalize="none" style={estilos.campo} placeholder="Contraseña de Mi cuenta" placeholderTextColor={colores.inactivo} />
          <Text style={estilos.etiqueta}>Escribe ELIMINAR para confirmar</Text>
          <TextInput value={palabra} onChangeText={setPalabra} autoCapitalize="characters" style={estilos.campo} placeholder="ELIMINAR" placeholderTextColor={colores.inactivo} />
          {error ? <MensajeError texto={error} /> : null}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            <Boton texto="Cancelar" secundario onPress={alCerrar} style={{ flex: 1 }} />
            <Boton texto="Eliminar" onPress={confirmar} cargando={enviando} deshabilitado={!listo} style={{ flex: 1, backgroundColor: colores.rojo }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  cabecera: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  titulo: { flex: 1, fontSize: 26, fontWeight: '900', color: colores.texto },
  cerrar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colores.tarjeta, alignItems: 'center', justifyContent: 'center' },
  subiendo: { ...StyleSheet.absoluteFillObject, borderRadius: 52, backgroundColor: 'rgba(0,0,0,.35)', alignItems: 'center', justifyContent: 'center' },
  nombre: { fontSize: 18, fontWeight: '800', color: colores.texto, textAlign: 'center' },
  nota: { fontSize: 12.5, color: colores.gris, textAlign: 'center', lineHeight: 18 },
  paletas: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  filaAvisos: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tituloAvisos: { fontWeight: '800', color: colores.texto, fontSize: 15 },
  textoAvisos: { color: colores.gris, fontSize: 13, marginTop: 2 },
  paleta: { width: '31%', flexGrow: 1, borderWidth: 2, borderColor: colores.separador, borderRadius: 16, padding: 10, alignItems: 'center', gap: 6 },
  muestras: { flexDirection: 'row', gap: 4 },
  muestra: { width: 18, height: 18, borderRadius: 9 },
  nombrePaleta: { fontSize: 12.5, color: colores.texto, fontWeight: '600' },
  check: { position: 'absolute', top: 4, right: 4 },
  dato: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  claveDato: { fontSize: 13.5, color: colores.gris, width: 78 },
  textoDato: { fontSize: 15, color: colores.texto, flexShrink: 1, flex: 1, textAlign: 'right', fontWeight: '700' },
  notaIzq: { fontSize: 12.5, color: colores.gris, lineHeight: 18 },
  enlace: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  textoEnlace: { fontSize: 15, fontWeight: '700', color: colores.rosa },
  eliminar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  textoEliminar: { color: colores.rojo, fontWeight: '700', fontSize: 14.5 },
  fondoVentana: { flex: 1, backgroundColor: 'rgba(0,0,0,.45)', justifyContent: 'center', padding: 20 },
  ventana: { backgroundColor: colores.tarjeta, borderRadius: radio, padding: 20, gap: 8 },
  tituloVentana: { fontSize: 20, fontWeight: '900', color: colores.texto },
  textoVentana: { fontSize: 14, color: colores.texto, lineHeight: 20 },
  etiqueta: { fontSize: 13, fontWeight: '700', color: colores.gris, marginTop: 6 },
  campo: { borderWidth: 1.5, borderColor: colores.borde, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: colores.texto, backgroundColor: '#fff' }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
