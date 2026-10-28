// =============================================
// GIRL FIT - Recortar una foto antes de subirla (Entrenadoras y Carrusel)
// =============================================
// Muestra la foto dentro del recuadro con la forma en que se verá en la web: se arrastra para elegir qué parte
// queda, se acerca o aleja con la barra (o la rueda del mouse) y "Centrar" la vuelve al medio. Al aceptar se
// recorta en el navegador y solo se sube esa parte. Las fotos sin fondo (PNG) conservan la transparencia.
//   <Recortador foto={dataUrl} proporcion={4 / 5} ancho={800} alListo={(recorte) => ...} alCancelar={...}
//     extra={{ texto: 'Usar completa', onClick }} />
import { useEffect, useRef, useState } from 'react';
import './Recortador.css';
import Modal from 'react-bootstrap/Modal';

const ZOOM_MAX = 3;

export default function Recortador({ foto, proporcion = 1, ancho = 800, titulo = 'Elige qué parte de la foto se verá', alListo, alCancelar, extra }) {
  const marco = useRef(null);
  const [img, setImg] = useState(null); // { el, w, h }
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 }); // centro de la foto respecto del centro del marco (px)
  const [marcoTam, setMarcoTam] = useState({ w: 0, h: 0 });
  const arrastre = useRef(null);
  const transparente = /^data:image\/(png|webp)/.test(foto || '');

  useEffect(() => {
    if (!foto) return;
    const el = new Image();
    el.onload = () => {
      setImg({ el, w: el.naturalWidth, h: el.naturalHeight });
      setZoom(1);
      // Foto vertical en un recuadro más ancho: un poco hacia arriba, donde suele estar la cara
      setPos({ x: 0, y: 0 });
    };
    el.src = foto;
  }, [foto]);

  // Tamaño del marco en pantalla (cambia con la ventana)
  useEffect(() => {
    if (!marco.current) return;
    const nodo = marco.current;
    const medir = () => { if (!nodo.isConnected) return; const r = nodo.getBoundingClientRect(); setMarcoTam({ w: r.width, h: r.height }); };
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(marco.current);
    return () => obs.disconnect();
  }, [img]);

  // Escala para que la foto cubra todo el marco, por el zoom elegido
  const escala = img && marcoTam.w ? Math.max(marcoTam.w / img.w, marcoTam.h / img.h) * zoom : 1;
  const limitar = (p, z = zoom) => {
    if (!img || !marcoTam.w) return p;
    const s = Math.max(marcoTam.w / img.w, marcoTam.h / img.h) * z;
    const mx = Math.max(0, (img.w * s - marcoTam.w) / 2), my = Math.max(0, (img.h * s - marcoTam.h) / 2);
    return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
  };

  function empezar(e) {
    arrastre.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function mover(e) {
    const a = arrastre.current;
    if (!a) return;
    setPos(limitar({ x: a.x + e.clientX - a.px, y: a.y + e.clientY - a.py }));
  }
  const soltar = () => { arrastre.current = null; };
  function cambiarZoom(z) {
    const nuevo = Math.min(ZOOM_MAX, Math.max(1, z));
    setZoom(nuevo);
    setPos(p => limitar({ x: p.x * nuevo / zoom, y: p.y * nuevo / zoom }, nuevo));
  }
  function rueda(e) { cambiarZoom(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }

  // Recorta lo que se ve en el marco a "ancho" px (el alto sale de la proporción)
  function aceptar() {
    if (!img) return;
    const alto = Math.round(ancho / proporcion);
    const k = ancho / marcoTam.w;
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho; lienzo.height = alto;
    const ctx = lienzo.getContext('2d');
    if (!transparente) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, ancho, alto); }
    ctx.imageSmoothingQuality = 'high';
    const w = img.w * escala, h = img.h * escala;
    const x = (marcoTam.w / 2 + pos.x - w / 2) * k, y = (marcoTam.h / 2 + pos.y - h / 2) * k;
    ctx.drawImage(img.el, x, y, w * k, h * k);
    // Un PNG que en realidad no tiene partes transparentes se sube como JPG (pesa mucho menos)
    let conTransparencia = false;
    if (transparente) {
      const datos = ctx.getImageData(0, 0, ancho, alto).data;
      for (let i = 3; i < datos.length; i += 16) { if (datos[i] < 250) { conTransparencia = true; break; } }
    }
    alListo(conTransparencia ? lienzo.toDataURL('image/png') : lienzo.toDataURL('image/jpeg', 0.86));
  }

  const w = img ? img.w * escala : 0, h = img ? img.h * escala : 0;
  return (
    <Modal show={!!foto} onHide={alCancelar} centered size={proporcion > 1 ? 'lg' : undefined} backdrop="static">
      <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{titulo}</Modal.Title></Modal.Header>
      <Modal.Body>
        <div ref={marco} className="recortador-marco" style={{ aspectRatio: String(proporcion), maxWidth: proporcion < 1 ? 340 : '100%' }}
          onPointerDown={empezar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} onWheel={rueda}
          title="Arrastra la foto para elegir qué parte se ve">
          {img ? (
            <img src={foto} alt="" draggable={false}
              style={{ width: w, height: h, left: marcoTam.w / 2 + pos.x - w / 2, top: marcoTam.h / 2 + pos.y - h / 2 }} />
          ) : <div className="text-center text-muted py-5">Cargando…</div>}
        </div>
        <div className="d-flex align-items-center gap-2 mt-3">
          <i className="fas fa-search-minus text-muted"></i>
          <input type="range" className="form-range" min={1} max={ZOOM_MAX} step={0.01} value={zoom} onChange={(e) => cambiarZoom(Number(e.target.value))} aria-label="Acercar o alejar" />
          <i className="fas fa-search-plus text-muted"></i>
          <button type="button" className="btn btn-outline-secondary btn-sm ms-2 text-nowrap" onClick={() => { setZoom(1); setPos({ x: 0, y: 0 }); }}>
            <i className="fas fa-crosshairs me-1"></i>Centrar
          </button>
        </div>
        <small className="text-muted d-block mt-2"><i className="fas fa-hand-pointer me-1"></i>Arrastra la foto y acércala con la barra (o la rueda del mouse). Solo se sube lo que se ve en el recuadro.</small>
      </Modal.Body>
      <Modal.Footer>
        {extra ? <button type="button" className="btn btn-outline-secondary me-auto" onClick={extra.onClick}>{extra.texto}</button> : null}
        <button type="button" className="btn btn-secondary" onClick={alCancelar}>Cancelar</button>
        <button type="button" className="btn btn-gym fw-bold" onClick={aceptar} disabled={!img}>Usar este recorte</button>
      </Modal.Footer>
    </Modal>
  );
}
