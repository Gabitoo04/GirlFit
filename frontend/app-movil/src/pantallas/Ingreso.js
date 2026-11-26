// Pantalla de ingreso, igual que Mi cuenta en la web:
//   - DNI o correo + contraseña -> el servidor devuelve un token que se guarda cifrado en el celular
//   - Primera vez u olvidó su contraseña: código al correo registrado + contraseña nueva
// "useState" guarda datos que, al cambiar, vuelven a dibujar la pantalla (lo que escribe la clienta, el paso, etc.)
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { miCuenta, guardarToken } from '../api';
import { Boton, MensajeError, Text, TextInput, useTeclado } from '../componentes';
import { colores, alCambiarPaleta } from '../tema';
import { VERSION } from '../config';

// Los campos llevan color de texto fijo: con el celular en modo oscuro, Android pintaba lo escrito en blanco
// sobre el fondo blanco y no se veía nada (ni los puntos de la contraseña ni el texto de ejemplo).
const GRIS_EJEMPLO = '#9AA0A6';

// Campo de texto: borde rosado del logo mientras está en foco
function Campo({ style, ...props }) {
  const [foco, setFoco] = useState(false);
  return <TextInput {...props} placeholderTextColor={GRIS_EJEMPLO} onFocus={() => setFoco(true)} onBlur={() => setFoco(false)} style={[estilos.campo, foco && { borderColor: colores.rosaLogo }, style]} />;
}

