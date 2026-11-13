// Inicio: membresía con días restantes y sus beneficios, asistencias e historial de pagos con
// váucher (los datos llegan del resumen de Mi cuenta; las páginas siguientes de pagos se piden al tocar "Ver más")
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { API_URL } from '../config';
import { miCuenta } from '../api';
import { Boton, Etiqueta, MensajeError, Tarjeta, fecha, soles } from '../componentes';
import { colores } from '../tema';

// Renovar: abre la página de Membresías de la web (Mercado Pago ya funciona ahí) en una pestaña del navegador
// dentro de la app. La socia elige la membresía y toca "Ya soy socia, renovar". Al cerrar la pestaña, la app se
// actualiza sola (al volver a primer plano y por el aviso en tiempo real del servidor).
const navegador = (url) => WebBrowser.openBrowserAsync(url, { toolbarColor: colores.rosa, controlsColor: '#ffffff', showTitle: true });
const renovar = () => navegador(API_URL + '/paginaweb/pages/membresias.html').catch(() => {});

const TIPO_SITUACION = { Vigente: 'ok', 'Por vencer': 'aviso', Congelada: 'neutro', Vencida: 'error' };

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
      {lista === null && !error ? <Text style={estilos.gris}>Cargando…</Text> : null}
      {lista && lista.length ? (
        <View>
          <Text style={[estilos.gris, { marginBottom: 4 }]}>{info.ingresos} ingreso{info.ingresos === 1 ? '' : 's'} · {nombre}</Text>
          {lista.map((a, i) => (
            <View key={i} style={estilos.fila}>
              <Text style={estilos.texto}>{fecha(a.fecha)} · {a.fecha.slice(11)}{a.salida ? ` – ${a.salida}` : ''}</Text>
              <Etiqueta texto={a.estado === 'Ingreso Exitoso' ? 'Ingreso' : 'Denegado'} tipo={a.estado === 'Ingreso Exitoso' ? 'ok' : 'error'} />
            </View>
          ))}
        </View>
      ) : null}
      {lista && !lista.length ? <Text style={estilos.gris}>{VACIO[periodo]}</Text> : null}
      <MensajeError texto={error} />
      {info && info.hay_mas ? <Boton texto="Ver más" secundario cargando={cargando} onPress={() => cargar(periodo, true)} /> : null}
    </Tarjeta>
  );
}

