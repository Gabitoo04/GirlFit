// =============================================
// GIRL FIT - Módulo Rutinas (tarjetas, plantillas científicas, guía de ejercicios y asignación a clientas)
// =============================================
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/rutinas.js).
//   - Plantillas: datos/plantillas.js (solo datos); se carga una sola vez, al abrirlas
//   - Mapa del cuerpo: se reescribió aquí en React (MapaCuerpo) con los mismos dibujos y colores que
//     /js/mapaCuerpo.js, así no hay texto SVG armado a mano ni innerHTML.
//   - Diseño del prototipo: la lista de rutinas a la izquierda y la rutina abierta a la derecha (nombre, estado, días,
//     grupos musculares, ejercicios de cada día elegidos de la guía y las clientas que la tienen).
//   - Los ejercicios por día se guardan como JSON, igual que las plantillas: [{ diaSemana, musculos: [{ nombre, ejercicios }] }].
//     Una rutina antigua escrita a mano conserva su texto hasta que se le agreguen ejercicios de la guía.
//   - Tiempo real: 'cuentas' (el servidor lo emite al cambiar rutinas y sus asignaciones).
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { AccionesFila, Buscador, Estado, EstadoVacio, NombrePersona } from '../componentes/Ui.jsx';
import { api, fecha } from '../nucleo/api';
import { Swal, toast } from '../nucleo/avisos';
import { errorDe } from '../nucleo/validar';
import { hoyTexto } from '../nucleo/util';
import { useTiempoReal } from '../nucleo/tiempoReal';
import './Rutinas.css';
import { rangoFecha } from '../nucleo/fechas';

// "2026-11-01" + 30 -> "2026-12-01" (fecha local, sin corrimientos por zona horaria)
function sumarDiasTexto(texto, dias) {
  const [a, m, d] = String(texto || '').split('-').map(Number);
  if (!a || !m || !d) return '';
  return hoyTexto(new Date(a, m - 1, d + (dias || 0)));
}

// Fecha límite de una rutina activa: verde vigente, ámbar si vence en 3 días o menos, rojo si ya venció
function EstadoVence({ vence }) {
  if (!vence) return <Estado tipo="ok">Activa</Estado>;
  const faltan = Math.round((new Date(vence + 'T00:00:00') - new Date(hoyTexto() + 'T00:00:00')) / 86400000);
  if (faltan < 0) return <Estado tipo="error">Venció el {fecha(vence)}</Estado>;
  return <Estado tipo={faltan <= 3 ? 'aviso' : 'ok'}>{faltan === 0 ? 'Vence hoy' : `Hasta el ${fecha(vence)}`}</Estado>;
}

const DIAS_SEMANA = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };
const MUSCULOS = [['mPec', 'Pecho'], ['mEsp', 'Espalda'], ['mPie', 'Pierna'], ['mGlu', 'Glúteo'], ['mBic', 'Bíceps'], ['mTri', 'Tríceps'], ['mHom', 'Hombro'], ['mAbd', 'Abdomen']];
// Rutina en edición: dias = números 1..7; plan = { 1: [{ nombre, musculo }] }; texto = ejercicios escritos a mano (formato antiguo)
const VACIA = { id: null, nombre: '', estado: 'Activa', dias: [], musculos: [], plan: {}, texto: '' };
// Grupo muscular (los de la rutina) -> músculos del catálogo de ejercicios
const GRUPO_A_MUSCULOS = {
  Pecho: ['Pecho'], Espalda: ['Espalda', 'Dorsales', 'Lumbares', 'Trapecios'], Pierna: ['Cuádriceps', 'Femorales', 'Gemelos', 'Aductores', 'Abductores'],
  Glúteo: ['Glúteos'], Bíceps: ['Bíceps', 'Antebrazos'], Tríceps: ['Tríceps'], Hombro: ['Hombros'], Abdomen: ['Abdominales']
};

