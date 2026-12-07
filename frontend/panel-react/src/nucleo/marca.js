// Nombre del gimnasio (Configuración → Datos del gimnasio). El servidor lo deja en <meta name="gf-marca"> de cada
// página del panel, así el mismo sistema sirve a otro gimnasio sin tocar el código.
export function marca() {
  const m = document.querySelector('meta[name="gf-marca"]');
  return (m && m.content) || 'GIRL FIT';
}
