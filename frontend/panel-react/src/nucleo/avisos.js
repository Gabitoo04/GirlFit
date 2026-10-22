// Ventanas de aviso con SweetAlert2, iguales a las del panel antiguo (mismo aviso pequeño arriba a la derecha).
import Swal from 'sweetalert2';

export const toast = (mensaje, tipo = 'success') => Swal.fire({
  toast: true, position: 'top-end', icon: tipo, title: mensaje, showConfirmButton: false,
  timer: 3000, timerProgressBar: true, customClass: { popup: 'swal2-girlfit-toast' }
});

export const error = (titulo, texto) => Swal.fire({ icon: 'error', title: titulo, text: texto });
export const advertencia = (titulo, texto) => Swal.fire({ icon: 'warning', title: titulo, text: texto });

// ¿Confirma? -> true/false. "peligro" pinta el botón en rojo (eliminar, anular).
// "html" admite texto con <b>: NUNCA poner datos de la BD sin escaparHTML().
export async function confirmar({ titulo, texto, html, boton = 'Aceptar', peligro = false, icono = 'warning' }) {
  const r = await Swal.fire({
    icon: icono, title: titulo, text: texto, html, showCancelButton: true,
    confirmButtonText: boton, cancelButtonText: 'Cancelar', confirmButtonColor: peligro ? '#d33' : undefined
  });
  return r.isConfirmed;
}

// Pide un motivo antes de algo que afecta dinero o datos (anular, eliminar). Devuelve el texto o null si cancela.
export async function pedirMotivo({ titulo, texto, boton = 'Confirmar', minimo = 5, placeholder = 'Escribe el motivo' }) {
  const r = await Swal.fire({
    icon: 'warning', title: titulo, text: texto, input: 'textarea', inputPlaceholder: placeholder,
    showCancelButton: true, confirmButtonText: boton, cancelButtonText: 'Cancelar', confirmButtonColor: '#d33',
    inputValidator: (v) => (String(v || '').trim().length < minimo ? `Escribe el motivo (al menos ${minimo} letras).` : undefined)
  });
  return r.isConfirmed ? String(r.value).trim() : null;
}

const MAPA = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escaparHTML = (t) => String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, c => MAPA[c]);

export { Swal };
