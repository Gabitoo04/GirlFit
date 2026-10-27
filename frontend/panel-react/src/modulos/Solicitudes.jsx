// =============================================
// GIRL FIT - Solicitudes de entrenamiento (las clientas eligen entrenadora desde la página web)
// =============================================
// La entrenadora con cuenta ligada (módulo Entrenadoras → "Cuenta que recibe sus solicitudes") ve solo las suyas;
// recepción y el Admin ven todas. Aceptar o rechazar le avisa a la clienta por correo y en Mi cuenta.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { AccionesFila, EstadoVacio, Estado, FiltrosRapidos, NombrePersona } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { Swal, error, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';

const POR_PAGINA = 10;
const ESTADO = { Pendiente: 'aviso', Aceptada: 'ok', Rechazada: 'error', Finalizada: 'neutro' };
const fechaHora = (f) => (f ? new Date(f).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
const fecha = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');

// WhatsApp con un mensaje listo (el celular peruano lleva el 51 delante)
function enlaceWhatsApp(telefono, texto) {
  const numero = String(telefono || '').replace(/\D/g, '');
  if (numero.length !== 9) return null;
  return `https://wa.me/51${numero}?text=${encodeURIComponent(texto)}`;
}

export default function Solicitudes({ sesion, ir }) {
  const [datos, setDatos] = useState(null);
  const [falla, setFalla] = useState('');
  const [filtro, setFiltro] = useState('Pendiente');
  const [pagina, setPagina] = useState(1);

  const cargar = useCallback(async () => {
    try { setDatos(await api('/api/solicitudes')); setFalla(''); } catch (e) { setFalla(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['solicitudes'], cargar);

  const todas = datos ? datos.solicitudes : [];
  const filtradas = useMemo(() => todas.filter(s => (filtro === 'Pendiente' ? s.estado === 'Pendiente' : filtro === 'Respondidas' ? s.estado !== 'Pendiente' : true)), [todas, filtro]);
  const paginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const visibles = filtradas.slice((Math.min(pagina, paginas) - 1) * POR_PAGINA, Math.min(pagina, paginas) * POR_PAGINA);
  const elegirFiltro = (f) => { setFiltro(f); setPagina(1); };

  async function responder(s, estado) {
    const acepta = estado === 'Aceptada';
    const r = await Swal.fire({
      title: acepta ? 'Aceptar solicitud' : 'Rechazar solicitud',
      html: `<p class="mb-2">Le avisaremos a <b>${escaparHTML(s.cliente)}</b> por correo y en Mi cuenta.</p>`,
      input: 'textarea',
      inputLabel: acepta ? 'Mensaje para ella (opcional)' : 'Motivo o sugerencia (opcional)',
      inputPlaceholder: acepta ? 'Ej.: Te espero el lunes a las 7 a. m. en la zona de pesas.' : 'Ej.: No tengo cupo en la noche; prueba con otra entrenadora.',
      inputAttributes: { maxlength: 255 },
      showCancelButton: true, cancelButtonText: 'Cancelar',
      confirmButtonText: acepta ? 'Aceptar' : 'Rechazar',
      confirmButtonColor: acepta ? '#198754' : '#dc3545'
    });
    if (!r.isConfirmed) return;
    try {
      await api(`/api/solicitudes/${s.id}`, { metodo: 'PUT', cuerpo: { estado, respuesta: r.value || '' } });
      toast(acepta ? 'Solicitud aceptada' : 'Solicitud rechazada');
      cargar();
    } catch (e) { error('No se pudo guardar', e.message); }
  }

  const n = (f) => todas.filter(s => (f === 'Pendiente' ? s.estado === 'Pendiente' : s.estado !== 'Pendiente')).length;

  return (
    <Pagina titulo="Solicitudes de entrenamiento" icono="fa-hand-holding-heart" sesion={sesion} ir={ir}
      ayuda={datos && datos.solo_mias ? 'Clientas que eligieron entrenar contigo desde la página web.' : 'Clientas que eligieron entrenadora desde la página web. Acéptalas o recházalas: ellas reciben la respuesta por correo.'}>

      <div className="table-container mb-3">
        <FiltrosRapidos valor={filtro} alCambiar={elegirFiltro} opciones={[
          { id: 'Pendiente', texto: 'Por responder', n: datos ? n('Pendiente') : null, tipo: 'aviso' },
          { id: 'Respondidas', texto: 'Respondidas', n: datos ? n('Respondidas') : null },
          { id: 'Todas', texto: 'Todas', n: datos ? todas.length : null }
        ]} />
      </div>

      {falla ? <div className="table-container text-center text-danger py-4">{falla}</div>
        : datos === null ? <div className="table-container text-center py-4">Cargando...</div>
          : !visibles.length ? (
            <div className="table-container">
              <EstadoVacio icono="fa-hand-holding-heart"
                texto={filtro === 'Pendiente' ? 'No hay solicitudes por responder' : 'Aún no hay solicitudes'}
                detalle="Cuando una clienta elija entrenadora en la página web, aparecerá aquí y en la campana." />
            </div>
          ) : (
            <div className="row g-3">
              {visibles.map(s => {
                const wa = enlaceWhatsApp(s.telefono, `Hola ${String(s.cliente).split(' ')[0]}, te escribimos de GIRL FIT por tu solicitud para entrenar con ${s.entrenadora}.`);
                return (
                  <div className="col-md-6 col-xl-4" key={s.id}>
                    <div className="table-container h-100 d-flex flex-column">
                      <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                        <div style={{ minWidth: 0 }}>
                          <NombrePersona nombre={s.cliente} ancho={220} />
                          <div className="small text-muted">{fechaHora(s.creado_en)}</div>
                        </div>
                        <Estado tipo={ESTADO[s.estado] || 'neutro'}>{s.estado}</Estado>
                      </div>
                      {datos.solo_mias ? null : <div className="small mb-1"><i className="fas fa-user-tie me-1 text-muted"></i>Con <b>{s.entrenadora}</b></div>}
                      <div className="small mb-1"><i className="fas fa-bullseye me-1 text-muted"></i>{s.objetivo}</div>
                      <div className="small mb-1"><i className="fas fa-clock me-1 text-muted"></i>{s.horario}</div>
                      <div className="small mb-1"><i className="fas fa-id-card me-1 text-muted"></i>{s.vence ? `Membresía hasta el ${fecha(s.vence)}` : 'Sin membresía activa'}</div>
                      {s.mensaje ? <div className="small bg-light rounded p-2 my-1">“{s.mensaje}”</div> : null}
                      {s.respuesta ? <div className="small text-muted mt-1"><i className="fas fa-reply me-1"></i>{s.respuesta}</div> : null}
                      {s.respondido_por && s.estado !== 'Pendiente' ? <div className="small text-muted">Respondió {s.respondido_por} · {fechaHora(s.respondido_en)}</div> : null}
                      <div className="mt-auto pt-2 d-flex justify-content-end">
                        {s.estado === 'Pendiente' ? (
                          <AccionesFila
                            acciones={[{ texto: 'Aceptar', icono: 'fa-check', clase: 'btn-success', onClick: () => responder(s, 'Aceptada') }]}
                            menu={[
                              { texto: 'Escribir por WhatsApp', icono: 'fa-comment', oculto: !wa, onClick: () => window.open(wa, '_blank', 'noopener') },
                              { texto: 'Rechazar', icono: 'fa-times', peligro: true, onClick: () => responder(s, 'Rechazada') }
                            ]} />
                        ) : (
                          <AccionesFila acciones={[{ texto: 'WhatsApp', icono: 'fa-comment', clase: 'btn-outline-success', oculto: !wa, onClick: () => window.open(wa, '_blank', 'noopener') }]} />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

      {paginas > 1 ? (
        <div className="d-flex justify-content-center align-items-center gap-3 mt-3">
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={pagina <= 1} onClick={() => setPagina(p => p - 1)}><i className="fas fa-chevron-left me-1"></i>Anterior</button>
          <span className="small text-muted">Página {Math.min(pagina, paginas)} de {paginas}</span>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={pagina >= paginas} onClick={() => setPagina(p => p + 1)}>Siguiente<i className="fas fa-chevron-right ms-1"></i></button>
        </div>
      ) : null}
    </Pagina>
  );
}
