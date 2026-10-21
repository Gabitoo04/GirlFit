// Inicio: membresía con días restantes, asistencias y pagos (los datos llegan del resumen de Mi cuenta)
import { StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { API_URL } from '../config';
import { Boton, Etiqueta, Tarjeta, fecha, soles } from '../componentes';
import { colores } from '../tema';

// Renovar: abre la página de Membresías de la web (Mercado Pago ya funciona ahí) en una pestaña del navegador
// dentro de la app. La socia elige el plan y toca "Ya soy socia, renovar". Al cerrar la pestaña, la app se
// actualiza sola (al volver a primer plano y por el aviso en tiempo real del servidor).
const renovar = () => WebBrowser.openBrowserAsync(API_URL + '/paginaweb/pages/membresias.html', {
  toolbarColor: colores.rosa, controlsColor: '#ffffff', showTitle: true
}).catch(() => {});

const TIPO_SITUACION = { Vigente: 'ok', 'Por vencer': 'aviso', Congelada: 'neutro', Vencida: 'error' };

export default function Inicio({ datos }) {
  const m = datos.membresia;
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
          </View>
        ) : <Text style={estilos.gris}>Aún no tienes una membresía.</Text>}
        {m ? <Boton texto="Renovar membresía" secundario={m.situacion === 'Vigente'} onPress={renovar} /> : null}
      </Tarjeta>

      <Tarjeta titulo={`Asistencias · ${datos.asistencias_mes} este mes`}>
        {datos.asistencias.length ? datos.asistencias.map((a, i) => (
          <View key={i} style={estilos.fila}>
            <Text style={estilos.texto}>{fecha(a.fecha)} · {a.fecha.slice(11)}{a.salida ? ` – ${a.salida}` : ''}</Text>
            <Etiqueta texto={a.estado === 'Ingreso Exitoso' ? 'Ingreso' : 'Denegado'} tipo={a.estado === 'Ingreso Exitoso' ? 'ok' : 'error'} />
          </View>
        )) : <Text style={estilos.gris}>Todavía no hay asistencias registradas.</Text>}
      </Tarjeta>

      <Tarjeta titulo="Pagos">
        {datos.pagos.length ? datos.pagos.map((p, i) => (
          <View key={i} style={estilos.fila}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={estilos.texto}>{p.concepto}</Text>
              <Text style={estilos.gris}>{fecha(p.fecha)} · {p.metodo_pago}{p.estado === 'Anulado' ? ' · Anulado' : ''}</Text>
            </View>
            <Text style={[estilos.monto, p.estado === 'Anulado' && { textDecorationLine: 'line-through', color: colores.gris }]}>{soles(p.monto)}</Text>
          </View>
        )) : <Text style={estilos.gris}>No hay pagos registrados.</Text>}
      </Tarjeta>
    </View>
  );
}

const estilos = StyleSheet.create({
  plan: { fontSize: 22, fontWeight: '800', color: colores.texto, marginTop: 10 },
  gris: { color: colores.gris, fontSize: 14 },
  dias: { marginTop: 12 },
  numero: { fontSize: 46, fontWeight: '900', color: colores.rosaOscuro, lineHeight: 50 },
  fila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colores.borde },
  texto: { fontSize: 15, color: colores.texto },
  monto: { fontSize: 15, fontWeight: '700', color: colores.texto }
});