// ---------- Mapa del cuerpo (mismo dibujo que /js/mapaCuerpo.js) ----------
const COLOR = { base: '#ece3e7', borde: '#d9c9d1', principal: '#d6578f', secundario: '#f4b6d0', piel: '#f6eff2' };
const par = (cx, d) => [cx, 100 - cx].map(x => ({ ...d, cx: x }));
const ZONAS = {
  'f-trapecios': [{ t: 'polygon', points: '41,30 50,27 59,30 56,34 44,34' }],
  'f-hombros': par(31, { t: 'ellipse', cy: 39, rx: 7.5, ry: 7 }),
  'f-pecho': par(42, { t: 'ellipse', cy: 46, rx: 8.5, ry: 6.5 }),
  'f-biceps': par(25.5, { t: 'ellipse', cy: 57, rx: 4.6, ry: 9.5 }),
  'f-antebrazos': par(21.5, { t: 'ellipse', cy: 79, rx: 4, ry: 11 }),
  'f-abdominales': [{ t: 'rect', x: 44, y: 54, width: 12, height: 30, rx: 4 }],
  'f-oblicuos': par(38.5, { t: 'ellipse', cy: 67, rx: 4, ry: 10 }),
  'f-flexores': par(44.5, { t: 'ellipse', cy: 89, rx: 3.8, ry: 3.6 }),
  'f-abductores': par(34, { t: 'ellipse', cy: 97, rx: 3.4, ry: 8 }),
  'f-cuadriceps': par(41, { t: 'ellipse', cy: 114, rx: 7.5, ry: 19 }),
  'f-aductores': par(47.6, { t: 'ellipse', cy: 104, rx: 2.4, ry: 10 }),
  'f-gemelos': par(41.5, { t: 'ellipse', cy: 160, rx: 4.6, ry: 15 }),
  'b-trapecios': [{ t: 'polygon', points: '39,30 50,26 61,30 56,46 50,50 44,46' }],
  'b-hombros': par(31, { t: 'ellipse', cy: 39, rx: 7.5, ry: 7 }),
  'b-romboides': [{ t: 'rect', x: 45, y: 40, width: 10, height: 13, rx: 2 }],
  'b-dorsales': par(39, { t: 'ellipse', cy: 60, rx: 6.5, ry: 12 }),
  'b-lumbares': [{ t: 'rect', x: 44, y: 70, width: 12, height: 14, rx: 3 }],
  'b-triceps': par(25.5, { t: 'ellipse', cy: 57, rx: 4.6, ry: 9.5 }),
  'b-antebrazos': par(21.5, { t: 'ellipse', cy: 79, rx: 4, ry: 11 }),
  'b-gluteos': par(44, { t: 'ellipse', cy: 95, rx: 7.5, ry: 8 }),
  'b-femorales': par(42, { t: 'ellipse', cy: 121, rx: 6.8, ry: 18 }),
  'b-gemelos': par(42, { t: 'ellipse', cy: 158, rx: 5.6, ry: 14 })
};
// Nombre del músculo en el catálogo -> zonas que se pintan
const ZONAS_DE = {
  'Abdominales': ['f-abdominales'], 'Abdominales inferiores': ['f-abdominales'], 'Oblicuos': ['f-oblicuos'],
  'Core': ['f-abdominales', 'f-oblicuos', 'b-lumbares'], 'Pecho': ['f-pecho'], 'Pecho superior': ['f-pecho'],
  'Hombros': ['f-hombros', 'b-hombros'], 'Deltoides': ['f-hombros', 'b-hombros'], 'Manguito rotador': ['f-hombros', 'b-hombros'],
  'Deltoides posterior': ['b-hombros'], 'Bíceps': ['f-biceps'], 'Braquial': ['f-biceps'], 'Tríceps': ['b-triceps'],
  'Antebrazos': ['f-antebrazos', 'b-antebrazos'], 'Muñecas': ['f-antebrazos', 'b-antebrazos'], 'Agarre': ['f-antebrazos', 'b-antebrazos'],
  'Extensores de muñeca': ['b-antebrazos'], 'Flexores de muñeca': ['f-antebrazos'],
  'Espalda': ['b-dorsales', 'b-romboides', 'b-trapecios'], 'Dorsales': ['b-dorsales'], 'Espalda alta': ['b-romboides', 'b-trapecios'],
  'Romboides': ['b-romboides'], 'Trapecios': ['f-trapecios', 'b-trapecios'], 'Lumbares': ['b-lumbares'], 'Glúteos': ['b-gluteos'],
  'Cuádriceps': ['f-cuadriceps'], 'Femorales': ['b-femorales'], 'Gemelos': ['b-gemelos', 'f-gemelos'], 'Sóleo': ['b-gemelos'],
  'Tobillos': ['f-gemelos'], 'Aductores': ['f-aductores'], 'Abductores': ['f-abductores'], 'Flexores de cadera': ['f-flexores']
};

function Figura({ vista, pintadas, titulo, dx }) {
  return (
    <g transform={`translate(${dx},0)`}>
      <g fill={COLOR.piel} stroke={COLOR.borde} strokeWidth="0.8">
        <circle cx="50" cy="15" r="10" /><rect x="45" y="24" width="10" height="8" rx="3" />
        <path d="M30 32 Q50 26 70 32 L74 44 L72 88 Q66 96 60 98 L40 98 Q34 96 28 88 L26 44 Z" />
        <rect x="20" y="34" width="11" height="58" rx="5.5" /><rect x="69" y="34" width="11" height="58" rx="5.5" />
        <circle cx="23" cy="95" r="4.5" /><circle cx="77" cy="95" r="4.5" />
        <rect x="33" y="92" width="16" height="85" rx="7" /><rect x="51" y="92" width="16" height="85" rx="7" />
        <ellipse cx="40" cy="180" rx="7" ry="3.5" /><ellipse cx="60" cy="180" rx="7" ry="3.5" />
      </g>
      {Object.entries(ZONAS).filter(([id]) => id.startsWith(vista)).map(([id, formas]) => {
        const color = pintadas[id] === 'p' ? COLOR.principal : pintadas[id] === 's' ? COLOR.secundario : COLOR.base;
        return formas.map(({ t: Forma, ...atributos }, i) => <Forma key={`${id}-${i}`} {...atributos} fill={color} stroke={COLOR.borde} strokeWidth="0.6" />);
      })}
      <text x="50" y="196" textAnchor="middle" fontSize="8" fill="#888" fontFamily="sans-serif">{titulo}</text>
    </g>
  );
}

function MapaCuerpo({ principal, secundarios = [], ancho = 220 }) {
  const pintadas = {};
  for (const m of secundarios || []) (ZONAS_DE[m] || []).forEach(z => { pintadas[z] = 's'; });
  (ZONAS_DE[principal] || []).forEach(z => { pintadas[z] = 'p'; }); // el principal manda
  return (
    <svg viewBox="0 0 210 200" width={ancho} role="img" aria-label={`Músculos: ${principal || ''}`} xmlns="http://www.w3.org/2000/svg">
      <Figura vista="f" pintadas={pintadas} titulo="Frente" dx={0} />
      <Figura vista="b" pintadas={pintadas} titulo="Espalda" dx={108} />
    </svg>
  );
}

function LeyendaMapa() {
  const caja = (fondo) => <i style={{ width: 10, height: 10, borderRadius: 3, background: fondo, display: 'inline-block' }}></i>;
  return (
    <>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginRight: 12 }}>{caja(COLOR.principal)}Principal</span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{caja(COLOR.secundario)}Secundarios</span>
    </>
  );
}

// ---------- Plantillas (datos aparte, se cargan al abrirlas) ----------
let promesaPlantillas = null;
function cargarPlantillas() {
  if (!promesaPlantillas) {
    promesaPlantillas = import('../datos/plantillas.js').then(m => m.default)
      .catch(() => { promesaPlantillas = null; throw new Error('No se pudieron cargar las plantillas'); });
  }
  return promesaPlantillas;
}

// Una rutina guardada con el armador trae los ejercicios como JSON: [{ diaSemana, musculos: [{ nombre, ejercicios }] }]
function leerArmador(texto) {
  if (!texto || !texto.startsWith('[')) return null;
  try { return JSON.parse(texto); } catch { return null; }
}

