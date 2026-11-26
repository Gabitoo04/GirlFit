// Rutina en dos partes:
// - "De mi entrenadora": la rutina oficial que asigna la entrenadora (solo para ver).
// - "Mis rutinas": las que la socia arma para sí misma, desde cero (catálogo de ejercicios) o copiando una plantilla
//   del gimnasio. Puede editarlas y eliminarlas cuando quiera.
// En las dos, cada día se abre o se cierra al tocarlo y cada ejercicio abre su guía (fotos, pasos y músculos).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { miCuenta } from '../api';
import { Boton, EsqueletoPantalla, MensajeError, Segmentado, Tarjeta, fecha, Text, TextInput, useAviso, useEsqueleto } from '../componentes';
import { colores, alCambiarPaleta } from '../tema';
import { API_URL } from '../config';
import Ciclo from './Ciclo';

const DIAS = [[1, 'Lun', 'Lunes'], [2, 'Mar', 'Martes'], [3, 'Mié', 'Miércoles'], [4, 'Jue', 'Jueves'], [5, 'Vie', 'Viernes'], [6, 'Sáb', 'Sábado'], [7, 'Dom', 'Domingo']];
const nombreDia = (n) => (DIAS.find(d => d[0] === n) || [0, '', 'Día'])[2];
const cortoDia = (n) => (DIAS.find(d => d[0] === n) || [0, 'Día'])[1];

// Días de una rutina: se abren o cierran al tocarlos; cada ejercicio abre su guía
function DiasRutina({ dias, verGuia, inicial = 0 }) {
  const [abierto, setAbierto] = useState(inicial);
  return dias.map((d, i) => (
    <View key={i} style={estilos.bloqueDia}>
      <Pressable onPress={() => setAbierto(abierto === i ? -1 : i)} style={estilos.cabeceraDia}>
        <Text style={estilos.dia}>{cortoDia(d.diaSemana) || (d.dia || '').slice(0, 3)}</Text>
        <Text style={estilos.enfoqueDia} numberOfLines={1}>{d.musculos.map(m => m.nombre).join(' · ')}</Text>
        <Ionicons name={abierto === i ? 'chevron-up' : 'chevron-down'} size={18} color={colores.rosa} />
      </Pressable>
      {abierto === i ? d.musculos.map((m, j) => (
        <View key={j} style={{ marginTop: 10 }}>
          <Text style={estilos.musculo}>{m.nombre}</Text>
          {m.ejercicios.map((e, k) => (
            <Pressable key={k} onPress={() => verGuia(e)} style={({ pressed }) => [estilos.ejercicio, pressed && { opacity: 0.6 }]}>
              <Ionicons name="play-circle" size={20} color={colores.rosaLogo} />
              <Text style={estilos.textoEjercicio}>{e}</Text>
              <Text style={estilos.verGuia}>Ver guía</Text>
            </Pressable>
          ))}
        </View>
      )) : null}
    </View>
  ));
}

// La pestaña dice quién la armó, según su género (hay entrenadores y entrenadoras)
const tituloGimnasio = (r) => (r && r.entrenador ? (r.entrenador.genero === 'Masculino' ? 'De mi entrenador' : 'De mi entrenadora') : 'Del gimnasio');

