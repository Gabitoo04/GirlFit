// Subidas con progreso (fotos de progreso y comprobantes de pago).
// Se suben de a una con XMLHttpRequest, que avisa cuántos bytes van (upload.onprogress). Con eso se calcula el
// porcentaje y el tiempo que falta (velocidad media de los últimos segundos). Sin internet la subida queda "en pausa"
// y sigue sola cuando vuelve la conexión. El estado vive en un contexto global: así la "píldora" de la pantalla
// principal muestra el avance aunque la socia cambie de pestaña.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { leerToken } from './api';
import { API_URL } from './config';
import { useAviso } from './componentes';

// Sube un archivo local (file://...) tal cual, sin envolver. Devuelve { promesa, abortar }.
// alAvanzar(bytesEnviados, bytesTotales)
export function subirArchivo({ uri, ruta, tipo = 'image/jpeg', alAvanzar }) {
  const xhr = new XMLHttpRequest();
  const promesa = (async () => {
    const token = await leerToken();
    const blob = await (await fetch(uri)).blob();
    return new Promise((ok, mal) => {
      xhr.open('POST', API_URL + ruta);
      xhr.setRequestHeader('Content-Type', tipo);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (e) => { if (alAvanzar) alAvanzar(e.loaded, e.total || blob.size); };
      xhr.onload = () => {
        let datos = {};
        try { datos = JSON.parse(xhr.responseText || '{}'); } catch (e) { /* respuesta vacía */ }
        if (xhr.status >= 200 && xhr.status < 300) ok(datos);
        else { const err = new Error(datos.error || 'No se pudo subir el archivo.'); err.estado = xhr.status; mal(err); }
      };
      xhr.onerror = () => { const err = new Error('Sin conexión.'); err.red = true; mal(err); };
      xhr.onabort = () => { const err = new Error('Cancelada.'); err.abortada = true; mal(err); };
      xhr.send(blob);
    });
  })();
  return { promesa, abortar: () => { try { xhr.abort(); } catch (e) { /* ya terminó */ } } };
}

// Velocidad media (bytes/s) con las muestras de los últimos 5 s
function velocidad(muestras) {
  if (muestras.length < 2) return 0;
  const a = muestras[0], b = muestras[muestras.length - 1];
  const s = (b.t - a.t) / 1000;
  return s > 0.3 ? (b.bytes - a.bytes) / s : 0;
}
// Segundos que faltan: siempre un entero, nunca menos de 1 (o null si aún no se sabe)
export const segundosRestantes = (faltan, bytesPorSeg) => (bytesPorSeg > 0 ? Math.max(1, Math.round(faltan / bytesPorSeg)) : null);

const VACIO = { estado: 'nada', archivos: [], hechas: 0, total: 0, progresoArchivo: 0, bytesPorSeg: 0, faltanBytes: 0, clienteId: null };
const Contexto = createContext({ ...VACIO, agregarFotos: () => {}, cancelar: () => {}, version: 0 });
export const useSubidas = () => useContext(Contexto);