const NUM_DIA = Object.fromEntries(Object.entries(DIAS_SEMANA).map(([n, d]) => [d.substring(0, 3).toLowerCase(), Number(n)]));
// "Lunes, Mié, viernes" -> [1, 3, 5]
const leerDias = (t) => [...new Set(String(t || '').split(',').map(x => x.trim()).filter(Boolean)
  .map(x => NUM_DIA[x.substring(0, 3).toLowerCase()]).filter(Boolean))].sort((a, b) => a - b);

// De una rutina guardada al borrador del editor
function aBorrador(r) {
  const plan = {};
  const json = leerArmador(r.ejercicios || '');
  if (json) json.forEach(d => { plan[d.diaSemana] = (d.musculos || []).flatMap(m => (m.ejercicios || []).map(nombre => ({ nombre, musculo: m.nombre }))); });
  const dias = leerDias(r.dias_semana);
  Object.keys(plan).forEach(n => { if (!dias.includes(Number(n))) dias.push(Number(n)); });
  return { id: r.id, nombre: r.nombre || '', estado: r.estado === 'Activa' ? 'Activa' : 'Inactiva', dias: dias.sort((a, b) => a - b),
    musculos: String(r.grupos_musculares || '').split(',').map(x => x.trim()).filter(Boolean), plan, texto: json ? '' : (r.ejercicios || '') };
}
// Del borrador a lo que guarda el servidor (los ejercicios de cada día agrupados por músculo, como las plantillas)
function aGuardar(b) {
  const conEjercicios = b.dias.filter(n => (b.plan[n] || []).length);
  const ejercicios = conEjercicios.length
    ? JSON.stringify(conEjercicios.map(n => {
      const porMusculo = new Map();
      b.plan[n].forEach(e => { const m = e.musculo || 'General'; porMusculo.set(m, [...(porMusculo.get(m) || []), e.nombre]); });
      return { diaSemana: n, musculos: [...porMusculo].map(([nombre, lista]) => ({ nombre, ejercicios: lista })) };
    }))
    : b.texto;
  return { nombre: b.nombre.trim(), estado: b.estado, ejercicios, dias_semana: b.dias.map(n => DIAS_SEMANA[n]).join(', '),
    grupos_musculares: MUSCULOS.map(m => m[1]).filter(m => b.musculos.includes(m)).join(', ') };
}

// ---------- Piezas pequeñas ----------
function Miniatura({ nombre, fotos, lado = 44 }) {
  const f = fotos[nombre];
  return f
    ? <img src={f.foto} alt="" loading="lazy" className="rounded flex-shrink-0" style={{ width: lado, height: lado, objectFit: 'cover' }} />
    : <span className="rounded d-inline-flex align-items-center justify-content-center flex-shrink-0 bg-light text-muted" style={{ width: lado, height: lado }}><i className="fas fa-dumbbell"></i></span>;
}

// Tira de fotos de los primeros ejercicios (vista rápida de una plantilla o rutina)
function TiraFotos({ nombres, fotos, max = 6 }) {
  const conFoto = [...new Set(nombres)].filter(n => fotos[n]);
  if (!conFoto.length) return null;
  const resto = conFoto.length - max;
  return (
    <div className="d-flex flex-wrap gap-1 mb-2">
      {conFoto.slice(0, max).map(n => <span key={n} title={n}><Miniatura nombre={n} fotos={fotos} lado={52} /></span>)}
      {resto > 0 ? <span className="rounded bg-light text-muted small d-inline-flex align-items-center justify-content-center" style={{ width: 52, height: 52 }}>+{resto}</span> : null}
    </div>
  );
}

// Fila de un ejercicio: foto, nombre, músculo y botón de guía
function FilaEjercicio({ nombre, musculo, fotos, verGuia }) {
  return (
    <li className="list-group-item d-flex align-items-center gap-2 bg-transparent text-dark border">
      <Miniatura nombre={nombre} fotos={fotos} />
      <span className="flex-grow-1 lh-sm">{nombre}{musculo ? <><br /><small className="text-muted">{musculo}</small></> : null}</span>
      <span className="text-nowrap"><button type="button" className="btn btn-sm text-secondary" title="Cómo se hace y qué músculos trabaja" onClick={() => verGuia(String(nombre))}><i className="fas fa-info-circle"></i></button></span>
    </li>
  );
}

