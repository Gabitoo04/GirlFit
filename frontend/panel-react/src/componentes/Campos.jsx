// Campos de formulario con las reglas del panel (nucleo/validar.js). Se marcan en rojo al salir del campo o al
// pulsar Guardar; mientras haya un error, el navegador no deja enviar el formulario (como en el panel antiguo).
//   <Campo etiqueta="Celular" valor={x} alCambiar={setX} validar="celular" />
//   <CampoNumero etiqueta="Latitud" valor={x} alCambiar={setX} decimales={6} negativos min={-90} max={90} />
import { useEffect, useId, useRef, useState } from 'react';
import { REGLAS, SOLO, errorDe, limpiarNumero } from '../nucleo/validar';

function useMarcaError(error) {
  const ref = useRef(null);
  const [tocado, setTocado] = useState(false);
  useEffect(() => { if (ref.current) ref.current.setCustomValidity(error); }, [error]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const alFallar = () => setTocado(true); // el navegador avisa "invalid" al intentar Guardar
    el.addEventListener('invalid', alFallar);
    return () => el.removeEventListener('invalid', alFallar);
  }, []);
  return { ref, marcar: () => setTocado(true), mostrar: tocado && !!error };
}

export function Campo({ etiqueta, valor, alCambiar, validar, solo, obligatorio = false, ayuda, clase = 'mb-2', tipo = 'text', ...resto }) {
  const automatico = useId();
  const id = resto.id || automatico; // si el módulo pasa su propio id, la etiqueta también lo usa
  const regla = REGLAS[validar];
  const error = validar ? errorDe(validar, valor, obligatorio) : '';
  const { ref, marcar, mostrar } = useMarcaError(error);
  const cambiar = (e) => {
    let v = e.target.value;
    if (regla && regla.filtro) v = v.replace(regla.filtro, '');
    if (solo && SOLO[solo]) v = SOLO[solo](v);
    alCambiar(v);
  };
  const numerico = validar === 'dni' || validar === 'celular' || solo === 'digitos';
  return (
    <div className={clase}>
      {etiqueta ? <label className="form-label" htmlFor={id}>{etiqueta}</label> : null}
      <input id={id} ref={ref} type={tipo} className={`form-control${mostrar ? ' is-invalid' : ''}`} value={valor ?? ''}
        onChange={cambiar} onBlur={marcar} required={obligatorio} maxLength={regla && regla.max} inputMode={numerico ? 'numeric' : undefined} {...resto} />
      {mostrar ? <div className="invalid-feedback">{error}</div> : null}
      {ayuda ? <small className="text-muted d-block">{ayuda}</small> : null}
    </div>
  );
}

// Número sin "e", "+" ni decimales/negativos de más. La rueda del mouse no cambia el valor.
export function CampoNumero({ etiqueta, valor, alCambiar, decimales = 0, negativos = false, min, max, obligatorio = false, clase = 'mb-2', ayuda, ...resto }) {
  const automatico = useId();
  const id = resto.id || automatico; // si el módulo pasa su propio id, la etiqueta también lo usa
  const v = String(valor ?? '');
  const n = Number(v);
  let error = '';
  if (!v.trim() || v === '-') error = obligatorio ? 'Este campo es obligatorio.' : '';
  else if (Number.isNaN(n)) error = 'Escribe un número.';
  else if (min !== undefined && n < min) error = `Debe ser ${min} o más.`;
  else if (max !== undefined && n > max) error = `Debe ser ${max} o menos.`;
  const { ref, marcar, mostrar } = useMarcaError(error);
  return (
    <div className={clase}>
      {etiqueta ? <label className="form-label" htmlFor={id}>{etiqueta}</label> : null}
      <input id={id} ref={ref} type="text" inputMode={decimales ? 'decimal' : 'numeric'} className={`form-control${mostrar ? ' is-invalid' : ''}`}
        value={v} onChange={(e) => alCambiar(limpiarNumero(e.target.value, { decimales, negativos }))} onBlur={marcar} required={obligatorio} {...resto} />
      {mostrar ? <div className="invalid-feedback">{error}</div> : null}
      {ayuda ? <small className="text-muted d-block">{ayuda}</small> : null}
    </div>
  );
}

export function Selector({ etiqueta, valor, alCambiar, opciones, clase = 'mb-2', ...resto }) {
  const automatico = useId();
  const id = resto.id || automatico; // si el módulo pasa su propio id, la etiqueta también lo usa
  return (
    <div className={clase}>
      {etiqueta ? <label className="form-label" htmlFor={id}>{etiqueta}</label> : null}
      <select id={id} className="form-select" value={valor ?? ''} onChange={(e) => alCambiar(e.target.value)} {...resto}>
        {opciones.map(o => (typeof o === 'string'
          ? <option key={o} value={o}>{o}</option>
          : <option key={o.valor} value={o.valor}>{o.texto}</option>))}
      </select>
    </div>
  );
}
