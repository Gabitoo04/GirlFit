// Mapa de OpenStreetMap (Leaflet): gratis y sin cuenta. Lo usan el módulo Delivery y el portal del repartidor.
//   <Mapa puntos={[{ id, lat, lng, tipo: 'destino' | 'repartidor', texto }]} alto={320} />
// Los marcadores son íconos de Font Awesome (no imágenes), así no dependen de archivos de Leaflet.
// Se ajusta solo para que se vean todos los puntos; si cambian las coordenadas, el marcador se mueve sin recargar.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './Mapa.css';

const LIMA = [-12.0464, -77.0428];
const ICONOS = {
  destino: { icono: 'fa-house', clase: 'destino' },
  repartidor: { icono: 'fa-motorcycle', clase: 'repartidor' }
};
const icono = (tipo) => {
  const i = ICONOS[tipo] || ICONOS.destino;
  return L.divIcon({ className: '', html: `<div class="gf-pin ${i.clase}"><i class="fas ${i.icono}"></i></div>`, iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -30] });
};

// Enlaces para ir manejando con la app que tenga el repartidor
export const enlaceGoogle = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
export const enlaceWaze = (lat, lng) => `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;

export default function Mapa({ puntos = [], alto = 320, ajustar = true, clase = '' }) {
  const caja = useRef(null);
  const mapa = useRef(null);
  const marcas = useRef(new Map());
  const ajustado = useRef(false);

  useEffect(() => {
    const m = L.map(caja.current, { zoomControl: true, attributionControl: true }).setView(LIMA, 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© OpenStreetMap'
    }).addTo(m);
    mapa.current = m;
    // Si el mapa nace dentro de una pestaña o ventana oculta, se vuelve a medir al mostrarse
    const obs = new ResizeObserver(() => m.invalidateSize());
    obs.observe(caja.current);
    return () => { obs.disconnect(); m.remove(); mapa.current = null; marcas.current.clear(); };
  }, []);

  const clave = puntos.map(p => `${p.id}:${p.lat}:${p.lng}:${p.tipo}:${p.texto || ''}`).join('|');
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    const vivos = new Set();
    for (const p of puntos) {
      if (p.lat === null || p.lat === undefined || p.lng === null || p.lng === undefined) continue;
      const id = String(p.id);
      vivos.add(id);
      let marca = marcas.current.get(id);
      if (!marca) {
        marca = L.marker([p.lat, p.lng], { icon: icono(p.tipo) }).addTo(m);
        marcas.current.set(id, marca);
      } else marca.setLatLng([p.lat, p.lng]);
      // Texto plano: un string en bindPopup se insertaría como HTML (la dirección la escribe la clienta)
      if (p.texto) { const el = document.createElement('div'); el.textContent = p.texto; marca.bindPopup(el); }
    }
    for (const [id, marca] of marcas.current) if (!vivos.has(id)) { marca.remove(); marcas.current.delete(id); }
    // Encuadre: la primera vez (o siempre, si ajustar) para que se vean todos
    const pos = [...marcas.current.values()].map(x => x.getLatLng());
    if (pos.length && (ajustar || !ajustado.current)) {
      if (pos.length === 1) m.setView(pos[0], 16); else m.fitBounds(L.latLngBounds(pos), { padding: [40, 40], maxZoom: 16 });
      ajustado.current = true;
    }
  }, [clave, ajustar]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={caja} className={`gf-mapa ${clase}`} style={{ height: alto }} role="region" aria-label="Mapa"></div>;
}
