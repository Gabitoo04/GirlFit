// =============================================
// GIRL FIT - Motor facial en un hilo aparte
// =============================================
// Misma interfaz que MotorInsightFace (detectar / extraerDescriptores), pero el trabajo lo hace hilo.js.
// Si el hilo se cae, las llamadas pendientes fallan y alCaer() avisa para crear uno nuevo en la siguiente.
const path = require('path');
const { Worker } = require('worker_threads');

class MotorEnHilo {
  constructor(opciones, { alCaer = () => {} } = {}) {
    this.opciones = opciones;
    this.alCaer = alCaer;
    this.pendientes = new Map(); // id -> { ok, falla }
    this.siguienteId = 1;
  }

  iniciar() {
    return new Promise((ok, falla) => {
      const hilo = new Worker(path.join(__dirname, 'hilo.js'), { workerData: this.opciones });
      this.hilo = hilo;
      let listo = false;
      hilo.on('message', (m) => {
        if (m.listo) { listo = true; this.nombre = m.nombre; return ok(this); }
        if (m.errorInicio) return falla(new Error(m.errorInicio));
        const p = this.pendientes.get(m.id);
        if (!p) return;
        this.pendientes.delete(m.id);
        if (m.error) p.falla(new Error(m.error)); else p.ok(m.r);
      });
      const caer = (motivo) => {
        for (const p of this.pendientes.values()) p.falla(motivo);
        this.pendientes.clear();
        if (!listo) falla(motivo);
        this.alCaer(motivo);
      };
      hilo.on('error', caer);
      hilo.on('exit', (codigo) => { if (codigo !== 0) caer(new Error(`El motor facial se detuvo (código ${codigo})`)); });
      // Después de los .on(): escuchar 'message' vuelve a retener el proceso y las pruebas no terminaban
      hilo.unref();
    });
  }

  _pedir(op, datos) {
    return new Promise((ok, falla) => {
      const id = this.siguienteId++;
      this.pendientes.set(id, { ok, falla });
      this.hilo.postMessage({ id, op, ...datos });
    });
  }

  // imagen = { data: Uint8Array RGB, width, height } (se copia al hilo)
  detectar(imagen) { return this._pedir('detectar', { imagen }); }
  extraerDescriptores(imagen, rostros) {
    if (rostros.length === 0) return Promise.resolve([]);
    return this._pedir('descriptores', { imagen, rostros });
  }

  cerrar() { return this.hilo ? this.hilo.terminate() : Promise.resolve(); }
}

module.exports = { MotorEnHilo };
