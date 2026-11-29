// Inicio: membresía con días restantes y la barra del periodo, la próxima clase, asistencias e historial de pagos con
// váucher (asistencias y pagos se filtran por periodo: se ven 5 y "Ver más" trae los siguientes)
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import Ionicons from '@expo/vector-icons/Ionicons';
import { API_URL } from '../config';
import { miCuenta } from '../api';
import { Aparecer, Boton, Esqueleto, Etiqueta, MensajeError, Tarjeta, fecha, soles, Text } from '../componentes';
import { colores, alCambiarPaleta } from '../tema';
import ComprobanteYape from './ComprobanteYape';
import Renovar from './Renovar';

// Renovar: se elige la membresía y se paga dentro de la app (Renovar.js); el Inicio se actualiza solo por el aviso en
// tiempo real del servidor. El navegador interno queda para el váucher en PDF.
const navegador = (url) => WebBrowser.openBrowserAsync(url, { toolbarColor: colores.rosa, controlsColor: '#ffffff', showTitle: true });

const TIPO_SITUACION = { Vigente: 'ok', 'Por vencer': 'aviso', Congelada: 'neutro', Vencida: 'error' };
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const diasEntre = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
const fechaCorta = (f) => { const [, m, d] = String(f).slice(0, 10).split('-').map(Number); return `${d} ${MESES[m - 1]}`; };

// Asistencias: se elige el periodo (esta semana, este mes, el mes pasado o todas); se ven 5 y "Ver más" trae 10 más
const PERIODOS = [['semana', 'Esta semana'], ['mes', 'Este mes'], ['mes_pasado', 'Mes pasado'], ['todo', 'Todas']];
const VACIO = { semana: 'Esta semana todavía no hay asistencias.', mes: 'Este mes todavía no hay asistencias.', mes_pasado: 'El mes pasado no hubo asistencias.', todo: 'Todavía no hay asistencias registradas.' };