// ---------- Rutina de la entrenadora ----------
function DeMiEntrenadora({ r, verGuia, irAMisRutinas }) {
  if (!r) {
    return (
      <Tarjeta titulo="Del gimnasio">
        <Text style={estilos.gris}>Aún no tienes una rutina asignada. Pídela al equipo de entrenamiento en el gimnasio.</Text>
        <Boton texto="Mientras, arma la tuya" secundario onPress={irAMisRutinas} />
      </Tarjeta>
    );
  }
  return (
    <View>
      <Tarjeta titulo="Tu rutina">
        <Text style={estilos.nombre}>{r.nombre}</Text>
        {r.entrenador ? <Text style={estilos.gris}>Te la armó {r.entrenador.genero === 'Masculino' ? 'tu entrenador' : 'tu entrenadora'} {r.entrenador.nombre}</Text> : null}
        <View style={estilos.detalle}>
          <Text style={estilos.textoDetalle}>Desde el {fecha(r.desde)}{r.vence && !r.vencida ? ` · vigente hasta el ${fecha(r.vence)}` : ''}</Text>
          {r.dias_semana ? <Text style={estilos.textoDetalle}>Días: {r.dias_semana}</Text> : null}
          {r.enfoque ? <Text style={estilos.textoDetalle}>Enfoque: {r.enfoque}</Text> : null}
        </View>
        {r.vencida ? (
          <Text style={estilos.vencida}>Tu rutina venció el {fecha(r.vence)}. Pídele {r.entrenador ? `${r.entrenador.genero === 'Masculino' ? 'a tu entrenador' : 'a tu entrenadora'} ${r.entrenador.nombre}` : 'al equipo de entrenamiento'} una nueva para seguir avanzando.</Text>
        ) : null}
        {r.indicaciones ? <Text style={estilos.indicaciones}>{r.indicaciones}</Text> : null}
      </Tarjeta>
      {r.dias ? <Tarjeta><DiasRutina dias={r.dias} verGuia={verGuia} /></Tarjeta>
        : r.texto ? <Tarjeta titulo="Ejercicios"><Text style={estilos.texto}>{r.texto}</Text></Tarjeta> : null}
    </View>
  );
}

