// Clases de los próximos 30 días (semanales y de un solo día): reservar, unirse a la lista de espera o cancelar.
// Arriba, una tira con los días que tienen clases (un punto marca los días con una reserva suya); abajo, las clases
// del día elegido con su barra de cupos. En una reservada se ve el tiempo: "Empieza en 25 min" o, si ya empezó, una
// barra con lo que lleva la clase (así sabe si aún llega). La reservada se sigue viendo hasta que termina.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { miCuenta } from '../api';
import { Boton, Cargando, Etiqueta, MensajeError, Tarjeta, fecha, Text, useAviso } from '../componentes';
import { colores, alCambiarPaleta } from '../tema';
import { programarClases } from '../notificaciones';

// Minutos de texto: 90 -> "1 h 30 min"
const textoMin = (n) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ' ' + (n % 60) + ' min' : ''}` : `${n} min`);
const fechaHora = (f, h) => { const [a, m, d] = f.split('-').map(Number); const [hh, mm] = h.split(':').map(Number); return new Date(a, m - 1, d, hh, mm); };
const CORTOS = { Lunes: 'Lun', Martes: 'Mar', 'Miércoles': 'Mié', Jueves: 'Jue', Viernes: 'Vie', 'Sábado': 'Sáb', Domingo: 'Dom' };
const reservada = (c) => !!(c.mi_reserva && c.mi_reserva.estado === 'Reservada');

// Cuánto falta para la clase reservada o cuánto lleva (con barra de avance)
function TiempoReserva({ c }) {
  const inicio = fechaHora(c.fecha, c.hora);
  const faltan = Math.ceil((inicio - Date.now()) / 60000);
  if (faltan > 0) {
    const pronto = faltan <= 60;
    return (
      <View style={estilos.tiempo}>
        <View style={estilos.filaTiempo}>
          <Ionicons name="flash" size={16} color={pronto ? colores.rosaOscuro : colores.ambar} />
          <Text style={[estilos.tiempoTexto, pronto && { color: colores.rosaOscuro }]}>
            {faltan <= 1 ? 'Empieza en 1 minuto' : faltan < 1440 ? `Empieza en ${textoMin(faltan)}` : `Empieza el ${c.dia.toLowerCase()} ${fecha(c.fecha)}`}
          </Text>
        </View>
        {pronto ? <View style={estilos.barra}><View style={[estilos.barraLlena, { width: `${Math.round((60 - faltan) / 60 * 100)}%` }]} /></View> : null}
      </View>
    );
  }
  const van = Math.min(c.duracion_min, Math.floor((Date.now() - inicio) / 60000));
  return (
    <View style={estilos.tiempo}>
      <View style={estilos.filaTiempo}>
        <Ionicons name="play-circle" size={16} color={colores.verde} />
        <Text style={[estilos.tiempoTexto, { color: colores.verde }]}>En curso: van {textoMin(van)} de {textoMin(c.duracion_min)}</Text>
      </View>
      <View style={[estilos.barra, { backgroundColor: colores.verdeSuave }]}><View style={[estilos.barraLlena, { backgroundColor: colores.verde, width: `${Math.round(van / c.duracion_min * 100)}%` }]} /></View>
      <Text style={estilos.gris}>Termina a las {c.hora_fin}. Aún puedes unirte: quedan {textoMin(c.duracion_min - van)}.</Text>
    </View>
  );
}

export default function Clases({ clienteId, datos, recargarAviso }) {
  const [clases, setClases] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(null); // clase que se está reservando o cancelando
  const [dia, setDia] = useState(null);         // fecha elegida en la tira
  const aviso = useAviso();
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
      aviso(c.disponibles > 0 ? 'Clase reservada' : 'Te uniste a la lista de espera');
    } catch (e) { Alert.alert('No se pudo reservar', e.message); }
    setOcupado(null);
  }

  function cancelar(c) {
    Alert.alert('¿Cancelar tu reserva?', `${c.nombre} · ${c.dia} ${fecha(c.fecha)} ${c.hora}`, [
      { text: 'No', style: 'cancel' },
      {
        text: 'Sí, cancelar', style: 'destructive', onPress: async () => {
          setOcupado(c.clase_id + c.fecha);
          try { await miCuenta.cancelar(clienteId, c.mi_reserva.id); await cargar(); aviso('Reserva cancelada'); } catch (e) { Alert.alert('No se pudo cancelar', e.message); }
          setOcupado(null);
        }
      }
    ]);
  }

  // Días con clases (en orden); el elegido sigue igual al recargar, y si ya no tiene clases pasa al primero
  const dias = [];
  for (const c of clases || []) if (!dias.some(d => d.fecha === c.fecha)) dias.push({ fecha: c.fecha, dia: c.dia });
  dias.sort((a, b) => a.fecha.localeCompare(b.fecha));
  const elegido = dias.some(d => d.fecha === dia) ? dia : (dias[0] || {}).fecha;
  const delDia = (clases || []).filter(c => c.fecha === elegido).sort((a, b) => a.hora.localeCompare(b.hora));

  if (error && !clases) return <MensajeError texto={error} />;
  return (
    <Cargando listo={!!clases} tipo="clases">
      <MensajeError texto={error} />
      {clases && !clases.length ? <Tarjeta titulo="Clases"><Text style={estilos.gris}>No hay clases programadas en los próximos 30 días.</Text></Tarjeta> : null}
      {dias.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.tira}>
          {dias.map(d => {
            const activo = d.fecha === elegido;
            const conReserva = (clases || []).some(c => c.fecha === d.fecha && reservada(c));
            return (
              <Pressable key={d.fecha} onPress={() => setDia(d.fecha)} style={[estilos.dia, activo && estilos.diaActivo]} accessibilityRole="tab" accessibilityState={{ selected: activo }} accessibilityLabel={`${d.dia} ${fecha(d.fecha)}`}>
                <Text style={[estilos.diaCorto, activo && { color: colores.crema }]}>{CORTOS[d.dia] || d.dia.slice(0, 3)}</Text>
                <Text style={[estilos.diaNumero, activo && { color: '#fff' }]}>{Number(d.fecha.slice(8, 10))}</Text>
                {conReserva ? <View style={[estilos.punto, activo && { backgroundColor: colores.amarillo }]} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {delDia.map((c) => {
        const mia = c.mi_reserva;
        const ocupados = Math.max(0, c.cupos - c.disponibles);
        return (
          <Tarjeta key={c.clase_id + c.fecha}>
            <View style={estilos.cabecera}>
              <Text style={estilos.nombre}>{c.nombre}{c.unica ? <Text style={estilos.especial}>  · Clase especial</Text> : null}</Text>
              {mia ? <Etiqueta texto={mia.estado === 'Reservada' ? 'Reservada' : `En espera #${mia.puesto}`} tipo={mia.estado === 'Reservada' ? 'ok' : 'aviso'} /> : null}
            </View>
            <Text style={estilos.cuando}>{c.hora} a {c.hora_fin || ''} · {c.duracion_min} min</Text>
            {reservada(c) ? <TiempoReserva c={c} /> : null}
            <Text style={[estilos.gris, { marginTop: 4 }]}>{[c.entrenadora, c.sede].filter(Boolean).join(' · ')}</Text>
            <View style={estilos.ocupacion}><View style={[estilos.ocupacionLlena, { width: `${Math.round(Math.min(1, ocupados / Math.max(1, c.cupos)) * 100)}%` }]} /></View>
            <Text style={estilos.grisChico}>
              {c.disponibles > 0 ? `${c.disponibles} de ${c.cupos} libres` : `Llena${c.en_espera ? ` · ${c.en_espera} en espera` : ''}`}
            </Text>
            {c.en_curso ? null : mia
              ? <Boton texto="Cancelar" secundario onPress={() => cancelar(c)} cargando={ocupado === c.clase_id + c.fecha} />
              : <Boton texto={c.disponibles > 0 ? 'Reservar' : 'Unirme a la espera'} onPress={() => reservar(c)} cargando={ocupado === c.clase_id + c.fecha} />}
          </Tarjeta>
        );
      })}
    </Cargando>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  tira: { gap: 8, paddingBottom: 12 },
  dia: { width: 54, height: 64, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  diaActivo: { backgroundColor: colores.texto },
  diaCorto: { fontSize: 12, fontWeight: '700', color: colores.gris },
  diaNumero: { fontSize: 18, fontWeight: '900', color: colores.texto },
  punto: { position: 'absolute', bottom: 7, width: 6, height: 6, borderRadius: 3, backgroundColor: colores.rosaLogo },
  especial: { fontSize: 13, fontWeight: '700', color: colores.ambar },
  cabecera: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  nombre: { fontSize: 17, fontWeight: '900', color: colores.texto, flex: 1 },
  cuando: { fontSize: 14.5, color: colores.rosaOscuro, fontWeight: '700', marginTop: 4 },
  gris: { color: colores.gris, fontSize: 13.5 },
  grisChico: { color: colores.gris, fontSize: 12.5, marginTop: 4 },
  tiempo: { marginTop: 10, marginBottom: 2 },
  filaTiempo: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  tiempoTexto: { fontSize: 14, color: colores.ambar, fontWeight: '800' },
  barra: { height: 8, borderRadius: 4, backgroundColor: colores.rosaSuave, overflow: 'hidden', marginBottom: 6 },
  barraLlena: { height: 8, borderRadius: 4, backgroundColor: colores.rosa },
  ocupacion: { height: 6, borderRadius: 3, backgroundColor: colores.rosaSuave, overflow: 'hidden', marginTop: 12 },
  ocupacionLlena: { height: 6, borderRadius: 3, backgroundColor: colores.rosaLogo }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
