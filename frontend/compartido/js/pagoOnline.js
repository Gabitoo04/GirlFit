// =============================================
// GIRL FIT - Formulario de pago en línea (pasarela)
// =============================================
// Uso: const r = await PagoOnline.pagar({ url, cuerpo, monto, concepto, email, cabeceras });
//   cabeceras: opcional, se agregan al pedido final (la app del celular manda ahí su "Authorization: Bearer …")
//   -> null si se canceló; { ok, datos } con la respuesta del servidor.
// Proveedores:
//   simulador   -> formulario propio, solo tarjetas/celulares de prueba (el servidor los "tokeniza").
//   mercadopago -> campos seguros de MercadoPago.js (iframes) y mp.yape(): la tarjeta nunca pasa por
//                  nuestro servidor, solo el token.
(function () {
  let _config = null;
  let _mp = null;

  async function config() {
    if (_config) return _config;
    const res = await fetch('/api/publico/pasarela/config');
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'La pasarela de pagos no está disponible');
    return (_config = d);
  }

  const clave = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
  const soles = (n) => 'S/ ' + Number(n).toFixed(2);
  const $ = (popup, id) => popup.querySelector('#' + id);

  function cargarScript(src) {
    return new Promise((ok, falla) => {
      if (document.querySelector(`script[src="${src}"]`)) return ok();
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = () => falla(new Error('No se pudo cargar Mercado Pago. Revisa la conexión a internet.'));
      document.head.appendChild(s);
    });
  }

  // ---------- Partes comunes ----------
  // Entorno de pruebas: solo una etiqueta discreta. La lista de tarjetas de prueba se muestra
  // únicamente si el servidor la envía (PAGOS_MOSTRAR_DATOS_PRUEBA=true, para desarrollo).
  function banner(cfg) {
    if (!cfg.modo_prueba) return '';
    const p = cfg.datos_prueba;
    const ayuda = p ? `
        <div class="mt-1">${p.tarjetas.map(t => `<a href="#" class="d-block text-decoration-none po-tarjeta" data-num="${escaparHTML(t.numero)}"><code>${escaparHTML(t.numero.replace(/(\d{4})(?=\d)/g, '$1 '))}</code> ${escaparHTML(t.marca)} · ${escaparHTML(t.descripcion)}</a>`).join('')}</div>
        <div class="mt-1">${p.yape.map(y => `<a href="#" class="d-block text-decoration-none po-yape" data-cel="${escaparHTML(y.celular)}">Yape <code>${escaparHTML(y.celular)}</code> · ${escaparHTML(y.descripcion)}</a>`).join('')}</div>` : '';
    return `
      <div class="small text-muted text-start mb-3"><i class="fas fa-flask"></i> Entorno de pruebas · no se cobra dinero real${ayuda}</div>`;
  }


  const pestanas = `
      <div class="btn-group w-100 mb-3" role="group">
        <input type="radio" class="btn-check" name="po_metodo" id="po_m_tarjeta" value="Tarjeta" checked>
        <label class="btn btn-outline-dark" for="po_m_tarjeta"><i class="far fa-credit-card"></i> Tarjeta</label>
        <input type="radio" class="btn-check" name="po_metodo" id="po_m_yape" value="Yape">
        <label class="btn btn-outline-dark" for="po_m_yape"><i class="fas fa-mobile-alt"></i> Yape</label>
      </div>`;

  const camposYape = `
      <div id="po_yape" class="text-start d-none">
        <label class="form-label small mb-1">Celular Yape</label>
        <input id="po_celular" class="form-control mb-2" inputmode="numeric" data-solo="digitos" autocomplete="off" maxlength="9" placeholder="9XXXXXXXX">
        <label class="form-label small mb-1">Código de aprobación (6 dígitos, en la app Yape)</label>
        <input id="po_codigo" class="form-control" inputmode="numeric" data-solo="digitos" autocomplete="off" maxlength="6" placeholder="000000">
      </div>`;

  function enlazarPestanas(popup) {
    const mostrar = (m) => { $(popup, 'po_tarjeta').classList.toggle('d-none', m !== 'Tarjeta'); $(popup, 'po_yape').classList.toggle('d-none', m !== 'Yape'); };
    popup.querySelectorAll('input[name=po_metodo]').forEach(r => r.addEventListener('change', () => mostrar(r.value)));
    popup.querySelectorAll('.po-yape').forEach(a => a.addEventListener('click', (e) => {
      e.preventDefault();
      $(popup, 'po_m_yape').checked = true; mostrar('Yape');
      $(popup, 'po_celular').value = a.dataset.cel; $(popup, 'po_codigo').value = '123456';
    }));
    return mostrar;
  }
  const metodoElegido = (popup) => popup.querySelector('input[name=po_metodo]:checked').value;

  // ---------- Simulador ----------
  const simulador = {
    html: () => `${pestanas}
      <div id="po_tarjeta" class="text-start">
        <label class="form-label small mb-1">Número de tarjeta</label>
        <input id="po_numero" class="form-control mb-2" inputmode="numeric" autocomplete="off" maxlength="23" placeholder="0000 0000 0000 0000">
        <div class="row g-2">
          <div class="col-6"><label class="form-label small mb-1">Vence (MM/AA)</label><input id="po_venc" class="form-control" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="MM/AA"></div>
          <div class="col-6"><label class="form-label small mb-1">CVV</label><input id="po_cvv" class="form-control" inputmode="numeric" data-solo="digitos" autocomplete="off" maxlength="4" type="password" placeholder="123"></div>
        </div>
      </div>${camposYape}`,
    async montar(popup) {
      const mostrar = enlazarPestanas(popup);
      $(popup, 'po_numero').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 '); });
      $(popup, 'po_venc').addEventListener('input', (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); e.target.value = v.length > 2 ? v.slice(0, 2) + '/' + v.slice(2) : v; });
      const proximoAnio = String((new Date().getFullYear() + 2) % 100).padStart(2, '0');
      popup.querySelectorAll('.po-tarjeta').forEach(a => a.addEventListener('click', (e) => {
        e.preventDefault();
        $(popup, 'po_m_tarjeta').checked = true; mostrar('Tarjeta');
        $(popup, 'po_numero').value = a.dataset.num.replace(/(\d{4})(?=\d)/g, '$1 ');
        $(popup, 'po_venc').value = '12/' + proximoAnio; $(popup, 'po_cvv').value = '123';
      }));
      $(popup, 'po_numero').focus();
    },
    async tokenizar(popup) {
      const v = (id) => $(popup, id).value.trim();
      const metodo = metodoElegido(popup);
      const cuerpo = metodo === 'Yape'
        ? { metodo, celular: v('po_celular'), codigo: v('po_codigo') }
        : { metodo, numero: v('po_numero'), vencimiento: v('po_venc'), cvv: v('po_cvv') };
      const res = await fetch('/api/publico/pasarela/tokenizar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Datos de pago inválidos');
      return { token: d.token };
    },
    desmontar() {}
  };

  // ---------- Mercado Pago ----------
  // Los errores de validación de MercadoPago.js llegan en inglés: se resumen por campo en español
  const CAMPOS_MP = {
    cardNumber: 'el número de tarjeta', securityCode: 'el CVV', expirationMonth: 'la fecha de vencimiento',
    expirationYear: 'la fecha de vencimiento', expirationDate: 'la fecha de vencimiento', cardholderName: 'el nombre del titular',
    identificationNumber: 'el número de documento', identificationType: 'el tipo de documento', installments: 'las cuotas', issuer: 'el banco'
  };
  function traducirErroresMP(e) {
    const lista = Array.isArray(e) ? e : (e && e.cause ? [].concat(e.cause) : [e]);
    const campos = new Set();
    for (const x of lista) {
      const texto = String((x && (x.message || x.description || x.field)) || '');
      const campo = Object.keys(CAMPOS_MP).find(k => texto.includes(k) || (x && x.field === k));
      if (campo) campos.add(CAMPOS_MP[campo]);
    }
    return campos.size ? `Revisa ${[...campos].join(', ')}.` : 'Revisa los datos de la tarjeta.';
  }
  let _cardForm = null;
  const iframeCss = 'form-control mb-2" style="height:38px;padding:.375rem .75rem';
  const mercadopago = {
    html: (cfg, monto, concepto, email) => `${pestanas}
      <form id="form-checkout" class="text-start">
        <div id="po_tarjeta">
          <label class="form-label small mb-1">Número de tarjeta</label>
          <div id="form-checkout__cardNumber" class="${iframeCss}"></div>
          <div class="row g-2">
            <div class="col-6"><label class="form-label small mb-1">Vence (MM/AA)</label><div id="form-checkout__expirationDate" class="${iframeCss}"></div></div>
            <div class="col-6"><label class="form-label small mb-1">CVV</label><div id="form-checkout__securityCode" class="${iframeCss}"></div></div>
          </div>
          <label class="form-label small mb-1">Nombre del titular (como figura en la tarjeta)</label>
          <input id="form-checkout__cardholderName" class="form-control mb-2" autocomplete="off">
          <div class="row g-2">
            <div class="col-5"><label class="form-label small mb-1">Documento</label><select id="form-checkout__identificationType" class="form-select mb-2"></select></div>
            <div class="col-7"><label class="form-label small mb-1">Número</label><input id="form-checkout__identificationNumber" class="form-control mb-2" autocomplete="off"></div>
          </div>
          <div class="row g-2">
            <div class="col-6"><label class="form-label small mb-1">Banco</label><select id="form-checkout__issuer" class="form-select mb-2"></select></div>
            <div class="col-6"><label class="form-label small mb-1">Cuotas</label><select id="form-checkout__installments" class="form-select mb-2"></select></div>
          </div>
          <input id="form-checkout__cardholderEmail" type="hidden" value="${escaparHTML(email || '')}">
        </div>
      </form>${camposYape}
      <small class="text-muted d-block mt-2"><i class="fas fa-lock"></i> Los datos de la tarjeta los procesa Mercado Pago.</small>`,
    async montar(popup, cfg, monto) {
      enlazarPestanas(popup);
      // Enter en el formulario no debe recargar la página (sin onsubmit en línea: lo bloquea la política CSP)
      popup.querySelector('#form-checkout').addEventListener('submit', (e) => e.preventDefault());
      await cargarScript('https://sdk.mercadopago.com/js/v2');
      if (!_mp) _mp = new MercadoPago(cfg.public_key, { locale: 'es-PE' });
      await new Promise((listo, falla) => {
        _cardForm = _mp.cardForm({
          amount: String(Number(monto).toFixed(2)),
          iframe: true,
          form: {
            id: 'form-checkout',
            cardNumber: { id: 'form-checkout__cardNumber', placeholder: '0000 0000 0000 0000' },
            expirationDate: { id: 'form-checkout__expirationDate', placeholder: 'MM/AA' },
            securityCode: { id: 'form-checkout__securityCode', placeholder: '123' },
            cardholderName: { id: 'form-checkout__cardholderName', placeholder: 'Nombre y apellido' },
            issuer: { id: 'form-checkout__issuer', placeholder: 'Banco' },
            installments: { id: 'form-checkout__installments', placeholder: 'Cuotas' },
            identificationType: { id: 'form-checkout__identificationType', placeholder: 'Tipo' },
            identificationNumber: { id: 'form-checkout__identificationNumber', placeholder: 'Número' },
            cardholderEmail: { id: 'form-checkout__cardholderEmail', placeholder: 'Correo' }
          },
          callbacks: {
            onFormMounted: (error) => error ? falla(new Error('No se pudo preparar el formulario de Mercado Pago.')) : listo(),
            onSubmit: (e) => e && e.preventDefault()
          }
        });
      });
    },
    async tokenizar(popup) {
      if (metodoElegido(popup) === 'Yape') {
        const phoneNumber = $(popup, 'po_celular').value.replace(/\D/g, '');
        const otp = $(popup, 'po_codigo').value.replace(/\D/g, '');
        if (!/^9?\d{8}$/.test(phoneNumber) && !/^\d{9}$/.test(phoneNumber)) throw new Error('Ingresa el celular Yape (9 dígitos).');
        if (!/^\d{6}$/.test(otp)) throw new Error('El código de aprobación de Yape tiene 6 dígitos.');
        let t;
        try { t = await _mp.yape({ otp, phoneNumber }).create(); }
        catch (e) { throw new Error('Yape no aceptó el celular o el código. Revisa los datos.'); }
        const token = typeof t === 'string' ? t : (t && (t.id || t.token));
        if (!token) throw new Error('Yape no devolvió el token de pago.');
        return { token, pago: { payment_method_id: 'yape', installments: 1, payer: { email: $(popup, 'form-checkout__cardholderEmail').value } } };
      }
      let r;
      try { r = await _cardForm.createCardToken(); }
      catch (e) { throw new Error(traducirErroresMP(e)); }
      const d = _cardForm.getCardFormData();
      const token = (r && r.token) || d.token;
      if (!token) throw new Error('Mercado Pago no devolvió el token de la tarjeta.');
      return {
        token,
        pago: {
          payment_method_id: d.paymentMethodId, issuer_id: d.issuerId, installments: Number(d.installments) || 1,
          payer: { email: d.cardholderEmail, identification: { type: d.identificationType, number: d.identificationNumber } }
        }
      };
    },
    desmontar() {
      try { if (_cardForm) _cardForm.unmount(); } catch (e) { /* ya desmontado */ }
      _cardForm = null;
    }
  };

  const PROVEEDORES = { simulador, mercadopago };

  // Si se cortó la conexión justo al pagar, no se sabe si el cobro se hizo. La clave de ese intento se guarda en el
  // navegador (por compra: misma dirección y mismos datos) y se reutiliza aunque cierre la ventana o recargue: el
  // servidor reconoce la clave y devuelve el pago ya hecho en vez de cobrar otra vez. Se borra al terminar.
  const llaveIntento = (url, cuerpo) => {
    // Solo los datos de la compra: el permiso del correo y los datos de la tarjeta cambian si vuelve a empezar
    const { verificacion, token, pago, clave: _c, ...estable } = cuerpo || {};
    const t = url + JSON.stringify(estable);
    let h = 5381;
    for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return 'gf_intento_' + h.toString(36);
  };
  const leerIntento = (llave) => { try { return sessionStorage.getItem(llave); } catch (e) { return null; } };
  const guardarIntento = (llave, v) => { try { if (v) sessionStorage.setItem(llave, v); else sessionStorage.removeItem(llave); } catch (e) { /* sin almacenamiento */ } };

  // Pide los datos, cobra y llama al endpoint. Si se rechaza, permite reintentar con otro medio.
  async function pagar({ url, cuerpo, monto, concepto, email, cabeceras }) {
    const llave = llaveIntento(url, cuerpo);
    let cfg;
    try { cfg = await config(); } catch (e) { await Swal.fire('Pasarela no disponible', e.message, 'error'); return null; }
    const prov = PROVEEDORES[cfg.proveedor];
    if (!prov) { await Swal.fire('Pasarela no disponible', `El proveedor "${cfg.proveedor}" no tiene formulario.`, 'error'); return null; }

    for (;;) {
      const intento = leerIntento(llave) || clave();
      const r = await Swal.fire({
        title: 'Pago en línea',
        html: `${banner(cfg)}
          <div class="text-start mb-2"><span class="text-muted small">${escaparHTML(concepto)}</span><div class="fs-4 fw-bold">${soles(monto)}</div></div>
          ${prov.html(cfg, monto, concepto, email)}`,
        showCancelButton: true,
        confirmButtonText: `Pagar ${soles(monto)}`,
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#198754',
        allowOutsideClick: false,
        focusConfirm: false,
        didOpen: async (popup) => {
          Swal.disableButtons();
          try { await prov.montar(popup, cfg, monto); Swal.enableButtons(); }
          catch (e) { Swal.showValidationMessage(escaparHTML(e.message)); Swal.getCancelButton().disabled = false; }
        },
        willClose: () => prov.desmontar(),
        showLoaderOnConfirm: true,
        preConfirm: async () => {
          const popup = Swal.getPopup();
          let datosPago;
          try { datosPago = await prov.tokenizar(popup); } catch (e) { Swal.showValidationMessage(escaparHTML(e.message)); return false; }
          try {
            const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cabeceras || {}) }, body: JSON.stringify({ ...cuerpo, ...datosPago, clave: intento }) });
            const datos = await res.json().catch(() => ({}));
            return { ok: res.ok, status: res.status, datos };
          } catch (e) {
            guardarIntento(llave, intento); // si recarga o vuelve a empezar, se usa esta misma clave
            Swal.showValidationMessage('Sin conexión con el servidor. Revisa la red y vuelve a pulsar Pagar (no se cobrará dos veces).');
            return false;
          }
        }
      });
      if (!r.isConfirmed) return null;
      const { ok, status, datos } = r.value;
      // El servidor respondió: ya se sabe cómo terminó este intento (aprobado, en revisión o rechazado)
      guardarIntento(llave, null);
      // 202: Mercado Pago dejó el pago en revisión. No es un error ni un pago confirmado todavía.
      if (status === 202 && datos.pendiente) {
        await Swal.fire({ icon: 'info', title: 'Pago en revisión', text: datos.mensaje || datos.error, confirmButtonText: 'Entendido' });
        return { ok: false, pendiente: true, datos, mostrado: true };
      }
      if (ok) return { ok: true, datos };
      if (status === 402) {
        const otra = await Swal.fire({ icon: 'error', title: 'Pago rechazado', text: datos.error || 'La pasarela rechazó el pago.', showCancelButton: true, confirmButtonText: 'Intentar con otro medio', cancelButtonText: 'Cancelar' });
        if (otra.isConfirmed) continue;
        return { ok: false, datos, mostrado: true };
      }
      return { ok: false, datos };
    }
  }

  window.PagoOnline = { pagar, config };
})();
