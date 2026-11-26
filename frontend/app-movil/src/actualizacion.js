// Aviso de versión nueva: al abrir la app (y al volver a ella, como mucho cada 6 horas) pregunta al servidor qué
// versión del APK ofrece la web. Si es más nueva que la instalada, avisa con "Actualizar" (descarga el APK desde la
// web; Android lo instala encima sin borrar nada) o "Más tarde" (no vuelve a avisar de esa versión hasta reabrir la app).
import { useEffect, useRef } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { API_URL, VERSION } from './config';

const CADA_MS = 6 * 60 * 60 * 1000;
const partes = (v) => String(v || '').split('.').map(n => parseInt(n, 10) || 0);
// ¿a es más nueva que b? (1.2.10 > 1.2.9)
export function esMasNueva(a, b) {
  const x = partes(a), y = partes(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

export function useAvisoActualizacion() {
  const ultima = useRef(0);
  const avisada = useRef(null); // versión ya avisada en esta apertura

  useEffect(() => {
    async function revisar() {
      if (Date.now() - ultima.current < CADA_MS) return;
      ultima.current = Date.now();
      try {
        const r = await fetch(API_URL + '/api/publico/app', { headers: { Accept: 'application/json' } });
        const d = await r.json();
        if (!d || !d.android || !d.version || !esMasNueva(d.version, VERSION) || avisada.current === d.version) return;
        avisada.current = d.version;
        Alert.alert(
          'Nueva versión disponible',
          `Hay una nueva versión de GIRL FIT (${d.version}). Actualízala para tener las últimas mejoras.\n\nTienes la ${VERSION}. Se instala encima: no pierdes nada.`,
          [
            { text: 'Más tarde', style: 'cancel' },
            { text: 'Actualizar', onPress: () => Linking.openURL(API_URL + '/app/girlfit.apk').catch(() => {}) }
          ]
        );
      } catch (e) { /* sin conexión: se revisa la próxima vez */ }
    }
    revisar();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') revisar(); });
    return () => sub.remove();
  }, []);
}
