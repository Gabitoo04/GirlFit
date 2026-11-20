// Pago en partes (pedido del docente): en recepción una clienta puede pagar con varios métodos, por ejemplo
// "S/ 50 en Yape y S/ 50 en efectivo". Se elige "En partes" en el método de pago y aquí se anota cada parte.
// La suma tiene que ser exactamente el total (al céntimo, sin redondear). El servidor lo vuelve a revisar
// (backend/src/utils/pagoPartes.js) y el cierre de caja cuenta cada parte en su método.
//   <Selector opciones={METODOS_CON_PARTES} ... />
//   {metodo === 'Mixto' ? <PartesPago total={120.5} partes={partes} alCambiar={setPartes} /> : null}
import { Campo, CampoNumero } from './Campos.jsx';
import { escaparHTML, Swal } from '../nucleo/avisos';

export const METODOS = [
  { valor: 'Efectivo', texto: 'Efectivo' }, { valor: 'Yape', texto: 'Yape' }, { valor: 'Plin', texto: 'Plin' },
  { valor: 'Tarjeta', texto: 'Tarjeta (POS)' }, { valor: 'Transferencia', texto: 'Transferencia' }
];
export const METODOS_CON_PARTES = [...METODOS, { valor: 'Mixto', texto: 'En partes (2 o más métodos)' }];
export const MAX_PARTES = 4;

// Número de operación (Yape, Plin, transferencia): sale en el comprobante que muestra la clienta. El servidor lo exige
// y no acepta uno que ya se usó en otro pago (la misma captura dos veces). backend/src/utils/operacion.js
export const CON_OPERACION = ['Yape', 'Plin', 'Transferencia'];
export const necesitaOperacion = (metodo) => CON_OPERACION.includes(metodo);
// Misma regla que el servidor (backend/src/utils/operacion.js): Yape y Plin solo números; nada de 111111
const FORMA_OPERACION = { Yape: [/^\d{6,10}$/, 'solo números, de 6 a 10'], Plin: [/^\d{6,12}$/, 'solo números, de 6 a 12'], Transferencia: [/^[A-Z0-9]{6,20}$/, 'números y letras, de 6 a 20'] };
const limpiaOp = (v) => String(v || '').replace(/[\s-]/g, '').toUpperCase();
const operacionValida = (v, metodo = 'Transferencia') => { const f = FORMA_OPERACION[metodo] || FORMA_OPERACION.Transferencia; return f[0].test(limpiaOp(v)) && !/^(.)\1+$/.test(limpiaOp(v)); };
// Mensaje de error del número de operación de un pago de un solo método, o ''
export const errorOperacion = (metodo, valor) => (!necesitaOperacion(metodo) ? ''
  : !String(valor || '').trim() ? `Escribe el número de operación del ${metodo} (sale en el comprobante de la clienta).`
    : !operacionValida(valor, metodo) ? `El número de operación del ${metodo} no es válido: ${(FORMA_OPERACION[metodo] || FORMA_OPERACION.Transferencia)[1]} (como sale en el comprobante).` : '');

// Campo que aparece solo con Yape, Plin o transferencia
export function CampoOperacion({ metodo, valor, alCambiar, id = 'operacion', clase = 'mb-3' }) {
  if (!necesitaOperacion(metodo)) return null;
  return <Campo id={id} etiqueta={`N.º de operación del ${metodo}`} valor={valor} alCambiar={alCambiar} clase={clase} maxLength={40}
    placeholder="Sale en el comprobante de la clienta" autoComplete="off" obligatorio ayuda="Revísalo en su celular: el mismo número no se acepta dos veces." />;
}

