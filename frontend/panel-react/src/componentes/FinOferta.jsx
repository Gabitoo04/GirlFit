// Fin de una oferta (Productos y Membresías): fecha y hora, desde ahora hasta 1 año, con atajos de duración
// (3 horas, 6 horas, 1 día, 2 días, 1 semana). El servidor vuelve a revisar lo mismo (utils/constantes.js → validarOferta).
// El valor es el del campo del navegador: 'AAAA-MM-DDTHH:MM' en hora de Perú; vacío = sin fecha de fin.
import { Campo } from './Campos.jsx';

const dos = (n) => String(n).padStart(2, '0');
const local = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
const enMinutos = (m) => local(new Date(Date.now() + m * 60000));
const MAX_MINUTOS = 365 * 24 * 60;
const ATAJOS = [['3 horas', 180], ['6 horas', 360], ['1 día', 1440], ['2 días', 2880], ['1 semana', 10080]];

// Lo que llega del servidor ('AAAA-MM-DD HH:MM') al formato del campo
export const finOfertaACampo = (v) => (v ? String(v).replace(' ', 'T').slice(0, 16) : '');

// "20/11/2026" o "20/11/2026, 6:00 p. m." (si no termina al final del día)
export function textoFinOferta(v) {
  if (!v) return '';
  const t = String(v).replace('T', ' ');
  const fecha = t.slice(0, 10).split('-').reverse().join('/');
  const hora = t.slice(11, 16);
  if (!hora || hora === '23:59') return fecha;
  const [hh, mm] = hora.split(':').map(Number);
  return `${fecha}, ${hh % 12 || 12}:${dos(mm)} ${hh < 12 ? 'a. m.' : 'p. m.'}`;
}

// Mensaje de error ('' si está bien). original = la que ya tenía guardada: si no se cambió, no se revisa
// (una oferta ya terminada no impide editar otra cosa del producto).
export function errorFinOferta(valor, original) {
  if (!valor || valor === finOfertaACampo(original)) return '';
  if (valor <= local(new Date())) return 'La oferta debe terminar más adelante: elige una fecha y hora desde ahora.';
  if (valor > enMinutos(MAX_MINUTOS)) return 'La oferta puede durar como máximo 1 año.';
  return '';
}

export default function FinOferta({ id, valor, alCambiar, original, clase = 'mb-3' }) {
  const error = errorFinOferta(valor, original);
  return (
    <div className={clase}>
      <Campo id={id} etiqueta="La oferta termina el" tipo="datetime-local" valor={valor} alCambiar={alCambiar}
        min={local(new Date())} max={enMinutos(MAX_MINUTOS)} clase="mb-1" className={`form-control${error ? ' is-invalid' : ''}`}
        title="Fecha y hora en que termina la oferta (vacío = sin fecha de fin)" />
      <div className="d-flex flex-wrap gap-1 align-items-center">
        <small className="text-muted me-1">Dura:</small>
        {ATAJOS.map(([texto, minutos]) => (
          <button key={texto} type="button" className="btn btn-sm btn-outline-secondary py-0" onClick={() => alCambiar(enMinutos(minutos))}>{texto}</button>
        ))}
        {valor ? <button type="button" className="btn btn-sm btn-link py-0" onClick={() => alCambiar('')}>Sin fecha de fin</button> : null}
      </div>
      {error ? <div className="small text-danger mt-1">{error}</div> : null}
    </div>
  );
}
