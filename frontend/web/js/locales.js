/* locales.js -> páginas con #localesGrid y/o #localesMap. Requiere script.js antes (y Leaflet). */
document.addEventListener('DOMContentLoaded', function () {
  const localesGrid = document.getElementById('localesGrid');
  const mapContainer = document.getElementById('localesMap');
  if (!localesGrid && !mapContainer) return;
  const esc = GF.esc;

  function urlGoogleMaps(l) {
    return l.lat !== null && l.lat !== undefined
      ? 'https://www.google.com/maps/dir/?api=1&destination=' + l.lat + ',' + l.lng
      : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(l.direccion);
  }

  let mapa = null;
  function cargarLocales() {
    fetch('/api/publico/sedes').then(function (r) { return r.json(); }).then(function (sedes) {
      const locales = (Array.isArray(sedes) ? sedes : []).map(function (x) {
        return { nombre: esc(x.nombre), direccion: esc(x.direccion), horario: esc(x.horario || ''), telefono: esc(x.telefono || ''), lat: x.latitud, lng: x.longitud };
      });
      pintarLocales(locales);
    }).catch(function () { if (localesGrid) localesGrid.innerHTML = '<p class="text-center text-muted">No se pudieron cargar las sedes.</p>'; });
  }

  function pintarLocales(locales) {
    if (localesGrid) {
      localesGrid.innerHTML = locales.map(function (l) {
        return `
          <div class="col-md-6 col-lg-4">
            <div class="local-card">
              <div class="local-icon"><i class="bi bi-geo-alt-fill"></i></div>
              <h5>${l.nombre}</h5>
              <p><i class="bi bi-signpost-2"></i>${l.direccion}</p>
              ${l.horario ? `<p><i class="bi bi-clock"></i>${l.horario}</p>` : ''}
              ${l.telefono ? `<p><i class="bi bi-telephone"></i>${l.telefono}</p>` : ''}
              <a class="btn-como-llegar" href="${urlGoogleMaps(l)}" target="_blank" rel="noopener">
                <i class="bi bi-compass"></i> Cómo llegar
              </a>
            </div>
          </div>
        `;
      }).join('');
    }

    const conMapa = locales.filter(function (l) { return l.lat !== null && l.lat !== undefined; });
    if (mapa) { mapa.remove(); mapa = null; }
    if (mapContainer && typeof L !== 'undefined' && conMapa.length) {
      locales = conMapa;
      const centroLat = locales.reduce(function (acc, l) { return acc + l.lat; }, 0) / locales.length;
      const centroLng = locales.reduce(function (acc, l) { return acc + l.lng; }, 0) / locales.length;

      mapa = L.map('localesMap', { scrollWheelZoom: false }).setView([centroLat, centroLng], 12);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(mapa);

      const iconoGf = L.divIcon({
        className: 'gf-map-marker',
        html: '<div style="background:linear-gradient(135deg,#ec4899,#be185d);width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4);"><i class="bi bi-geo-alt-fill" style="color:#fff;font-size:16px;"></i></div>',
        iconSize: [34, 34],
        iconAnchor: [17, 34],
        popupAnchor: [0, -30],
      });

      locales.forEach(function (l) {
        L.marker([l.lat, l.lng], { icon: iconoGf })
          .addTo(mapa)
          .bindPopup(
            '<div class="map-popup-title">' + l.nombre + '</div>' +
            '<div class="map-popup-text">' + l.direccion + '<br>' + l.horario + '</div>' +
            '<a class="map-popup-link" href="' + urlGoogleMaps(l) + '" target="_blank" rel="noopener">Cómo llegar →</a>'
          );
      });
    }
  }

  cargarLocales();

  // Tiempo real
  document.addEventListener('gf:actualizado', function (e) {
    if (e.detail.areas.indexOf('sedes') >= 0) cargarLocales();
  });
});