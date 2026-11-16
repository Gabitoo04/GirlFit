// Piezas de interfaz comunes para que todos los módulos se usen igual (auditoría de usabilidad, 21/10/2026):
//   <AccionesFila>   máximo 2 botones con texto + menú ⋮ (lo peligroso va en el menú, en rojo)
//   <EstadoVacio>    ícono + frase + botón de la acción, en vez de una tabla vacía
//   <Buscador>       mismo buscador en todos (lupa y texto que dice por qué busca)
//   <FiltrosRapidos> chips en un toque con su contador (como las pestañas de Reportes)
//   <Estado>         etiqueta con color fijo: ok = verde, aviso = ámbar, error = rojo, neutro = gris
//   <FilasCargando> / <TarjetasCargando>  esqueletos de carga (prototipo de Claude Design) en vez de "Cargando..."
import Dropdown from 'react-bootstrap/Dropdown';

// acciones: [{ texto, icono, onClick, clase }] (botones visibles) · menu: [{ texto, icono, onClick, peligro, oculto }]
export function AccionesFila({ acciones = [], menu = [] }) {
  const opciones = menu.filter(m => m && !m.oculto);
  return (
    <div className="acciones-fila">
      {acciones.filter(a => a && !a.oculto).map((a, i) => (
        <button key={i} type="button" className={`btn btn-sm ${a.clase || 'btn-outline-primary'}`} onClick={a.onClick} title={a.titulo || a.texto} disabled={a.deshabilitado}>
          {a.icono ? <i className={`fas ${a.icono} me-1`}></i> : null}{a.texto}
        </button>
      ))}
      {opciones.length ? (
        <Dropdown align="end">
          <Dropdown.Toggle variant="light" size="sm" className="acciones-mas" aria-label="Más acciones" title="Más acciones">
            <i className="fas fa-ellipsis-v"></i>
          </Dropdown.Toggle>
          <Dropdown.Menu popperConfig={{ strategy: 'fixed' }} renderOnMount>
            {opciones.map((m, i) => (
              m.separador ? <Dropdown.Divider key={i} /> : (
                <Dropdown.Item key={i} as="button" type="button" onClick={m.onClick} className={m.peligro ? 'text-danger' : ''} disabled={m.deshabilitado}>
                  {m.icono ? <i className={`fas ${m.icono} me-2`} style={{ width: 16 }}></i> : null}{m.texto}
                </Dropdown.Item>
              )
            ))}
          </Dropdown.Menu>
        </Dropdown>
      ) : <span className="acciones-espacio" aria-hidden="true"></span>}
    </div>
  );
}

// Pie de los formularios en ventana: Cancelar + Guardar (dice "Guardando…" mientras espera)
export function BotonesGuardar({ alCancelar, guardando = false, deshabilitado = false, texto = 'Guardar' }) {
  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={alCancelar}>Cancelar</button>
      <button type="submit" className="btn btn-gym fw-bold" disabled={guardando || deshabilitado}>{guardando ? 'Guardando…' : texto}</button>
    </>
  );
}

