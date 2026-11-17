// =============================================
// GIRL FIT - Carrusel del inicio de la página web (diapositivas + ofertas automáticas)
// =============================================
// Diseño del prototipo (sección Página web): lista de diapositivas a la izquierda (subir/bajar y visible en la web),
// el editor debajo y la vista previa a la derecha, donde se arrastra la foto para encuadrarla. Misma API de siempre.
//   - foto: undefined = no cambiar; null = quitar; 'data:...' = nueva (se reduce a 1600 px).
//   - Encuadre: se arrastra la foto en la vista previa ("X% Y%", igual que object-position en la web).
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import Recortador from '../componentes/Recortador.jsx';
import { Campo, Selector } from '../componentes/Campos.jsx';
import { Estado } from '../componentes/Ui.jsx';
import { EditorWeb, Interruptor, ListaWeb, VistaPrevia, reordenar, useEdicionWeb } from '../componentes/SeccionWeb.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto, reducirFoto } from '../nucleo/util';
import './Carrusel.css';
import { rangoFecha } from '../nucleo/fechas';

const DESTINOS = { membresias: 'Membresías', tienda: 'Tienda', espacios: 'Espacios', entrenadoras: 'Entrenadoras', locales: 'Locales' };
const VACIA = { id: null, titulo: '', texto: '', boton_texto: '', boton_destino: '', desde: '', hasta: '', orden: '0', estado: 'Activo', completa: false, foto: null, encuadre: '50% 50%' };
const fecha = (f) => (f ? f.split('-').reverse().join('/') : '');

// Estado según las fechas: lo que la web mostraría hoy
function vigencia(d) {
  const hoy = hoyTexto();
  if (d.estado !== 'Activo') return ['Inactiva', 'neutro'];
  if (d.desde && d.desde > hoy) return [`Desde el ${fecha(d.desde)}`, 'aviso'];
  if (d.hasta && d.hasta < hoy) return ['Vencida', 'error'];
  return ['En la web', 'ok'];
}

function leerEncuadre(texto) {
  const m = String(texto || '').match(/^(\d+)% (\d+)%$/);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 50, y: 50 };
}
const textoEncuadre = (e) => `${Math.round(e.x)}% ${Math.round(e.y)}%`;

// Diapositiva tal como se ve en la web (tarjeta de la lista y vista previa del formulario)
function Diapo({ foto, encuadre, completa, titulo, texto, botonTexto, insignia, clase = '', ...resto }) {
  const estilo = { backgroundImage: foto ? `url("${foto}")` : '', backgroundPosition: encuadre || '50% 50%' };
  if (completa && foto) estilo['--foto'] = `url("${foto}")`; // imagen completa sobre la misma imagen desenfocada
  const sinTexto = !!foto && !titulo; // banner: sin título ni sombra encima
  return (
    <div className={`diapo${clase ? ' ' + clase : ''}${completa && foto ? ' completa' : ''}${sinTexto ? ' sin-texto' : ''}`} style={estilo} {...resto}>
      <div className="diapo-img"></div>
      {insignia}
      <div className="diapo-texto">
        <h5>{titulo || 'Título de la diapositiva'}</h5>
        <p>{texto || ''}</p>
        <span className="diapo-boton" style={{ display: botonTexto ? '' : 'none' }}>{botonTexto || ''}</span>
      </div>
    </div>
  );
}

