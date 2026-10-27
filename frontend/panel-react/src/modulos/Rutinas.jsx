// =============================================
// GIRL FIT - Módulo Rutinas (tarjetas, plantillas científicas, guía de ejercicios y asignación a clientas)
// =============================================
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/rutinas.js).
//   - Plantillas: /js/data/plantillas.js es un script de DATOS (define window.PLANTILLAS); se carga una sola vez
//     desde la misma URL que usa la vista antigua. No dibuja nada ni se le pasa ningún dato.
//   - Mapa del cuerpo: se reescribió aquí en React (MapaCuerpo) con los mismos dibujos y colores que
//     /js/mapaCuerpo.js, así no hay texto SVG armado a mano ni innerHTML.
//   - Tiempo real: 'cuentas' (el servidor lo emite al cambiar rutinas y sus asignaciones).
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { AccionesFila, BotonesGuardar, Buscador, Estado, EstadoVacio, NombrePersona } from '../componentes/Ui.jsx';
import { Campo, Selector } from '../componentes/Campos.jsx';
import { api, fecha } from '../nucleo/api';
import { Swal, toast } from '../nucleo/avisos';
import { hoyTexto } from '../nucleo/util';
import { useTiempoReal } from '../nucleo/tiempoReal';
import './Rutinas.css';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';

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
const DIAS = [['dLun', 'Lunes'], ['dMar', 'Martes'], ['dMie', 'Miércoles'], ['dJue', 'Jueves'], ['dVie', 'Viernes'], ['dSab', 'Sábado'], ['dDom', 'Domingo']];
const MUSCULOS = [['mPec', 'Pecho'], ['mEsp', 'Espalda'], ['mPie', 'Pierna'], ['mGlu', 'Glúteo'], ['mBic', 'Bíceps'], ['mTri', 'Tríceps'], ['mHom', 'Hombro'], ['mAbd', 'Abdomen']];
const VACIA = { id: null, nombre: '', dias: [], musculos: [], ejercicios: '', estado: 'Activa' };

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

// ---------- Plantillas (script de datos, se carga una sola vez) ----------
let promesaPlantillas = null;
function cargarPlantillas() {
  if (window.PLANTILLAS) return Promise.resolve(window.PLANTILLAS);
  if (!promesaPlantillas) {
    promesaPlantillas = new Promise((ok, falla) => {
      const s = document.createElement('script');
      s.src = '/js/data/plantillas.js?v=20261020lim';
      s.onload = () => (window.PLANTILLAS ? ok(window.PLANTILLAS) : falla(new Error('Plantillas no disponibles')));
      s.onerror = () => falla(new Error('No se pudieron cargar las plantillas'));
      document.head.appendChild(s);
    }).catch((e) => { promesaPlantillas = null; throw e; });
  }
  return promesaPlantillas;
}

