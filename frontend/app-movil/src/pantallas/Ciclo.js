// Rutina según el ciclo (arriba de la Rutina): la socia anota cuándo le llega el periodo y ve en qué fase está, la
// intensidad que le conviene hoy e ideas para entrenar. Datos de salud: solo los ve ella; puede borrarlos cuando quiera.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { miCuenta } from '../api';
import { Boton, MensajeError, Tarjeta, Text, useAviso } from '../componentes';
import { colores, alCambiarPaleta } from '../tema';

// Colores fijos por fase (no cambian con la paleta: tienen significado)
const COLOR = { menstrual: '#D9466B', folicular: '#E8892B', ovulatoria: '#C99A06', lutea: '#7B61B8' };
const SUAVE = { menstrual: '#FCE8EE', folicular: '#FDF0E2', ovulatoria: '#FBF3D5', lutea: '#EFEAF8' };
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const aFecha = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const corta = (f) => { const [a, m, d] = f.split('-').map(Number); return `${DIAS[new Date(a, m - 1, d).getDay()]} ${d}/${m}`; };

// Últimos 45 días para elegir cuándo empezó (Hoy, Ayer, lun 23/11...)
function ElegirDia({ valor, alElegir }) {
  const dias = useMemo(() => Array.from({ length: 45 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - i); return aFecha(d); }), []);
  return (
    <View style={estilos.chips}>
      {dias.map((f, i) => (
        <Pressable key={f} onPress={() => alElegir(f)} style={[estilos.chip, valor === f && estilos.chipActivo]} accessibilityRole="button" accessibilityState={{ selected: valor === f }}>
          <Text style={[estilos.textoChip, valor === f && { color: '#fff' }]}>{i === 0 ? 'Hoy' : i === 1 ? 'Ayer' : corta(f)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Contador({ valor, min, max, alCambiar, unidad }) {
  return (
    <View style={estilos.contador}>
      <Pressable onPress={() => alCambiar(Math.max(min, valor - 1))} style={estilos.botonContador} hitSlop={6} accessibilityLabel="Menos"><Ionicons name="remove" size={20} color={colores.rosa} /></Pressable>
      <Text style={estilos.valorContador}>{valor} {unidad}</Text>
      <Pressable onPress={() => alCambiar(Math.min(max, valor + 1))} style={estilos.botonContador} hitSlop={6} accessibilityLabel="Más"><Ionicons name="add" size={20} color={colores.rosa} /></Pressable>
    </View>
  );
}

// Ventana para activarlo, anotar el periodo o ajustar
function Ventana({ modo, d, clienteId, cerrar, alGuardar }) {
  const bordes = useSafeAreaInsets();
  const [inicio, setInicio] = useState(modo === 'ajustes' ? null : aFecha(new Date()));
  const [ciclo, setCiclo] = useState(d.duracion_ciclo || 28);
  const [periodo, setPeriodo] = useState(d.duracion_periodo || 5);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const lim = d.limites || { ciclo: { min: 21, max: 45 }, periodo: { min: 2, max: 10 } };
  const titulo = { activar: 'Entrena según tu ciclo', periodo: 'Me llegó el periodo', ajustes: 'Ajustes de tu ciclo' }[modo];

  const guardar = async () => {
    setGuardando(true); setError('');
    try {
      const r = modo === 'periodo' ? await miCuenta.registrarPeriodo(clienteId, inicio)
        : await miCuenta.guardarCiclo(clienteId, { duracion_ciclo: ciclo, duracion_periodo: periodo, ...(modo === 'activar' && inicio ? { inicio } : {}) });
      alGuardar(r, modo);
    } catch (e) { setError(e.message); } finally { setGuardando(false); }
  };
  const quitar = (f) => Alert.alert('Quitar registro', `¿Quitar el periodo del ${corta(f)}?`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Quitar', style: 'destructive', onPress: async () => { try { alGuardar(await miCuenta.quitarPeriodo(clienteId, f), 'quitar'); } catch (e) { setError(e.message); } } }
  ]);
  const borrar = () => Alert.alert('Dejar de usarlo', 'Se borran tus registros del ciclo para siempre. ¿Continuar?', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Borrar', style: 'destructive', onPress: async () => { try { alGuardar(await miCuenta.borrarCiclo(clienteId), 'borrar'); } catch (e) { setError(e.message); } } }
  ]);

  return (
    <Modal visible animationType="slide" onRequestClose={cerrar}>
      <View style={{ flex: 1, backgroundColor: colores.fondo, paddingTop: bordes.top }}>
        <View style={estilos.cabeceraModal}>
          <Text style={estilos.tituloModal}>{titulo}</Text>
          <Pressable onPress={cerrar} hitSlop={10} accessibilityLabel="Cerrar"><Ionicons name="close" size={26} color={colores.texto} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 + bordes.bottom }}>
          {modo === 'activar' ? <Text style={[estilos.texto, { marginBottom: 12 }]}>Te decimos qué intensidad te conviene cada día. <Text style={estilos.negrita}>Solo lo ves tú</Text>: el gimnasio no ve estos datos.</Text> : null}
          {modo !== 'ajustes' ? (
            <Tarjeta titulo={modo === 'activar' ? '¿Cuándo empezó tu último periodo?' : '¿Qué día empezó?'}>
              <ElegirDia valor={inicio} alElegir={setInicio} />
              {modo === 'activar' ? (
                <Pressable onPress={() => setInicio(null)} style={[estilos.chip, { alignSelf: 'flex-start', marginTop: 8 }, inicio === null && estilos.chipActivo]}>
                  <Text style={[estilos.textoChip, inicio === null && { color: '#fff' }]}>No me acuerdo (lo anoto cuando llegue)</Text>
                </Pressable>
              ) : null}
            </Tarjeta>
          ) : null}
          {modo !== 'periodo' ? (
            <Tarjeta titulo="Tu ciclo">
              <Text style={estilos.gris}>¿Cada cuántos días te llega? (si no sabes, deja 28)</Text>
              <Contador valor={ciclo} min={lim.ciclo.min} max={lim.ciclo.max} alCambiar={setCiclo} unidad="días" />
              <Text style={[estilos.gris, { marginTop: 10 }]}>¿Cuántos días te dura?</Text>
              <Contador valor={periodo} min={lim.periodo.min} max={lim.periodo.max} alCambiar={setPeriodo} unidad="días" />
              {d.aprendido ? <Text style={[estilos.gris, { marginTop: 10 }]}>Con tus registros, tu ciclo dura unos {d.ciclo_promedio} días: usamos ese número.</Text> : null}
            </Tarjeta>
          ) : null}
          {modo === 'ajustes' && d.registros && d.registros.length ? (
            <Tarjeta titulo="Tus últimos periodos">
              {d.registros.map(f => (
                <View key={f} style={estilos.filaRegistro}>
                  <Text style={estilos.texto}>{corta(f)}</Text>
                  <Pressable onPress={() => quitar(f)} hitSlop={8}><Text style={estilos.quitar}>Quitar</Text></Pressable>
                </View>
              ))}
            </Tarjeta>
          ) : null}
          <MensajeError texto={error} />
          <Boton texto={modo === 'activar' ? 'Activar' : 'Guardar'} onPress={guardar} cargando={guardando} />
          {modo === 'ajustes' ? (
            <Pressable onPress={borrar} style={estilos.borrar}><Ionicons name="trash-outline" size={16} color="#B3261E" /><Text style={estilos.textoBorrar}>Dejar de usarlo y borrar mis datos</Text></Pressable>
          ) : null}
          <Text style={[estilos.gris, { marginTop: 14, fontSize: 12.5 }]}>{d.aviso}</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

export default function Ciclo({ clienteId, recargarAviso }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [ventana, setVentana] = useState(null);
  const [verIdeas, setVerIdeas] = useState(false);
  const aviso = useAviso();
  const cargar = useCallback(async () => {
    try { setD(await miCuenta.ciclo(clienteId)); setError(''); } catch (e) { setError(e.message); }
  }, [clienteId]);
  useEffect(() => { cargar(); }, [cargar, recargarAviso]);

  if (!d) return error ? <MensajeError texto={error} /> : null;
  const alGuardar = (r, modo) => {
    setD(r); setVentana(null);
    aviso({ activar: 'Listo: tu rutina sigue tu ciclo', periodo: 'Periodo anotado', ajustes: 'Ajustes guardados', quitar: 'Registro quitado', borrar: 'Se borraron tus datos del ciclo' }[modo]);
  };
  const v = ventana ? <Ventana modo={ventana} d={d} clienteId={clienteId} cerrar={() => setVentana(null)} alGuardar={alGuardar} /> : null;

  if (!d.activo) {
    return (
      <Pressable onPress={() => setVentana('activar')} style={({ pressed }) => [estilos.invitar, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        <View style={[estilos.circulo, { backgroundColor: COLOR.menstrual }]}><Ionicons name="flower-outline" size={22} color="#fff" /></View>
        <View style={{ flex: 1 }}>
          <Text style={estilos.negrita}>Entrena según tu ciclo</Text>
          <Text style={estilos.gris}>Te decimos qué intensidad te conviene cada día. Solo lo ves tú.</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colores.rosa} />
        {v}
      </Pressable>
    );
  }

  const f = d.fase;
  if (!f) {
    return (
      <Tarjeta titulo="Tu ciclo">
        <Text style={estilos.gris}>Anota el día en que te llegue el periodo y te mostramos tu fase.</Text>
        <Boton texto="Me llegó el periodo" icono="water-outline" onPress={() => setVentana('periodo')} />
        <Pressable onPress={() => setVentana('ajustes')} style={{ alignSelf: 'center', marginTop: 8 }}><Text style={estilos.quitar}>Ajustes</Text></Pressable>
        {v}
      </Tarjeta>
    );
  }
  const total = d.tramos.reduce((s, t) => s + (t.hasta - t.desde + 1), 0);
  return (
    <View style={[estilos.tarjeta, { borderColor: SUAVE[f.clave] }]}>
      <View style={estilos.fila}>
        <View style={[estilos.circulo, { backgroundColor: COLOR[f.clave] }]}><Text style={estilos.numeroDia}>{d.dia}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={estilos.titulo}>{f.nombre}</Text>
          <Text style={estilos.gris}>Día {d.dia_real} de tu ciclo</Text>
        </View>
        <View style={[estilos.pastilla, { backgroundColor: SUAVE[f.clave] }]}>
          <Text style={[estilos.textoPastilla, { color: COLOR[f.clave] }]}>Intensidad {f.intensidad.toLowerCase()}</Text>
        </View>
      </View>

      {/* Barra del ciclo con sus fases y el día de hoy */}
      <View style={estilos.barra}>
        {d.tramos.map(t => <View key={t.clave} style={{ flex: t.hasta - t.desde + 1, backgroundColor: t.clave === f.clave ? COLOR[t.clave] : SUAVE[t.clave] }} />)}
        <View style={[estilos.marca, { left: `${Math.min(99, ((d.dia - 0.5) * 100) / total)}%` }]} />
      </View>

      <Text style={[estilos.texto, { marginTop: 10 }]}>{f.consejo}</Text>
      <Pressable onPress={() => setVerIdeas(!verIdeas)} style={estilos.verIdeas} accessibilityRole="button">
        <Text style={estilos.quitar}>{verIdeas ? 'Ocultar ideas' : 'Ideas para hoy'}</Text>
        <Ionicons name={verIdeas ? 'chevron-up' : 'chevron-down'} size={16} color={colores.rosa} />
      </Pressable>
      {verIdeas ? f.ideas.map(x => (
        <View key={x} style={estilos.idea}><Ionicons name="checkmark-circle" size={18} color={COLOR[f.clave]} /><Text style={[estilos.texto, { flex: 1 }]}>{x}</Text></View>
      )) : null}

      <Text style={[estilos.gris, { marginTop: 8 }]}>
        {d.retraso ? `Tu periodo podría llegar en cualquier momento (${d.retraso} ${d.retraso === 1 ? 'día' : 'días'} después de lo esperado). Anótalo cuando empiece.`
          : `Próximo periodo: aprox. el ${corta(d.proximo_periodo)}${d.dias_para_proximo ? ` (en ${d.dias_para_proximo} ${d.dias_para_proximo === 1 ? 'día' : 'días'})` : ''}.`}
      </Text>
      <View style={estilos.acciones}>
        <Pressable onPress={() => setVentana('periodo')} style={estilos.accion} accessibilityRole="button"><Ionicons name="water-outline" size={17} color={colores.rosa} /><Text style={estilos.quitar}>Me llegó el periodo</Text></Pressable>
        <Pressable onPress={() => setVentana('ajustes')} style={estilos.accion} accessibilityRole="button"><Ionicons name="options-outline" size={17} color={colores.rosa} /><Text style={estilos.quitar}>Ajustes</Text></Pressable>
      </View>
      {v}
    </View>
  );
}

const crearEstilos = () => StyleSheet.create({
  tarjeta: { backgroundColor: '#fff', borderRadius: 20, padding: 16, marginBottom: 14, borderWidth: 2 },
  invitar: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 14, borderWidth: 1, borderColor: colores.borde },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  circulo: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  numeroDia: { color: '#fff', fontSize: 19, fontWeight: '900' },
  titulo: { fontSize: 18, fontWeight: '900', color: colores.texto },
  negrita: { fontWeight: '800', color: colores.texto, fontSize: 15 },
  gris: { color: colores.gris, fontSize: 14 },
  texto: { fontSize: 15, color: colores.texto, lineHeight: 21 },
  pastilla: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  textoPastilla: { fontWeight: '800', fontSize: 12.5 },
  barra: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'visible', marginTop: 14, gap: 2 },
  marca: { position: 'absolute', top: -4, width: 4, height: 18, marginLeft: -2, borderRadius: 2, backgroundColor: colores.texto },
  verIdeas: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, alignSelf: 'flex-start' },
  idea: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 6 },
  acciones: { flexDirection: 'row', gap: 18, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colores.borde },
  accion: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  quitar: { color: colores.rosa, fontWeight: '700', fontSize: 14 },
  cabeceraModal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colores.borde, backgroundColor: '#fff' },
  tituloModal: { fontSize: 20, fontWeight: '900', color: colores.texto },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: colores.borde },
  chipActivo: { backgroundColor: colores.rosa, borderColor: colores.rosa },
  textoChip: { color: colores.rosaOscuro, fontWeight: '700', fontSize: 13 },
  contador: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 },
  botonContador: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: colores.rosa, alignItems: 'center', justifyContent: 'center' },
  valorContador: { fontSize: 18, fontWeight: '800', color: colores.texto, minWidth: 80, textAlign: 'center' },
  filaRegistro: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colores.separador },
  borrar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 16 },
  textoBorrar: { color: '#B3261E', fontWeight: '700', fontSize: 14 }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
