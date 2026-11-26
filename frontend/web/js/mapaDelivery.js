/* mapaDelivery.js -> mapas del delivery en la página web (OpenStreetMap con Leaflet, gratis y sin cuenta).
   window.GFMapa.elegirPunto(contenedor, alCambiar)  -> la clienta marca el punto exacto de entrega (toca el mapa,
                                                        arrastra el pin o usa "Mi ubicación"). Devuelve
                                                        { punto(), ponerEn(lat, lng), miUbicacion() }.
   window.GFMapa.seguir(contenedor, ventaId, alEstado) -> Mi cuenta: el punto de entrega y, mientras el pedido va
                                                        "En camino", el repartidor moviéndose en vivo (WebSocket "/delivery").
   Leaflet y socket.io se cargan solo la primera vez que se usa un mapa. */
(function () {
  const LIMA = [-12.0464, -77.0428];
  const PRECISION_BUENA = 100; // metros: con más, "Mi ubicación" avisa que es aproximada
  const LEAFLET_CSS = '/vendor/leaflet/leaflet.css';
  const LEAFLET_JS = '/vendor/leaflet/leaflet.js';

  function cargarScript(src) {
    return new Promise(function (ok, mal) {
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = function () { mal(new Error('No se pudo cargar el mapa')); };
      document.head.appendChild(s);
    });
  }
  let cargando = null;
  function leaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (!cargando) {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = LEAFLET_CSS;
      document.head.appendChild(css);
      cargando = cargarScript(LEAFLET_JS).then(function () { return window.L; });
    }
    return cargando;
  }
  function socketIo() {
    return window.io ? Promise.resolve(window.io) : cargarScript('/socket.io/socket.io.js').then(function () { return window.io; });
  }

  function icono(L, tipo) {
    const i = tipo === 'repartidor' ? 'bi-scooter' : 'bi-house-heart-fill';
    return L.divIcon({ className: '', html: '<div class="gf-pin ' + tipo + '"><i class="bi ' + i + '"></i></div>', iconSize: [36, 36], iconAnchor: [18, 36] });
  }
  function nuevoMapa(L, contenedor, centro, zoom) {
    const m = L.map(contenedor).setView(centro || (window.GFMapa && window.GFMapa.centro) || LIMA, zoom || (window.GFMapa && window.GFMapa.centro ? 14 : 12));
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    // Dentro de una ventana (SweetAlert) el tamaño cambia mientras se abre y al mostrar u ocultar campos: si el mapa no
    // se entera, quedan cuadros grises y el punto fuera de la vista. Se reajusta cada vez que cambia de tamaño.
    // Si el mapa ya se cerró (la ventana se quitó), no se toca: Leaflet falla con "_leaflet_pos"
    const vivo = function () { return m._loaded && m._mapPane && contenedor.isConnected; };
    // Dos medidas extra: al terminar de abrirse la ventana y un poco después (celulares lentos, teclado que aparece)
    const primera = setTimeout(function () { if (vivo()) { m.invalidateSize(); m.fire('gf-ajuste'); } }, 250);
    const segunda = setTimeout(function () { if (vivo()) { m.invalidateSize(); m.fire('gf-ajuste'); } }, 900);
    m.on('unload', function () { clearTimeout(primera); clearTimeout(segunda); });
    if (window.ResizeObserver) {
      let espera = null;
      const observador = new ResizeObserver(function () {
        clearTimeout(espera);
        espera = setTimeout(function () { if (vivo()) { m.invalidateSize(); m.fire('gf-ajuste'); } }, 60);
      });
      observador.observe(contenedor);
      m.on('unload', function () { clearTimeout(espera); observador.disconnect(); });
    }
    return m;
  }

  // ---------- Elegir el punto de entrega ----------
  function elegirPunto(contenedor, alCambiar) {
    let punto = null, mapa = null, pin = null, circulo = null;
    const quitarCirculo = function () { if (circulo) { mapa.removeLayer(circulo); circulo = null; } };
    // info (opcional) llega a alCambiar: por ejemplo { precision } en metros cuando viene del GPS
    const poner = function (L, latlng, centrar, info) {
      punto = { lat: +latlng.lat.toFixed(6), lng: +latlng.lng.toFixed(6) };
      if (!pin) {
        pin = L.marker(latlng, { icon: icono(L, 'destino'), draggable: true }).addTo(mapa);
        pin.on('dragend', function () { quitarCirculo(); poner(L, pin.getLatLng(), false); });
      } else pin.setLatLng(latlng);
      // Antes de centrar se vuelve a medir el mapa: si la ventana cambió de tamaño sin avisar, quedaban cuadros en blanco
      if (centrar) { mapa.invalidateSize(); mapa.setView(latlng, 17); }
      if (alCambiar) alCambiar(punto, info || {});
    };
    const listo = leaflet().then(function (L) {
      mapa = nuevoMapa(L, contenedor);
      mapa.on('click', function (e) { quitarCirculo(); poner(L, e.latlng, false); });
      // Tras reajustar el tamaño, el punto marcado vuelve a quedar a la vista (al centro)
      mapa.on('gf-ajuste', function () { if (pin) mapa.setView(pin.getLatLng(), mapa.getZoom(), { animate: false }); });
      return L;
    });
    return {
      punto: function () { return punto; },
      // Pone el pin en un punto encontrado por la dirección escrita (sin avisar a alCambiar: los campos ya están)
      ponerEn: function (lat, lng) {
        return listo.then(function (L) {
          const cb = alCambiar; alCambiar = null;
          try { poner(L, L.latLng(lat, lng), true); } finally { alCambiar = cb; }
        });
      },
      // Usa el GPS del celular (pide permiso). Devuelve un mensaje si no se pudo.
      miUbicacion: function () {
        return new Promise(function (ok) {
          if (!navigator.geolocation) return ok('Tu navegador no permite usar tu ubicación: toca el mapa en tu casa.');
          navigator.geolocation.getCurrentPosition(function (pos) {
            const precision = Math.round(pos.coords.accuracy || 0);
            listo.then(function (L) {
              const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
              // Poco precisa (computadora, wifi): se muestra el círculo de dónde podría estar y se aleja el zoom
              quitarCirculo();
              if (precision > PRECISION_BUENA) circulo = L.circle(ll, { radius: precision, color: '#AD5577', weight: 1, fillOpacity: 0.08, interactive: false }).addTo(mapa);
              poner(L, ll, true, { precision: precision });
              if (circulo) mapa.fitBounds(circulo.getBounds(), { maxZoom: 17 });
              ok('');
            });
          }, function () { ok('No pudimos leer tu ubicación: toca el mapa en el punto de entrega.'); }, { enableHighAccuracy: true, timeout: 15000 });
        });
      },
      listo: listo
    };
  }

  // ---------- Seguir un pedido (Mi cuenta) ----------
  function seguir(contenedor, ventaId, alEstado) {
    let mapa = null, destino = null, repartidor = null, socket = null, cerrado = false, ultimaEn = null;
    // Cada 20 s se vuelve a avisar la hora de la última ubicación: si el repartidor dejó de mandarla (sin señal,
    // cerró la app), la página deja de decir "En vivo" y muestra hace cuánto fue
    const reloj = setInterval(function () { if (ultimaEn && alEstado) alEstado({ en_vivo: ultimaEn }); }, 20000);
    Promise.all([leaflet(), socketIo()]).then(function (r) {
      if (cerrado) return;
      const L = r[0];
      mapa = nuevoMapa(L, contenedor);
      const moverRepartidor = function (u) {
        if (!u) return;
        const ll = [u.lat, u.lng];
        if (!repartidor) repartidor = L.marker(ll, { icon: icono(L, 'repartidor') }).addTo(mapa);
        else repartidor.setLatLng(ll);
        const pts = [ll].concat(destino ? [destino.getLatLng()] : []);
        if (pts.length > 1) mapa.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 17 }); else mapa.setView(ll, 16);
      };
      // Conexión propia (forceNew): la del canal /web se abrió antes de iniciar sesión y no lleva la sesión de Mi cuenta
      socket = r[1]('/delivery', { transports: ['websocket', 'polling'], forceNew: true });
      const pedirSeguir = function () { socket.emit('seguir', { venta_id: ventaId }); };
      socket.on('connect', pedirSeguir); // también al reconectar
      socket.on('seguimiento', function (s) {
        if (!s || String(s.venta_id || s.id) !== String(ventaId)) return;
        if (s.error) { if (alEstado) alEstado({ error: s.error }); return; }
        if (s.destino && !destino) {
          destino = L.marker([s.destino.lat, s.destino.lng], { icon: icono(L, 'destino') }).addTo(mapa);
          mapa.setView([s.destino.lat, s.destino.lng], 15);
        }
        moverRepartidor(s.ubicacion);
        if (s.ubicacion && s.ubicacion.en) ultimaEn = s.ubicacion.en;
        if (alEstado) alEstado(s);
      });
      socket.on('ubicacion', function (u) {
        if (String(u.venta_id) !== String(ventaId)) return;
        moverRepartidor(u);
        ultimaEn = u.en;
        if (alEstado) alEstado({ en_vivo: u.en });
      });
    }).catch(function () { contenedor.innerHTML = '<p class="small text-muted p-3 mb-0">No se pudo cargar el mapa.</p>'; });
    return {
      // Vuelve a pedir el estado (por ejemplo, cuando el pedido sale "En camino")
      refrescar: function () { if (socket) socket.emit('seguir', { venta_id: ventaId }); },
      // Después de mover el mapa en la página (la tarjeta se redibujó)
      ajustar: function () { if (mapa) mapa.invalidateSize(); },
      cerrar: function () { cerrado = true; clearInterval(reloj); if (socket) { socket.emit('dejar', { venta_id: ventaId }); socket.close(); } if (mapa) mapa.remove(); }
    };
  }

  window.GFMapa = { elegirPunto: elegirPunto, seguir: seguir };
})();
