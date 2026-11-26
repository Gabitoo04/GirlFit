// Renovar la membresía sin salir de la app: elige la membresía, ve desde cuándo empieza y paga con tarjeta o Yape
// en el mismo formulario de Mercado Pago que usa la Tienda (PagoEnLinea). El cobro y el registro son los de Mi cuenta
// en la web (/api/publico/mi-cuenta/renovar). Al aprobarse, el servidor avisa en tiempo real y el Inicio se actualiza.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { miCuenta } from '../api';
import { Boton, MensajeError, fecha, soles, Text } from '../componentes';
import { colores, alCambiarPaleta } from '../tema';
import { PagoEnLinea } from './Tienda';

const diaSiguiente = (f) => { const d = new Date(String(f).slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); }; // fecha AAAA-MM-DD + 1 día

export default function Renovar({ visible, cerrar, datos }) {
  const bordes = useSafeAreaInsets();
  const m = datos.membresia;
  const [planes, setPlanes] = useState(null);
  const [elegido, setElegido] = useState(null);
  const [error, setError] = useState('');
  const [pago, setPago] = useState(null);

  useEffect(() => {
    if (!visible) return;
    setError('');
    setPlanes(null);
    miCuenta.planes().then((p) => {
      setPlanes(p);
      const actual = m && p.find(x => x.nombre === m.plan); // por defecto, la misma que tiene
      setElegido(actual ? actual.id : null);
    }).catch(e => setError(e.message));
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const plan = (planes || []).find(p => p.id === elegido);
  const sigue = m && m.situacion !== 'Vencida'; // la nueva empieza al día siguiente de la que tiene: no pierde días

  function pagar() {
    if (!plan) { setError('Elige una membresía.'); return; }
    setError('');
    setPago({
      url: '/api/publico/mi-cuenta/renovar', cuerpo: { cliente_id: datos.id, plan_id: plan.id },
      monto: Number(plan.precio), concepto: `Renovación ${plan.nombre}`, email: datos.correo || ''
    });
  }

  function finPago(r) {
    setPago(null);
    if (!r || r.cancelado) return;
    if (r.pendiente) {
      Alert.alert('Pago en revisión', (r.datos && (r.datos.mensaje || r.datos.error)) || 'Mercado Pago está revisando tu pago. Te avisaremos por correo.');
      cerrar();
      return;
    }
    if (r.ok) {
      const d = r.datos || {};
      Alert.alert('¡Membresía renovada!', `Vigente del ${fecha(d.inicio)} al ${fecha(d.vence)}.${d.comprobante ? `\nComprobante: ${d.comprobante}` : ''}\n\nSi tienes correo registrado, te enviamos el comprobante.`);
      cerrar();
      return;
    }
    if (!r.mostrado) setError((r.datos && r.datos.error) || 'No se pudo completar el pago. Inténtalo de nuevo.');
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={cerrar}>
      <View style={{ flex: 1, backgroundColor: colores.fondo, paddingTop: bordes.top }}>
        <View style={estilos.cabecera}>
          <Text style={estilos.titulo}>{m ? 'Renovar membresía' : 'Elige tu membresía'}</Text>
          <Pressable onPress={cerrar} hitSlop={10} accessibilityLabel="Cerrar"><Ionicons name="close" size={26} color={colores.texto} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 18 + bordes.bottom }}>
          {planes === null && !error ? <ActivityIndicator color={colores.rosa} style={{ marginTop: 30 }} /> : null}
          {planes && !planes.length ? <Text style={estilos.gris}>Por ahora no hay membresías disponibles en línea. Acércate a recepción.</Text> : null}
          {(planes || []).map(p => {
            const activa = p.id === elegido;
            return (
              <Pressable key={p.id} onPress={() => setElegido(p.id)} style={[estilos.opcion, activa && estilos.opcionActiva]}
                accessibilityRole="radio" accessibilityState={{ checked: activa }}>
                <Ionicons name={activa ? 'radio-button-on' : 'radio-button-off'} size={22} color={activa ? colores.rosa : colores.gris} />
                <View style={{ flex: 1 }}>
                  <Text style={[estilos.nombre, activa && { color: colores.rosaOscuro }]}>{p.nombre}</Text>
                  <Text style={estilos.gris}>{p.duracion_dias ? `${p.duracion_dias} días` : ''}{p.precio_normal ? ' · en oferta' : ''}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  {p.precio_normal ? <Text style={estilos.tachado}>{soles(p.precio_normal)}</Text> : null}
                  <Text style={estilos.precio}>{soles(p.precio)}</Text>
                </View>
              </Pressable>
            );
          })}
          {plan ? (
            <View style={estilos.resumen}>
              <Ionicons name="calendar-outline" size={18} color={colores.rosaOscuro} />
              <Text style={estilos.resumenTexto}>
                {sigue ? `Tu membresía actual sigue vigente hasta el ${fecha(m.vence)}. La nueva se suma a continuación y empieza el ${fecha(diaSiguiente(m.vence))}, así no pierdes ningún día.` : 'Tu nueva membresía empieza hoy.'}
              </Text>
            </View>
          ) : null}
          <MensajeError texto={error} />
          {planes && planes.length ? (
            <Boton texto={plan ? `Pagar ${soles(plan.precio)}` : 'Elige una membresía'} deshabilitado={!plan} onPress={pagar} icono="card-outline" />
          ) : null}
          <Text style={[estilos.gris, { textAlign: 'center', marginTop: 10 }]}>Pagas con tarjeta o Yape aquí mismo, sin salir de la app.</Text>
        </ScrollView>
      </View>
      {pago ? <PagoEnLinea pago={pago} alTerminar={finPago} /> : null}
    </Modal>
  );
}

const crearEstilos = () => StyleSheet.create({
  cabecera: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colores.borde, backgroundColor: '#fff' },
  titulo: { fontSize: 20, fontWeight: '900', color: colores.texto },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderColor: colores.borde, borderRadius: 14, padding: 14, marginBottom: 10, backgroundColor: '#fff' },
  opcionActiva: { borderColor: colores.rosa, backgroundColor: colores.rosaSuave },
  nombre: { fontWeight: '800', color: colores.texto, fontSize: 15 },
  precio: { fontWeight: '900', color: colores.texto, fontSize: 16 },
  tachado: { color: colores.gris, fontSize: 12, textDecorationLine: 'line-through' },
  gris: { color: colores.gris, fontSize: 13 },
  resumen: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: '#fff', borderRadius: 14, padding: 14, marginVertical: 8 },
  resumenTexto: { flex: 1, color: colores.texto, fontSize: 14, lineHeight: 20 }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
