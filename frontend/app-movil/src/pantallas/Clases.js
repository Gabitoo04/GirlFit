// Clases de los próximos 30 días (semanales y de un solo día): reservar, unirse a la lista de espera o cancelar.
// Sus reservas van primero, con el tiempo: "Empieza en 25 min" o, si ya empezó, una barra con lo que lleva la clase
// (así sabe si aún llega). La reservada se sigue viendo hasta que termina.
// "useEffect" ejecuta código cuando la pantalla aparece (aquí: pedir las clases al servidor) o cuando cambia la cuenta.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { miCuenta } from '../api';
import { Boton, Etiqueta, MensajeError, Tarjeta, fecha } from '../componentes';
import { colores } from '../tema';
import { programarClases } from '../notificaciones';

// Minutos de texto: 90 -> "1 h 30 min"
const textoMin = (n) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ' ' + (n % 60) + ' min' : ''}` : `${n} min`);
const fechaHora = (f, h) => { const [a, m, d] = f.split('-').map(Number); const [hh, mm] = h.split(':').map(Number); return new Date(a, m - 1, d, hh, mm); };

// Cuánto falta para la clase reservada o cuánto lleva (con barra de avance)
function TiempoReserva({ c }) {
  const inicio = fechaHora(c.fecha, c.hora);
  const faltan = Math.ceil((inicio - Date.now()) / 60000);
  if (faltan > 0) {
    const pronto = faltan <= 60;
    return (
      <View style={estilos.tiempo}>
        <Text style={[estilos.tiempoTexto, pronto && { color: colores.rosaOscuro, fontWeight: '700' }]}>
          ⏰ {faltan <= 1 ? 'Empieza en 1 minuto' : faltan < 1440 ? `Empieza en ${textoMin(faltan)}` : `Empieza el ${c.dia.toLowerCase()} ${fecha(c.fecha)}`}
        </Text>
        {pronto ? <View style={estilos.barra}><View style={[estilos.barraLlena, { width: `${Math.round((60 - faltan) / 60 * 100)}%` }]} /></View> : null}
      </View>
    );
  }
  const van = Math.min(c.duracion_min, Math.floor((Date.now() - inicio) / 60000));
  return (
    <View style={estilos.tiempo}>
      <Text style={[estilos.tiempoTexto, { color: colores.verde, fontWeight: '700' }]}>▶ En curso: van {textoMin(van)} de {textoMin(c.duracion_min)}</Text>
      <View style={[estilos.barra, { backgroundColor: colores.verdeSuave }]}><View style={[estilos.barraLlena, { backgroundColor: colores.verde, width: `${Math.round(van / c.duracion_min * 100)}%` }]} /></View>
      <Text style={estilos.gris}>Termina a las {c.hora_fin}. Aún puedes unirte: quedan {textoMin(c.duracion_min - van)}.</Text>
    </View>
  );
}

export default function Clases({ clienteId, datos, recargarAviso }) {
  const [clases, setClases] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(null); // clase que se está reservando o cancelando
  const clasesRef = useRef(null);
  clasesRef.current = clases;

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

  // El tiempo de sus reservas avanza solo; cuando una clase termina se vuelve a pedir la lista
  const [, setTic] = useState(0);
  useEffect(() => {
    const t = setInterval(() => {
      const lista = clasesRef.current || [];
      if (lista.some(c => c.mi_reserva && fechaHora(c.fecha, c.hora).getTime() + c.duracion_min * 60000 <= Date.now())) cargar();
      else setTic(n => n + 1);
    }, 30000);
    return () => clearInterval(t);
  }, [cargar]);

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
      {[...(clases || [])].sort((a, b) => Number(!!(b.mi_reserva && b.mi_reserva.estado === 'Reservada')) - Number(!!(a.mi_reserva && a.mi_reserva.estado === 'Reservada'))).map((c) => {
        const mia = c.mi_reserva;
        const reservada = mia && mia.estado === 'Reservada';
        return (
          <Tarjeta key={c.clase_id + c.fecha}>
            <View style={estilos.cabecera}>
              <Text style={estilos.nombre}>{c.nombre}{c.unica ? <Text style={estilos.especial}>  · Clase especial</Text> : null}</Text>
              {mia ? <Etiqueta texto={mia.estado === 'Reservada' ? 'Reservada' : `En espera #${mia.puesto}`} tipo={mia.estado === 'Reservada' ? 'ok' : 'aviso'} /> : null}
            </View>
            <Text style={estilos.cuando}>{c.dia} {fecha(c.fecha)} · {c.hora} a {c.hora_fin || ''} · {c.duracion_min} min</Text>
            {reservada ? <TiempoReserva c={c} /> : null}
            <Text style={estilos.gris}>{[c.entrenadora, c.sede].filter(Boolean).join(' · ')}</Text>
            <Text style={[estilos.gris, { marginTop: 4 }]}>
              {c.disponibles > 0 ? `${c.disponibles} de ${c.cupos} cupos libres` : `Llena${c.en_espera ? ` · ${c.en_espera} en espera` : ''}`}
            </Text>
            {c.en_curso ? null : mia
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
  gris: { color: colores.gris, fontSize: 14 },
  tiempo: { marginTop: 10, marginBottom: 2 },
  tiempoTexto: { fontSize: 15, color: colores.texto, marginBottom: 6 },
  barra: { height: 10, borderRadius: 10, backgroundColor: colores.rosaSuave, overflow: 'hidden', marginBottom: 6 },
  barraLlena: { height: 10, borderRadius: 10, backgroundColor: colores.rosa }
});