// Para usar dentro de una tabla: <FilaVacia columnas={6} ... /> ocupa toda la fila
export function EstadoVacio({ icono = 'fa-inbox', texto, detalle, accion }) {
  return (
    <div className="estado-vacio">
      <i className={`fas ${icono}`}></i>
      <p className="fw-semibold mb-1">{texto}</p>
      {detalle ? <p className="small text-muted mb-2">{detalle}</p> : null}
      {accion ? <button type="button" className="btn btn-gym btn-sm fw-bold" onClick={accion.onClick}>{accion.icono ? <i className={`fas ${accion.icono} me-1`}></i> : null}{accion.texto}</button> : null}
    </div>
  );
}
// Esqueletos de carga: aparecen tras 200 ms (si la respuesta es rápida no parpadean). Llevan "Cargando…" oculto
// para lectores de pantalla (y las pruebas que esperan a que termine de cargar).
const ANCHOS = ['72%', '48%', '60%', '38%', '66%', '52%'];
export function FilasCargando({ columnas = 5, filas = 5 }) {
  return Array.from({ length: filas }, (_, i) => (
    <tr key={i} className="gf-esqueleto-aparece" aria-busy="true">
      <td colSpan={columnas} className="py-3">
        {i === 0 ? <span className="visually-hidden">Cargando…</span> : null}
        <span className="d-flex align-items-center gap-3">
          <span className="gf-hueso" style={{ width: 34, height: 34, borderRadius: 17, flex: 'none' }}></span>
          <span className="d-flex flex-column gap-2 flex-grow-1"><span className="gf-hueso" style={{ width: ANCHOS[i % 6], height: 12 }}></span><span className="gf-hueso" style={{ width: '28%', height: 10 }}></span></span>
          <span className="gf-hueso" style={{ width: 70, height: 22, borderRadius: 11 }}></span>
        </span>
      </td>
    </tr>
  ));
}
export function TarjetasCargando({ cantidad = 4 }) {
  return (
    <div className="gf-esqueleto-tarjetas gf-esqueleto-aparece w-100" aria-busy="true">
      <span className="visually-hidden">Cargando…</span>
      {Array.from({ length: cantidad }, (_, i) => (
        <div key={i} className="gf-esqueleto-tarjeta">
          <span className="gf-hueso" style={{ aspectRatio: '4 / 3', borderRadius: 14 }}></span>
          <span className="gf-hueso" style={{ width: '75%', height: 13 }}></span>
          <span className="gf-hueso" style={{ width: '45%', height: 12 }}></span>
        </div>
      ))}
    </div>
  );
}

export function FilaVacia({ columnas, ...props }) {
  return <tr><td colSpan={columnas} className="p-0 border-0"><EstadoVacio {...props} /></td></tr>;
}

export function Buscador({ valor, alCambiar, placeholder = 'Buscar…', id, ancho = 420 }) {
  return (
    <div className="input-group buscador" style={{ maxWidth: ancho }}>
      <span className="input-group-text bg-white"><i className="fas fa-search text-muted"></i></span>
      <input type="search" className="form-control border-start-0" id={id} placeholder={placeholder} aria-label={placeholder}
        value={valor} onChange={(e) => alCambiar(e.target.value)} autoComplete="off" />
    </div>
  );
}

// opciones: [{ id, texto, n, tipo }] (tipo opcional para el color del contador: aviso, error)
export function FiltrosRapidos({ opciones, valor, alCambiar }) {
  return (
    <div className="filtros-rapidos" role="tablist">
      {opciones.map(o => (
        <button key={o.id} type="button" role="tab" aria-selected={valor === o.id} className={`filtro-chip${valor === o.id ? ' activo' : ''}`} onClick={() => alCambiar(o.id)}>
          {o.texto}{o.n !== undefined && o.n !== null ? <span className={`filtro-n ${o.tipo || ''}`}>{o.n}</span> : null}
        </button>
      ))}
    </div>
  );
}

// Nombres de personas: todos igual ("ROBERT MORETO" y "gabriel roque" -> "Robert Moreto", "Gabriel Roque"),
// con "de", "del", "la", "y"... en minúscula. Solo cambia cómo se ve: en la base queda como se escribió.
const MENORES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'van', 'von']);
export function nombrePropio(texto) {
  return String(texto || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es').split(' ')
    .map((p, i) => (i > 0 && MENORES.has(p) ? p : p.replace(/(^|[-'])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('es'))))
    .join(' ');
}

// Nombre en una sola línea (si no entra: "…" y el completo al pasar el mouse). Con onClick se puede tocar.
export function NombrePersona({ nombre, onClick, titulo, children, ancho }) {
  const texto = nombrePropio(nombre) || '-';
  const estilo = ancho ? { maxWidth: ancho } : undefined;
  if (onClick) {
    return (
      <button type="button" className="nombre-persona nombre-tocable" style={estilo} onClick={onClick} title={titulo || texto}>
        <span className="nombre-persona-texto">{texto}</span>{children}
      </button>
    );
  }
  return <span className="nombre-persona" style={estilo} title={texto}><span className="nombre-persona-texto">{texto}</span>{children}</span>;
}

export function Estado({ tipo = 'neutro', icono, children }) {
  return <span className={`estado-chip ${tipo}`}>{icono ? <i className={`fas ${icono} me-1`}></i> : null}{children}</span>;
}
