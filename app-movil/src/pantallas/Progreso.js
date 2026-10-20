// Mi progreso: botón "Hice mi entrenamiento", cifras del mes, racha de semanas y gráfico de las últimas 8 semanas
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { miCuenta } from '../api';
import { Boton, Etiqueta, MensajeError, Tarjeta } from '../componentes';
import { colores } from '../tema';

const DURACIONES = [30, 45, 60, 90];
const semanaCorta = (f) => { const [, m, d] = f.split('-').map(Number); return `${d}/${m}`; };

export default function Progreso({ clienteId, recargarAviso }) {
  const [p, setP] = useState(null);
  const [minutos, setMinutos] = useState(60);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try { setP(await miCuenta.progreso(clienteId)); setError(''); } catch (e) { setError(e.message); }
  }, [clienteId]);
  useEffect(() => { cargar(); }, [cargar, recargarAviso]);

  async function accion(fn) {
    setCargando(true);
    try { await fn(); await cargar(); } catch (e) { setError(e.message); }
    setCargando(false);
  }

  if (!p) return error ? <MensajeError texto={error} /> : <ActivityIndicator color={colores.rosa} style={{ marginTop: 40 }} />;
  const max = Math.max(3, ...p.semanas.map(s => s.sesiones));
  return (
    <View>
      <Tarjeta titulo="Hoy">
        {p.hoy ? (
          <View>
            <Etiqueta texto={`Entrenaste hoy · ${p.hoy.minutos} min`} tipo="ok" />
            <Boton texto="Deshacer" secundario cargando={cargando} onPress={() => accion(() => miCuenta.deshacerEntrenamiento(clienteId))} />
          </View>
        ) : (
          <View>
            <Text style={estilos.pregunta}>¿Ya entrenaste hoy?</Text>
            <View style={estilos.duraciones}>
              {DURACIONES.map(d => (
                <Pressable key={d} onPress={() => setMinutos(d)} style={[estilos.duracion, minutos === d && estilos.duracionActiva]}>
                  <Text style={[estilos.textoDuracion, minutos === d && { color: '#fff' }]}>{d} min</Text>
                </Pressable>
              ))}
            </View>
            <Boton texto="Hice mi entrenamiento" cargando={cargando} onPress={() => accion(() => miCuenta.marcarEntrenamiento(clienteId, minutos))} />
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
          {p.semanas.map((s, i) => (
            <View key={i} style={estilos.columna}>
              <Text style={estilos.valor}>{s.sesiones || ''}</Text>
              <View style={[estilos.barra, { height: `${Math.max(3, (s.sesiones / max) * 100)}%` }]} />
              <Text style={estilos.semana}>{semanaCorta(s.inicio)}</Text>
            </View>
          ))}
        </View>
      </Tarjeta>
      <MensajeError texto={error} />
    </View>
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

const estilos = StyleSheet.create({
  pregunta: { fontSize: 17, fontWeight: '700', color: colores.texto },
  duraciones: { flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  duracion: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5, borderColor: colores.rosa },
  duracionActiva: { backgroundColor: colores.rosa },
  textoDuracion: { color: colores.rosa, fontWeight: '700' },
  cifras: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  cifra: { flex: 1, backgroundColor: '#fff', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: colores.borde },
  numero: { fontSize: 26, fontWeight: '900', color: colores.rosaOscuro },
  textoCifra: { fontSize: 12, color: colores.gris },
  grafico: { flexDirection: 'row', alignItems: 'flex-end', height: 150, gap: 6 },
  columna: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  valor: { fontSize: 12, fontWeight: '700', color: colores.rosaOscuro, marginBottom: 2 },
  barra: { width: '80%', maxWidth: 30, backgroundColor: colores.rosa, borderTopLeftRadius: 8, borderTopRightRadius: 8, minHeight: 4 },
  semana: { fontSize: 10, color: colores.gris, marginTop: 4 }
});
