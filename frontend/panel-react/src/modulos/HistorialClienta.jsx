// =============================================
// GIRL FIT - Historial de la clienta (ficha lateral de Clientes)
// =============================================
// Pedido del docente: ver en un solo lugar todas las membresías que tuvo y todo lo que pagó (cuotas, renovaciones,
// compras de la tienda y pagos en partes con cada método). Se actualiza en tiempo real con la ficha.
import { useState } from 'react';
import { Estado, FiltrosRapidos } from '../componentes/Ui.jsx';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';
import { fecha, soles } from '../nucleo/api';

const TIPO_MEMBRESIA = { 'Activa': 'ok', 'Por empezar': 'info', 'Congelada': 'info', 'Vencida': 'neutro', 'Cancelada': 'error' };
const TIPO_PAGO = { 'Pagado': 'ok', 'Pendiente': 'aviso', 'Cancelado': 'error' };
const TEXTO_PAGO = { 'Pagado': 'Pagado', 'Pendiente': 'Pendiente', 'Cancelado': 'Anulado' };
const ICONO = { 'Membresía': 'fa-id-card', 'Tienda': 'fa-bag-shopping', 'Delivery': 'fa-motorcycle', 'Otro': 'fa-receipt' };

const fechaHora = (t) => {
  const f = new Date(t);
  return `${f.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${f.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
};

export default function HistorialClienta({ datos }) {
  const [vista, setVista] = useState('pagos');
  const membresias = usePaginaLocal(datos && datos.membresias, 5);
  const pagos = usePaginaLocal(datos && datos.pagos, 6);
  if (!datos) return <section><h6 className="cli-ficha-titulo">Historial</h6><p className="small text-muted">Cargando…</p></section>;
  if (datos.error) return <section><h6 className="cli-ficha-titulo">Historial</h6><p className="small text-danger">No se pudo cargar el historial.</p></section>;
  const r = datos.resumen;
  return (
    <section id="ficha-historial">
      <h6 className="cli-ficha-titulo">Historial</h6>
      <div className="cli-hist-resumen">
        <div><span>Pagó en total</span><b>{soles(r.pagado)}</b></div>
        <div><span>Membresías</span><b>{soles(r.en_membresias)}</b></div>
        <div><span>Tienda</span><b>{soles(r.en_tienda)}</b></div>
      </div>
      {r.pendiente > 0 ? <p className="small text-warning-emphasis fw-bold mb-2"><i className="fas fa-clock me-1"></i>Tiene {soles(r.pendiente)} por pagar.</p> : null}
      <FiltrosRapidos valor={vista} alCambiar={setVista} opciones={[
        { id: 'pagos', texto: 'Pagos', n: datos.pagos.length },
        { id: 'membresias', texto: 'Membresías', n: datos.membresias.length }
      ]} />

      {vista === 'membresias' ? (
        <div className="cli-hist" id="ficha-historial-membresias">
          {!datos.membresias.length ? <p className="small text-muted mt-2">Todavía no tuvo membresías.</p> : membresias.filas.map(m => (
            <div key={m.id} className="cli-hist-fila">
              <i className="fas fa-id-card cli-hist-icono"></i>
              <div className="flex-grow-1 min-w-0">
                <div className="d-flex justify-content-between gap-2"><b className="text-truncate">{m.tipo}</b><Estado tipo={TIPO_MEMBRESIA[m.estado] || 'neutro'}>{m.estado}</Estado></div>
                <div className="small text-muted">Del {fecha(m.inicio)} al {fecha(m.vence)}</div>
                <div className="small">Precio {soles(m.precio)} · pagado <b className={m.estado !== 'Cancelada' && m.pagado < m.precio ? 'text-danger' : ''}>{soles(m.pagado)}</b></div>
              </div>
            </div>
          ))}
          <ControlesPagina lista={membresias} />
        </div>
      ) : (
        <div className="cli-hist" id="ficha-historial-pagos">
          {!datos.pagos.length ? <p className="small text-muted mt-2">Todavía no registra pagos.</p> : pagos.filas.map(p => (
            <div key={p.id} className={`cli-hist-fila${p.estado === 'Cancelado' ? ' anulado' : ''}`}>
              <i className={`fas ${ICONO[p.tipo] || 'fa-receipt'} cli-hist-icono`} title={p.tipo}></i>
              <div className="flex-grow-1 min-w-0">
                <div className="d-flex justify-content-between gap-2"><b className="text-truncate" title={p.concepto}>{p.concepto}</b><b className="cli-hist-monto">{soles(p.monto)}</b></div>
                <div className="small text-muted">{fechaHora(p.fecha_pago)}{p.comprobante ? ` · ${p.comprobante}` : ''}</div>
                <div className="d-flex justify-content-between align-items-center gap-2">
                  <span className="small">{p.metodo_detalle || p.metodo_pago}{p.canal === 'En línea' ? ' · en línea' : ''}</span>
                  {p.estado !== 'Pagado' ? <Estado tipo={TIPO_PAGO[p.estado]}>{TEXTO_PAGO[p.estado]}</Estado> : null}
                </div>
                {p.estado === 'Cancelado' && p.anulado_motivo ? <div className="small text-muted">Motivo: {p.anulado_motivo}</div> : null}
              </div>
            </div>
          ))}
          <ControlesPagina lista={pagos} />
        </div>
      )}
    </section>
  );
}