export default function Rutinas({ sesion, ir }) {
  const [rutinas, setRutinas] = useState(null); // null = cargando
  const [falla, setFalla] = useState('');
  const [q, setQ] = useState('');
  const [fotos, setFotos] = useState({}); // { 'Sentadilla con barra': { foto, musculo } }
  const [catalogo, setCatalogo] = useState([]); // ejercicios de la guía: { nombre, musculo, equipo, foto }
  const [sel, setSel] = useState(null); // rutina abierta en el editor (borrador)
  const [original, setOriginal] = useState(''); // para saber si hay cambios sin guardar
  const [diaActivo, setDiaActivo] = useState(null);
  const [buscarEj, setBuscarEj] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [plantillas, setPlantillas] = useState(null); // null = cerrado, [] = abierto
  const [abiertas, setAbiertas] = useState({}); // plantillas con la lista de ejercicios desplegada
  const [guia, setGuia] = useState(null);
  const [asignar, setAsignar] = useState(null);
  const [clientas, setClientas] = useState(null); // asignaciones de la rutina abierta (null = cargando)
  const selRef = useRef(null);
  useEffect(() => { selRef.current = sel; }, [sel]);
  const espera = useRef(null);

  const cargar = useCallback(async () => {
    try {
      const datos = await api('/api/rutinas');
      setRutinas(datos.filter(r => r.estado !== 'Eliminada'));
      setFalla('');
      return datos;
    } catch (e) { setFalla(e.message); return null; }
  }, []);
  const cargarClientas = useCallback(async (rutinaId) => {
    if (!rutinaId) { setClientas([]); return; }
    try {
      const datos = await api(`/api/rutinas/asignaciones?rutina_id=${rutinaId}`);
      if (selRef.current && selRef.current.id === rutinaId) setClientas(datos);
    } catch { if (selRef.current && selRef.current.id === rutinaId) setClientas('error'); }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    api('/api/publico/ejercicios/fotos').then(d => setFotos(d || {})).catch(() => {});
    api('/api/publico/ejercicios/catalogo').then(d => setCatalogo(Array.isArray(d) ? d : [])).catch(() => {});
    return () => clearTimeout(espera.current);
  }, []);
  useTiempoReal(['cuentas'], () => {
    cargar();
    if (selRef.current && selRef.current.id) cargarClientas(selRef.current.id);
  });

  const hayCambios = !!sel && JSON.stringify(sel) !== original;
  async function puedeSalir() {
    if (!hayCambios) return true;
    const r = await Swal.fire({ icon: 'question', title: 'Hay cambios sin guardar', text: 'Si sigues, se pierden los cambios de esta rutina.', showCancelButton: true, confirmButtonText: 'Descartar cambios', cancelButtonText: 'Seguir editando' });
    return r.isConfirmed;
  }
  function abrir(b) {
    setSel(b); setOriginal(JSON.stringify(b)); setDiaActivo(b.dias[0] || null); setBuscarEj('');
    selRef.current = b;
    setClientas(b.id ? null : []);
    if (b.id) cargarClientas(b.id);
  }
  async function elegir(r) { if ((sel && sel.id === r.id) || !(await puedeSalir())) return; abrir(aBorrador(r)); }
  async function nueva() { if (!(await puedeSalir())) return; abrir({ ...VACIA, plan: {} }); }

  // ----- Guía del ejercicio -----
  async function verGuia(nombre) {
    try {
      const g = await api('/api/publico/ejercicios/guia?nombre=' + encodeURIComponent(nombre));
      setGuia(g);
    } catch (e) { Swal.fire('Guía no disponible', e.message || 'No se encontró el ejercicio', 'info'); }
  }

  // ----- Plantillas -----
  async function abrirPlantillas() {
    try { setPlantillas(await cargarPlantillas()); setAbiertas({}); } catch (e) { toast(e.message, 'error'); }
  }
  async function usarPlantilla(p) {
    const dias = p.dias.map(d => DIAS_SEMANA[d.diaSemana]);
    const musculos = new Set();
    p.dias.forEach(d => d.musculos.forEach(m => musculos.add(m.nombre)));
    try {
      const creada = await api('/api/rutinas', { metodo: 'POST', cuerpo: { nombre: p.nombre, dias_semana: dias.join(', '), grupos_musculares: [...musculos].join(', '), ejercicios: JSON.stringify(p.dias), estado: 'Activa' } });
      setPlantillas(null);
      const lista = await cargar();
      const id = creada && (creada.id || (creada.data && creada.data.id));
      const r = lista && lista.find(x => x.id === id);
      if (r) abrir(aBorrador(r));
      toast('Plantilla guardada como Nueva Rutina: ajústala a tu gusto');
    } catch (e) { toast(e.message || 'Error al guardar', 'error'); }
  }

  // ----- Editar el borrador -----
  const poner = (campo, valor) => setSel(b => ({ ...b, [campo]: valor }));
  function alternarDia(n) {
    const dias = sel.dias.includes(n) ? sel.dias.filter(x => x !== n) : [...sel.dias, n].sort((a, c) => a - c);
    setSel(b => ({ ...b, dias }));
    if (!sel.dias.includes(n)) setDiaActivo(n);
    else if (diaActivo === n) setDiaActivo(dias[0] || null);
  }
  const alternarGrupo = (g) => setSel(b => ({ ...b, musculos: b.musculos.includes(g) ? b.musculos.filter(x => x !== g) : [...b.musculos, g] }));
  function agregarEjercicio(e) {
    if (!diaActivo) return;
    setSel(b => {
      const lista = b.plan[diaActivo] || [];
      if (lista.some(x => x.nombre === e.nombre)) return b;
      return { ...b, plan: { ...b.plan, [diaActivo]: [...lista, { nombre: e.nombre, musculo: e.musculo }] } };
    });
  }
  const quitarEjercicio = (i) => setSel(b => ({ ...b, plan: { ...b.plan, [diaActivo]: (b.plan[diaActivo] || []).filter((_, j) => j !== i) } }));
  function moverEjercicio(i, paso) {
    setSel(b => {
      const lista = [...(b.plan[diaActivo] || [])];
      const j = i + paso;
      if (j < 0 || j >= lista.length) return b;
      [lista[i], lista[j]] = [lista[j], lista[i]];
      return { ...b, plan: { ...b.plan, [diaActivo]: lista } };
    });
  }

  async function guardar(ev) {
    ev.preventDefault();
    { const e = errorDe('nombreCosa', sel.nombre, true); if (e) return Swal.fire('Nombre de la rutina', e, 'info'); }
    setGuardando(true);
    try {
      const r = await api(sel.id ? `/api/rutinas/${sel.id}` : '/api/rutinas', { metodo: sel.id ? 'PUT' : 'POST', cuerpo: aGuardar(sel) });
      const lista = await cargar();
      const id = sel.id || (r && (r.id || (r.data && r.data.id)));
      const guardada = lista && lista.find(x => x.id === id);
      if (guardada) abrir(aBorrador(guardada)); else setOriginal(JSON.stringify(sel));
      toast(sel.id ? 'Rutina actualizada' : r && r.recuperada ? 'Se recuperó la rutina eliminada con ese nombre (con los datos nuevos)' : 'Rutina creada');
    } catch (e) { toast(e.estado ? (e.message || 'Error al guardar') : 'Error de red', 'error'); }
    setGuardando(false);
  }

  async function eliminar(id) {
    const r = await Swal.fire({
      title: '¿Eliminar esta rutina?', text: 'Dejará de verse en la lista. Las clientas que la tienen la conservan en su historial.', icon: 'warning', showCancelButton: true,
      confirmButtonColor: '#d33', cancelButtonColor: '#6c757d', confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar'
    });
    if (!r.isConfirmed) return;
    try {
      await api(`/api/rutinas/${id}`, { metodo: 'DELETE' });
      if (sel && sel.id === id) setSel(null);
      cargar();
      toast('Rutina eliminada');
    } catch (e) { toast('Error al eliminar', 'error'); }
  }

  // ----- Asignar a una clienta -----
  function abrirAsignar(r) {
    setAsignar({ rutina: r, buscar: '', resultados: null, elegida: null, desde: hoyTexto(), dias: '30', obs: '', guardando: false });
  }
  const ponerAsig = (campo) => (valor) => setAsignar(a => ({ ...a, [campo]: valor }));
  function escribirClienta(texto) {
    setAsignar(a => ({ ...a, buscar: texto, elegida: null }));
    clearTimeout(espera.current);
    espera.current = setTimeout(async () => {
      const t = texto.trim();
      if (t.length < 2) return setAsignar(a => ({ ...a, resultados: null }));
      try {
        const datos = await api('/api/rutinas/clientas?q=' + encodeURIComponent(t));
        setAsignar(a => (a && a.buscar === texto ? { ...a, resultados: datos } : a));
      } catch { setAsignar(a => (a && a.buscar === texto ? { ...a, resultados: 'error' } : a)); }
    }, 250);
  }
  function elegirClienta(c) { setAsignar(a => ({ ...a, elegida: c, resultados: null, buscar: c.nombre })); }
  async function guardarAsignacion(ev) {
    ev.preventDefault();
    if (!asignar.elegida) return Swal.fire('Elige una clienta', 'Busca por nombre o DNI y selecciónala de la lista.', 'info');
    setAsignar(a => ({ ...a, guardando: true }));
    try {
      const d = await api('/api/rutinas/asignaciones', { metodo: 'POST', cuerpo: { rutina_id: asignar.rutina.id, cliente_id: asignar.elegida.id, desde: asignar.desde, dias: asignar.dias, observaciones: asignar.obs } });
      setAsignar(null);
      toast(`Rutina asignada a ${d.cliente}`);
      cargar();
      if (selRef.current && selRef.current.id) cargarClientas(selRef.current.id);
    } catch (e) {
      Swal.fire('No se pudo asignar', e.message || 'Intenta de nuevo', 'warning');
      setAsignar(a => (a ? { ...a, guardando: false } : a));
    }
  }
  async function terminarAsignacion(a) {
    const r = await Swal.fire({ icon: 'question', title: 'Terminar rutina', text: 'La clienta quedará sin esta rutina (se guarda en su historial).', showCancelButton: true, confirmButtonText: 'Terminar', cancelButtonText: 'Cancelar' });
    if (!r.isConfirmed) return;
    try {
      await api(`/api/rutinas/asignaciones/${a.id}/finalizar`, { metodo: 'PUT' });
      toast('Rutina terminada');
      if (selRef.current && selRef.current.id) cargarClientas(selRef.current.id);
      cargar();
    } catch (e) { Swal.fire('No se pudo', e.message || 'Intenta de nuevo', 'warning'); }
  }

  // ----- Lista de la izquierda -----
  function resumenDe(r) {
    const dias = leerDias(r.dias_semana);
    const json = leerArmador(r.ejercicios || '');
    const n = json ? new Set(json.flatMap(d => (d.musculos || []).flatMap(m => m.ejercicios || []))).size : 0;
    const musculos = String(r.grupos_musculares || '').split(',').map(x => x.trim()).filter(Boolean);
    return { texto: `${dias.length ? `${dias.length} día${dias.length === 1 ? '' : 's'}` : 'Sin días'}${n ? ` · ${n} ejercicios` : ''}`, musculos };
  }
  const lista = (rutinas || []).filter(r => !q.trim() || [r.nombre, r.estado, r.dias_semana, r.grupos_musculares, r.ejercicios].join(' ').toLowerCase().includes(q.trim().toLowerCase()));

  // ----- Banco de ejercicios de la guía (filtrado por los grupos elegidos y por lo que escriba) -----
  let banco = [];
  if (sel) {
    const musc = new Set(sel.musculos.flatMap(g => GRUPO_A_MUSCULOS[g] || []));
    const t = buscarEj.trim().toLowerCase();
    const ya = new Set((sel.plan[diaActivo] || []).map(e => e.nombre));
    banco = catalogo.filter(e => !ya.has(e.nombre) && (t ? e.nombre.toLowerCase().includes(t) || String(e.musculo).toLowerCase().includes(t) : (!musc.size || musc.has(e.musculo))))
      .slice(0, t ? 30 : 18);
  }
  const delDia = sel && diaActivo ? (sel.plan[diaActivo] || []) : [];
  const totalEj = sel ? new Set(Object.values(sel.plan).flat().map(e => e.nombre)).size : 0;
  const activas = Array.isArray(clientas) ? clientas.filter(a => a.estado === 'Activa') : [];

  return (
    <Pagina titulo="Gestión de Rutinas" icono="fa-dumbbell" ayuda="Elige una rutina para editarla, o crea una desde cero o desde una plantilla. Los ejercicios de cada día salen de la guía, con sus fotos." sesion={sesion} ir={ir}
      acciones={<>
        <button type="button" className="btn btn-outline-dark fw-bold" onClick={abrirPlantillas}><i className="fas fa-clone me-2"></i>Usar una plantilla</button>
        <button type="button" className="btn btn-gym fw-bold" onClick={nueva}><i className="fas fa-plus me-2"></i>Nueva Rutina</button>
      </>}>
      <div className="rt-zona">
        {/* Lista de rutinas */}
        <aside className="rt-lista">
          <Buscador id="buscador-rutinas" placeholder="Buscar rutina por nombre o músculo" valor={q} alCambiar={setQ} />
          <div id="grid-rutinas" className="rt-lista-items">
            {falla ? <div className="text-danger small p-2">{falla}</div>
              : rutinas === null ? [1, 2, 3].map(i => <span key={i} className="gf-hueso d-block" style={{ height: 74, borderRadius: 16 }}></span>)
                : !rutinas.length ? <div className="text-muted small p-2">Aún no hay rutinas: crea una o usa una plantilla.</div>
                  : !lista.length ? <div className="text-muted small p-2">No hay rutinas con esa búsqueda.</div>
                    : lista.map(r => {
                      const x = resumenDe(r);
                      return (
                        <div key={r.id} className={`rt-item${sel && sel.id === r.id ? ' activo' : ''}`} role="button" tabIndex={0}
                          onClick={() => elegir(r)} onKeyDown={(e) => { if (e.key === 'Enter') elegir(r); }}>
                          <div className="d-flex align-items-start gap-2">
                            <h6 className="fw-bold mb-0 flex-grow-1">{r.nombre}</h6>
                            <Estado tipo={r.estado === 'Activa' ? 'ok' : 'neutro'}>{r.estado === 'Activa' ? 'Activa' : 'Inactiva'}</Estado>
                          </div>
                          <span className="rt-item-meta">{x.texto}{x.musculos.length ? ` · ${x.musculos.slice(0, 3).join(', ')}${x.musculos.length > 3 ? '…' : ''}` : ''}</span>
                          <span className="rt-item-clientas"><i className="fas fa-users me-1"></i>
                            <button type="button" className="btn btn-link btn-sm p-0 rt-clientas" data-unidad={(r.clientas || 0) === 1 ? ' clienta' : ' clientas'} title="Clientas con esta rutina" onClick={(e) => { e.stopPropagation(); elegir(r); }}>{r.clientas || 0}</button>
                          </span>
                        </div>
                      );
                    })}
          </div>
        </aside>

        {/* Rutina abierta */}
        <section className="rt-editor">
          {!sel ? (
            <div className="rt-tarjeta"><EstadoVacio icono="fa-dumbbell" texto="Elige una rutina de la lista" detalle="O crea una desde cero o a partir de una plantilla lista para usar." accion={{ texto: 'Nueva Rutina', icono: 'fa-plus', onClick: nueva }} /></div>
          ) : (
            <form id="formRutina" onSubmit={guardar} className="d-flex flex-column gap-3">
              <div className="rt-tarjeta">
                <div className="d-flex flex-wrap align-items-end gap-2 mb-3">
                  <div className="flex-grow-1" style={{ minWidth: 220 }}>
                    <label className="form-label fw-bold" htmlFor="rt_nombre">Nombre de la rutina</label>
                    <input type="text" className="form-control" id="rt_nombre" maxLength={100} placeholder="Ej: Full Body Principiantes" value={sel.nombre} onChange={(e) => poner('nombre', e.target.value)} />
                  </div>
                  <button type="button" className={`rt-estado ${sel.estado === 'Activa' ? 'activa' : ''}`} onClick={() => poner('estado', sel.estado === 'Activa' ? 'Inactiva' : 'Activa')} title="Una rutina inactiva no se puede asignar">
                    <span></span>{sel.estado}
                  </button>
                  {sel.id && sel.estado === 'Activa' ? <button type="button" className="btn btn-gym fw-bold" onClick={() => abrirAsignar(sel)}><i className="fas fa-user-plus me-2"></i>Asignar</button> : null}
                  {sel.id ? <AccionesFila menu={[{ texto: 'Eliminar rutina', icono: 'fa-trash', peligro: true, onClick: () => eliminar(sel.id) }]} /> : null}
                </div>
                <div className="row g-3">
                  <div className="col-lg-6">
                    <span className="form-label fw-bold d-block"><i className="far fa-calendar-alt me-1"></i> Días de la semana</span>
                    <div className="d-flex flex-wrap gap-2">
                      {Object.entries(DIAS_SEMANA).map(([n, d]) => (
                        <span className="rt-chip" key={n}>
                          <input type="checkbox" className="btn-check" id={`rt_dia_${n}`} checked={sel.dias.includes(Number(n))} onChange={() => alternarDia(Number(n))} />
                          <label htmlFor={`rt_dia_${n}`}>{d.substring(0, 3)}</label>
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="col-lg-6">
                    <span className="form-label fw-bold d-block"><i className="fas fa-dumbbell me-1"></i> Grupos musculares</span>
                    <div className="d-flex flex-wrap gap-2">
                      {MUSCULOS.map(([id, g]) => (
                        <span className="rt-chip" key={id}>
                          <input type="checkbox" className="btn-check" id={id} checked={sel.musculos.includes(g)} onChange={() => alternarGrupo(g)} />
                          <label htmlFor={id}>{g}</label>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rt-tarjeta">
                <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
                  <h6 className="fw-bold mb-0 flex-grow-1">Lista de ejercicios {totalEj ? <span className="text-muted fw-normal small">· {totalEj} en total</span> : null}</h6>
                  <div className="rt-dias-tabs" role="tablist">
                    {sel.dias.map(n => (
                      <button type="button" key={n} role="tab" aria-selected={diaActivo === n} className={diaActivo === n ? 'activo' : ''} onClick={() => setDiaActivo(n)}>
                        {DIAS_SEMANA[n].substring(0, 3)}<span>{(sel.plan[n] || []).length}</span>
                      </button>
                    ))}
                  </div>
                </div>
                {!sel.dias.length ? <div className="rt-aviso">Marca los días de entrenamiento para armar los ejercicios de cada día.</div> : (
                  <>
                    <div className="rt-dia-titulo">{DIAS_SEMANA[diaActivo]}</div>
                    {!delDia.length ? <div className="rt-aviso">Este día no tiene ejercicios todavía: agrégalos desde la guía, abajo.</div> : (
                      <ol className="rt-ejercicios">
                        {delDia.map((e, i) => (
                          <li key={`${e.nombre}-${i}`}>
                            <span className="rt-num">{i + 1}</span>
                            <Miniatura nombre={e.nombre} fotos={fotos} lado={46} />
                            <div className="flex-grow-1 min-w-0"><span className="fw-bold">{e.nombre}</span><span className="text-muted small"> · {e.musculo}</span></div>
                            <button type="button" className="rt-icono" title="Cómo se hace" onClick={() => verGuia(e.nombre)}><i className="fas fa-info-circle"></i></button>
                            <button type="button" className="rt-icono" title="Subir" disabled={i === 0} onClick={() => moverEjercicio(i, -1)}><i className="fas fa-arrow-up"></i></button>
                            <button type="button" className="rt-icono" title="Bajar" disabled={i === delDia.length - 1} onClick={() => moverEjercicio(i, 1)}><i className="fas fa-arrow-down"></i></button>
                            <button type="button" className="rt-icono peligro" title="Quitar ejercicio" onClick={() => quitarEjercicio(i)}><i className="fas fa-trash"></i></button>
                          </li>
                        ))}
                      </ol>
                    )}
                    <div className="rt-banco">
                      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                        <span className="fw-bold small flex-grow-1">Agregar desde la guía de ejercicios{sel.musculos.length && !buscarEj ? ` (${sel.musculos.join(', ')})` : ''}</span>
                        <input type="search" className="form-control form-control-sm" style={{ maxWidth: 240 }} placeholder="Buscar ejercicio o músculo" value={buscarEj} onChange={(e) => setBuscarEj(e.target.value)} aria-label="Buscar ejercicio" />
                      </div>
                      <div className="rt-banco-items" id="rt-banco">
                        {!catalogo.length ? <span className="text-muted small">Cargando la guía…</span>
                          : !banco.length ? <span className="text-muted small">No hay ejercicios con esa búsqueda.</span>
                            : banco.map(e => (
                              <button type="button" key={e.nombre} className="rt-banco-item" onClick={() => agregarEjercicio(e)} title={`${e.musculo}${e.equipo ? ` · ${e.equipo}` : ''}`}>
                                <i className="fas fa-plus"></i>{e.nombre}
                              </button>
                            ))}
                      </div>
                    </div>
                  </>
                )}
                {sel.texto || (!totalEj && !sel.id) ? (
                  <div className="mt-3">
                    <label className="form-label fw-bold small" htmlFor="ejerciciosRutina">{sel.texto && totalEj ? 'Ejercicios escritos a mano (se reemplazan al guardar con los de la guía)' : 'O escribe los ejercicios a mano'}</label>
                    <textarea className="form-control" id="ejerciciosRutina" rows={3} value={sel.texto} onChange={(e) => poner('texto', e.target.value)} placeholder={'1. Press de Banca (4x12)\n2. Sentadillas (4x10)...'}></textarea>
                  </div>
                ) : null}
              </div>

              <div className="rt-guardar">
                {hayCambios ? <span className="small text-muted flex-grow-1"><i className="fas fa-circle text-warning me-1" style={{ fontSize: 8 }}></i>Cambios sin guardar</span> : <span className="flex-grow-1"></span>}
                {hayCambios && sel.id ? <button type="button" className="btn btn-outline-dark fw-bold" onClick={() => abrir(JSON.parse(original))}>Descartar</button> : null}
                <button type="submit" className="btn btn-gym fw-bold" disabled={guardando || (!hayCambios && !!sel.id)}>{guardando ? 'Guardando…' : 'Guardar Rutina'}</button>
              </div>

              {sel.id ? (
                <div className="rt-tarjeta" id="cuerpoClientasRutina">
                  <h6 className="fw-bold mb-2">Clientas con esta rutina</h6>
                  {clientas === 'error' ? <p className="text-danger small mb-0">No se pudo cargar la lista</p>
                    : clientas === null ? <p className="text-muted small mb-0">Cargando…</p>
                      : !clientas.length ? <p className="text-muted small mb-0">Ninguna clienta tiene esta rutina todavía.</p>
                        : (
                          <ul className="rt-asignadas">
                            {clientas.map(a => (
                              <li key={a.id} className={a.estado === 'Activa' ? '' : 'pasada'}>
                                <span className="rt-avatar">{String(a.cliente || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase()}</span>
                                <div className="flex-grow-1 min-w-0">
                                  <NombrePersona nombre={a.cliente} />
                                  <div className="small text-muted">Desde {fecha(a.desde)}{a.observaciones ? ` · ${a.observaciones}` : ''}{a.asignado_por ? ` · asignó ${a.asignado_por}` : ''}</div>
                                </div>
                                {a.estado !== 'Activa' ? <span className="small text-muted">Terminó el {fecha(a.hasta)}</span> : <EstadoVence vence={a.vence} />}
                                {a.estado === 'Activa' ? <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => terminarAsignacion(a)}>Terminar</button> : null}
                              </li>
                            ))}
                          </ul>
                        )}
                  {activas.length ? <p className="small text-muted mt-2 mb-0">Los cambios que guardes los ven al instante en Mi cuenta y en la app.</p> : null}
                </div>
              ) : null}
            </form>
          )}
        </section>
      </div>

      {/* Plantillas científicas */}
      <Modal show={!!plantillas} onHide={() => setPlantillas(null)} size="lg" centered scrollable>
        <Modal.Header closeButton>
          <Modal.Title className="fw-bold fs-5" style={{ color: 'var(--gf-pink)' }}><i className="fas fa-clone me-2"></i> Plantillas de rutinas</Modal.Title>
        </Modal.Header>
        <Modal.Body className="bg-white text-dark">
          <div id="lista-plantillas">
            <div className="row">
              {(plantillas || []).map(p => {
                const todos = p.dias.flatMap(d => d.musculos.flatMap(m => m.ejercicios));
                return (
                  <div className="col-md-6 mb-3" key={p.id}>
                    <div className="card bg-white text-dark border h-100">
                      <div className="card-body d-flex flex-column">
                        <h5 className="card-title fw-bold" style={{ color: 'var(--gf-pink)' }}>{p.nombre}</h5>
                        <div className="mb-2"><Estado tipo="neutro">{p.nivel}</Estado></div>
                        <p className="card-text small mb-2">{p.resumen}</p>
                        <TiraFotos nombres={todos} fotos={fotos} />
                        <button type="button" className="btn btn-sm btn-outline-secondary w-100 mb-2" onClick={() => setAbiertas(a => ({ ...a, [p.id]: !a[p.id] }))}>
                          <i className="fas fa-list me-1"></i> Ver ejercicios ({new Set(todos).size})
                        </button>
                        {abiertas[p.id] ? (
                          <div className="mb-2">
                            {[...p.dias].sort((a, b) => a.diaSemana - b.diaSemana).map(d => (
                              <div key={d.diaSemana}>
                                <div className="fw-bold small mt-2 mb-1" style={{ color: 'var(--gf-pink)' }}>{DIAS_SEMANA[d.diaSemana] || 'Día ' + d.diaSemana}</div>
                                <ul className="list-group list-group-flush">
                                  {d.musculos.flatMap(m => m.ejercicios.map(e => <FilaEjercicio key={`${m.nombre}-${e}`} nombre={e} musculo={m.nombre} fotos={fotos} verGuia={verGuia} />))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        ) : null}
                        <button type="button" className="btn btn-sm btn-gym w-100 mt-auto" onClick={() => usarPlantilla(p)}>Usar esta Plantilla</button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Modal.Body>
      </Modal>

      {/* Guía de un ejercicio */}
      <Modal show={!!guia} onHide={() => setGuia(null)} size="lg" centered scrollable style={{ zIndex: 1070 }} backdropClassName="modal-guia-fondo">
        {guia ? (
          <>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{guia.nombre}</Modal.Title></Modal.Header>
            <Modal.Body>
              <div className="text-start">
                {guia.fotos && guia.fotos.length ? (
                  <div className="row g-2 mb-3">
                    {guia.fotos.map((f, i) => (
                      <div className="col-6 text-center" key={i}><img src={f} className="img-fluid rounded" alt={i ? 'Final' : 'Inicio'} /><div className="small text-muted">{i ? 'Final' : 'Inicio'}</div></div>
                    ))}
                  </div>
                ) : null}
                <div className="row g-3 align-items-start">
                  <div className="col-md-5 text-center"><MapaCuerpo principal={guia.musculo} secundarios={guia.secundarios} /><div className="small text-muted"><LeyendaMapa /></div></div>
                  <div className="col-md-7 small">
                    <p className="mb-1"><b>Trabaja:</b> {guia.musculo}</p>
                    {guia.secundarios && guia.secundarios.length ? <p className="mb-1"><b>También:</b> {guia.secundarios.join(', ')}</p> : null}
                    <p><b>Equipo:</b> {guia.equipo || '-'}</p>
                    {guia.pasos ? <ol className="ps-3">{guia.pasos.map((p, i) => <li className="mb-1" key={i}>{p}</li>)}</ol>
                      : <p className="text-muted">Este ejercicio aún no tiene pasos escritos: muéstrale la técnica a la clienta.</p>}
                  </div>
                </div>
                {guia.fuente_fotos ? <p className="small text-muted mt-2 mb-0">Fotos: {guia.fuente_fotos}.</p> : null}
              </div>
            </Modal.Body>
            <Modal.Footer><button type="button" className="btn btn-primary" onClick={() => setGuia(null)}>Cerrar</button></Modal.Footer>
          </>
        ) : null}
      </Modal>

      {/* Asignar rutina a una clienta */}
      <Modal show={!!asignar} onHide={() => setAsignar(null)} centered>
        {asignar ? (
          <form id="formAsignar" onSubmit={guardarAsignacion}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">Asignar "{asignar.rutina.nombre}"</Modal.Title></Modal.Header>
            <Modal.Body>
              <label className="form-label fw-bold" htmlFor="asig_buscar">Clienta</label>
              <input className="form-control" id="asig_buscar" placeholder="Escribe su nombre o DNI" autoComplete="off" autoFocus value={asignar.buscar} onChange={(e) => escribirClienta(e.target.value)} />
              <div className="list-group mt-1" id="asig_resultados">
                {asignar.resultados === 'error' ? <div className="list-group-item text-danger small">No se pudo buscar</div>
                  : asignar.resultados && !asignar.resultados.length ? <div className="list-group-item text-muted small">Sin resultados (solo clientas activas)</div>
                    : (asignar.resultados || []).map(c => (
                      <button type="button" key={c.id} className="list-group-item list-group-item-action" onClick={() => elegirClienta(c)}>
                        <strong>{c.nombre}</strong> <small className="text-muted">DNI {c.documento || '-'}</small>
                        {c.rutina_actual ? <small className="d-block text-muted">Rutina actual: {c.rutina_actual}</small> : null}
                      </button>
                    ))}
              </div>
              {asignar.elegida ? (
                <div className="alert alert-light border mt-2 mb-0" id="asig_elegida">
                  <i className="fas fa-user-check text-success me-2"></i><strong>{asignar.elegida.nombre}</strong> · DNI {asignar.elegida.documento || '-'}
                  {asignar.elegida.rutina_actual ? <div className="small text-muted mt-1">Rutina actual: {asignar.elegida.rutina_actual} (pasará a su historial)</div> : null}
                </div>
              ) : null}
              <div className="row g-2 mt-2">
                <div className="col-6"><label className="form-label fw-bold" htmlFor="asig_desde">Desde</label><input type="date" {...rangoFecha('cercano')} className="form-control" id="asig_desde" required value={asignar.desde} onChange={(e) => ponerAsig('desde')(e.target.value)} /></div>
                <div className="col-6"><label className="form-label fw-bold" htmlFor="asig_dias">Duración</label>
                  <select className="form-select" id="asig_dias" value={asignar.dias} onChange={(e) => ponerAsig('dias')(e.target.value)}>
                    <option value="14">2 semanas</option><option value="30">1 mes</option><option value="60">2 meses</option><option value="90">3 meses</option>
                  </select></div>
                <div className="col-12"><label className="form-label fw-bold" htmlFor="asig_obs">Indicaciones (opcional)</label><input className="form-control" id="asig_obs" maxLength={255} placeholder="Ej.: 3 series de 12, descanso 60 s" value={asignar.obs} onChange={(e) => ponerAsig('obs')(e.target.value)} /></div>
              </div>
              <div className="small mt-2"><i className="fas fa-hourglass-half me-1 text-muted"></i>Vigente hasta el <b>{fecha(sumarDiasTexto(asignar.desde, Number(asignar.dias)))}</b>. Al vencer, ella lo verá en Mi cuenta y te llegará el aviso "Rutinas por renovar".</div>
              <small className="text-muted d-block mt-1">Si la clienta ya tenía otra rutina, esa pasa a su historial. Si tiene correo, le enviamos la rutina.</small>
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setAsignar(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym fw-bold" id="asig_guardar" disabled={asignar.guardando}>Asignar</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

    </Pagina>
  );
}
