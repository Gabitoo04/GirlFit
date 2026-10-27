// Rutina asignada por la entrenadora: cada día se abre o se cierra al tocarlo, y cada ejercicio abre su guía
// (fotos de cómo se hace, pasos y músculos), la misma que se ve en la web.
import { useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { miCuenta } from '../api';
import { Boton, MensajeError, Tarjeta, fecha } from '../componentes';
import { colores } from '../tema';
import { API_URL } from '../config';

export default function Rutina({ datos }) {
  const r = datos.rutina;
  const [abierto, setAbierto] = useState(0); // índice del día abierto (-1 = ninguno)
  const [guia, setGuia] = useState(null);    // { nombre, cargando, datos, error } del ejercicio elegido

  async function verGuia(nombre) {
    setGuia({ nombre, cargando: true });
    try {
      setGuia({ nombre, datos: await miCuenta.guiaEjercicio(nombre) });
    } catch (e) {
      setGuia({ nombre, error: 'Este ejercicio todavía no tiene guía con fotos.' });
    }
  }

  if (!r) {
    return (
      <Tarjeta titulo="Rutina">
        <Text style={estilos.gris}>Aún no tienes una rutina asignada. Pídesela a tu entrenadora en el gimnasio.</Text>
      </Tarjeta>
    );
  }
  return (
    <View>
      <Tarjeta titulo="Tu rutina">
        <Text style={estilos.nombre}>{r.nombre}</Text>
        <Text style={estilos.gris}>Desde el {fecha(r.desde)}{r.dias_semana ? ` · ${r.dias_semana} días por semana` : ''}</Text>
        {r.enfoque ? <Text style={[estilos.gris, { marginTop: 4 }]}>Enfoque: {r.enfoque}</Text> : null}
        {r.vence && !r.vencida ? <Text style={[estilos.gris, { marginTop: 4 }]}>Vigente hasta el {fecha(r.vence)}</Text> : null}
        {r.vencida ? (
          <Text style={estilos.vencida}>Tu rutina venció el {fecha(r.vence)}. Pídele a tu entrenadora una nueva para seguir avanzando.</Text>
        ) : null}
        {r.indicaciones ? <Text style={estilos.indicaciones}>{r.indicaciones}</Text> : null}
      </Tarjeta>

      {r.dias ? r.dias.map((d, i) => (
        <Tarjeta key={i}>
          <Pressable onPress={() => setAbierto(abierto === i ? -1 : i)} style={estilos.cabeceraDia}>
            <Text style={estilos.dia}>{d.dia}</Text>
            <Text style={estilos.flecha}>{abierto === i ? '▲' : '▼'}</Text>
          </Pressable>
          {abierto === i ? d.musculos.map((m, j) => (
            <View key={j} style={{ marginTop: 12 }}>
              <Text style={estilos.musculo}>{m.nombre}</Text>
              {m.ejercicios.map((e, k) => (
                <Pressable key={k} onPress={() => verGuia(e)} style={({ pressed }) => [estilos.ejercicio, pressed && { opacity: 0.6 }]}>
                  <Text style={estilos.textoEjercicio}>▶  {e}</Text>
                  <Text style={estilos.verGuia}>Ver guía</Text>
                </Pressable>
              ))}
            </View>
          )) : null}
        </Tarjeta>
      )) : r.texto ? <Tarjeta titulo="Ejercicios"><Text style={estilos.texto}>{r.texto}</Text></Tarjeta> : null}

      {/* Ventana con la guía del ejercicio */}
      <Modal visible={!!guia} animationType="slide" onRequestClose={() => setGuia(null)}>
        <ScrollView contentContainerStyle={estilos.modal}>
          <Text style={estilos.nombre}>{guia && guia.nombre}</Text>
          {guia && guia.cargando ? <ActivityIndicator color={colores.rosa} style={{ marginTop: 30 }} /> : null}
          <MensajeError texto={guia && guia.error} />
          {guia && guia.datos ? (
            <View>
              <Text style={[estilos.gris, { marginTop: 4 }]}>Trabaja: {guia.datos.musculo}{guia.datos.secundarios && guia.datos.secundarios.length ? ` · también ${guia.datos.secundarios.join(', ')}` : ''}</Text>
              {guia.datos.equipo ? <Text style={estilos.gris}>Equipo: {guia.datos.equipo}</Text> : null}
              <View style={estilos.fotos}>
                {(guia.datos.fotos || []).map((f, i) => (
                  <View key={i} style={{ flex: 1 }}>
                    <Image source={{ uri: API_URL + f }} style={estilos.foto} resizeMode="cover" />
                    <Text style={estilos.pieFoto}>{i === 0 ? 'Inicio' : 'Final'}</Text>
                  </View>
                ))}
              </View>
              {(guia.datos.pasos || []).map((p, i) => (
                <View key={i} style={estilos.paso}>
                  <Text style={estilos.numeroPaso}>{i + 1}</Text>
                  <Text style={estilos.textoPaso}>{p}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <Boton texto="Cerrar" secundario onPress={() => setGuia(null)} />
        </ScrollView>
      </Modal>
    </View>
  );
}

const estilos = StyleSheet.create({
  nombre: { fontSize: 20, fontWeight: '800', color: colores.texto },
  gris: { color: colores.gris, fontSize: 14 },
  vencida: { marginTop: 10, backgroundColor: colores.ambarSuave, color: colores.ambar, padding: 10, borderRadius: 10, fontSize: 14, fontWeight: '600' },
  indicaciones: { marginTop: 10, backgroundColor: colores.rosaSuave, color: colores.rosaOscuro, padding: 10, borderRadius: 10, fontSize: 14 },
  cabeceraDia: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dia: { fontSize: 18, fontWeight: '800', color: colores.rosaOscuro },
  flecha: { color: colores.rosa, fontSize: 14 },
  musculo: { fontWeight: '700', fontSize: 15, color: colores.texto, marginBottom: 4 },
  ejercicio: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 9, paddingHorizontal: 10, backgroundColor: colores.fondo, borderRadius: 10, marginTop: 6 },
  textoEjercicio: { fontSize: 15, color: colores.texto, flex: 1 },
  verGuia: { color: colores.rosa, fontWeight: '700', fontSize: 13 },
  texto: { fontSize: 15, color: colores.texto },
  modal: { padding: 22, paddingTop: 50, backgroundColor: colores.fondo, flexGrow: 1 },
  fotos: { flexDirection: 'row', gap: 10, marginVertical: 16 },
  foto: { width: '100%', aspectRatio: 1, borderRadius: 14, backgroundColor: '#fff' },
  pieFoto: { textAlign: 'center', color: colores.gris, fontSize: 12, marginTop: 4 },
  paso: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  numeroPaso: { width: 26, height: 26, borderRadius: 13, backgroundColor: colores.rosa, color: '#fff', textAlign: 'center', lineHeight: 26, fontWeight: '800', overflow: 'hidden' },
  textoPaso: { flex: 1, fontSize: 15, color: colores.texto, lineHeight: 21 }
});
