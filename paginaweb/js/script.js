document.addEventListener('DOMContentLoaded', function () {

  /* ============ CARGAR CONFIGURACIÓN WEB (REDES) ============ */
  fetch('/api/config_web').then(r => r.json()).then(cfg => {
    if(cfg.whatsapp) {
      const wa = document.getElementById('web-wa');
      if(wa) { wa.href = cfg.whatsapp; wa.target = "_blank"; }
    }
    if(cfg.instagram) {
      const ig = document.getElementById('web-ig');
      if(ig) { ig.href = cfg.instagram; ig.target = "_blank"; }
    }
    if(cfg.tiktok) {
      const tk = document.getElementById('web-tk');
      if(tk) { tk.href = cfg.tiktok; tk.target = "_blank"; }
    }
    if(cfg.facebook) {
      const fb = document.getElementById('web-fb');
      if(fb) { fb.href = cfg.facebook; fb.target = "_blank"; }
    }
  }).catch(e => console.log('Error cargando redes sociales.'));


  const espacios = [
    { nombre: "Zona de pesas", icono: "bi-lightning-charge", desc: "M\u00E1quinas y peso libre para entrenamiento de fuerza." },
    { nombre: "Zona cardio", icono: "bi-heart-pulse", desc: "Caminadoras, bicicletas y el\u00EDpticas de última generación." },
    { nombre: "Sala de clases grupales", icono: "bi-people", desc: "Zumba, spinning, yoga y funcional en grupo." },
    { nombre: "Zona funcional", icono: "bi-activity", desc: "Espacio abierto para entrenamiento funcional y crossfit." },
  ];

  const entrenadoras = [
    { nombre: "Camila Ríos", rol: "Entrenadora de fuerza", desc: "Especialista en powerlifting y ganancia muscular." },
    { nombre: "Valeria Torres", rol: "Instructora de spinning", desc: "5 años guiando clases de cardio en grupo." },
    { nombre: "Andrea Salas", rol: "Coach funcional", desc: "Certificada en entrenamiento funcional y movilid\u00EDad." },
    { nombre: "Gabriela Ponce", rol: "Instructora de yoga", desc: "Enfoque en bienestar, flexibilid\u00EDad y respiración." },
  ];

  const planes = [
    {
      nombre: "Plan Básico",
      desc: "Acceso ilimitado a tu local más cercano.",
      precio: 89,
      destacado: false,
      beneficios: [
        "Acceso a 1 local",
        "Zona de pesas y cardio",
        "1 clase grupal por semana",
        "App de seguimiento",
      ],
    },
    {
      nombre: "Plan Premium",
      desc: "Todo lo que necesitas, sin límites.",
      precio: 139,
      destacado: true,
      beneficios: [
        "Acceso a todos los locales",
        "Clases grupales ilimitad\u00EDas",
        "1 sesión con entrenadora al mes",
        "Invita a una amiga gratis",
        "App de seguimiento + rutinas personalizad\u00EDas",
      ],
    },
  ];

  const locales = [
    { nombre: "Girl Fit Miraflores", direccion: "Av. Larco 345, Miraflores", horario: "Lun-Dom 5:00am - 11:00pm", lat: -12.1211, lng: -77.0282 },
    { nombre: "Girl Fit San Isidro", direccion: "Av. Camino Real 120, San Isidro", horario: "Lun-Dom 5:00am - 11:00pm", lat: -12.0977, lng: -77.0365 },
    { nombre: "Girl Fit La Molina", direccion: "Av. La Molina 890, La Molina", horario: "Lun-S\u00E1b 6:00am - 10:00pm", lat: -12.0850, lng: -76.9450 },
  ];

  /* ============ RENDER: Espacios (solo si existe el contenedor en la página) ============ */
  const espaciosGrid = document.getElementById('espaciosGrid');
  if (espaciosGrid) {
    espaciosGrid.innerHTML = espacios.map(function (e) {
      return `
        <div class="col-md-6 col-lg-3">
          <div class="espacio-card">
            <div class="espacio-thumb"><i class="bi ${e.icono}"></i></div>
            <div class="espacio-body">
              <h5>${e.nombre}</h5>
              <p>${e.desc}</p>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  /* ============ RENDER: Entrenadoras ============ */
  const entrenadorasGrid = document.getElementById('entrenadorasGrid');
  if (entrenadorasGrid) {
    entrenadorasGrid.innerHTML = entrenadoras.map(function (t) {
      return `
        <div class="col-md-6 col-lg-3">
          <div class="trainer-card">
            <div class="trainer-photo"><i class="bi bi-person-fill"></i></div>
            <div class="trainer-body">
              <h5>${t.nombre}</h5>
              <div class="trainer-role">${t.rol}</div>
              <p>${t.desc}</p>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  /* ============ RENDER: Planes ============ */
  function formatoSoles(valor) {
    return 'S/ ' + valor.toLocaleString('es-PE');
  }

  const planesGrid = document.getElementById('planesGrid');
  if (planesGrid) {
    planesGrid.innerHTML = planes.map(function (p) {
      return `
        <div class="col-md-6 col-lg-5 d-flex justify-content-center">
          <div class="plan-card ${p.destacado ? 'plan-featured' : ''}">
            ${p.destacado ? '<span class="plan-badge">EL MEJOR PLAN</span>' : ''}
            <div class="plan-name">${p.nombre}</div>
            <div class="plan-desc">${p.desc}</div>
            <div class="plan-price">${formatoSoles(p.precio)} <span>/ mes</span></div>
            <ul class="plan-features">
              ${p.beneficios.map(function (b) {
                return `<li><i class="bi bi-check-circle-fill"></i>${b}</li>`;
              }).join('')}
            </ul>
            <a class="btn-plan ${p.destacado ? '' : 'btn-plan-outline'}" href="registro.html">Inscríbete</a>
          </div>
        </div>
      `;
    }).join('');
  }

  /* ============ RENDER: Locales + mapa GPS ============ */
  function urlGoogleMaps(l) {
    return 'https://www.google.com/maps/dir/?api=1&destination=' + l.lat + ',' + l.lng;
  }

  const localesGrid = document.getElementById('localesGrid');
  if (localesGrid) {
    localesGrid.innerHTML = locales.map(function (l) {
      return `
        <div class="col-md-6 col-lg-4">
          <div class="local-card">
            <div class="local-icon"><i class="bi bi-geo-alt-fill"></i></div>
            <h5>${l.nombre}</h5>
            <p><i class="bi bi-signpost-2"></i>${l.direccion}</p>
            <p><i class="bi bi-clock"></i>${l.horario}</p>
            <a class="btn-como-llegar" href="${urlGoogleMaps(l)}" target="_blank" rel="noopener">
              <i class="bi bi-compass"></i> Cómo llegar
            </a>
          </div>
        </div>
      `;
    }).join('');
  }

  const mapContainer = document.getElementById('localesMap');
  if (mapContainer && typeof L !== 'undefined') {
    const centroLat = locales.reduce(function (acc, l) { return acc + l.lat; }, 0) / locales.length;
    const centroLng = locales.reduce(function (acc, l) { return acc + l.lng; }, 0) / locales.length;

    const mapa = L.map('localesMap', { scrollWheelZoom: false }).setView([centroLat, centroLng], 12);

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

  /* ============ Cerrar el menú móvil al hacer clic en un link ============ */
  document.querySelectorAll('.nav-gf .nav-link').forEach(function (link) {
    link.addEventListener('click', function () {
      const navCollapse = document.getElementById('navGf');
      if (navCollapse && navCollapse.classList.contains('show') && typeof bootstrap !== 'undefined') {
        bootstrap.Collapse.getOrCreateInstance(navCollapse).hide();
      }
    });
  });

});
