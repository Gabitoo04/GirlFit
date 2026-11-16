// =============================================
// GIRL FIT - Carrusel del inicio de la página web (diapositivas + ofertas automáticas)
// =============================================
// Misma API y mensajes que el módulo antiguo (frontend/panel/js/carrusel.js).
//   - foto: undefined = no cambiar; null = quitar; 'data:...' = nueva (se reduce a 1600 px).
//   - Encuadre: se arrastra la foto en la vista previa ("X% Y%", igual que object-position en la web).
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import Recortador from '../componentes/Recortador.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { AccionesFila, BotonesGuardar, Estado, EstadoVacio, TarjetasCargando } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto, reducirFoto } from '../nucleo/util';
import './Carrusel.css';
import { rangoFecha } from '../nucleo/fechas';

const DESTINOS = { membresias: 'Membresías', tienda: 'Tienda', espacios: 'Espacios', entrenadoras: 'Entrenadoras', locales: 'Locales' };
const VACIA = { id: null, titulo: '', texto: '', boton_texto: '', boton_destino: '', desde: '', hasta: '', orden: '0', estado: 'Activo', completa: false, foto: null };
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
  const [editando, setEditando] = useState(null);
  const [foto, setFoto] = useState(undefined); // undefined = no cambiar; null = quitar; 'data:...' = nueva
  const [encuadre, setEncuadre] = useState({ x: 50, y: 50 });
  const [arrastrando, setArrastrando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [guardando, setGuardando] = useState(false);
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

  const abrir = (d) => {
    setFoto(undefined);
    setEncuadre(leerEncuadre(d && d.encuadre));
    medirFoto(d && d.foto);
    setEditando(d
      ? { ...VACIA, ...d, titulo: d.titulo || '', texto: d.texto || '', boton_texto: d.boton_texto || '', boton_destino: d.boton_destino || '', desde: d.desde || '', hasta: d.hasta || '', orden: String(d.orden ?? (lista || []).length + 1), completa: d.ajuste === 'Completa', foto: d.foto || null }
      : { ...VACIA, orden: String((lista || []).length + 1) });
  };
  const poner = (campo) => (valor) => setEditando(f => ({ ...f, [campo]: valor }));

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
    setEncuadre({ x: 50, y: 50 });
    setEditando(e => ({ ...e, completa: false }));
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
      setEncuadre({ x: 50, y: 50 });
      setEditando(e => ({ ...e, completa: true }));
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

  async function guardar(ev) {
    ev.preventDefault();
    const { id, titulo, texto, boton_texto, boton_destino, desde, hasta, orden, estado, completa } = editando;
    const datos = { titulo, texto, boton_texto, boton_destino, desde, hasta, orden, estado, encuadre: textoEncuadre(encuadre), ajuste: completa ? 'Completa' : 'Recortar' };
    if (foto !== undefined) datos.foto = foto;
    setGuardando(true);
    try {
      await api(id ? `/api/carrusel/${id}` : '/api/carrusel', { metodo: id ? 'PUT' : 'POST', cuerpo: datos });
      setEditando(null);
      toast('Diapositiva guardada');
      cargar();
    } catch (e) { advertencia('Revisa los datos', e.message); }
    setGuardando(false);
  }

  async function eliminar(d) {
    const si = await confirmar({ titulo: 'Eliminar diapositiva', html: `¿Eliminar <b>${escaparHTML(d.titulo)}</b>? Dejará de verse en la web.`, boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/carrusel/${d.id}`, { metodo: 'DELETE' });
      toast('Diapositiva eliminada');
      cargar();
    } catch (e) { error('Error', e.message); }
  }

  // Cambia el lugar de una diapositiva: se numera toda la lista (1, 2, 3...) y se guardan solo las que cambian de número
  async function mover(d, paso) {
    const i = lista.findIndex(x => x.id === d.id);
    const j = i + paso;
    if (i < 0 || j < 0 || j >= lista.length) return;
    const nueva = [...lista];
    nueva.splice(j, 0, nueva.splice(i, 1)[0]);
    try {
      for (const [k, x] of nueva.entries()) {
        if (Number(x.orden) === k + 1) continue;
        await api(`/api/carrusel/${x.id}`, {
          metodo: 'PUT',
          cuerpo: {
            titulo: x.titulo || '', texto: x.texto || '', boton_texto: x.boton_texto || '', boton_destino: x.boton_destino || '',
            desde: x.desde || '', hasta: x.hasta || '', estado: x.estado, encuadre: x.encuadre, ajuste: x.ajuste, orden: k + 1
          }
        });
      }
      toast('Orden actualizado');
    } catch (e) { advertencia('No se pudo cambiar el orden', e.message); }
    cargar();
  }

  async function cambiarOfertas(ev) {
    const activo = ev.target.checked;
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

  return (
    <Pagina titulo="Carrusel del inicio" icono="fa-photo-film" sesion={sesion} ir={ir}
      ayuda="Las diapositivas de la portada de la página web: promociones, frases y eventos."
      acciones={<button type="button" className="btn btn-gym fw-bold" onClick={() => abrir(null)}><i className="fas fa-plus me-2"></i>Nueva diapositiva</button>}>
      <div className="table-container mb-3">
        <div className="form-check form-switch mb-0">
          <input className="form-check-input" type="checkbox" id="ofertasAuto" checked={ofertas} onChange={cambiarOfertas} />
          <label className="form-check-label fw-bold" htmlFor="ofertasAuto">Mostrar las ofertas vigentes</label>
          <small className="text-muted d-block">Las membresías y productos en oferta aparecen solos y se quitan al vencer.</small>
        </div>
      </div>

      <div className="row g-3" id="grid-carrusel">
        {falla ? <div className="col-12 text-center text-danger py-4">{falla}</div>
          : lista === null ? <div className="col-12"><TarjetasCargando /></div>
            : !lista.length ? <div className="col-12"><div className="table-container"><EstadoVacio icono="fa-photo-film" texto="Aún no hay diapositivas" detalle="Mientras tanto, en la web se mostrarán las fotos de Espacios (y las ofertas, si está activado)." accion={{ texto: 'Agregar la primera diapositiva', icono: 'fa-plus', onClick: () => abrir(null) }} /></div></div>
              : lista.map((d, pos) => {
                const [estado, tipo] = vigencia(d);
                return (
                  <div className="col-sm-6 col-lg-4 col-xl-3" key={d.id}>
                    <div className="table-container h-100 p-2 d-flex flex-column">
                      <Diapo foto={d.foto} encuadre={d.encuadre} completa={d.ajuste === 'Completa'} titulo={d.titulo} texto={d.texto} botonTexto={d.boton_texto}
                        insignia={<Estado tipo={tipo}>{estado}</Estado>} />
                      <div className="px-1 pt-2 small text-muted flex-grow-1">
                        {d.boton_destino ? <div><i className="fas fa-link me-1"></i>Botón a {DESTINOS[d.boton_destino]}</div> : null}
                        {d.desde || d.hasta ? <div><i className="far fa-calendar me-1"></i>{d.desde ? 'Del ' + fecha(d.desde) : ''} {d.hasta ? 'al ' + fecha(d.hasta) : ''}</div> : null}
                        <div>Orden {d.orden}</div>
                      </div>
                      <div className="px-1 pt-2">
                        <AccionesFila
                          acciones={[{ texto: 'Editar', icono: 'fa-edit', onClick: () => abrir(d) }]}
                          menu={[
                            { texto: 'Subir', icono: 'fa-arrow-up', oculto: pos === 0, onClick: () => mover(d, -1) },
                            { texto: 'Bajar', icono: 'fa-arrow-down', oculto: pos === lista.length - 1, onClick: () => mover(d, 1) },
                            { separador: true, oculto: lista.length < 2 },
                            { texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminar(d) }
                          ]} />
                      </div>
                    </div>
                  </div>
                );
              })}
      </div>

      <Modal show={!!editando} onHide={() => setEditando(null)} centered size="lg">
        {editando ? (
          <form onSubmit={guardar}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{editando.id ? 'Editar diapositiva' : 'Nueva diapositiva'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <div className="row g-3">
                <div className="col-md-6">
                  <Campo etiqueta={<>Título <small className="text-muted">(opcional si subes una imagen tipo banner)</small></>} valor={editando.titulo} alCambiar={poner('titulo')} maxLength={90} placeholder="¡50% en tu primer mes!" />
                  <Campo etiqueta={<>Texto corto <small className="text-muted">(opcional)</small></>} valor={editando.texto} alCambiar={poner('texto')} maxLength={160} placeholder="Solo hasta el 31 de octubre" />
                  <div className="row g-2 mb-2">
                    <div className="col-6"><Campo etiqueta={<>Texto del botón <small className="text-muted">(opcional)</small></>} valor={editando.boton_texto} alCambiar={poner('boton_texto')} maxLength={30} placeholder="Inscríbete" clase="" /></div>
                    <div className="col-6"><Selector etiqueta="El botón lleva a" valor={editando.boton_destino} alCambiar={poner('boton_destino')} clase=""
                      opciones={[{ valor: '', texto: '—' }, ...Object.entries(DESTINOS).map(([valor, texto]) => ({ valor, texto }))]} /></div>
                  </div>
                  <div className="row g-2 mb-2">
                    <div className="col-6"><Campo etiqueta={<>Desde <small className="text-muted">(opcional)</small></>} tipo="date" {...rangoFecha('hastaUnAnio')} valor={editando.desde} alCambiar={poner('desde')} clase="" /></div>
                    <div className="col-6"><Campo etiqueta={<>Hasta <small className="text-muted">(opcional)</small></>} tipo="date" {...rangoFecha('hastaUnAnio')} valor={editando.hasta} alCambiar={poner('hasta')} clase="" /></div>
                  </div>
                  <div className="row g-2">
                    <div className="col-6"><CampoNumero etiqueta="Orden" valor={editando.orden} alCambiar={poner('orden')} min={0} max={999} clase="" /></div>
                    <div className="col-6"><Selector etiqueta="Estado" valor={editando.estado} alCambiar={poner('estado')} opciones={['Activo', 'Inactivo']} clase="" /></div>
                  </div>
                </div>
                <div className="col-md-6">
                  <label className="form-label">Imagen <small className="text-muted">(foto o banner, vertical u horizontal; sin imagen se usa un degradado)</small></label>
                  <input type="file" ref={archivo} className="form-control form-control-sm mb-1" accept="image/*" onChange={elegirFoto} />
                  {fotoForm ? <button type="button" className="btn btn-link btn-sm p-0 mb-2 me-3" onClick={() => setPorRecortar(fotoForm)}><i className="fas fa-crop-alt me-1"></i>Recortar de nuevo</button> : null}
                  <button type="button" className="btn btn-link btn-sm p-0 text-danger mb-2" onClick={quitarFoto}>Quitar foto</button>
                  <div className="form-check mb-2">
                    <input className="form-check-input" type="checkbox" id="car_completa" checked={completa} onChange={(ev) => poner('completa')(ev.target.checked)} />
                    <label className="form-check-label" htmlFor="car_completa"><b>Mostrar la imagen completa</b> (sin recortar)</label>
                    <small className="text-muted d-block">Para banners que ya traen su texto o fotos verticales: se ve entera y el espacio sobrante se rellena con la misma imagen desenfocada.</small>
                  </div>
                  <div className="d-flex justify-content-between align-items-end mb-1">
                    <label className="form-label mb-0">Vista previa</label>
                    <button type="button" className={`btn btn-link btn-sm p-0${completa ? ' d-none' : ''}`} onClick={() => setEncuadre({ x: 50, y: 50 })}><i className="fas fa-crosshairs me-1"></i>Centrar</button>
                  </div>
                  <Diapo clase={`encuadrable${arrastrando ? ' arrastrando' : ''}`} title="Arrastra la foto para elegir qué parte se ve"
                    foto={fotoForm} encuadre={textoEncuadre(encuadre)} completa={completa} titulo={editando.titulo} texto={editando.texto} botonTexto={editando.boton_texto}
                    onPointerDown={empezarArrastre} onPointerMove={moverArrastre} onPointerUp={soltarArrastre} onPointerCancel={soltarArrastre} />
                  <small className={`text-muted d-block mt-1${completa ? ' d-none' : ''}`}><i className="fas fa-hand-pointer me-1"></i>Arrastra la foto para encuadrarla (por ejemplo, que se vea la cara). Así se verá en la web.</small>
                </div>
              </div>
            </Modal.Body>
            <Modal.Footer>
              <BotonesGuardar alCancelar={() => setEditando(null)} guardando={guardando} deshabilitado={procesando} />
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

      <Recortador foto={porRecortar} proporcion={4 / 3} ancho={1600} titulo="Elige qué parte de la imagen se verá en el carrusel"
        alCancelar={() => setPorRecortar(null)} alListo={usarRecorte}
        extra={{ texto: 'Usar la imagen completa (banner)', onClick: usarCompleta }} />
    </Pagina>
  );
}