function Asistencias({ datos }) {
  const [periodo, setPeriodo] = useState('mes');
  const [lista, setLista] = useState(null);
  const [info, setInfo] = useState(null); // { ingresos, hay_mas }
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  async function cargar(p, mas = false) {
    setCargando(true);
    setError('');
    try {
      const h = await miCuenta.asistencias(datos.id, p, mas ? (lista || []).length : 0, mas ? 10 : 5);
      setLista(l => (mas ? [...(l || []), ...h.asistencias] : h.asistencias));
      setInfo(h);
    } catch (e) { setError(e.message); }
    setCargando(false);
  }
  // Al abrir, al cambiar de periodo y cada vez que llegan datos nuevos (por ejemplo, una asistencia en tiempo real)
  useEffect(() => { cargar(periodo); }, [periodo, datos]); // eslint-disable-line react-hooks/exhaustive-deps

  const nombre = (PERIODOS.find(x => x[0] === periodo) || [, ''])[1].toLowerCase();
  return (
    <Tarjeta titulo={`Asistencias · ${datos.asistencias_mes} este mes`}>
      <View style={estilos.filtros}>
        {PERIODOS.map(([v, t]) => (
          <Pressable key={v} onPress={() => setPeriodo(v)} hitSlop={4} accessibilityRole="button" accessibilityState={{ selected: v === periodo }}
            style={[estilos.filtro, v === periodo && estilos.filtroActivo]}>
            <Text style={[estilos.filtroTexto, v === periodo && { color: '#fff' }]}>{t}</Text>
          </Pressable>
        ))}
      </View>
      {lista === null && !error ? [0, 1, 2].map(i => (
        <View key={i} style={[estilos.fila, { borderBottomWidth: 0 }]}>
          <Esqueleto ancho={38} alto={38} redondo={19} />
          <View style={{ flex: 1, gap: 6 }}><Esqueleto ancho="50%" alto={12} /><Esqueleto ancho="30%" alto={10} /></View>
        </View>
      )) : null}
      {lista && lista.length ? (
        <View>
          <Text style={[estilos.gris, { marginBottom: 2 }]}>{info.ingresos} ingreso{info.ingresos === 1 ? '' : 's'} · {nombre}</Text>
          {lista.map((a, i) => {
            const [, m, d] = a.fecha.slice(0, 10).split('-').map(Number);
            const ok = a.estado === 'Ingreso Exitoso';
            return (
              <View key={i} style={[estilos.fila, i === lista.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={estilos.circuloFecha}>
                  <Text style={estilos.diaFecha}>{d}</Text>
                  <Text style={estilos.mesFecha}>{MESES[m - 1]}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={estilos.texto}>{a.fecha.slice(11)}{a.salida ? ` – ${a.salida}` : ''}</Text>
                  <Text style={estilos.grisChico}>{ok ? (a.salida ? 'Entrada y salida' : 'Entrada') : 'No pudo ingresar'}</Text>
                </View>
                <Etiqueta texto={ok ? 'Ingreso' : 'Denegado'} tipo={ok ? 'ok' : 'error'} />
              </View>
            );
          })}
        </View>
      ) : null}
      {lista && !lista.length ? <Text style={estilos.gris}>{VACIO[periodo]}</Text> : null}
      <MensajeError texto={error} />
      {info && info.hay_mas ? <Boton texto="Ver más" secundario cargando={cargando} onPress={() => cargar(periodo, true)} /> : null}
    </Tarjeta>
  );
}

// Pagos: igual que las asistencias, se elige el periodo y se ven 5; "Ver más" trae 10 más
const PERIODOS_PAGOS = [['todo', 'Todos'], ['mes', 'Este mes'], ['mes_pasado', 'Mes pasado'], ['anio', 'Este año']];
const VACIO_PAGOS = { todo: 'No hay pagos registrados.', mes: 'Este mes todavía no hay pagos.', mes_pasado: 'El mes pasado no hubo pagos.', anio: 'Este año todavía no hay pagos.' };

// Tarjeta oscura con su próxima clase reservada (o la siguiente que hay); al tocarla va a Clases
function ProximaClase({ clienteId, recargarAviso, irA }) {
  const [clase, setClase] = useState(undefined); // undefined = cargando, null = no hay
  useEffect(() => {
    let vigente = true;
    miCuenta.clases(clienteId).then((lista) => {
      if (!vigente) return;
      const futuras = (lista || []).filter(c => !c.en_curso);
      const mia = futuras.find(c => c.mi_reserva && c.mi_reserva.estado === 'Reservada');
      setClase(mia ? { ...mia, reservada: true } : futuras[0] || null);
    }).catch(() => { if (vigente) setClase(null); });
    return () => { vigente = false; };
  }, [clienteId, recargarAviso]);
  if (!clase) return null;
  return (
    <Aparecer>
      <Pressable onPress={() => irA('clases')} style={({ pressed }) => [estilos.proxima, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        <View style={estilos.rayo}><Ionicons name="flash" size={20} color={colores.texto} /></View>
        <View style={{ flex: 1 }}>
          <Text style={estilos.proximaTitulo}>{clase.reservada ? 'Tu próxima clase' : 'Reserva tu próxima clase'}</Text>
          <Text style={estilos.proximaTexto} numberOfLines={1}>{clase.nombre} · {clase.dia} {clase.hora}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#fff" />
      </Pressable>
    </Aparecer>
  );
}

export default function Inicio({ datos, recargarAviso, irA, abrirRenovar }) {
  const m = datos.membresia;
  const [verBeneficios, setVerBeneficios] = useState(false);
  const [renovando, setRenovando] = useState(false);
  // Tocar el aviso "Tu membresía vence…" abre Renovar directamente
  useEffect(() => { if (abrirRenovar) setRenovando(true); }, [abrirRenovar]);

  // Historial de pagos por periodo, de a pocos (como las asistencias)
  const [periodoPagos, setPeriodoPagos] = useState('todo');
  const [pagos, setPagos] = useState(null);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [descargando, setDescargando] = useState(null);
  const [pagando, setPagando] = useState(null); // pago pendiente que se paga con Yape (hoja abierta)
  const [error, setError] = useState('');
  async function cargarPagos(periodo, mas = false) {
    setCargando(true);
    setError('');
    try {
      const h = await miCuenta.pagosPeriodo(datos.id, periodo, mas ? (pagos || []).length : 0, mas ? 10 : 5);
      setPagos(p => (mas ? [...(p || []), ...h.pagos.filter(n => !(p || []).some(x => x.id === n.id))] : h.pagos));
      setHayMas(h.hay_mas);
    } catch (e) { setError(e.message); }
    setCargando(false);
  }
  // Al abrir, al cambiar de periodo y cada vez que llegan datos nuevos (un pago aprobado en tiempo real)
  useEffect(() => { cargarPagos(periodoPagos); }, [periodoPagos, datos]); // eslint-disable-line react-hooks/exhaustive-deps

  // El navegador del celular descarga el PDF (el enlace sirve 10 minutos y solo para ese pago)
  async function voucher(p) {
    setDescargando(p.id);
    setError('');
    try {
      const { url } = await miCuenta.enlaceVoucher(datos.id, p.id);
      await navegador(API_URL + url);
    } catch (e) { setError(e.message); }
    setDescargando(null);
  }

  // Barra del periodo: días transcurridos / días totales de la membresía
  const total = m ? Math.max(1, diasEntre(m.desde, m.vence)) : 1;
  const avance = m ? Math.min(1, Math.max(0, (total - m.dias_restantes) / total)) : 0;
  // El pago pendiente va primero
  const ordenados = [...(pagos || [])].sort((a, b) => Number(b.estado === 'Pendiente') - Number(a.estado === 'Pendiente'));

  return (
    <View>
      <Tarjeta>
        {m ? (
          <View>
            <View style={estilos.filaMembresia}>
              <Etiqueta texto={m.situacion} tipo={TIPO_SITUACION[m.situacion]} />
              <Text style={estilos.rango}>{fechaCorta(m.desde)} – {fechaCorta(m.vence)}</Text>
            </View>
            <Text style={estilos.plan}>{m.plan}</Text>
            {m.situacion !== 'Vencida' ? (
              <View style={estilos.dias}>
                <Text style={estilos.numero}>{m.dias_restantes}</Text>
                <Text style={estilos.textoDias}>{m.dias_restantes === 1 ? 'día restante' : 'días restantes'}</Text>
              </View>
            ) : <Text style={[estilos.gris, { marginTop: 10 }]}>Tu membresía venció. Renuévala aquí abajo o en recepción.</Text>}
            <View style={estilos.periodo}><View style={[estilos.periodoLleno, { width: `${Math.round(avance * 100)}%` }]} /></View>
            {m.congelamiento ? <Text style={[estilos.gris, { marginTop: 8 }]}>Congelada del {fecha(m.congelamiento.desde)} al {fecha(m.congelamiento.hasta)}</Text> : null}
            {m.beneficios && m.beneficios.length ? (
              <View style={estilos.beneficios}>
                <Pressable onPress={() => setVerBeneficios(v => !v)} hitSlop={8} style={estilos.enlaceFila}>
                  <Ionicons name={verBeneficios ? 'chevron-down' : 'chevron-forward'} size={16} color={colores.rosa} />
                  <Text style={estilos.enlace}>Tus beneficios ({m.beneficios.length})</Text>
                </Pressable>
                {verBeneficios ? m.beneficios.map((b, i) => (
                  <View key={i} style={estilos.beneficio}>
                    <Ionicons name="checkmark-circle" size={16} color={colores.rosaLogo} />
                    <Text style={estilos.textoBeneficio}>{b}</Text>
                  </View>
                )) : null}
              </View>
            ) : null}
          </View>
        ) : <Text style={estilos.gris}>Aún no tienes una membresía.</Text>}
        <Boton texto={m ? 'Renovar membresía' : 'Elegir mi membresía'} secundario={!!m && m.situacion === 'Vigente'} onPress={() => setRenovando(true)} />
      </Tarjeta>
      <Renovar visible={renovando} cerrar={() => setRenovando(false)} datos={datos} />

      <ProximaClase clienteId={datos.id} recargarAviso={recargarAviso} irA={irA} />

      <Asistencias datos={datos} />

      <Tarjeta titulo="Pagos">
        <View style={estilos.filtros}>
          {PERIODOS_PAGOS.map(([v, t]) => (
            <Pressable key={v} onPress={() => setPeriodoPagos(v)} hitSlop={4} accessibilityRole="button" accessibilityState={{ selected: v === periodoPagos }}
              style={[estilos.filtro, v === periodoPagos && estilos.filtroActivo]}>
              <Text style={[estilos.filtroTexto, v === periodoPagos && { color: '#fff' }]}>{t}</Text>
            </Pressable>
          ))}
        </View>
        {pagos === null && !error ? [0, 1, 2].map(i => (
          <View key={i} style={[estilos.fila, { borderBottomWidth: 0 }]}>
            <View style={{ flex: 1, gap: 6 }}><Esqueleto ancho="60%" alto={12} /><Esqueleto ancho="40%" alto={10} /></View>
            <Esqueleto ancho={60} alto={14} />
          </View>
        )) : null}
        {pagos === null ? null : ordenados.length ? ordenados.map((p, i) => {
          const pendiente = p.estado === 'Pendiente';
          const y = p.yape;
          const enRevision = y && y.comprobante && y.comprobante.estado === 'En revisión';
          const rechazado = y && y.puede_subir && y.comprobante && y.comprobante.estado === 'Rechazado';
          const estadoPago = !pendiente ? '' : enRevision ? ' · Yape · En revisión' : y && y.puede_subir ? (rechazado ? ' · Comprobante rechazado' : ' · Falta tu comprobante de Yape') : ' · En revisión';
          return (
            <View key={p.id} style={[estilos.fila, pendiente && estilos.pagoPendiente, enRevision && { backgroundColor: colores.fondo }, i === ordenados.length - 1 && { borderBottomWidth: 0 }, { flexWrap: 'wrap' }]}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={estilos.texto}>{p.concepto}</Text>
                <Text style={[estilos.grisChico, pendiente && { color: colores.ambar, fontWeight: '700' }]}>
                  {fecha(p.fecha)}{pendiente ? estadoPago : ` · ${p.metodo_pago}`}{p.estado === 'Cancelado' ? ' · Anulado' : ''}
                </Text>
                {rechazado && y.comprobante.motivo ? <Text style={[estilos.grisChico, { color: colores.rojo }]}>Motivo: {y.comprobante.motivo}</Text> : null}
              </View>
              <View style={estilos.pagoFin}>
                <Text style={[estilos.monto, p.estado === 'Cancelado' && { textDecorationLine: 'line-through', color: colores.gris }]}>{soles(p.monto)}</Text>
                {p.voucher ? (
                  <Pressable onPress={() => voucher(p)} disabled={descargando !== null} hitSlop={6}
                    style={({ pressed }) => [estilos.voucher, (pressed || descargando === p.id) && { opacity: 0.6 }]}>
                    <Ionicons name="download-outline" size={14} color={colores.rosa} />
                    <Text style={estilos.voucherTexto}>{descargando === p.id ? 'Abriendo…' : 'Váucher'}</Text>
                  </Pressable>
                ) : null}
              </View>
              {y && y.puede_subir ? (
                <Boton texto={rechazado ? 'Subir otro comprobante' : 'Subir comprobante'} icono="cloud-upload-outline" onPress={() => setPagando(p)} style={{ width: '100%', marginTop: 10, minHeight: 44 }} />
              ) : null}
            </View>
          );
        }) : <Text style={estilos.gris}>{VACIO_PAGOS[periodoPagos]}</Text>}
        <MensajeError texto={error} />
        {hayMas ? <Boton texto="Ver más" secundario cargando={cargando} onPress={() => cargarPagos(periodoPagos, true)} /> : null}
      </Tarjeta>
      {pagando ? <ComprobanteYape pago={pagando} clienteId={datos.id} cerrar={() => setPagando(null)} /> : null}
    </View>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  filaMembresia: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rango: { fontSize: 12, color: colores.gris },
  plan: { fontSize: 20, fontWeight: '800', color: colores.texto, marginTop: 10 },
  gris: { color: colores.gris, fontSize: 14 },
  grisChico: { color: colores.gris, fontSize: 12.5 },
  dias: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 6 },
  numero: { fontSize: 52, fontWeight: '900', color: colores.rosaOscuro, lineHeight: 60 },
  textoDias: { fontSize: 14, color: colores.gris, fontWeight: '600' },
  periodo: { height: 8, borderRadius: 4, backgroundColor: colores.rosaSuave, overflow: 'hidden', marginTop: 10 },
  periodoLleno: { height: 8, borderRadius: 4, backgroundColor: colores.rosaLogo },
  beneficios: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colores.separador },
  enlaceFila: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  enlace: { color: colores.rosa, fontWeight: '800', fontSize: 14.5 },
  beneficio: { flexDirection: 'row', gap: 8, marginTop: 8 },
  textoBeneficio: { fontSize: 14, color: colores.texto, flex: 1 },
  proxima: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colores.texto, borderRadius: 22, padding: 16, marginBottom: 12 },
  rayo: { width: 40, height: 40, borderRadius: 20, backgroundColor: colores.amarillo, alignItems: 'center', justifyContent: 'center' },
  proximaTitulo: { fontSize: 12, color: colores.crema, fontWeight: '600' },
  proximaTexto: { fontSize: 15, fontWeight: '800', color: '#fff' },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colores.separador },
  circuloFecha: { width: 38, height: 38, borderRadius: 19, backgroundColor: colores.fondo, alignItems: 'center', justifyContent: 'center' },
  diaFecha: { fontSize: 13, fontWeight: '900', color: colores.rosaOscuro, lineHeight: 15 },
  mesFecha: { fontSize: 9, fontWeight: '700', color: colores.rosaOscuro, textTransform: 'uppercase', lineHeight: 11 },
  texto: { fontSize: 14.5, color: colores.texto, fontWeight: '700' },
  monto: { fontSize: 14.5, fontWeight: '800', color: colores.texto },
  pagoFin: { alignItems: 'flex-end' },
  pagoPendiente: { backgroundColor: colores.ambarSuave, borderRadius: 14, paddingHorizontal: 12, borderBottomWidth: 0, marginBottom: 6 },
  voucher: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  voucherTexto: { color: colores.rosa, fontWeight: '800', fontSize: 13 },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  filtro: { backgroundColor: colores.fondo, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  filtroActivo: { backgroundColor: colores.rosaOscuro },
  filtroTexto: { color: colores.rosaOscuro, fontWeight: '700', fontSize: 13 }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