export default function Carrusel({ sesion, ir }) {
  const [lista, setLista] = useState(null); // null = cargando
  const [falla, setFalla] = useState('');
  const [ofertas, setOfertas] = useState(false);
  const [foto, setFoto] = useState(undefined); // undefined = no cambiar; null = quitar; 'data:...' = nueva
  const [arrastrando, setArrastrando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [ocupado, setOcupado] = useState(false); // ordenando o cambiando la visibilidad
  const [porRecortar, setPorRecortar] = useState(null); // foto elegida, esperando que se elija qué parte subir
  const proporcion = useRef(null); // ancho / alto de la foto actual
  const inicio = useRef(null);
  const archivo = useRef(null);

  const cargar = useCallback(async () => {
    try {
      const d = await api('/api/carrusel');
      setLista(d.diapositivas);
      setOfertas(!!d.ofertas_automaticas);
      setFalla('');
    } catch (e) { setFalla(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  // El servidor avisa "portada" cuando cambian el carrusel, los espacios o las ofertas de planes y productos
  useTiempoReal(['portada'], cargar);

  function medirFoto(src) {
    proporcion.current = null;
    if (!src) return;
    const img = new Image();
    img.onload = () => { proporcion.current = img.width / img.height; };
    img.src = src;
  }

  const ed = useEdicionWeb({
    lista,
    otrosCambios: foto !== undefined,
    aFormulario: (d) => ({ ...VACIA, ...d, titulo: d.titulo || '', texto: d.texto || '', boton_texto: d.boton_texto || '', boton_destino: d.boton_destino || '', desde: d.desde || '', hasta: d.hasta || '', orden: String(d.orden ?? ''), completa: d.ajuste === 'Completa', foto: d.foto || null, encuadre: textoEncuadre(leerEncuadre(d.encuadre)) }),
    vacio: () => ({ ...VACIA, orden: String((lista || []).length + 1) }),
    alAbrir: (d) => { setFoto(undefined); medirFoto(d && d.foto); if (archivo.current) archivo.current.value = ''; }
  });
  const { editando, poner } = ed;
  const encuadre = leerEncuadre(editando && editando.encuadre);
  const setEncuadre = (e) => ed.setEditando(f => ({ ...f, encuadre: textoEncuadre(typeof e === 'function' ? e(leerEncuadre(f.encuadre)) : e) }));
  const fotoForm = editando ? (foto === undefined ? editando.foto : foto) : null;

  async function elegirFoto(ev) {
    const f = ev.target.files[0];
    if (!f) return;
    setProcesando(true); // no se guarda sin la foto mientras se procesa
    try {
      setPorRecortar(await reducirFoto(f, { lado: 1600 }));
    } catch (e) { advertencia('Foto', e.message); }
    ev.target.value = ''; // permite volver a elegir la misma foto
    setProcesando(false);
  }

  // Recorte elegido: se sube solo esa parte (ya tiene la forma del recuadro, va centrada)
  function usarRecorte(recorte) {
    setPorRecortar(null);
    setFoto(recorte);
    proporcion.current = 4 / 3;
    ed.setEditando(e => ({ ...e, completa: false, encuadre: '50% 50%' }));
  }
  // Banner que ya trae su texto o foto muy vertical: se sube entera, sin recortar
  async function usarCompleta() {
    const nueva = porRecortar;
    setPorRecortar(null);
    setProcesando(true);
    try {
      setFoto(nueva);
      const img = new Image();
      await new Promise((ok) => { img.onload = ok; img.onerror = ok; img.src = nueva; });
      proporcion.current = img.width / img.height;
      ed.setEditando(e => ({ ...e, completa: true, encuadre: '50% 50%' }));
    } catch (e) { advertencia('Foto', e.message); }
    setProcesando(false);
  }
  function quitarFoto() {
    setFoto(null);
    proporcion.current = null;
    if (archivo.current) archivo.current.value = '';
  }

  // Arrastrar la foto en la vista previa: se calcula cuánto sobra de la foto para que siga al mouse
  function empezarArrastre(e) {
    if (!fotoForm || !proporcion.current || editando.completa) return; // completa: no se recorta
    inicio.current = { px: e.clientX, py: e.clientY, x: encuadre.x, y: encuadre.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    setArrastrando(true);
  }
  function moverArrastre(e) {
    const i = inicio.current;
    if (!i) return;
    const caja = e.currentTarget.getBoundingClientRect();
    const escala = Math.max(caja.width / (caja.height * proporcion.current), 1);
    const sobraX = caja.height * proporcion.current * escala - caja.width;
    const sobraY = caja.height * escala - caja.height;
    const limitar = (v) => Math.min(100, Math.max(0, v));
    setEncuadre(a => ({
      x: sobraX > 1 ? limitar(i.x - (e.clientX - i.px) / sobraX * 100) : a.x,
      y: sobraY > 1 ? limitar(i.y - (e.clientY - i.py) / sobraY * 100) : a.y
    }));
  }
  function soltarArrastre() { inicio.current = null; setArrastrando(false); }

  // Cuerpo que pide el servidor para guardar una diapositiva (sin la foto, que solo va si cambió)
  const cuerpoDe = (x, cambios = {}) => ({
    titulo: x.titulo || '', texto: x.texto || '', boton_texto: x.boton_texto || '', boton_destino: x.boton_destino || '',
    desde: x.desde || '', hasta: x.hasta || '', estado: x.estado, encuadre: x.encuadre, ajuste: x.ajuste, orden: x.orden, ...cambios
  });

  async function guardar(ev) {
    ev.preventDefault();
    const { id, titulo, texto, boton_texto, boton_destino, desde, hasta, orden, estado, completa } = editando;
    const datos = { titulo, texto, boton_texto, boton_destino, desde, hasta, orden, estado, encuadre: textoEncuadre(encuadre), ajuste: completa ? 'Completa' : 'Recortar' };
    if (foto !== undefined) datos.foto = foto;
    setGuardando(true);
    try {
      await api(id ? `/api/carrusel/${id}` : '/api/carrusel', { metodo: id ? 'PUT' : 'POST', cuerpo: datos });
      ed.guardado(id);
      setFoto(undefined);
      toast('Diapositiva guardada');
      await cargar();
    } catch (e) { advertencia('Revisa los datos', e.message); }
    setGuardando(false);
  }

  async function eliminar() {
    const d = editando;
    const si = await confirmar({ titulo: 'Eliminar diapositiva', html: `¿Eliminar <b>${escaparHTML(d.titulo || 'esta diapositiva')}</b>? Dejará de verse en la web.`, boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/carrusel/${d.id}`, { metodo: 'DELETE' });
      toast('Diapositiva eliminada');
      ed.setEditando(null);
      cargar();
    } catch (e) { error('Error', e.message); }
  }

  // Cambia el lugar de una diapositiva: se numera toda la lista y se guardan solo las que cambian de número
  async function mover(id, paso) {
    const r = reordenar(lista, id, paso);
    if (!r) return;
    setOcupado(true);
    setLista(r.nueva);
    try {
      for (const { x, orden } of r.cambian) await api(`/api/carrusel/${x.id}`, { metodo: 'PUT', cuerpo: cuerpoDe(x, { orden }) });
      if (editando && editando.id) { const yo = r.nueva.find(x => x.id === editando.id); if (yo) ed.setEditando(f => ({ ...f, orden: String(yo.orden) })); }
    } catch (e) { advertencia('No se pudo cambiar el orden', e.message); }
    setOcupado(false);
    cargar();
  }

  async function cambiarVisible(id, visible) {
    const x = lista.find(d => d.id === id);
    const estado = visible ? 'Activo' : 'Inactivo';
    setOcupado(true);
    try {
      await api(`/api/carrusel/${id}`, { metodo: 'PUT', cuerpo: cuerpoDe(x, { estado }) });
      if (editando && editando.id === id) ed.setEditando(f => ({ ...f, estado }));
      toast(visible ? 'Se verá en la web' : 'Oculta: ya no se ve en la web');
    } catch (e) { advertencia('No se pudo cambiar', e.message); }
    setOcupado(false);
    cargar();
  }

  async function cambiarOfertas(activo) {
    setOfertas(activo);
    try {
      await api('/api/carrusel/ofertas', { metodo: 'PUT', cuerpo: { activo } });
      toast(activo ? 'Las ofertas vigentes se mostrarán en el carrusel' : 'Las ofertas ya no se agregan solas');
    } catch {
      setOfertas(!activo);
      toast('No se pudo guardar', 'error');
    }
  }

  const completa = !!(editando && editando.completa);
  const items = (lista || []).map((d, i) => {
    const [estado] = vigencia(d);
    return { id: d.id, titulo: d.titulo || (d.foto ? 'Banner sin título' : 'Sin título'), foto: d.foto, numero: i + 1, visible: d.estado === 'Activo',
      detalle: [estado === 'En la web' ? (d.hasta ? `Hasta el ${fecha(d.hasta)}` : 'Siempre visible') : estado, d.boton_texto].filter(Boolean).join(' · ') };
  });
  const [vig, tipoVig] = editando ? vigencia({ ...editando, desde: editando.desde, hasta: editando.hasta }) : ['', 'neutro'];
  const puntos = (lista || []).filter(d => d.estado === 'Activo' || (editando && d.id === editando.id));

  return (
    <Pagina titulo="Carrusel del inicio" icono="fa-photo-film" sesion={sesion} ir={ir}>
      <div className="gf-web">
        <div className="gf-web-izq">
          <div className="gf-web-tarjeta flex-row align-items-center gap-3">
            <div className="flex-grow-1">
              <span className="gf-web-titulo d-block">Mostrar las ofertas vigentes</span>
              <span className="gf-web-ayuda">Las membresías y productos en oferta aparecen solos en el carrusel y se quitan al vencer.</span>
            </div>
            <Interruptor activo={ofertas} alCambiar={cambiarOfertas} etiqueta="Mostrar las ofertas vigentes" />
          </div>

          <ListaWeb id="grid-carrusel" titulo="Diapositivas del inicio" ayuda="Pasan solas en la portada" forma="ancha"
            items={items} cargando={lista === null} falla={falla} ocupado={ocupado}
            vacio="Aún no hay diapositivas. Mientras tanto, en la web se muestran las fotos de Espacios (y las ofertas, si está activado)."
            elegido={editando && editando.id} alElegir={ed.elegir} alMover={mover} alVisible={cambiarVisible}
            textoAgregar="Agregar diapositiva" alAgregar={ed.agregar} />

          {editando ? (
            <EditorWeb id="editor-carrusel" titulo={editando.id ? 'Editar diapositiva' : 'Nueva diapositiva'} alGuardar={guardar} alCancelar={ed.cancelar}
              alEliminar={editando.id ? eliminar : null} guardando={guardando} deshabilitado={procesando}>
              <div className="gf-web-foto">
                <div className="gf-web-foto-caja" style={{ width: 150, aspectRatio: '4/3' }}>
                  {fotoForm ? <img src={fotoForm} alt="" style={{ objectFit: completa ? 'contain' : 'cover', objectPosition: textoEncuadre(encuadre) }} /> : 'sin foto'}
                </div>
                <div className="d-flex flex-column gap-1" style={{ minWidth: 0, flex: 1 }}>
                  <span className="fw-bold small">Imagen <span className="text-muted fw-normal">(foto o banner; sin imagen se usa un degradado)</span></span>
                  <span className="small text-muted">Al subirla eliges qué parte se verá. Después puedes arrastrarla en la vista previa.</span>
                  <div className="d-flex flex-wrap gap-2 mt-1">
                    <label className="gf-web-boton-suave mb-0" style={{ cursor: 'pointer' }}>
                      <i className="fas fa-cloud-upload-alt"></i>{fotoForm ? 'Cambiar' : 'Subir imagen'}
                      <input type="file" ref={archivo} className="d-none" accept="image/*" onChange={elegirFoto} />
                    </label>
                    {fotoForm ? <button type="button" className="gf-web-boton-suave" onClick={() => setPorRecortar(fotoForm)}><i className="fas fa-crop-alt"></i>Recortar</button> : null}
                    {fotoForm ? <button type="button" className="gf-web-boton-suave text-danger" onClick={quitarFoto}><i className="fas fa-times"></i>Quitar</button> : null}
                  </div>
                </div>
              </div>
              {fotoForm ? (
                <div className="form-check mb-0">
                  <input className="form-check-input" type="checkbox" id="car_completa" checked={completa} onChange={(ev) => poner('completa')(ev.target.checked)} />
                  <label className="form-check-label" htmlFor="car_completa"><b>Mostrar la imagen completa</b> (sin recortar)</label>
                  <small className="text-muted d-block">Para banners que ya traen su texto o fotos verticales: se ve entera y lo que sobra se rellena con la misma imagen desenfocada.</small>
                </div>
              ) : null}
              <Campo etiqueta={<>Título <small className="text-muted">(opcional si subes un banner)</small><span className="gf-web-cuenta">{editando.titulo.length}/90</span></>} valor={editando.titulo} alCambiar={poner('titulo')} maxLength={90} placeholder="¡50% en tu primer mes!" clase="" />
              <div>
                <label className="form-label" htmlFor="car_texto">Texto corto <small className="text-muted">(opcional)</small><span className="gf-web-cuenta">{editando.texto.length}/160</span></label>
                <textarea id="car_texto" className="form-control" rows={2} maxLength={160} placeholder="Solo hasta el 31 de octubre" value={editando.texto} onChange={(ev) => poner('texto')(ev.target.value)}></textarea>
              </div>
              <div className="row g-2">
                <div className="col-sm-6"><Campo etiqueta={<>Texto del botón <small className="text-muted">(opcional)</small></>} valor={editando.boton_texto} alCambiar={poner('boton_texto')} maxLength={30} placeholder="Inscríbete" clase="" /></div>
                <div className="col-sm-6"><Selector etiqueta="El botón lleva a" valor={editando.boton_destino} alCambiar={poner('boton_destino')} clase=""
                  opciones={[{ valor: '', texto: '—' }, ...Object.entries(DESTINOS).map(([valor, texto]) => ({ valor, texto }))]} /></div>
              </div>
              <div className="row g-2">
                <div className="col-6"><Campo etiqueta={<>Desde <small className="text-muted">(opcional)</small></>} tipo="date" {...rangoFecha('hastaUnAnio')} valor={editando.desde} alCambiar={poner('desde')} clase="" /></div>
                <div className="col-6"><Campo etiqueta={<>Hasta <small className="text-muted">(opcional)</small></>} tipo="date" {...rangoFecha('hastaUnAnio')} valor={editando.hasta} alCambiar={poner('hasta')} clase="" /></div>
              </div>
              {!editando.id ? (
                <label className="d-flex align-items-center gap-2 fw-bold small mb-0">
                  <Interruptor activo={editando.estado === 'Activo'} alCambiar={(v) => poner('estado')(v ? 'Activo' : 'Inactivo')} />Visible en la web al guardar
                </label>
              ) : null}
            </EditorWeb>
          ) : null}
        </div>

        <VistaPrevia>
          {() => (editando ? (
            <>
              <Diapo clase={`encuadrable previa${arrastrando ? ' arrastrando' : ''}`} title="Arrastra la foto para elegir qué parte se ve"
                foto={fotoForm} encuadre={textoEncuadre(encuadre)} completa={completa} titulo={editando.titulo} texto={editando.texto} botonTexto={editando.boton_texto}
                insignia={<Estado tipo={tipoVig}>{vig}</Estado>}
                onPointerDown={empezarArrastre} onPointerMove={moverArrastre} onPointerUp={soltarArrastre} onPointerCancel={soltarArrastre} />
              {puntos.length > 1 ? (
                <div className="car-puntos">{puntos.map(d => <span key={d.id} className={d.id === editando.id ? 'activo' : ''}></span>)}</div>
              ) : null}
              {editando.estado !== 'Activo' ? <div className="gf-web-aviso-oculto">Esta diapositiva está oculta: no se verá en la web</div>
                : fotoForm && !completa ? <div className="car-ayuda-encuadre"><i className="fas fa-hand-pointer me-1"></i>Arrastra la foto para encuadrarla (por ejemplo, que se vea la cara).
                  <button type="button" className="btn btn-link btn-sm p-0 ms-2 align-baseline" onClick={() => setEncuadre({ x: 50, y: 50 })}>Centrar</button></div> : null}
            </>
          ) : <div className="gf-web-previa-vacia">Elige una diapositiva o agrega una nueva</div>)}
        </VistaPrevia>
      </div>

      <Recortador foto={porRecortar} proporcion={4 / 3} ancho={1600} titulo="Elige qué parte de la imagen se verá en el carrusel"
        alCancelar={() => setPorRecortar(null)} alListo={usarRecorte}
        extra={{ texto: 'Usar la imagen completa (banner)', onClick: usarCompleta }} />
    </Pagina>
  );
}
