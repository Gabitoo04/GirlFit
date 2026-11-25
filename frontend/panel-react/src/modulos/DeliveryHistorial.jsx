// =============================================
// GIRL FIT - Delivery → Historial del repartidor
// =============================================
// Todo lo de un repartidor sin entrar a su portal: se elige el repartidor y el período (Hoy, Ayer, 7 días, Este mes
// o un rango) y se ve su resumen (entregas, valor de lo que llevó, promedio por día, tiempo promedio de entrega,
// cobrado por medio, lo que debe y lo que lleva ahora), las entregas de cada día y la lista de pedidos de 10 en 10.
// Tiempo real: áreas 'delivery', 'pedidos' y 'caja'.
import { useCallback, useEffect, useState } from 'react';
import { Buscador, Estado, FilaVacia, FilasCargando, FiltrosRapidos, NombrePersona } from '../componentes/Ui.jsx';
import { api, fecha as fechaCorta, soles } from '../nucleo/api';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import { rangoFecha } from '../nucleo/fechas';

const menos = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return hoyTexto(d); };
const PERIODOS = {
  hoy: () => [hoyTexto(), hoyTexto()],
  ayer: () => [menos(1), menos(1)],
  semana: () => [menos(6), hoyTexto()],
  mes: () => [hoyTexto().slice(0, 8) + '01', hoyTexto()]
};
const mensaje = (e) => (e.estado ? e.message : 'Error de conexión');
const hora = (t) => String(t || '').slice(11, 16);
const metodoTexto = (m) => (m === 'Mixto' ? 'En partes' : m === 'Tarjeta' ? 'Tarjeta (POS)' : m);

function Cifra({ titulo, valor, detalle, id }) {
  return (
    <div className="dl-hist-cifra" id={id}>
      <span>{titulo}</span>
      <b>{valor}</b>
      {detalle ? <small>{detalle}</small> : null}
    </div>
  );
}

