// Clases de los próximos 30 días (semanales y de un solo día): reservar, unirse a la lista de espera o cancelar.
// "useEffect" ejecuta código cuando la pantalla aparece (aquí: pedir las clases al servidor) o cuando cambia la cuenta.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { miCuenta } from '../api';
import { Boton, Etiqueta, MensajeError, Tarjeta, fecha } from '../componentes';
import { colores } from '../tema';
import { programarClases } from '../notificaciones';

export default function Clases({ clienteId, datos, recargarAviso }) {
  const [clases, setClases] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(null); // clase que se está reservando o cancelando

  const datosRef = useRef(datos); // solo para el nombre del aviso: no debe volver a pedir las clases
  datosRef.current = datos;
  const cargar = useCallback(async () => {
    try {
      const lista = await miCuenta.clases(clienteId);
      setClases(lista);
      setError('');
      programarClases(clienteId, lista, datosRef.current); // aviso 15 min antes de cada clase reservada
    } catch (e) { setError(e.message); }
  }, [clienteId]);

  useEffect(() => { cargar(); }, [cargar, recargarAviso]);

  async function reservar(c) {
    setOcupado(c.clase_id + c.fecha);
    try {
      await miCuenta.reservar(clienteId, c.clase_id, c.fecha);
      await cargar();
    } catch (e) { Alert.alert('No se pudo reservar', e.message); }
    setOcupado(null);
  }

  function cancelar(c) {
    Alert.alert('¿Cancelar tu reserva?', `${c.nombre} · ${c.dia} ${fecha(c.fecha)} ${c.hora}`, [
      { text: 'No', style: 'cancel' },
      {
        text: 'Sí, cancelar', style: 'destructive', onPress: async () => {
          setOcupado(c.clase_id + c.fecha);
          try { await miCuenta.cancelar(clienteId, c.mi_reserva.id); await cargar(); } catch (e) { Alert.alert('No se pudo cancelar', e.message); }
          setOcupado(null);
        }
      }
    ]);
  }

  if (!clases && !error) return <ActivityIndicator color={colores.rosa} style={{ marginTop: 40 }} />;
  return (
    <View>
      <MensajeError texto={error} />
      {clases && !clases.length ? <Tarjeta titulo="Clases"><Text style={estilos.gris}>No hay clases programadas en los próximos 30 días.</Text></Tarjeta> : null}
      {(clases || []).map((c) => {
        const mia = c.mi_reserva;
        return (
          <Tarjeta key={c.clase_id + c.fecha}>
            <View style={estilos.cabecera}>
              <Text style={estilos.nombre}>{c.nombre}{c.unica ? <Text style={estilos.especial}>  · Clase especial</Text> : null}</Text>
              {mia ? <Etiqueta texto={mia.estado === 'Reservada' ? 'Reservada' : `En espera #${mia.puesto}`} tipo={mia.estado === 'Reservada' ? 'ok' : 'aviso'} /> : null}
            </View>
            <Text style={estilos.cuando}>{c.dia} {fecha(c.fecha)} · {c.hora} · {c.duracion_min} min</Text>
            <Text style={estilos.gris}>{[c.entrenadora, c.sede].filter(Boolean).join(' · ')}</Text>
            <Text style={[estilos.gris, { marginTop: 4 }]}>
              {c.disponibles > 0 ? `${c.disponibles} de ${c.cupos} cupos libres` : `Llena${c.en_espera ? ` · ${c.en_espera} en espera` : ''}`}
            </Text>
            {mia
              ? <Boton texto="Cancelar" secundario onPress={() => cancelar(c)} cargando={ocupado === c.clase_id + c.fecha} />
              : <Boton texto={c.disponibles > 0 ? 'Reservar' : 'Unirme a la espera'} onPress={() => reservar(c)} cargando={ocupado === c.clase_id + c.fecha} />}
          </Tarjeta>
        );
      })}
    </View>
  );
}

const estilos = StyleSheet.create({
  especial: { fontSize: 13, fontWeight: '700', color: colores.ambar },
  cabecera: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  nombre: { fontSize: 18, fontWeight: '800', color: colores.texto, flex: 1 },
  cuando: { fontSize: 15, color: colores.rosaOscuro, fontWeight: '600', marginTop: 4 },
  gris: { color: colores.gris, fontSize: 14 }
});
