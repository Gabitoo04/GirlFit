// Límites de las fechas (pedido del docente: ninguna fecha absurda como 2030 o 1800). Las MISMAS reglas que el
// servidor (backend/src/utils/constantes.js -> RANGOS_FECHA), que vuelve a validar siempre.
//   <input type="date" {...rangoFecha('filtro')} />    ->  min y max del campo (el calendario no deja salir)
// Cualquier campo de fecha sin límites propios recibe el general (1900 a 2 años desde hoy), y si se escribe a
// mano una fecha fuera del rango, se marca en rojo y se avisa (instalarLimitesFecha, en main.jsx).
import { hoyTexto } from './util';
import { toast } from './avisos';

const sumar = (dias = 0, anios = 0) => { const d = new Date(); d.setFullYear(d.getFullYear() + anios); d.setDate(d.getDate() + dias); return hoyTexto(d); };

// tipo -> [mínimo, máximo] como "AAAA-MM-DD"
const RANGOS = {
  general: () => ['1900-01-01', sumar(0, 2)],
  nacimiento: () => [sumar(0, -110), sumar()], // nunca futura; hasta 110 años
  filtro: () => ['2000-01-01', sumar()], // reportes, caja, auditoría, horas del personal: lo que ya pasó
  hastaUnAnio: () => ['2000-01-01', sumar(0, 1)], // fin de una oferta, carrusel, inicio de una membresía
  proximo: () => [sumar(), sumar(0, 1)], // una clase de un solo día: desde hoy hasta 1 año
  cercano: () => [sumar(0, -1), sumar(0, 1)], // inicio de una rutina
  congelar: () => [sumar(), sumar(60)], // un congelamiento empieza hoy o en los próximos 60 días
  vencimiento: () => ['2000-01-01', sumar(0, 2)]
};

export function rangoFecha(tipo = 'general') {
  const [min, max] = (RANGOS[tipo] || RANGOS.general)();
  return { min, max };
}

const legible = (t) => t.split('-').reverse().join('/');

// Revisa un campo de fecha: devuelve el mensaje de error o '' si está bien (vacío = lo decide "obligatorio")
export function errorFecha(input) {
  const v = input.value;
  if (!v) return '';
  const min = input.min || RANGOS.general()[0];
  const max = input.max || RANGOS.general()[1];
  if (v < min || v > max) return `La fecha debe estar entre el ${legible(min)} y el ${legible(max)}.`;
  return '';
}

// Para todo el panel: pone el límite general a los campos de fecha que no tienen uno y avisa al salir de un
// campo con una fecha fuera de rango (el navegador tampoco deja guardar el formulario mientras siga así).
export function instalarLimitesFecha(raiz = document) {
  const [minGeneral, maxGeneral] = RANGOS.general();
  const ponerLimites = (el) => {
    if (!el.min) el.min = minGeneral;
    if (!el.max) el.max = maxGeneral;
  };
  const revisar = (el, avisar) => {
    const error = errorFecha(el);
    el.setCustomValidity(error);
    el.classList.toggle('is-invalid', !!error);
    if (error && avisar) toast(error, 'warning');
  };
  raiz.querySelectorAll('input[type=date]').forEach(ponerLimites);
  new MutationObserver((cambios) => {
    for (const c of cambios) {
      c.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.matches('input[type=date]')) ponerLimites(n);
        n.querySelectorAll('input[type=date]').forEach(ponerLimites);
      });
    }
  }).observe(raiz.body || raiz, { childList: true, subtree: true });
  const esFecha = (el) => el && el.matches && el.matches('input[type=date]');
  // Mientras se escribe el año (0002, 0020, 0202, 2026...) solo se marca; el aviso sale al dejar el campo
  raiz.addEventListener('input', (e) => { if (esFecha(e.target)) revisar(e.target, false); }, true);
  raiz.addEventListener('change', (e) => { if (esFecha(e.target)) revisar(e.target, false); }, true);
  raiz.addEventListener('focusout', (e) => { if (esFecha(e.target)) revisar(e.target, true); }, true);
}
