// Pantalla de ingreso en dos pasos, igual que Mi cuenta en la web:
//   1) DNI + celular o correo  -> el servidor envía un código al correo registrado
//   2) código de 6 dígitos      -> el servidor devuelve un token que se guarda cifrado en el celular
// "useState" guarda datos que, al cambiar, vuelven a dibujar la pantalla (lo que escribe la clienta, el paso, etc.)
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { miCuenta, guardarToken } from '../api';
import { Boton, MensajeError, Tarjeta } from '../componentes';
import { colores } from '../tema';
import { API_URL } from '../config';

export default function Ingreso({ alIngresar }) {
  const [paso, setPaso] = useState(1);
  const [dni, setDni] = useState('');
  const [contacto, setContacto] = useState('');
  const [codigo, setCodigo] = useState('');
  const [correo, setCorreo] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  async function pedirCodigo() {
    setError('');
    setCargando(true);
    try {
      const r = await miCuenta.pedirCodigo(dni.trim(), contacto.trim());
      setCorreo(r.correo);
      setPaso(2);
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }

  async function entrar() {
    setError('');
    setCargando(true);
    try {
      const datos = await miCuenta.ingresar(dni.trim(), contacto.trim(), codigo.trim());
      await guardarToken(datos.token); // así la próxima vez entra sola
      alIngresar(datos);
    } catch (e) {
      setError(e.message);
      setCargando(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={estilos.contenedor} keyboardShouldPersistTaps="handled">
        <Image source={{ uri: API_URL + '/img/logo-web.png' }} style={estilos.logo} resizeMode="contain" />
        <Text style={estilos.titulo}>Mi cuenta</Text>
        <Text style={estilos.subtitulo}>Tu membresía, tu rutina, tus clases y tu progreso.</Text>

        <Tarjeta>
          {paso === 1 ? (
            <View>
              <Text style={estilos.ayuda}>Escribe tu DNI y el celular o correo que registraste en el gimnasio. Te enviaremos un código a tu correo.</Text>
              <Text style={estilos.etiqueta}>DNI o carné de extranjería</Text>
              <TextInput style={estilos.campo} value={dni} onChangeText={(t) => setDni(t.replace(/[^0-9A-Za-z]/g, '').toUpperCase())}
                maxLength={12} autoCapitalize="characters" keyboardType="default" placeholder="Ej.: 76209532" />
              <Text style={estilos.etiqueta}>Celular o correo</Text>
              <TextInput style={estilos.campo} value={contacto} onChangeText={setContacto} autoCapitalize="none"
                keyboardType="email-address" placeholder="9XXXXXXXX o tu@correo.com" />
              <Boton texto="Enviarme el código" onPress={pedirCodigo} cargando={cargando} deshabilitado={!dni || !contacto} />
            </View>
          ) : (
            <View>
              <Text style={estilos.ayuda}>Enviamos un código de 6 dígitos a <Text style={{ fontWeight: '700' }}>{correo}</Text>.</Text>
              <Text style={estilos.etiqueta}>Código</Text>
              <TextInput style={[estilos.campo, estilos.campoCodigo]} value={codigo} onChangeText={(t) => setCodigo(t.replace(/\D/g, ''))}
                maxLength={6} keyboardType="number-pad" placeholder="000000" autoFocus />
              <Boton texto="Entrar" onPress={entrar} cargando={cargando} deshabilitado={codigo.length !== 6} />
              <Boton texto="Cambiar mis datos" secundario onPress={() => { setPaso(1); setCodigo(''); setError(''); }} />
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
