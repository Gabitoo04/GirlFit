// Pago en partes (pedido del docente): en recepción una clienta puede pagar con varios métodos, por ejemplo
// "S/ 50 en Yape y S/ 50 en efectivo". Se elige "En partes" en el método de pago y aquí se anota cada parte.
// La suma tiene que ser exactamente el total (al céntimo, sin redondear). El servidor lo vuelve a revisar
// (backend/src/utils/pagoPartes.js) y el cierre de caja cuenta cada parte en su método.
//   <Selector opciones={METODOS_CON_PARTES} ... />
//   {metodo === 'Mixto' ? <PartesPago total={120.5} partes={partes} alCambiar={setPartes} /> : null}
import { CampoNumero } from './Campos.jsx';

export const METODOS = [
  { valor: 'Efectivo', texto: 'Efectivo' }, { valor: 'Yape', texto: 'Yape' }, { valor: 'Plin', texto: 'Plin' },
  { valor: 'Tarjeta', texto: 'Tarjeta (POS)' }, { valor: 'Transferencia', texto: 'Transferencia' }
];
export const METODOS_CON_PARTES = [...METODOS, { valor: 'Mixto', texto: 'En partes (2 o más métodos)' }];
export const MAX_PARTES = 4;

// Dos partes vacías para empezar: la primera en Yape y la segunda en efectivo (el caso más común)
export const partesIniciales = () => [{ metodo_pago: 'Yape', monto: '' }, { metodo_pago: 'Efectivo', monto: '' }];

// Céntimos enteros: así 0.1 + 0.2 no da 0.30000000000000004 (el monto ya viene con 2 decimales como máximo)
const centimos = (v) => Math.round(Number(v || 0) * 100);
const soles = (c) => `S/ ${(c / 100).toFixed(2)}`;

// Mensaje de error de las partes, o '' si están bien
export function errorPartes(total, partes) {
  if (!Array.isArray(partes) || partes.length < 2) return 'Un pago en partes necesita al menos 2 partes.';
  if (partes.some(p => !(Number(p.monto) > 0))) return 'Escribe el monto de cada parte.';
  if (new Set(partes.map(p => p.metodo_pago)).size !== partes.length) return 'Cada parte debe ser con un método distinto.';
  const suma = partes.reduce((s, p) => s + centimos(p.monto), 0);
  const falta = centimos(total) - suma;
  if (falta > 0) return `Faltan ${soles(falta)} para completar el total.`;
  if (falta < 0) return `Las partes suman ${soles(-falta)} más que el total.`;
  return '';
}

// Lo que se envía al servidor: [{ metodo_pago, monto }] con el monto como número
export const partesParaEnviar = (partes) => partes.map(p => ({ metodo_pago: p.metodo_pago, monto: Number(p.monto) }));

// Texto corto para mostrar un pago mixto: "Yape S/ 50.00 + Efectivo S/ 50.00"
export const textoPartes = (partes) => (partes || []).map(p => `${p.metodo_pago} ${soles(centimos(p.monto))}`).join(' + ');

export function PartesPago({ total, partes, alCambiar, idBase = 'parte' }) {
  const cambiar = (i, campo) => (v) => alCambiar(partes.map((p, j) => (j === i ? { ...p, [campo]: v } : p)));
  const quitar = (i) => alCambiar(partes.filter((_, j) => j !== i));
  const agregar = () => {
    const libre = METODOS.find(m => !partes.some(p => p.metodo_pago === m.valor));
    const resto = centimos(total) - partes.reduce((s, p) => s + centimos(p.monto), 0);
    alCambiar([...partes, { metodo_pago: libre ? libre.valor : 'Efectivo', monto: resto > 0 ? (resto / 100).toFixed(2) : '' }]);
  };
  // La última parte se completa sola con lo que falta (se puede cambiar)
  const completar = () => {
    if (partes.length < 2) return;
    const otras = partes.slice(0, -1).reduce((s, p) => s + centimos(p.monto), 0);
    const resto = centimos(total) - otras;
    if (resto > 0) cambiar(partes.length - 1, 'monto')((resto / 100).toFixed(2));
  };
  const error = errorPartes(total, partes);
  return (
    <div className="border rounded p-2 mb-3 bg-light" id={`${idBase}s`}>
      <div className="small fw-bold mb-2">Partes del pago · total {soles(centimos(total))}</div>
      {partes.map((p, i) => (
        <div className="row g-2 align-items-end mb-1" key={i}>
          <div className="col-6">
            <select id={`${idBase}_metodo_${i}`} className="form-select form-select-sm" aria-label={`Método de la parte ${i + 1}`}
              value={p.metodo_pago} onChange={(e) => cambiar(i, 'metodo_pago')(e.target.value)}>
              {METODOS.map(m => <option key={m.valor} value={m.valor}>{m.texto}</option>)}
            </select>
          </div>
          <div className="col-4">
            <CampoNumero id={`${idBase}_monto_${i}`} aria-label={`Monto de la parte ${i + 1}`} valor={p.monto} alCambiar={cambiar(i, 'monto')}
              decimales={2} min={0.01} clase="" placeholder="0.00"
              onFocus={i === partes.length - 1 && !p.monto ? completar : undefined} />
          </div>
          <div className="col-2 text-end">
            {partes.length > 2 ? <button type="button" className="btn btn-sm btn-outline-secondary" title="Quitar esta parte" onClick={() => quitar(i)}><i className="fas fa-times"></i></button> : null}
          </div>
        </div>
      ))}
      <div className="d-flex justify-content-between align-items-center mt-2">
        {partes.length < MAX_PARTES
          ? <button type="button" className="btn btn-sm btn-link p-0" onClick={agregar}><i className="fas fa-plus me-1"></i>Otra parte</button> : <span />}
        <small id={`${idBase}s_estado`} className={error ? 'text-danger' : 'text-success fw-bold'}>{error || <><i className="fas fa-check me-1"></i>Completo</>}</small>
      </div>
    </div>
  );
}
