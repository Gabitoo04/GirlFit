// Retos y amigas (dentro de Progreso): la racha del gimnasio (semanas seguidas con N visitas, contadas solas con el
// rostro o la huella), los retos con su avance, los cupones para canjear en recepción y "Trae a tu amiga" con su
// código para compartir por WhatsApp (las dos ganan días gratis cuando la amiga se inscribe y paga).
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { miCuenta } from '../api';
import { MensajeError, Tarjeta, Text } from '../componentes';
import { colores, alCambiarPaleta } from '../tema';

const fecha = (f) => (f ? f.split('-').reverse().join('/') : '');

export default function Comunidad({ clienteId, recargarAviso }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const cargar = useCallback(async () => {
    try { setD(await miCuenta.comunidad(clienteId)); setError(''); } catch (e) { setError(e.message); }
  }, [clienteId]);
  useEffect(() => { cargar(); }, [cargar, recargarAviso]);

  if (!d) return error ? <MensajeError texto={error} /> : null;
  const r = d.racha;
  const cupones = d.cupones.filter(c => c.estado === 'Disponible' && !c.vencido);
  const a = d.amigas || {};
  const mensaje = a.activo ? `¡Entrena conmigo en GIRL FIT! Inscríbete con mi código ${a.codigo} y empiezas con ${a.dias_amiga} días gratis: ${a.enlace}` : '';
  const compartirWhatsApp = () => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(mensaje)}`).catch(() => Share.share({ message: mensaje }));

  return (
    <View>
      <Tarjeta titulo="Tu racha en el gimnasio">
        <View style={estilos.fila}>
          <View style={estilos.fuego}><Ionicons name="flame" size={30} color="#fff" /></View>
          <View style={{ flex: 1 }}>
            <Text style={estilos.grande}>{r.semanas} {r.semanas === 1 ? 'semana' : 'semanas'} seguidas</Text>
            <Text style={estilos.gris}>Esta semana: {r.esta_semana} de {r.meta_semana} visitas{r.esta_semana >= r.meta_semana ? ' ✔' : ''} · tu mejor racha: {r.mejor}</Text>
          </View>
        </View>
        <Text style={[estilos.gris, { marginTop: 8 }]}>Cuenta cada semana en que vienes {r.meta_semana} veces o más. Tu entrada con rostro o huella se cuenta sola.</Text>
      </Tarjeta>

      {cupones.length ? (
        <Tarjeta titulo="Mis premios">
          {cupones.map(c => (
            <View key={c.codigo} style={estilos.cupon}>
              <View style={{ flex: 1 }}>
                <Text style={estilos.negrita}>{c.premio}</Text>
                <Text style={estilos.gris}>{c.reto}{c.vence ? ` · hasta el ${fecha(c.vence)}` : ''}</Text>
              </View>
              <Text style={estilos.codigo} selectable>{c.codigo}</Text>
            </View>
          ))}
          <Text style={estilos.gris}>Muestra el código en recepción para recibir tu premio.</Text>
        </Tarjeta>
      ) : null}

      {d.retos.length ? (
        <Tarjeta titulo="Retos">
          {d.retos.map(x => (
            <View key={x.id} style={{ marginBottom: 12 }}>
              <View style={estilos.filaEntre}><Text style={estilos.negrita}>{x.nombre}</Text><Text style={estilos.gris}>{x.valor}/{x.meta}</Text></View>
              <View style={estilos.barra}><View style={[estilos.relleno, { width: `${Math.round(x.valor * 100 / x.meta)}%` }]} /></View>
              <Text style={estilos.gris}>Premio: {x.premio}{x.cumplido ? ' · ¡Logrado!' : ''}</Text>
            </View>
          ))}
        </Tarjeta>
      ) : null}

      {a.activo ? (
        <Tarjeta titulo="Trae a tu amiga">
          <Text style={estilos.texto}>Si una amiga se inscribe con tu código, <Text style={estilos.negrita}>tú ganas {a.dias_invita} días</Text> y <Text style={estilos.negrita}>ella empieza con {a.dias_amiga} días extra</Text>.</Text>
          <Text style={[estilos.codigo, estilos.codigoGrande]} selectable>{a.codigo}</Text>
          <View style={estilos.botones}>
            <Pressable onPress={compartirWhatsApp} style={({ pressed }) => [estilos.boton, { backgroundColor: '#25D366' }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Ionicons name="logo-whatsapp" size={18} color="#fff" /><Text style={estilos.textoBoton}>WhatsApp</Text>
            </Pressable>
            <Pressable onPress={() => Share.share({ message: mensaje })} style={({ pressed }) => [estilos.boton, { backgroundColor: colores.rosa }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Ionicons name="share-social" size={18} color="#fff" /><Text style={estilos.textoBoton}>Compartir</Text>
            </Pressable>
          </View>
          <Text style={[estilos.gris, { marginTop: 8 }]}>
            {a.amigas.length ? `Invitaste a ${a.amigas.length}: ${a.amigas.map(x => x.nombre).join(', ')} · ganaste ${a.dias_ganados} días` : 'Todavía no invitas a nadie.'}
            {a.dias_a_favor ? ` · tienes ${a.dias_a_favor} días a favor para tu próxima membresía` : ''}
          </Text>
        </Tarjeta>
      ) : null}
      <MensajeError texto={error} />
    </View>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  filaEntre: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  fuego: { width: 52, height: 52, borderRadius: 26, backgroundColor: colores.rosa, alignItems: 'center', justifyContent: 'center' },
  grande: { fontSize: 18, fontWeight: '900', color: colores.texto },
  gris: { color: colores.gris, fontSize: 13 },
  texto: { color: colores.texto, fontSize: 14 },
  negrita: { fontWeight: '800', color: colores.texto },
  cupon: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderStyle: 'dashed', borderColor: colores.rosaLogo, borderRadius: 14, padding: 10, marginBottom: 8 },
  codigo: { backgroundColor: colores.rosaSuave, color: colores.rosaOscuro, fontWeight: '900', letterSpacing: 2, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, overflow: 'hidden' },
  codigoGrande: { alignSelf: 'flex-start', fontSize: 20, marginTop: 10 },
  barra: { height: 9, backgroundColor: colores.fondo, borderRadius: 6, overflow: 'hidden', marginVertical: 4 },
  relleno: { height: '100%', backgroundColor: colores.rosa, borderRadius: 6 },
  botones: { flexDirection: 'row', gap: 10, marginTop: 12 },
  boton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 20, paddingVertical: 10 },
  textoBoton: { color: '#fff', fontWeight: '800' }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
