// Pantalla de ingreso, igual que Mi cuenta en la web:
//   - DNI o correo + contraseña -> el servidor devuelve un token que se guarda cifrado en el celular
//   - Primera vez u olvidó su contraseña: código al correo registrado + contraseña nueva
// "useState" guarda datos que, al cambiar, vuelven a dibujar la pantalla (lo que escribe la clienta, el paso, etc.)
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { miCuenta, guardarToken } from '../api';
import { Boton, MensajeError, Tarjeta } from '../componentes';
import { colores } from '../tema';
import { API_URL } from '../config';

// paso: 'entrar' (DNI o correo + contraseña) | 'pedir' (pedir el código) | 'crear' (código + contraseña nueva)
export default function Ingreso({ alIngresar }) {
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
      <TextInput style={estilos.campo} value={usuario} onChangeText={setUsuario} autoCapitalize="none" autoCorrect={false}
        keyboardType="email-address" placeholder="76209532 o tu@correo.com" textContentType="username" />
    </>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={estilos.contenedor} keyboardShouldPersistTaps="handled">
        <Image source={{ uri: API_URL + '/img/logo-web.png' }} style={estilos.logo} resizeMode="contain" />
        <Text style={estilos.titulo}>Mi cuenta</Text>
        <Text style={estilos.subtitulo}>Tu membresía, tu rutina, tus clases y tu progreso.</Text>

        <Tarjeta>
          {paso === 'entrar' && (
            <View>
              <Text style={estilos.ayuda}>Escribe tu DNI o tu correo y tu contraseña. Si eres apoderado de una menor, usa tu DNI.</Text>
              {campoUsuario}
              <Text style={estilos.etiqueta}>Contraseña</Text>
              <TextInput style={estilos.campo} value={clave} onChangeText={setClave} secureTextEntry autoCapitalize="none"
                textContentType="password" placeholder="Tu contraseña" />
              <Boton texto="Entrar" onPress={entrar} cargando={cargando} deshabilitado={!usuario || !clave} />
              <Boton texto="¿Primera vez o la olvidaste? Crear contraseña" secundario onPress={() => ir('pedir')} />
            </View>
          )}
          {paso === 'pedir' && (
            <View>
              <Text style={estilos.ayuda}>Para confirmar que eres tú, te enviaremos un código al correo que registraste en el gimnasio.</Text>
              {campoUsuario}
              <Boton texto="Enviarme el código" onPress={pedirCodigo} cargando={cargando} deshabilitado={!usuario} />
              <Boton texto="Ya tengo contraseña" secundario onPress={() => ir('entrar')} />
            </View>
          )}
          {paso === 'crear' && (
            <View>
              <Text style={estilos.ayuda}>Enviamos un código de 6 dígitos a <Text style={{ fontWeight: '700' }}>{correo}</Text>.</Text>
              <Text style={estilos.etiqueta}>Código</Text>
              <TextInput style={[estilos.campo, estilos.campoCodigo]} value={codigo} onChangeText={(t) => setCodigo(t.replace(/\D/g, ''))}
                maxLength={6} keyboardType="number-pad" placeholder="000000" autoFocus />
              <Text style={estilos.etiqueta}>Nueva contraseña</Text>
              <TextInput style={estilos.campo} value={nueva} onChangeText={setNueva} secureTextEntry autoCapitalize="none"
                textContentType="newPassword" placeholder="Al menos 8 caracteres, con letras y números" />
              <Text style={estilos.etiqueta}>Repite la contraseña</Text>
              <TextInput style={estilos.campo} value={nueva2} onChangeText={setNueva2} secureTextEntry autoCapitalize="none"
                textContentType="newPassword" />
              <Boton texto="Guardar y entrar" onPress={crear} cargando={cargando} deshabilitado={codigo.length !== 6 || !nueva || !nueva2} />
              <Boton texto="Volver" secundario onPress={() => ir('pedir')} />
            </View>
          )}
          <MensajeError texto={error} />
        </Tarjeta>
        <Text style={estilos.pie}>Solo tú puedes ver tus datos. Entras una vez y la app te recuerda por 30 días.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const estilos = StyleSheet.create({
  contenedor: { padding: 20, paddingTop: 30 },
  logo: { width: 170, height: 90, alignSelf: 'center' },
  titulo: { fontSize: 30, fontWeight: '900', textAlign: 'center', color: colores.texto, marginTop: 10, textTransform: 'uppercase' },
  subtitulo: { fontSize: 15, color: colores.gris, textAlign: 'center', marginBottom: 20, marginTop: 4 },
  ayuda: { color: colores.gris, fontSize: 14, marginBottom: 14, lineHeight: 20 },
  etiqueta: { fontWeight: '600', fontSize: 14, color: colores.texto, marginBottom: 6 },
  campo: { borderWidth: 1, borderColor: '#E3CFD8', borderRadius: 12, padding: 12, fontSize: 16, marginBottom: 12, backgroundColor: '#fff' },
  campoCodigo: { fontSize: 26, letterSpacing: 10, textAlign: 'center' },
  pie: { textAlign: 'center', color: colores.gris, fontSize: 12, marginTop: 4 }
});
