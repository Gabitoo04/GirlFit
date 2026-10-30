// =============================================
// GIRL FIT - Hilo del motor facial (worker_threads)
// =============================================
// Aquí corre lo pesado (escalar la imagen, alinear rostros y los modelos ONNX). Así el servidor sigue atendiendo
// el panel y la web mientras la cámara trabaja. Lo usa motorEnHilo.js; no se ejecuta solo.
const { parentPort, workerData } = require('worker_threads');
const { MotorInsightFace } = require('./motorInsightFace');

const motor = new MotorInsightFace(workerData);
motor.iniciar().then(
  () => {
    parentPort.postMessage({ listo: true, nombre: motor.nombre });
    parentPort.on('message', async ({ id, op, imagen, rostros }) => {
      try {
        const r = op === 'detectar' ? await motor.detectar(imagen) : await motor.extraerDescriptores(imagen, rostros);
        parentPort.postMessage({ id, r });
      } catch (e) {
        parentPort.postMessage({ id, error: e.message });
      }
    });
  },
  (e) => parentPort.postMessage({ errorInicio: e.message })
);