// Una rutina guardada con el armador trae los ejercicios como JSON: [{ diaSemana, musculos: [{ nombre, ejercicios }] }]
function leerArmador(texto) {
  if (!texto || !texto.startsWith('[')) return null;
  try { return JSON.parse(texto); } catch { return null; }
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

// Casillas para elegir varios (días de la semana, grupos musculares)
function GrupoCasillas({ icono, titulo, opciones, elegidos, alAlternar }) {
  return (
    <>
      <label className="form-label fw-bold"><i className={`${icono} me-1`}></i> {titulo}</label>
      <div className="d-flex flex-wrap gap-2">
        {opciones.map(([id, nombre]) => (
          <div className="form-check" key={id}>
            <input className="form-check-input" type="checkbox" id={id} checked={elegidos.includes(nombre)} onChange={() => alAlternar(nombre)} />
            <label className="form-check-label" htmlFor={id}>{nombre}</label>
          </div>
        ))}
      </div>
    </>
  );
}

export default function Rutinas({ sesion, ir }) {
  const [rutinas, setRutinas] = useState(null); // null = cargando
  const [falla, setFalla] = useState('');
  const [q, setQ] = useState('');
  const [fotos, setFotos] = useState({}); // { 'Sentadilla con barra': { foto, musculo } }
  const [editando, setEditando] = useState(null); // formulario de rutina (null = cerrado)
  const [guardando, setGuardando] = useState(false);
  const [plantillas, setPlantillas] = useState(null); // null = cerrado, [] = abierto
  const [abiertas, setAbiertas] = useState({}); // plantillas con la lista de ejercicios desplegada
  const [guia, setGuia] = useState(null);
  const [asignar, setAsignar] = useState(null);
  const [verClientas, setVerClientas] = useState(null); // { rutina, datos, error }
  const verClientasRef = useRef(null);
  useEffect(() => { verClientasRef.current = verClientas; }, [verClientas]);
  const espera = useRef(null);

  const cargar = useCallback(async () => {
    try {
      const datos = await api('/api/rutinas');
      setRutinas(datos.filter(r => r.estado !== 'Eliminada'));
      setFalla('');
    } catch (e) { setFalla(e.message); }
  }, []);

  const cargarClientas = useCallback(async (rutinaId) => {
    try {
      const datos = await api(`/api/rutinas/asignaciones?rutina_id=${rutinaId}`);
      setVerClientas(v => (v && v.rutina.id === rutinaId ? { ...v, datos, error: false } : v));
    } catch { setVerClientas(v => (v && v.rutina.id === rutinaId ? { ...v, error: true } : v)); }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    api('/api/publico/ejercicios/fotos').then(d => setFotos(d || {})).catch(() => {});
    return () => clearTimeout(espera.current);
  }, []);
  useTiempoReal(['cuentas'], () => {
    cargar();
    if (verClientasRef.current) cargarClientas(verClientasRef.current.rutina.id);
  });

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
      await api('/api/rutinas', { metodo: 'POST', cuerpo: { nombre: p.nombre, dias_semana: dias.join(', '), grupos_musculares: [...musculos].join(', '), ejercicios: JSON.stringify(p.dias), estado: 'Activa' } });
      setPlantillas(null);
      cargar();
      toast('Plantilla guardada como Nueva Rutina');
    } catch (e) { toast(e.message || 'Error al guardar', 'error'); }
  }

  // ----- Crear / editar / eliminar -----
  function nueva() { setEditando({ ...VACIA }); }

  function editar(r) {
    let texto = r.ejercicios || '';
    const plan = leerArmador(texto);
    if (plan) {
      const lineas = [];
      plan.forEach(dia => {
        lineas.push(`--- ${DIAS_SEMANA[dia.diaSemana] || 'Día'} ---`);
        dia.musculos.forEach(m => lineas.push(`${m.nombre}: ${m.ejercicios.join(', ')}`));
        lineas.push('');
      });
      texto = lineas.join('\n').trim();
    }
    const lista = (t) => (t ? t.split(',').map(s => s.trim()) : []);
    setEditando({ id: r.id, nombre: r.nombre, dias: lista(r.dias_semana), musculos: lista(r.grupos_musculares), ejercicios: texto, estado: r.estado });
  }

  const poner = (campo) => (valor) => setEditando(e => ({ ...e, [campo]: valor }));
  const alternar = (campo, valor) => setEditando(e => ({ ...e, [campo]: e[campo].includes(valor) ? e[campo].filter(x => x !== valor) : [...e[campo], valor] }));

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombre, dias, musculos, ejercicios, estado } = editando;
    setGuardando(true);
    try {
      await api(id ? `/api/rutinas/${id}` : '/api/rutinas', {
        metodo: id ? 'PUT' : 'POST',
        cuerpo: { nombre, dias_semana: DIAS.map(d => d[1]).filter(d => dias.includes(d)).join(', '), grupos_musculares: MUSCULOS.map(m => m[1]).filter(m => musculos.includes(m)).join(', '), ejercicios, estado }
      });
      setEditando(null);
      cargar();
      toast(id ? 'Rutina actualizada' : 'Rutina creada');
    } catch (e) { toast(e.estado ? 'Error al guardar' : 'Error de red', 'error'); }
    setGuardando(false);
  }

  async function eliminar(id) {
    const r = await Swal.fire({
      title: '¿Eliminar esta rutina?', text: 'Dejará de verse en la lista. No se borra: queda en el historial.', icon: 'warning', showCancelButton: true,
      confirmButtonColor: '#d33', cancelButtonColor: '#6c757d', confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar'
    });
    if (!r.isConfirmed) return;
    try {
      await api(`/api/rutinas/${id}`, { metodo: 'DELETE' });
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

  function elegirClienta(c) {
    setAsignar(a => ({ ...a, elegida: c, resultados: null, buscar: c.nombre }));
  }

  async function guardarAsignacion(ev) {
    ev.preventDefault();
    if (!asignar.elegida) return Swal.fire('Elige una clienta', 'Busca por nombre o DNI y selecciónala de la lista.', 'info');
    setAsignar(a => ({ ...a, guardando: true }));
    try {
      const d = await api('/api/rutinas/asignaciones', { metodo: 'POST', cuerpo: { rutina_id: asignar.rutina.id, cliente_id: asignar.elegida.id, desde: asignar.desde, dias: asignar.dias, observaciones: asignar.obs } });
      setAsignar(null);
      toast(`Rutina asignada a ${d.cliente}`);
      cargar();
    } catch (e) {
      Swal.fire('No se pudo asignar', e.message || 'Intenta de nuevo', 'warning');
      setAsignar(a => (a ? { ...a, guardando: false } : a));
    }
  }

  // ----- Clientas que tienen la rutina -----
  function abrirClientas(r) {
    setVerClientas({ rutina: r, datos: null, error: false });
    cargarClientas(r.id);
  }

  async function terminarAsignacion(a) {
    const r = await Swal.fire({ icon: 'question', title: 'Terminar rutina', text: 'La clienta quedará sin esta rutina (se guarda en su historial).', showCancelButton: true, confirmButtonText: 'Terminar', cancelButtonText: 'Cancelar' });
    if (!r.isConfirmed) return;
    try {
      await api(`/api/rutinas/asignaciones/${a.id}/finalizar`, { metodo: 'PUT' });
      toast('Rutina terminada');
      cargarClientas(verClientas.rutina.id);
      cargar();
    } catch (e) { Swal.fire('No se pudo', e.message || 'Intenta de nuevo', 'warning'); }
  }

  // ----- Tarjetas -----
  function datosTarjeta(r) {
    const dias = r.dias_semana ? r.dias_semana.split(',').map(d => d.trim().substring(0, 3)) : [];
    const musculos = r.grupos_musculares ? r.grupos_musculares.split(',').map(m => m.trim()) : [];
    let texto = r.ejercicios || 'Sin ejercicios descritos.';
    let nombres = [];
    const plan = leerArmador(texto);
    if (plan) {
      try {
        plan.forEach(dia => dia.musculos.forEach(m => nombres.push(...m.ejercicios)));
        texto = [...new Set(nombres)].join(', ');
      } catch { nombres = []; }
    }
    return { dias, musculos, texto, nombres };
  }

  const lista = (rutinas || []).map(r => ({ r, t: datosTarjeta(r) }))
    .filter(({ r, t }) => !q.trim() || [r.nombre, r.estado, t.dias.join(' '), t.musculos.join(' '), t.texto].join(' ').toLowerCase().includes(q.trim().toLowerCase()));

  const acciones = (
    <>
      <button type="button" className="btn btn-outline-dark fw-bold" onClick={abrirPlantillas}><i className="fas fa-clone me-2"></i>Usar una plantilla</button>
      <button type="button" className="btn btn-gym fw-bold" onClick={nueva}><i className="fas fa-plus me-2"></i>Nueva Rutina</button>
    </>
  );

  const pagClientas = usePaginaLocal(verClientas && verClientas.datos);
  return (
    <Pagina titulo="Gestión de Rutinas" icono="fa-dumbbell" ayuda="Crea rutinas de entrenamiento y asígnalas a tus clientas." acciones={acciones} sesion={sesion} ir={ir}>
      <div className="mb-3">
        <Buscador id="buscador-rutinas" placeholder="Buscar rutina por nombre o músculo" valor={q} alCambiar={setQ} />
      </div>

      <h5 className="fw-bold mb-3"><i className="fas fa-dumbbell me-2" style={{ color: 'var(--gf-pink)' }}></i> Mis Rutinas</h5>
      <div className="row" id="grid-rutinas">
        {falla ? <div className="col-12 text-center text-danger py-5"><p>{falla}</p></div>
          : rutinas === null ? <div className="col-12 text-center text-muted py-5"><i className="fas fa-spinner fa-spin fa-2x mb-3"></i><p>Cargando rutinas...</p></div>
            : !rutinas.length ? <div className="col-12"><EstadoVacio icono="fa-dumbbell" texto="No hay rutinas creadas aún." detalle="Crea una desde cero o parte de una plantilla lista para usar." accion={{ texto: 'Nueva Rutina', icono: 'fa-plus', onClick: nueva }} /></div>
              : !lista.length ? <div className="col-12"><EstadoVacio icono="fa-search" texto="No se encontró ninguna rutina con esa búsqueda." detalle="Prueba con otro nombre o con un músculo, por ejemplo Pierna." accion={{ texto: 'Ver todas', icono: 'fa-times', onClick: () => setQ('') }} /></div>
              : lista.map(({ r, t }) => (
                <div className="col-md-6 mb-4" key={r.id}>
                  <div className="card h-100 shadow-sm bg-white text-dark border" style={{ borderRadius: 12, overflow: 'hidden' }}>
                    <div className="card-header bg-white text-dark border-bottom d-flex justify-content-between align-items-center pt-3 pb-2">
                      <h5 className="card-title fw-bold mb-0 text-truncate" title={r.nombre}>{r.nombre}</h5>
                      <Estado tipo={r.estado === 'Activa' ? 'ok' : 'neutro'}>{r.estado === 'Activa' ? 'Activa' : 'Inactiva'}</Estado>
                    </div>
                    <div className="card-body">
                      <div className="mb-3">
                        <small className="text-muted text-uppercase fw-bold d-block mb-1" style={{ fontSize: '0.7rem' }}>Días de Entrenamiento</small>
                        <div>{t.dias.length ? t.dias.map((d, i) => <span key={i} className="badge bg-light text-dark border me-1 mb-1">{d}</span>) : '-'}</div>
                      </div>
                      <div className="mb-3">
                        <small className="text-muted text-uppercase fw-bold d-block mb-1" style={{ fontSize: '0.7rem' }}>Enfoque Muscular</small>
                        <div>{t.musculos.length ? t.musculos.map((m, i) => <span key={i} className="badge text-dark me-1 mb-1" style={{ backgroundColor: 'var(--gf-pink)' }}>{m}</span>) : '-'}</div>
                      </div>
                      <div>
                        <small className="text-muted text-uppercase fw-bold d-block mb-1" style={{ fontSize: '0.7rem' }}>Ejercicios Principales</small>
                        <TiraFotos nombres={t.nombres} fotos={fotos} max={7} />
                        <p className="small mb-0 text-dark" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t.texto}</p>
                      </div>
                    </div>
                    <div className="card-footer bg-white border-top pt-2 pb-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
                      {/* El número va dentro del botón; la palabra "clienta(s)" la pone el estilo (Rutinas.css) */}
                      <button type="button" className="btn btn-link btn-sm p-0 rt-clientas" data-unidad={(r.clientas || 0) === 1 ? ' clienta' : ' clientas'} onClick={() => abrirClientas(r)} title="Clientas con esta rutina">{r.clientas || 0}</button>
                      <AccionesFila
                        acciones={[
                          { texto: 'Asignar a clientas', icono: 'fa-user-plus', clase: 'btn-gym fw-bold', onClick: () => abrirAsignar(r), oculto: r.estado !== 'Activa' },
                          { texto: 'Editar', icono: 'fa-edit', onClick: () => editar(r) }
                        ]}
                        menu={[{ texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminar(r.id) }]} />
                    </div>
                  </div>
                </div>
              ))}
      </div>

      {/* Crear / editar rutina */}
      <Modal show={!!editando} onHide={() => setEditando(null)} size="lg">
        {editando ? (
          <form id="formRutina" onSubmit={guardar}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{editando.id ? 'Editar Rutina' : 'Nueva Rutina'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <Campo etiqueta={<span className="fw-bold">Nombre de la Rutina</span>} valor={editando.nombre} alCambiar={poner('nombre')} obligatorio placeholder="Ej: Full Body Principiantes" clase="mb-3" />
              <div className="row mb-3">
                <div className="col-md-6">
                  <GrupoCasillas icono="far fa-calendar-alt" titulo="Días de la Semana" opciones={DIAS} elegidos={editando.dias} alAlternar={(n) => alternar('dias', n)} />
                </div>
                <div className="col-md-6">
                  <GrupoCasillas icono="fas fa-dumbbell" titulo="Grupos Musculares" opciones={MUSCULOS} elegidos={editando.musculos} alAlternar={(n) => alternar('musculos', n)} />
                </div>
              </div>
              <div className="mb-3">
                <label className="form-label fw-bold" htmlFor="ejerciciosRutina">Lista de Ejercicios</label>
                <textarea className="form-control" id="ejerciciosRutina" rows={4} value={editando.ejercicios} onChange={(e) => poner('ejercicios')(e.target.value)} placeholder={'1. Press de Banca (4x12)\n2. Sentadillas (4x10)...'}></textarea>
              </div>
              <Selector etiqueta={<span className="fw-bold">Estado</span>} valor={editando.estado} alCambiar={poner('estado')} opciones={['Activa', 'Inactiva']} clase="mb-3" required />
            </Modal.Body>
            <Modal.Footer>
              <BotonesGuardar alCancelar={() => setEditando(null)} guardando={guardando} texto="Guardar Rutina" />
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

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
                <div className="col-6"><label className="form-label fw-bold" htmlFor="asig_desde">Desde</label><input type="date" className="form-control" id="asig_desde" required value={asignar.desde} onChange={(e) => ponerAsig('desde')(e.target.value)} /></div>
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

      {/* Clientas que tienen la rutina */}
      <Modal show={!!verClientas} onHide={() => setVerClientas(null)} size="lg" centered scrollable>
        {verClientas ? (
          <>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">Clientas con "{verClientas.rutina.nombre}"</Modal.Title></Modal.Header>
            <Modal.Body id="cuerpoClientasRutina">
              {verClientas.error ? <p className="text-center text-danger py-3">No se pudo cargar la lista</p>
                : verClientas.datos === null ? <p className="text-center text-muted py-3">Cargando...</p>
                  : !verClientas.datos.length ? <p className="text-center text-muted py-3">Ninguna clienta tiene esta rutina todavía.</p>
                    : (
                      <>
                      <table className="table table-sm align-middle mb-0">
                        <thead><tr><th>Clienta</th><th>Desde</th><th>Hasta / vence</th><th>Indicaciones</th><th>Asignó</th><th></th></tr></thead>
                        <tbody>
                          {pagClientas.filas.map(a => (
                            <tr key={a.id} className={a.estado === 'Activa' ? '' : 'text-muted'}>
                              <td><NombrePersona nombre={a.cliente} /><div className="small text-muted">DNI {a.documento || '-'}</div></td>
                              <td className="small">{fecha(a.desde)}</td>
                              <td className="small">{a.estado !== 'Activa' ? fecha(a.hasta) : <EstadoVence vence={a.vence} />}</td>
                              <td className="small">{a.observaciones || '-'}</td>
                              <td className="small">{a.asignado_por || '-'}</td>
                              <td>{a.estado === 'Activa' ? <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => terminarAsignacion(a)}>Terminar</button> : null}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <ControlesPagina lista={pagClientas} />
                      </>
                    )}
            </Modal.Body>
          </>
        ) : null}
      </Modal>
    </Pagina>
  );
}