// Cobro al recibir (contraentrega): cómo pagó y, si fue Yape o Plin, el número de operación. null si cancela.
export async function pedirCobroAlRecibir({ titulo = 'Pedido entregado', texto, boton = 'Cobrado y entregado', total = null } = {}) {
  // total: si se conoce, se puede cobrar en partes (efectivo + Yape o Plin), como en Inscripción
  const r = await Swal.fire({
    title: titulo, icon: 'question',
    html: `<p class="mb-2">${texto}</p>
      <select id="cobro_metodo" class="form-select mb-2" aria-label="Cómo pagó"><option value="">Elige cómo pagó</option><option>Efectivo</option><option>Yape</option><option>Plin</option><option value="Tarjeta">Tarjeta (POS)</option>${total ? '<option value="Mixto">En partes (efectivo + Yape, Plin o tarjeta)</option>' : ''}</select>
      <input id="cobro_operacion" class="form-control d-none" maxlength="40" autocomplete="off" placeholder="N.º de operación (sale en su comprobante)">
      <div id="cobro_partes" class="d-none text-start">
        <div class="input-group mb-2"><span class="input-group-text" style="min-width:96px">Efectivo</span><input id="cobro_efectivo" class="form-control" inputmode="decimal" placeholder="S/ 0.00"></div>
        <div class="input-group mb-2"><select id="cobro_otro" class="form-select" style="max-width:96px"><option>Yape</option><option>Plin</option><option value="Tarjeta">Tarjeta</option></select><input id="cobro_otro_monto" class="form-control" inputmode="decimal" placeholder="S/ 0.00"></div>
        <input id="cobro_otro_op" class="form-control" maxlength="40" autocomplete="off" placeholder="N.º de operación (solo Yape o Plin)">
        <small class="text-muted d-block mt-1">Las dos partes deben sumar ${total ? 'S/ ' + Number(total).toFixed(2) : 'el total'}.</small>
      </div>`,
    didOpen: () => {
      const sel = document.getElementById('cobro_metodo'), op = document.getElementById('cobro_operacion'), partes = document.getElementById('cobro_partes');
      sel.addEventListener('change', () => {
        op.classList.toggle('d-none', !necesitaOperacion(sel.value));
        partes.classList.toggle('d-none', sel.value !== 'Mixto');
        if (necesitaOperacion(sel.value)) op.focus();
      });
      // Al escribir el efectivo, lo que falta va solo en la otra parte
      document.getElementById('cobro_efectivo').addEventListener('input', (e) => {
        const ef = Number(String(e.target.value).replace(',', '.')) || 0;
        if (total && ef > 0 && ef < total) document.getElementById('cobro_otro_monto').value = (Math.round((total - ef) * 100) / 100).toFixed(2);
      });
    },
    preConfirm: () => {
      const metodo = document.getElementById('cobro_metodo').value, operacion = document.getElementById('cobro_operacion').value.trim();
      if (!metodo) return Swal.showValidationMessage('Elige cómo pagó');
      if (metodo === 'Mixto') {
        const otro = document.getElementById('cobro_otro').value;
        const partes = [
          { metodo_pago: 'Efectivo', monto: String(document.getElementById('cobro_efectivo').value).replace(',', '.').trim() },
          { metodo_pago: otro, monto: String(document.getElementById('cobro_otro_monto').value).replace(',', '.').trim(), operacion: document.getElementById('cobro_otro_op').value.trim() }
        ];
        const e = errorPartes(total, partes);
        if (e) return Swal.showValidationMessage(escaparHTML(e));
        return { metodo_pago: 'Mixto', partes: partesParaEnviar(partes) };
      }
      const e = errorOperacion(metodo, operacion);
      if (e) return Swal.showValidationMessage(escaparHTML(e));
      return necesitaOperacion(metodo) ? { metodo_pago: metodo, operacion } : { metodo_pago: metodo };
    },
    showCancelButton: true, confirmButtonText: boton, cancelButtonText: 'Cancelar'
  });
  return r.isConfirmed ? r.value : null;
}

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
  const sinOp = partes.findIndex(p => necesitaOperacion(p.metodo_pago) && !operacionValida(p.operacion, p.metodo_pago));
  if (sinOp >= 0) return `${errorOperacion(partes[sinOp].metodo_pago, partes[sinOp].operacion)} (parte ${sinOp + 1})`;
  return '';
}

// Lo que se envía al servidor: [{ metodo_pago, monto }] con el monto como número
export const partesParaEnviar = (partes) => partes.map(p => ({ metodo_pago: p.metodo_pago, monto: Number(p.monto),
  ...(necesitaOperacion(p.metodo_pago) ? { operacion: String(p.operacion || '').trim() } : {}) }));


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
          {necesitaOperacion(p.metodo_pago) ? (
            <div className="col-10">
              <input id={`${idBase}_operacion_${i}`} className="form-control form-control-sm" maxLength={40} autoComplete="off"
                aria-label={`Número de operación de la parte ${i + 1}`} placeholder={`N.º de operación del ${p.metodo_pago}`}
                value={p.operacion || ''} onChange={(e) => cambiar(i, 'operacion')(e.target.value)} />
            </div>) : null}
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