// ---------- Elegir un ejercicio del catálogo ----------
let catalogoGuardado = null; // se pide una sola vez por sesión de la app
function SelectorEjercicio({ visible, cerrar, elegir, yaEstan }) {
  const bordes = useSafeAreaInsets();
  const [catalogo, setCatalogo] = useState(catalogoGuardado);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [musculo, setMusculo] = useState('Todos');

  useEffect(() => {
    if (!visible || catalogo) return;
    miCuenta.catalogoEjercicios().then(c => { catalogoGuardado = c; setCatalogo(c); }).catch(e => setError(e.message));
  }, [visible, catalogo]);

  const musculos = useMemo(() => ['Todos', ...new Set((catalogo || []).map(e => e.musculo))].sort((a, b) => (a === 'Todos' ? -1 : b === 'Todos' ? 1 : a.localeCompare(b, 'es'))), [catalogo]);
  const lista = useMemo(() => {
    const q = busqueda.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return (catalogo || []).filter(e => (musculo === 'Todos' || e.musculo === musculo)
      && (!q || e.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q))).slice(0, 200);
  }, [catalogo, busqueda, musculo]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={cerrar}>
      <View style={{ flex: 1, backgroundColor: colores.fondo, paddingTop: bordes.top }}>
        <View style={estilos.cabeceraModal}>
          <Text style={estilos.tituloModal}>Agregar ejercicio</Text>
          <Pressable onPress={cerrar} hitSlop={10} accessibilityLabel="Cerrar"><Ionicons name="close" size={26} color={colores.texto} /></Pressable>
        </View>
        <View style={{ padding: 16, paddingBottom: 6 }}>
          <View style={estilos.buscador}>
            <Ionicons name="search" size={18} color={colores.gris} />
            <TextInput style={{ flex: 1, fontSize: 15, color: colores.texto, paddingVertical: 8 }} placeholder="Buscar ejercicio" placeholderTextColor="#aaa" value={busqueda} onChangeText={setBusqueda} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
            {musculos.map(m => (
              <Pressable key={m} onPress={() => setMusculo(m)} style={[estilos.chip, musculo === m && estilos.chipActivo]}>
                <Text style={[estilos.textoChip, musculo === m && { color: '#fff' }]}>{m}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
        <MensajeError texto={error} />
        {!catalogo && !error ? <ActivityIndicator color={colores.rosa} style={{ marginTop: 30 }} /> : null}
        <FlatList
          data={lista}
          keyExtractor={e => e.nombre}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingTop: 6, paddingBottom: 30 + bordes.bottom }}
          ListEmptyComponent={catalogo ? <Text style={[estilos.gris, { textAlign: 'center', marginTop: 20 }]}>No encontramos ese ejercicio.</Text> : null}
          renderItem={({ item }) => {
            const esta = yaEstan.includes(item.nombre);
            return (
              <Pressable onPress={() => !esta && elegir(item)} style={({ pressed }) => [estilos.filaCatalogo, pressed && { opacity: 0.6 }, esta && { opacity: 0.5 }]}>
                {item.foto ? <Image source={{ uri: API_URL + item.foto }} style={estilos.miniatura} />
                  : <View style={[estilos.miniatura, estilos.sinFoto]}><Ionicons name="barbell-outline" size={20} color={colores.rosa} /></View>}
                <View style={{ flex: 1 }}>
                  <Text style={estilos.nombreCatalogo}>{item.nombre}</Text>
                  <Text style={estilos.gris}>{item.musculo}{item.equipo ? ' · ' + item.equipo : ''}</Text>
                </View>
                <Ionicons name={esta ? 'checkmark-circle' : 'add-circle'} size={26} color={esta ? colores.verde : colores.rosa} />
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

// ---------- Armar o editar una rutina propia ----------
function EditorRutina({ inicial, clienteId, cerrar, alGuardar }) {
  const bordes = useSafeAreaInsets();
  const [nombre, setNombre] = useState(inicial.nombre || '');
  const [dias, setDias] = useState(() => (inicial.dias || []).map(d => ({ diaSemana: d.diaSemana, musculos: d.musculos.map(m => ({ nombre: m.nombre, ejercicios: [...m.ejercicios] })) })));
  const [eligiendo, setEligiendo] = useState(null); // diaSemana al que se le agrega un ejercicio
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  function alternarDia(n) {
    const d = dias.find(x => x.diaSemana === n);
    if (!d) { setDias([...dias, { diaSemana: n, musculos: [] }].sort((a, b) => a.diaSemana - b.diaSemana)); return; }
    const quitar = () => setDias(dias.filter(x => x.diaSemana !== n));
    if (!d.musculos.some(m => m.ejercicios.length)) { quitar(); return; }
    Alert.alert(`¿Quitar el ${nombreDia(n)}?`, 'Se quitan también sus ejercicios.', [{ text: 'No', style: 'cancel' }, { text: 'Sí, quitar', style: 'destructive', onPress: quitar }]);
  }

  // El ejercicio va al grupo de su músculo en ese día (si no existe, se crea)
  function agregar(n, e) {
    setDias(ds => ds.map(d => {
      if (d.diaSemana !== n) return d;
      const musculos = d.musculos.map(m => ({ ...m, ejercicios: [...m.ejercicios] }));
      const grupo = musculos.find(m => m.nombre === e.musculo);
      if (grupo) grupo.ejercicios.push(e.nombre); else musculos.push({ nombre: e.musculo, ejercicios: [e.nombre] });
      return { ...d, musculos };
    }));
  }
  function quitarEjercicio(n, grupo, ejercicio) {
    setDias(ds => ds.map(d => (d.diaSemana !== n ? d : {
      ...d, musculos: d.musculos.map(m => (m.nombre !== grupo ? m : { ...m, ejercicios: m.ejercicios.filter(x => x !== ejercicio) })).filter(m => m.ejercicios.length)
    })));
  }

  async function guardar() {
    if (nombre.trim().length < 2) { setError('Ponle un nombre a tu rutina.'); return; }
    if (!dias.length) { setError('Elige al menos un día.'); return; }
    const vacio = dias.find(d => !d.musculos.some(m => m.ejercicios.length));
    if (vacio) { setError(`El ${nombreDia(vacio.diaSemana)} no tiene ejercicios: agrégale alguno o quita el día.`); return; }
    setError('');
    setGuardando(true);
    try {
      const cuerpo = { nombre: nombre.trim(), dias, ...(inicial.plantilla_id ? { plantilla_id: inicial.plantilla_id } : {}) };
      if (inicial.id) await miCuenta.guardarRutina(clienteId, inicial.id, cuerpo); else await miCuenta.crearRutina(clienteId, cuerpo);
      alGuardar();
    } catch (e) { setError(e.message); }
    setGuardando(false);
  }

  const diaEligiendo = dias.find(d => d.diaSemana === eligiendo);
  return (
    <Modal visible animationType="slide" onRequestClose={cerrar}>
      <View style={{ flex: 1, backgroundColor: colores.fondo, paddingTop: bordes.top }}>
        <View style={estilos.cabeceraModal}>
          <Text style={estilos.tituloModal}>{inicial.id ? 'Editar rutina' : 'Nueva rutina'}</Text>
          <Pressable onPress={cerrar} hitSlop={10} accessibilityLabel="Cerrar"><Ionicons name="close" size={26} color={colores.texto} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 + bordes.bottom }} keyboardShouldPersistTaps="handled">
          <Tarjeta titulo="Nombre">
            <TextInput style={estilos.input} value={nombre} onChangeText={setNombre} maxLength={60} placeholder="Ej.: Mi rutina de glúteos" placeholderTextColor="#aaa" />
          </Tarjeta>
          <Tarjeta titulo="¿Qué días entrenas?">
            <View style={estilos.filaDias}>
              {DIAS.map(([n, corto]) => {
                const activo = dias.some(d => d.diaSemana === n);
                return (
                  <Pressable key={n} onPress={() => alternarDia(n)} style={[estilos.chipDia, activo && estilos.chipActivo]} accessibilityRole="checkbox" accessibilityState={{ checked: activo }} accessibilityLabel={nombreDia(n)}>
                    <Text style={[estilos.textoChip, activo && { color: '#fff' }]}>{corto}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Tarjeta>
          {dias.map(d => (
            <Tarjeta key={d.diaSemana} titulo={nombreDia(d.diaSemana)}>
              {!d.musculos.length ? <Text style={estilos.gris}>Todavía sin ejercicios.</Text> : null}
              {d.musculos.map(m => (
                <View key={m.nombre} style={{ marginBottom: 8 }}>
                  <Text style={estilos.musculo}>{m.nombre}</Text>
                  {m.ejercicios.map(e => (
                    <View key={e} style={estilos.ejercicio}>
                      <Text style={estilos.textoEjercicio}>{e}</Text>
                      <Pressable onPress={() => quitarEjercicio(d.diaSemana, m.nombre, e)} hitSlop={8} accessibilityLabel={`Quitar ${e}`}>
                        <Ionicons name="close-circle" size={22} color={colores.gris} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              ))}
              <Pressable onPress={() => setEligiendo(d.diaSemana)} style={({ pressed }) => [estilos.botonAgregar, pressed && { opacity: 0.6 }]}>
                <Ionicons name="add" size={18} color={colores.rosa} />
                <Text style={estilos.textoAgregar}>Agregar ejercicio</Text>
              </Pressable>
            </Tarjeta>
          ))}
          <MensajeError texto={error} />
          <Boton texto="Guardar rutina" cargando={guardando} onPress={guardar} />
        </ScrollView>
      </View>
      <SelectorEjercicio visible={eligiendo !== null} cerrar={() => setEligiendo(null)}
        yaEstan={diaEligiendo ? diaEligiendo.musculos.flatMap(m => m.ejercicios) : []}
        elegir={(e) => { agregar(eligiendo, e); setEligiendo(null); }} />
    </Modal>
  );
}

// ---------- Plantillas del gimnasio ----------
function Plantillas({ cerrar, usar, deCero }) {
  const bordes = useSafeAreaInsets();
  const [lista, setLista] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { miCuenta.plantillasRutina().then(setLista).catch(e => setError(e.message)); }, []);
  return (
    <Modal visible animationType="slide" onRequestClose={cerrar}>
      <View style={{ flex: 1, backgroundColor: colores.fondo, paddingTop: bordes.top }}>
        <View style={estilos.cabeceraModal}>
          <Text style={estilos.tituloModal}>Crear mi rutina</Text>
          <Pressable onPress={cerrar} hitSlop={10} accessibilityLabel="Cerrar"><Ionicons name="close" size={26} color={colores.texto} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 + bordes.bottom }}>
          <Tarjeta titulo="Desde cero">
            <Text style={estilos.gris}>Elige tus días y los ejercicios que quieras.</Text>
            <Boton texto="Empezar de cero" onPress={deCero} />
          </Tarjeta>
          <Text style={estilos.subtitulo}>O parte de una plantilla del gimnasio</Text>
          <Text style={[estilos.gris, { marginBottom: 10 }]}>Se copia a tus rutinas y puedes cambiarla como quieras.</Text>
          <MensajeError texto={error} />
          {!lista && !error ? <ActivityIndicator color={colores.rosa} /> : null}
          {lista && !lista.length ? <Text style={estilos.gris}>Por ahora no hay plantillas.</Text> : null}
          {(lista || []).map(p => (
            <Tarjeta key={p.id}>
              <Text style={estilos.nombreRutina}>{p.nombre}</Text>
              <Text style={estilos.gris}>{p.dias.map(d => cortoDia(d.diaSemana)).join(' · ')}{p.enfoque ? ` · ${p.enfoque}` : ''}</Text>
              <Text style={[estilos.gris, { marginTop: 4 }]} numberOfLines={2}>
                {p.dias.reduce((s, d) => s + d.musculos.reduce((t, m) => t + m.ejercicios.length, 0), 0)} ejercicios
              </Text>
              <Boton texto="Usar esta plantilla" secundario onPress={() => usar(p)} />
            </Tarjeta>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

// ---------- Mis rutinas ----------
function MisRutinas({ clienteId, verGuia, recargarAviso }) {
  const [rutinas, setRutinas] = useState(null);
  const [error, setError] = useState('');
  const [abierta, setAbierta] = useState(null);     // id de la rutina desplegada
  const [eligiendo, setEligiendo] = useState(false); // ventana "desde cero o plantilla"
  const [editando, setEditando] = useState(null);   // rutina en el editor ({} = nueva)
  const esqueleto = useEsqueleto(!rutinas && !error);
  const aviso = useAviso();

  const cargar = useCallback(async () => {
    try { setRutinas(await miCuenta.rutinasPropias(clienteId)); setError(''); } catch (e) { setError(e.message); }
  }, [clienteId]);
  useEffect(() => { cargar(); }, [cargar, recargarAviso]);

  function eliminar(r) {
    Alert.alert('¿Eliminar esta rutina?', r.nombre, [
      { text: 'No', style: 'cancel' },
      { text: 'Sí, eliminar', style: 'destructive', onPress: async () => {
        try { await miCuenta.eliminarRutina(clienteId, r.id); await cargar(); aviso('Rutina eliminada'); } catch (e) { Alert.alert('No se pudo eliminar', e.message); }
      } }
    ]);
  }

  if (!rutinas && !error) return esqueleto ? <EsqueletoPantalla tipo="rutina" /> : null;
  return (
    <View>
      <MensajeError texto={error} />
      {rutinas && !rutinas.length ? (
        <Tarjeta style={{ alignItems: 'center', paddingVertical: 28 }}>
          <View style={estilos.circuloVacio}><Ionicons name="barbell-outline" size={28} color={colores.rosa} /></View>
          <Text style={estilos.tituloVacio}>Arma tu propia rutina</Text>
          <Text style={[estilos.gris, { textAlign: 'center' }]}>Elige los días y los ejercicios, o parte de una plantilla del gimnasio. Si quieres una rutina hecha por un profesional, pídela al equipo de entrenamiento.</Text>
          <Boton texto="Crear mi rutina" icono="add" onPress={() => setEligiendo(true)} style={{ alignSelf: 'stretch' }} />
        </Tarjeta>
      ) : <Boton texto="Crear mi rutina" icono="add" onPress={() => setEligiendo(true)} style={{ marginTop: 0, marginBottom: 12 }} />}
      {(rutinas || []).map(r => (
        <Tarjeta key={r.id}>
          <Pressable onPress={() => setAbierta(abierta === r.id ? null : r.id)} style={estilos.cabeceraDia}>
            <View style={{ flex: 1 }}>
              <Text style={estilos.nombreRutina}>{r.nombre}</Text>
              <Text style={estilos.gris}>{r.dias.map(d => cortoDia(d.diaSemana)).join(' · ')}</Text>
            </View>
            <Ionicons name={abierta === r.id ? 'chevron-up' : 'chevron-down'} size={20} color={colores.rosa} />
          </Pressable>
          {abierta === r.id ? <View style={{ marginTop: 6 }}><DiasRutina dias={r.dias} verGuia={verGuia} /></View> : null}
          <View style={estilos.acciones}>
            <Pressable onPress={() => setEditando(r)} style={estilos.accion}><Ionicons name="create-outline" size={18} color={colores.rosa} /><Text style={estilos.textoAccion}>Editar</Text></Pressable>
            <Pressable onPress={() => eliminar(r)} style={estilos.accion}><Ionicons name="trash-outline" size={18} color={colores.rojo} /><Text style={[estilos.textoAccion, { color: colores.rojo }]}>Eliminar</Text></Pressable>
          </View>
        </Tarjeta>
      ))}

      {eligiendo ? (
        <Plantillas cerrar={() => setEligiendo(false)}
          deCero={() => { setEligiendo(false); setEditando({}); }}
          usar={(p) => { setEligiendo(false); setEditando({ nombre: p.nombre.replace(/\s*\(demo\)\s*$/i, '').slice(0, 60), dias: p.dias, plantilla_id: p.id }); }} />
      ) : null}
      {editando ? (
        <EditorRutina inicial={editando} clienteId={clienteId} cerrar={() => setEditando(null)}
          alGuardar={() => { aviso(editando.id ? 'Rutina guardada' : 'Rutina creada'); setEditando(null); cargar(); }} />
      ) : null}
    </View>
  );
}

export default function Rutina({ datos, recargarAviso }) {
  const [parte, setParte] = useState(datos.rutina ? 'entrenadora' : 'mias');
  const [guia, setGuia] = useState(null); // { nombre, cargando, datos, error } del ejercicio elegido

  async function verGuia(nombre) {
    setGuia({ nombre, cargando: true });
    try {
      setGuia({ nombre, datos: await miCuenta.guiaEjercicio(nombre) });
    } catch (e) {
      setGuia({ nombre, error: 'Este ejercicio todavía no tiene guía con fotos.' });
    }
  }

  return (
    <View>
      <Ciclo clienteId={datos.id} recargarAviso={recargarAviso} />
      <Segmentado opciones={[['entrenadora', tituloGimnasio(datos.rutina)], ['mias', 'Mis rutinas']]} valor={parte} alCambiar={setParte} />

      {parte === 'entrenadora'
        ? <DeMiEntrenadora r={datos.rutina} verGuia={verGuia} irAMisRutinas={() => setParte('mias')} />
        : <MisRutinas clienteId={datos.id} verGuia={verGuia} recargarAviso={recargarAviso} />}

      {/* Ventana con la guía del ejercicio */}
      <Modal visible={!!guia} animationType="slide" onRequestClose={() => setGuia(null)}>
        <ScrollView contentContainerStyle={estilos.modal}>
          <Text style={estilos.nombre}>{guia && guia.nombre}</Text>
          {guia && guia.cargando ? <ActivityIndicator color={colores.rosa} style={{ marginTop: 30 }} /> : null}
          <MensajeError texto={guia && guia.error} />
          {guia && guia.datos ? (
            <View>
              <Text style={[estilos.gris, { marginTop: 4 }]}>Trabaja: {guia.datos.musculo}{guia.datos.secundarios && guia.datos.secundarios.length ? ` · también ${guia.datos.secundarios.join(', ')}` : ''}</Text>
              {guia.datos.equipo ? <Text style={estilos.gris}>Equipo: {guia.datos.equipo}</Text> : null}
              <View style={estilos.fotos}>
                {(guia.datos.fotos || []).map((f, i) => (
                  <View key={i} style={{ flex: 1 }}>
                    <Image source={{ uri: API_URL + f }} style={estilos.foto} resizeMode="cover" />
                    <Text style={estilos.pieFoto}>{i === 0 ? 'Inicio' : 'Final'}</Text>
                  </View>
                ))}
              </View>
              {(guia.datos.pasos || []).map((p, i) => (
                <View key={i} style={estilos.paso}>
                  <Text style={estilos.numeroPaso}>{i + 1}</Text>
                  <Text style={estilos.textoPaso}>{p}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <Boton texto="Cerrar" secundario onPress={() => setGuia(null)} />
        </ScrollView>
      </Modal>
    </View>
  );
}

// Se rearman si la clienta cambia la paleta en Mi perfil (tema.js)
const crearEstilos = () => StyleSheet.create({
  nombre: { fontSize: 20, fontWeight: '900', color: colores.texto },
  nombreRutina: { fontSize: 17, fontWeight: '800', color: colores.texto },
  subtitulo: { fontSize: 16, fontWeight: '800', color: colores.rosaOscuro, marginTop: 4 },
  gris: { color: colores.gris, fontSize: 14 },
  vencida: { marginTop: 10, backgroundColor: colores.ambarSuave, color: colores.ambar, padding: 10, borderRadius: 10, fontSize: 14, fontWeight: '600' },
  indicaciones: { marginTop: 10, backgroundColor: colores.rosaSuave, color: colores.rosaOscuro, padding: 10, borderRadius: 10, fontSize: 14 },
  detalle: { marginTop: 10, backgroundColor: colores.fondo, borderRadius: 14, padding: 12, gap: 2 },
  textoDetalle: { color: colores.rosaOscuro, fontSize: 13.5, fontWeight: '600' },
  circuloVacio: { width: 60, height: 60, borderRadius: 30, backgroundColor: colores.fondo, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  tituloVacio: { fontSize: 17, fontWeight: '900', color: colores.texto, marginBottom: 6 },
  enfoqueDia: { flex: 1, color: colores.gris, fontSize: 13.5, fontWeight: '600' },
  bloqueDia: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colores.separador },
  cabeceraDia: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  dia: { fontSize: 16, fontWeight: '900', color: colores.rosaOscuro, width: 44 },
  musculo: { fontWeight: '700', fontSize: 15, color: colores.texto, marginBottom: 2 },
  ejercicio: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: colores.fondo, borderRadius: 12, marginTop: 6 },
  textoEjercicio: { fontSize: 15, color: colores.texto, flex: 1 },
  verGuia: { color: colores.rosa, fontWeight: '700', fontSize: 13 },
  texto: { fontSize: 15, color: colores.texto },
  acciones: { flexDirection: 'row', gap: 18, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colores.borde },
  accion: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  textoAccion: { color: colores.rosa, fontWeight: '700', fontSize: 14 },
  cabeceraModal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colores.borde, backgroundColor: '#fff' },
  tituloModal: { fontSize: 20, fontWeight: '900', color: colores.texto },
  input: { borderWidth: 1, borderColor: colores.borde, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colores.texto, backgroundColor: '#fff' },
  filaDias: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipDia: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderWidth: 1.5, borderColor: colores.borde },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: colores.borde },
  chipActivo: { backgroundColor: colores.rosa, borderColor: colores.rosa },
  textoChip: { color: colores.rosaOscuro, fontWeight: '700', fontSize: 13 },
  botonAgregar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 8, paddingVertical: 10, borderRadius: 12, borderWidth: 1.5, borderColor: colores.rosa, borderStyle: 'dashed' },
  textoAgregar: { color: colores.rosa, fontWeight: '800' },
  buscador: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: colores.borde },
  filaCatalogo: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 14, padding: 10, marginBottom: 8, borderWidth: 1, borderColor: colores.borde },
  miniatura: { width: 52, height: 52, borderRadius: 10, backgroundColor: colores.rosaSuave },
  sinFoto: { alignItems: 'center', justifyContent: 'center' },
  nombreCatalogo: { fontSize: 15, fontWeight: '700', color: colores.texto },
  modal: { padding: 22, paddingTop: 50, backgroundColor: colores.fondo, flexGrow: 1 },
  fotos: { flexDirection: 'row', gap: 10, marginVertical: 16 },
  foto: { width: '100%', aspectRatio: 1, borderRadius: 14, backgroundColor: '#fff' },
  pieFoto: { textAlign: 'center', color: colores.gris, fontSize: 12, marginTop: 4 },
  paso: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  numeroPaso: { width: 26, height: 26, borderRadius: 13, backgroundColor: colores.rosa, color: '#fff', textAlign: 'center', lineHeight: 26, fontWeight: '800', overflow: 'hidden' },
  textoPaso: { flex: 1, fontSize: 15, color: colores.texto, lineHeight: 21 }
});
let estilos = crearEstilos();
alCambiarPaleta(() => { estilos = crearEstilos(); });