export default function DeliveryHistorial({ repartidores, elegido, alElegir, verFoto }) {
  const [periodo, setPeriodo] = useState('hoy');
  const [desde, setDesde] = useState(hoyTexto());
  const [hasta, setHasta] = useState(hoyTexto());
  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState(null);
  const [falla, setFalla] = useState('');

  const lista = (repartidores || []).filter(r => r.estado !== 'Eliminado');
  const id = elegido || (lista[0] ? lista[0].id : null);

  const cargar = useCallback(async () => {
    if (!id) return;
    try {
      const q = new URLSearchParams({ desde, hasta, pagina: String(pagina), ...(buscar.trim() ? { buscar: buscar.trim() } : {}) });
      setDatos(await api(`/api/delivery/repartidores/${id}/historial?${q}`)); setFalla('');
    } catch (e) { setFalla(mensaje(e)); }
  }, [id, desde, hasta, pagina, buscar]);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['delivery', 'pedidos', 'caja'], cargar);

  function elegirPeriodo(p) {
    setPeriodo(p); setPagina(1);
    if (PERIODOS[p]) { const [d, h] = PERIODOS[p](); setDesde(d); setHasta(h); }
  }
  const cambiarFecha = (cual) => (ev) => {
    const v = ev.target.value;
    if (!v) return;
    setPeriodo('rango'); setPagina(1);
    if (cual === 'desde') setDesde(v); else setHasta(v);
  };

  if (repartidores && !lista.length) return <div className="dl-columna-vacia">Aún no hay repartidores.</div>;
  const r = datos && datos.repartidor && datos.repartidor.id === Number(id) ? datos : null;
  const res = r ? r.resumen : null;
  const unDia = desde === hasta;

  return (
    <>
      {/* Filtros */}
      <div className="table-container mb-3">
        <div className="d-flex flex-wrap align-items-end gap-2">
          <label className="small fw-bold">Repartidor
            <select className="form-select" id="dh-repartidor" value={id || ''} onChange={e => { alElegir(Number(e.target.value)); setPagina(1); }} style={{ minWidth: 240 }}>
              {lista.map(x => <option key={x.id} value={x.id}>{x.nombre}{x.estado !== 'Activo' ? ` (${x.estado})` : ''}</option>)}
            </select>
          </label>
          <FiltrosRapidos valor={periodo} alCambiar={elegirPeriodo}
            opciones={[{ id: 'hoy', texto: 'Hoy' }, { id: 'ayer', texto: 'Ayer' }, { id: 'semana', texto: '7 días' }, { id: 'mes', texto: 'Este mes' }]} />
          <label className="small">Desde<input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" id="dh-desde" value={desde} max={hasta} onChange={cambiarFecha('desde')} /></label>
          <label className="small">Hasta<input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" id="dh-hasta" value={hasta} max={hoyTexto()} onChange={cambiarFecha('hasta')} /></label>
        </div>
      </div>

      {falla ? <div className="alert alert-danger">{falla}</div> : null}

      {/* Resumen */}
      <div className="dl-hist-resumen mb-3" id="dh-resumen">
        {!res ? <div className="gf-hueso" style={{ height: 96, borderRadius: 16, gridColumn: '1 / -1' }}></div> : (
          <>
            <Cifra titulo={unDia ? 'Entregas del día' : 'Entregas'} valor={res.entregas} id="dh-entregas"
              detalle={unDia ? (r.dias[0] ? `de ${r.dias[0].primera} a ${r.dias[0].ultima}` : 'sin entregas') : `${res.promedio_dia} por día · ${res.dias_trabajados} día(s) con entregas`} />
            <Cifra titulo="Valor de lo que llevó" valor={soles(res.valor)} id="dh-valor" detalle={res.entregas ? `${soles(res.ticket_promedio)} por pedido` : null} />
            <Cifra titulo="Tiempo promedio" valor={res.minutos_promedio === null ? '—' : `${res.minutos_promedio} min`} detalle="desde que lo recoge hasta que lo entrega" />
            <Cifra titulo="Cobró al entregar" valor={soles(res.yape_plin + res.tarjeta + res.efectivo)}
              detalle={`Yape/Plin ${soles(res.yape_plin)} · Tarjeta ${soles(res.tarjeta)} · Efectivo ${soles(res.efectivo)}`} />
            <Cifra titulo="Lleva ahora" valor={res.en_camino ? `${res.en_camino} · ${soles(res.valor_en_camino)}` : 'Nada'}
              detalle={res.por_recoger ? `${res.por_recoger} asignado(s) por recoger` : 'en camino'} />
            <Cifra titulo="Debe rendir" valor={soles(res.debe)} id="dh-debe" detalle={res.debe > 0 ? <Estado tipo="aviso" icono="fa-clock">Pendiente</Estado> : 'al día'} />
          </>
        )}
      </div>

      {/* Por día (solo con más de un día en el período) */}
      {!unDia ? (
        <div className="table-container mb-3">
          <h6 className="fw-bold mb-2"><i className="fas fa-calendar-day me-2"></i>Entregas por día</h6>
          <div className="table-responsive">
            <table className="table table-hover table-sm align-middle mb-0">
              <thead className="table-active"><tr><th>Día</th><th className="text-end">Entregas</th><th className="text-end">Valor</th><th className="text-end">Yape/Plin</th><th className="text-end">Tarjeta</th><th className="text-end">Efectivo</th><th>Horario</th></tr></thead>
              <tbody id="dh-dias">
                {!r ? <FilasCargando columnas={7} />
                  : !r.dias.length ? <FilaVacia columnas={7} icono="fa-calendar" texto="Sin entregas en estas fechas" />
                    : r.dias.map(d => (
                      <tr key={d.dia} className="caja-fila" title="Ver solo este día" onClick={() => { setPeriodo('rango'); setDesde(d.dia); setHasta(d.dia); setPagina(1); }}>
                        <td className="fw-semibold">{fechaCorta(d.dia)}</td>
                        <td className="text-end">{d.entregas}</td>
                        <td className="text-end fw-bold">{soles(d.valor)}</td>
                        <td className="text-end">{soles(d.yape_plin)}</td>
                        <td className="text-end">{soles(d.tarjeta)}</td>
                        <td className="text-end">{soles(d.efectivo)}</td>
                        <td className="small text-muted">{d.primera} – {d.ultima}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Pedidos */}
      <div className="table-container">
        <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
          <h6 className="fw-bold mb-0 flex-grow-1"><i className="fas fa-box me-2"></i>Pedidos entregados {r ? <span className="text-muted fw-normal">({r.cantidad})</span> : null}</h6>
          <div className="dl-buscar"><Buscador id="dh-buscar" placeholder="Buscar por N.º, clienta o distrito" valor={buscar} alCambiar={(v) => { setBuscar(v); setPagina(1); }} /></div>
        </div>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-active"><tr><th>Pedido</th><th>Entrega</th><th>Horario</th><th className="text-end">Valor</th><th>Pago</th><th></th></tr></thead>
            <tbody id="dh-pedidos">
              {!r ? <FilasCargando columnas={6} />
                : !r.pedidos.length ? <FilaVacia columnas={6} icono="fa-box-open" texto={buscar ? 'Nada con esa búsqueda' : 'Sin pedidos entregados en estas fechas'} />
                  : r.pedidos.map(p => (
                    <tr key={p.id} data-pedido={p.id}>
                      <td><div className="fw-bold">#{p.id} · <NombrePersona nombre={p.cliente} /></div><div className="small text-muted">{p.productos}</div></td>
                      <td className="small">{p.direccion}<div className="text-muted">{p.distrito}</div></td>
                      <td className="small">{!unDia ? <div>{fechaCorta(p.entregado_en)}</div> : null}{p.salio ? `salió ${hora(p.salio)} · ` : ''}entregó {hora(p.entregado_en)}{p.minutos !== null || p.minutos_total !== null ? <div className="text-muted">{p.minutos !== null ? `camino ${p.minutos} min` : ''}{p.minutos !== null && p.minutos_total !== null ? ' · ' : ''}{p.minutos_total !== null ? `llegó en ${p.minutos_total} min desde el pedido` : ''}</div> : null}</td>
                      <td className="text-end"><span className="monto">{soles(p.total)}</span>{p.costo_envio > 0 ? <div className="small text-muted">envío {soles(p.costo_envio)}</div> : null}</td>
                      <td className="small">{p.metodo_pago ? <>Cobró: {metodoTexto(p.metodo_pago)}{p.metodo_pago !== 'Yape' && p.metodo_pago !== 'Plin' && p.metodo_pago !== 'Tarjeta' ? <div>{p.rendido ? <Estado tipo="ok" icono="fa-check">Rendido</Estado> : <Estado tipo="aviso" icono="fa-clock">Por rendir</Estado>}</div> : null}</> : <span className="text-success">Pagado en línea</span>}</td>
                      <td className="text-end">{p.tiene_foto ? <button type="button" className="btn btn-link btn-sm p-0" onClick={() => verFoto(p)}><i className="fas fa-camera me-1"></i>Foto</button> : null}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        {r && r.paginas > 1 ? (
          <div className="d-flex justify-content-between align-items-center mt-2">
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={pagina <= 1} onClick={() => setPagina(n => n - 1)}>Anteriores</button>
            <span className="small text-muted">Página {r.pagina} de {r.paginas}</span>
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={pagina >= r.paginas} onClick={() => setPagina(n => n + 1)}>Siguientes</button>
          </div>
        ) : null}
      </div>
    </>
  );
}
