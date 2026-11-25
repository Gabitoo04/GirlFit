// Mi progreso: "¿Ya entrenaste hoy?" con la duración, cifras del mes y la racha, y el gráfico de las últimas 8 semanas
// (la semana actual en amarillo) y las fotos de progreso (privadas, ver FotosProgreso.js)
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { miCuenta } from '../api';
import { Boton, Cargando, MensajeError, Tarjeta, Text, useAviso } from '../componentes';
import { colores, alCambiarPaleta } from '../tema';
import FotosProgreso from './FotosProgreso';
import Comunidad from './Comunidad';

const DURACIONES = [30, 45, 60, 90];
const semanaCorta = (f) => { const [, m, d] = f.split('-').map(Number); return `${d}/${m}`; };

export default function Progreso({ clienteId, recargarAviso }) {
  const [p, setP] = useState(null);
  const [minutos, setMinutos] = useState(60);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const aviso = useAviso();

  const cargar = useCallback(async () => {
    try { setP(await miCuenta.progreso(clienteId)); setError(''); } catch (e) { setError(e.message); }
  }, [clienteId]);
  useEffect(() => { cargar(); }, [cargar, recargarAviso]);

  async function accion(fn, textoAviso) {
    setCargando(true);
    try { await fn(); await cargar(); if (textoAviso) aviso(textoAviso); } catch (e) { setError(e.message); }
    setCargando(false);
  }

  if (!p && error) return <MensajeError texto={error} />;
  const max = p ? Math.max(3, ...p.semanas.map(s => s.sesiones)) : 1;
  return (
    <Cargando listo={!!p} tipo="progreso">
      {p ? (
        <View>
          <Tarjeta>
            {p.hoy ? (
              <View style={estilos.hecho}>
                <View style={estilos.check}><Ionicons name="checkmark" size={26} color="#fff" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={estilos.pregunta}>¡Entrenaste hoy!</Text>
                  <Text style={estilos.gris}>{p.hoy.minutos} minutos</Text>
                </View>
                <Pressable onPress={() => accion(() => miCuenta.deshacerEntrenamiento(clienteId))} disabled={cargando} hitSlop={8}>
                  <Text style={estilos.deshacer}>{cargando ? 'Deshaciendo…' : 'Deshacer'}</Text>
                </Pressable>
              </View>
            ) : (
              <View>
                <Text style={estilos.pregunta}>¿Ya entrenaste hoy?</Text>
                <View style={estilos.duraciones}>
                  {DURACIONES.map(d => (
                    <Pressable key={d} onPress={() => setMinutos(d)} style={[estilos.duracion, minutos === d && estilos.duracionActiva]} accessibilityRole="radio" accessibilityState={{ checked: minutos === d }}>
                      <Text style={[estilos.textoDuracion, minutos === d && { color: '#fff' }]}>{d} min</Text>
                    </Pressable>
                  ))}
                </View>
                <Boton texto="Hice mi entrenamiento" cargando={cargando} onPress={() => accion(() => miCuenta.marcarEntrenamiento(clienteId, minutos), '¡Bien! Sumaste un entrenamiento')} />
              </View>
            )}
          </Tarjeta>

          <View style={estilos.cifras}>
            <Cifra numero={p.este_mes.sesiones} texto="entrenamientos este mes" />
            <Cifra numero={p.este_mes.minutos} texto="minutos este mes" />
            <Cifra numero={p.racha_semanas} texto={`semana${p.racha_semanas === 1 ? '' : 's'} seguida${p.racha_semanas === 1 ? '' : 's'}`} />
          </View>

          <Tarjeta titulo="Últimas 8 semanas">
            <View style={estilos.grafico}>
              {p.semanas.map((s, i) => {
                const actual = i === p.semanas.length - 1;
                return (
                  <View key={i} style={estilos.columna}>
                    <Text style={estilos.valor}>{s.sesiones || ''}</Text>
                    <View style={[estilos.barra, actual && { backgroundColor: colores.amarillo }, { height: `${Math.max(3, (s.sesiones / max) * 100)}%` }]} />
                    <Text style={[estilos.semana, actual && { color: colores.texto, fontWeight: '800' }]}>{actual ? 'Esta' : semanaCorta(s.inicio)}</Text>
                  </View>
                );
              })}
            </View>
          </Tarjeta>
          <Comunidad clienteId={clienteId} recargarAviso={recargarAviso} />
          <FotosProgreso clienteId={clienteId} recargarAviso={recargarAviso} />
          <MensajeError texto={error} />
        </View>
      ) : null}
    </Cargando>
  );
}

function Cifra({ numero, texto }) {
  return (
    <View style={estilos.cifra}>
      <Text style={estilos.numero}>{numero}</Text>
      <Text style={estilos.textoCifra}>{texto}</Text>
    </View>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  pregunta: { fontSize: 16, fontWeight: '900', color: colores.texto },
  gris: { color: colores.gris, fontSize: 13.5 },
  hecho: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  check: { width: 46, height: 46, borderRadius: 23, backgroundColor: colores.verde, alignItems: 'center', justifyContent: 'center' },
  deshacer: { color: colores.rosa, fontWeight: '800', fontSize: 14 },
  duraciones: { flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  duracion: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colores.fondo },
  duracionActiva: { backgroundColor: colores.rosaOscuro },
  textoDuracion: { color: colores.rosaOscuro, fontWeight: '800' },
  cifras: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  cifra: { flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 14 },
  numero: { fontSize: 26, fontWeight: '900', color: colores.rosaOscuro },
  textoCifra: { fontSize: 12, color: colores.gris },
  grafico: { flexDirection: 'row', alignItems: 'flex-end', height: 150, gap: 6 },
  columna: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  valor: { fontSize: 12, fontWeight: '800', color: colores.rosaOscuro, marginBottom: 2 },
  barra: { width: '80%', maxWidth: 30, backgroundColor: colores.rosaLogo, borderTopLeftRadius: 8, borderTopRightRadius: 8, minHeight: 4 },
  semana: { fontSize: 10, color: colores.gris, marginTop: 4 }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