export function ProveedorSubidas({ children }) {
  const aviso = useAviso();
  const [estado, setEstado] = useState(VACIO);
  const [version, setVersion] = useState(0); // sube al terminar cada foto: Progreso vuelve a pedir la lista
  const cola = useRef([]);       // [{ uri, bytes, estado: 'cola'|'subiendo'|'hecha'|'error' }]
  const actual = useRef(null);   // { abortar }
  const corriendo = useRef(false);
  const sinRed = useRef(false);
  const muestras = useRef([]);
  const enviadosTotal = useRef(0); // bytes ya subidos de las fotos terminadas
  const clienteRef = useRef(null);
  const cancelada = useRef(false);

  const publicar = useCallback((extra = {}) => {
    const archivos = cola.current.map(a => ({ ...a }));
    const hechas = archivos.filter(a => a.estado === 'hecha').length;
    const terminadas = archivos.filter(a => a.estado === 'hecha' || a.estado === 'error').length;
    setEstado(e => ({ ...e, archivos, hechas, terminadas, total: archivos.length, clienteId: clienteRef.current, ...extra }));
  }, []);

  const procesar = useCallback(async () => {
    if (corriendo.current) return;
    corriendo.current = true;
    while (!cancelada.current) {
      if (sinRed.current) { publicar({ estado: 'pausa', bytesPorSeg: 0 }); break; }
      const i = cola.current.findIndex(a => a.estado === 'cola' || a.estado === 'subiendo');
      if (i < 0) break;
      const a = cola.current[i];
      a.estado = 'subiendo';
      muestras.current = [];
      publicar({ estado: 'subiendo', progresoArchivo: 0 });
      const tarea = subirArchivo({
        uri: a.uri, ruta: `/api/publico/mi-cuenta/fotos-progreso?cliente=${clienteRef.current}`,
        alAvanzar: (env, tot) => {
          if (tot) a.bytes = tot;
          const ahora = Date.now();
          muestras.current = [...muestras.current, { t: ahora, bytes: enviadosTotal.current + env }].filter(m => ahora - m.t <= 5000);
          const faltan = cola.current.reduce((s, x) => s + (x.estado === 'cola' ? (x.bytes || 0) : 0), 0) + Math.max(0, (a.bytes || 0) - env);
          publicar({ estado: 'subiendo', progresoArchivo: tot ? env / tot : 0, bytesPorSeg: velocidad(muestras.current), faltanBytes: faltan });
        }
      });
      actual.current = tarea;
      try {
        await tarea.promesa;
        a.estado = 'hecha';
        enviadosTotal.current += a.bytes || 0;
        setVersion(v => v + 1);
      } catch (e) {
        if (e.abortada && cancelada.current) break;
        if (e.red || e.abortada) { a.estado = 'cola'; sinRed.current = sinRed.current || !!e.red; if (e.red) { publicar({ estado: 'pausa', bytesPorSeg: 0 }); break; } continue; }
        a.estado = 'error'; a.error = e.message;
      }
      actual.current = null;
    }
    corriendo.current = false;
    const quedan = cola.current.some(a => a.estado === 'cola');
    if (cancelada.current) return;
    if (!quedan && cola.current.length) {
      const hechas = cola.current.filter(a => a.estado === 'hecha').length;
      const errores = cola.current.filter(a => a.estado === 'error');
      aviso(errores.length ? `${hechas} de ${cola.current.length} fotos subidas. ${errores[0].error}` : hechas === 1 ? '1 foto subida' : `${hechas} fotos subidas`);
      cola.current = [];
      enviadosTotal.current = 0;
      setEstado(VACIO);
    }
  }, [publicar, aviso]);

  // Sin internet: se pausa (se corta la subida en curso); al volver, sigue sola desde esa foto
  useEffect(() => NetInfo.addEventListener((e) => {
    const sin = e.isConnected === false || e.isInternetReachable === false;
    const antes = sinRed.current;
    sinRed.current = sin;
    if (sin && !antes && actual.current) { actual.current.abortar(); publicar({ estado: 'pausa', bytesPorSeg: 0 }); }
    if (!sin && antes && cola.current.some(a => a.estado === 'cola')) procesar();
  }), [procesar, publicar]);

  // assets: lo que devuelve expo-image-picker ({ uri, fileSize })
  const agregarFotos = useCallback((clienteId, assets) => {
    if (clienteRef.current && clienteRef.current !== clienteId && cola.current.length) return false; // una cuenta a la vez
    clienteRef.current = clienteId;
    cancelada.current = false;
    cola.current = [...cola.current, ...assets.map(x => ({ uri: x.uri, bytes: x.fileSize || 0, estado: 'cola' }))];
    publicar({ estado: sinRed.current ? 'pausa' : 'subiendo' });
    procesar();
    return true;
  }, [procesar, publicar]);

  const cancelar = useCallback(() => {
    cancelada.current = true;
    if (actual.current) actual.current.abortar();
    const hechas = cola.current.filter(a => a.estado === 'hecha').length;
    cola.current = [];
    enviadosTotal.current = 0;
    corriendo.current = false;
    setEstado(VACIO);
    if (hechas) aviso(hechas === 1 ? 'Se guardó 1 foto antes de cancelar' : `Se guardaron ${hechas} fotos antes de cancelar`);
  }, [aviso]);

  return <Contexto.Provider value={{ ...estado, agregarFotos, cancelar, version }}>{children}</Contexto.Provider>;
}
