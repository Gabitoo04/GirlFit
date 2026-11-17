// Selector "Cámara | Manual" de las pantallas de asistencia (prototipo de Claude Design). Cada modo es su módulo
// (asistencia_live y asistencias) con su propio permiso: solo se muestra el que el perfil puede abrir.
export default function ModoAsistencia({ actual, sesion, ir, nota }) {
  const puede = (m) => sesion.opciones === null || sesion.opciones.includes(m);
  const modos = [['asistencia_live', 'fa-expand', 'Cámara'], ['asistencias', 'fa-hand-pointer', 'Manual']].filter(([m]) => m === actual || puede(m));
  return (
    <div className="asis-modo-barra">
      {modos.length > 1 ? (
        <div className="asis-modo" role="tablist" aria-label="Cómo registrar el ingreso">
          {modos.map(([m, icono, texto]) => (
            <button key={m} type="button" role="tab" aria-selected={m === actual} className={m === actual ? 'activo' : ''} onClick={() => m !== actual && ir(`/${m}`)}>
              <i className={`fas ${icono} me-2`}></i>{texto}
            </button>
          ))}
        </div>
      ) : null}
      {nota ? <span className="asis-modo-nota">{nota}</span> : null}
    </div>
  );
}