export default function Inicio({ datos }) {
  const m = datos.membresia;
  const [verBeneficios, setVerBeneficios] = useState(false);

  // Historial de pagos: la página 1 viene en el resumen; "Ver más" agrega las siguientes
  const [pagos, setPagos] = useState(datos.pagos);
  const [pagina, setPagina] = useState(1);
  const [hayMas, setHayMas] = useState(datos.pagos.length >= 10);
  const [cargando, setCargando] = useState(false);
  const [descargando, setDescargando] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { setPagos(datos.pagos); setPagina(1); setHayMas(datos.pagos.length >= 10); setError(''); }, [datos]);

  async function verMas() {
    setCargando(true);
    try {
      const h = await miCuenta.pagos(datos.id, pagina + 1);
      setPagos(p => [...p, ...h.pagos.filter(n => !p.some(x => x.id === n.id))]);
      setPagina(h.pagina);
      setHayMas(h.pagina < h.paginas);
    } catch (e) { setError(e.message); }
    setCargando(false);
  }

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

  return (
    <View>
      <Tarjeta titulo="Membresía">
        {m ? (
          <View>
            <Etiqueta texto={m.situacion} tipo={TIPO_SITUACION[m.situacion]} />
            <Text style={estilos.plan}>{m.plan}</Text>
            <Text style={estilos.gris}>Del {fecha(m.desde)} al {fecha(m.vence)}</Text>
            {m.situacion !== 'Vencida' ? (
              <View style={estilos.dias}>
                <Text style={estilos.numero}>{m.dias_restantes}</Text>
                <Text style={estilos.gris}>días restantes</Text>
              </View>
            ) : <Text style={[estilos.gris, { marginTop: 10 }]}>Tu membresía venció. Renuévala aquí abajo o en recepción.</Text>}
            {m.congelamiento ? <Text style={estilos.gris}>Congelada del {fecha(m.congelamiento.desde)} al {fecha(m.congelamiento.hasta)}</Text> : null}
            {m.beneficios && m.beneficios.length ? (
              <View style={estilos.beneficios}>
                <Pressable onPress={() => setVerBeneficios(v => !v)} hitSlop={8}>
                  <Text style={estilos.enlace}>{verBeneficios ? '▾' : '▸'} Tus beneficios ({m.beneficios.length})</Text>
                </Pressable>
                {verBeneficios ? m.beneficios.map((b, i) => (
                  <Text key={i} style={estilos.beneficio}>✓  {b}</Text>
                )) : null}
              </View>
            ) : null}
          </View>
        ) : <Text style={estilos.gris}>Aún no tienes una membresía.</Text>}
        {m ? <Boton texto="Renovar membresía" secundario={m.situacion === 'Vigente'} onPress={renovar} /> : null}
      </Tarjeta>

      <Asistencias datos={datos} />

      <Tarjeta titulo="Historial de pagos">
        {pagos.length ? pagos.map((p) => (
          <View key={p.id} style={estilos.fila}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={estilos.texto}>{p.concepto}</Text>
              <Text style={estilos.gris}>
                {fecha(p.fecha)} · {p.metodo_pago}{p.estado === 'Cancelado' ? ' · Anulado' : ''}{p.estado === 'Pendiente' ? ' · En revisión' : ''}
              </Text>
            </View>
            <View style={estilos.pagoFin}>
              <Text style={[estilos.monto, p.estado === 'Cancelado' && { textDecorationLine: 'line-through', color: colores.gris }]}>{soles(p.monto)}</Text>
              {p.voucher ? (
                <Pressable onPress={() => voucher(p)} disabled={descargando !== null} hitSlop={6}
                  style={({ pressed }) => [estilos.voucher, (pressed || descargando === p.id) && { opacity: 0.6 }]}>
                  <Text style={estilos.voucherTexto}>{descargando === p.id ? 'Abriendo…' : '⬇ Váucher'}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        )) : <Text style={estilos.gris}>No hay pagos registrados.</Text>}
        <MensajeError texto={error} />
        {hayMas ? <Boton texto="Ver más pagos" secundario cargando={cargando} onPress={verMas} /> : null}
      </Tarjeta>
    </View>
  );
}

const estilos = StyleSheet.create({
  plan: { fontSize: 22, fontWeight: '800', color: colores.texto, marginTop: 10 },
  gris: { color: colores.gris, fontSize: 14 },
  dias: { marginTop: 12 },
  numero: { fontSize: 46, fontWeight: '900', color: colores.rosaOscuro, lineHeight: 50 },
  beneficios: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colores.borde },
  enlace: { color: colores.rosa, fontWeight: '700', fontSize: 15 },
  beneficio: { fontSize: 14, color: colores.texto, marginTop: 6 },
  fila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colores.borde },
  texto: { fontSize: 15, color: colores.texto },
  monto: { fontSize: 15, fontWeight: '700', color: colores.texto },
  pagoFin: { alignItems: 'flex-end' },
  voucher: { marginTop: 5, borderWidth: 1, borderColor: colores.rosa, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 3 },
  voucherTexto: { color: colores.rosa, fontWeight: '700', fontSize: 13 },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  filtro: { borderWidth: 1, borderColor: colores.borde, backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  filtroActivo: { backgroundColor: colores.rosaOscuro, borderColor: colores.rosaOscuro },
  filtroTexto: { color: colores.rosaOscuro, fontWeight: '700', fontSize: 13 }
});
