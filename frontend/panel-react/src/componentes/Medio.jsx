// Etiquetas de color para la caja (Caja y Auditoría): el medio de cada cobro y el tipo de movimiento.
//   Efectivo (verde) · POS = tarjeta en recepción (azul) · Yape/Plin = Yape, Plin o transferencia (morado) · Online = web (naranja)
//   Ingreso (verde) · Egreso = salida de efectivo (rojo) · Anulado (gris)
import './Medio.css';

const MEDIO = {
  Efectivo: { clase: 'efectivo', icono: 'fa-money-bill-wave', ayuda: 'Pagado en efectivo en recepción' },
  POS: { clase: 'pos', icono: 'fa-credit-card', ayuda: 'Tarjeta en la máquina POS de recepción' },
  'Yape/Plin': { clase: 'yape', icono: 'fa-mobile-alt', ayuda: 'Yape, Plin o transferencia en recepción' },
  Online: { clase: 'online', icono: 'fa-globe', ayuda: 'Pagado en la página web' }
};
export const MEDIOS = Object.keys(MEDIO);
// Un pago en partes ("Yape S/ 50 + Efectivo S/ 50"): en los totales cada parte va en su medio; en la lista sale así
MEDIO['En partes'] = { clase: 'otro', icono: 'fa-layer-group', ayuda: 'Pagado con dos o más métodos en recepción' };

export function EtiquetaMedio({ medio }) {
  const m = MEDIO[medio] || { clase: 'otro', icono: 'fa-wallet', ayuda: '' };
  return <span className={`etq-medio ${m.clase}`} title={m.ayuda}><i className={`fas ${m.icono} me-1`}></i>{medio}</span>;
}

const TIPO = {
  Ingreso: { clase: 'ingreso', icono: 'fa-arrow-down' },
  Egreso: { clase: 'egreso', icono: 'fa-arrow-up' },
  Anulado: { clase: 'anulado', icono: 'fa-ban' },
  'Egreso anulado': { clase: 'anulado', icono: 'fa-ban' }
};
export function EtiquetaTipo({ tipo }) {
  const t = TIPO[tipo] || { clase: 'anulado', icono: 'fa-circle' };
  return <span className={`etq-tipo ${t.clase}`}><i className={`fas ${t.icono} me-1`}></i>{tipo}</span>;
}