// Campo de contraseña con botón Mostrar/Ocultar.
function CampoClave({ value, onChangeText, placeholder, nueva }) {
  const [ver, setVer] = useState(false);
  return (
    <View style={estilos.campoClave}>
      <Campo style={estilos.campoClaveTexto} value={value}
        onChangeText={onChangeText} secureTextEntry={!ver} autoCapitalize="none" autoCorrect={false}
        textContentType={nueva ? 'newPassword' : 'password'} placeholder={placeholder} />
      <Pressable onPress={() => setVer(v => !v)} style={estilos.botonVer} hitSlop={8}
        accessibilityLabel={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
        <Text style={estilos.textoVer}>{ver ? 'Ocultar' : 'Mostrar'}</Text>
      </Pressable>
    </View>
  );
}

// paso: 'entrar' (DNI o correo + contraseña) | 'pedir' (pedir el código) | 'crear' (código + contraseña nueva)
export default function Ingreso({ alIngresar }) {
  const bordes = useSafeAreaInsets(); // espacio de la barra de estado del celular
  const teclado = useTeclado(); // el teclado no tapa "Repite la contraseña" y se puede deslizar
  const [paso, setPaso] = useState('entrar');
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [codigo, setCodigo] = useState('');
  const [nueva, setNueva] = useState('');
  const [nueva2, setNueva2] = useState('');
  const [correo, setCorreo] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  const ir = (p) => { setPaso(p); setError(''); };

  // Ejecuta una acción mostrando "cargando" y el error si falla
  async function accion(fn) {
    setError('');
    setCargando(true);
    try { await fn(); } catch (e) { setError(e.message); }
    setCargando(false);
  }

  async function terminar(datos) {
    await guardarToken(datos.token); // así la próxima vez entra sola
    alIngresar(datos);
  }

  const entrar = () => accion(async () => terminar(await miCuenta.ingresar(usuario.trim(), clave)));
  const pedirCodigo = () => accion(async () => {
    const r = await miCuenta.pedirCodigo(usuario.trim());
    setCorreo(r.correo);
    setCodigo(''); setNueva(''); setNueva2('');
    setPaso('crear');
  });
  const crear = () => accion(async () => {
    if (nueva !== nueva2) throw new Error('Las contraseñas no coinciden.');
    await terminar(await miCuenta.crearClave(usuario.trim(), codigo.trim(), nueva));
  });

  const campoUsuario = (
    <>
      <Text style={estilos.etiqueta}>DNI o correo</Text>
      <Campo value={usuario} onChangeText={setUsuario} autoCapitalize="none" autoCorrect={false}
        keyboardType="email-address" placeholder="12345678 o tu@correo.com" textContentType="username" />
    </>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={teclado.ref} onScroll={teclado.onScroll} scrollEventThrottle={16} keyboardShouldPersistTaps="handled"
        contentContainerStyle={[estilos.contenedor, { paddingTop: bordes.top + 20 }, Platform.OS === 'android' && { paddingBottom: teclado.abajo }]}>
        <Image source={require('../../assets/logo-recortado.png')} style={estilos.logo} resizeMode="contain" accessibilityLabel="GIRL FIT" />
        <Text style={estilos.subtitulo}>Tu membresía, tu rutina, tus clases y tu progreso.</Text>

        <View>
          {paso === 'entrar' && (
            <View>
              <Text style={estilos.ayuda}>Escribe tu DNI o tu correo y tu contraseña. Si eres apoderado de una menor, usa tu DNI.</Text>
              {campoUsuario}
              <Text style={estilos.etiqueta}>Contraseña</Text>
              <CampoClave value={clave} onChangeText={setClave} placeholder="Tu contraseña" />
              <Boton texto="Entrar" textoCargando="Entrando…" onPress={entrar} cargando={cargando} deshabilitado={!usuario || !clave} style={estilos.botonAlto} />
              <Pressable onPress={() => ir('pedir')} hitSlop={8} style={estilos.enlace}>
                <Text style={estilos.textoEnlace}>¿Primera vez o la olvidaste? <Text style={estilos.textoEnlaceFuerte}>Crear contraseña</Text></Text>
              </Pressable>
            </View>
          )}
          {paso === 'pedir' && (
            <View>
              <Text style={estilos.ayuda}>Para confirmar que eres tú, te enviaremos un código al correo que registraste en el gimnasio.</Text>
              {campoUsuario}
              <Boton texto="Enviarme el código" textoCargando="Enviando…" onPress={pedirCodigo} cargando={cargando} deshabilitado={!usuario} style={estilos.botonAlto} />
              <Boton texto="Ya tengo contraseña" secundario onPress={() => ir('entrar')} />
            </View>
          )}
          {paso === 'crear' && (
            <View>
              <Text style={estilos.ayuda}>Enviamos un código de 6 dígitos a <Text style={{ fontWeight: '700' }}>{correo}</Text>.</Text>
              <Text style={estilos.etiqueta}>Código</Text>
              <Campo style={estilos.campoCodigo} value={codigo} onChangeText={(t) => setCodigo(t.replace(/\D/g, ''))}
                maxLength={6} keyboardType="number-pad" placeholder="000000" autoFocus />
              <Text style={estilos.etiqueta}>Nueva contraseña</Text>
              <CampoClave value={nueva} onChangeText={setNueva} nueva placeholder="Al menos 8 caracteres, con letras y números" />
              <Text style={estilos.etiqueta}>Repite la contraseña</Text>
              <CampoClave value={nueva2} onChangeText={setNueva2} nueva />
              <Boton texto="Guardar y entrar" textoCargando="Guardando…" style={estilos.botonAlto} onPress={crear} cargando={cargando} deshabilitado={codigo.length !== 6 || !nueva || !nueva2} />
              <Boton texto="Volver" secundario onPress={() => ir('pedir')} />
            </View>
          )}
          <MensajeError texto={error} />
        </View>
        <Text style={estilos.pie}>Solo tú puedes ver tus datos. Entras una vez y la app te recuerda por 30 días.</Text>
        <Text style={estilos.pie}>Versión {VERSION}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  contenedor: { padding: 22, flexGrow: 1 },
  logo: { width: 190, height: 108, alignSelf: 'center', marginTop: 30 },
  subtitulo: { fontSize: 15, color: colores.gris, textAlign: 'center', marginBottom: 26, marginTop: 10 },
  ayuda: { color: colores.gris, fontSize: 14, marginBottom: 16, lineHeight: 20 },
  etiqueta: { fontWeight: '700', fontSize: 14, color: colores.texto, marginBottom: 6 },
  campo: { color: colores.texto, borderWidth: 1.5, borderColor: colores.borde, borderRadius: 14, padding: 14, fontSize: 16, marginBottom: 14, backgroundColor: '#fff' },
  campoClave: { justifyContent: 'center' },
  campoClaveTexto: { paddingRight: 80 },
  botonVer: { position: 'absolute', right: 14, top: 0, bottom: 14, justifyContent: 'center' },
  textoVer: { color: colores.rosa, fontWeight: '800', fontSize: 14 },
  campoCodigo: { fontSize: 26, letterSpacing: 10, textAlign: 'center' },
  botonAlto: { minHeight: 54, marginTop: 6 },
  enlace: { alignItems: 'center', paddingVertical: 16 },
  textoEnlace: { color: colores.gris, fontSize: 14 },
  textoEnlaceFuerte: { color: colores.rosa, fontWeight: '800' },
  pie: { textAlign: 'center', color: colores.gris, fontSize: 12, marginTop: 4 }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
