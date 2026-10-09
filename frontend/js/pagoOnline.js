// =============================================
// GIRL FIT - Formulario de pago en línea (pasarela)
// =============================================
// Uso: const r = await PagoOnline.pagar({ url, cuerpo, monto, concepto });
//   -> null si se canceló; { ok, datos } con la respuesta del servidor.
// En modo prueba (simulador) muestra las tarjetas de prueba. Con una pasarela real, el formulario del
// proveedor tokeniza la tarjeta en el navegador y la tarjeta nunca pasa por nuestro servidor.
(function () {
  let _config = null;

  async function config() {
    if (_config) return _config;
    const res = await fetch('/api/pasarela/config');
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'La pasarela de pagos no está disponible');
    return (_config = d);
  }

  const clave = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
  const soles = (n) => 'S/ ' + Number(n).toFixed(2);

  function htmlFormulario(cfg, monto, concepto) {
    const prueba = cfg.datos_prueba || { tarjetas: [], yape: [] };
    const banner = cfg.modo_prueba ? `
      <div class="alert alert-warning py-2 small text-start mb-3">
        <b><i class="fas fa-flask"></i> MODO PRUEBA</b>: no se cobra dinero real. Usa solo estos datos (clic para completar):
        <div class="mt-1">${prueba.tarjetas.map(t => `<a href="#" class="d-block text-decoration-none po-tarjeta" data-num="${escaparHTML(t.numero)}"><code>${escaparHTML(t.numero.replace(/(\d{4})(?=\d)/g, '$1 '))}</code> ${escaparHTML(t.marca)} · ${escaparHTML(t.descripcion)}</a>`).join('')}</div>
        <div class="mt-1">${prueba.yape.map(y => `<a href="#" class="d-block text-decoration-none po-yape" data-cel="${escaparHTML(y.celular)}">Yape <code>${escaparHTML(y.celular)}</code> · ${escaparHTML(y.descripcion)}</a>`).join('')}</div>
      </div>` : '';
    return `
      ${banner}
      <div class="text-start mb-2"><span class="text-muted small">${escaparHTML(concepto)}</span><div class="fs-4 fw-bold">${soles(monto)}</div></div>
      <div class="btn-group w-100 mb-3" role="group">
        <input type="radio" class="btn-check" name="po_metodo" id="po_m_tarjeta" value="Tarjeta" checked>
        <label class="btn btn-outline-dark" for="po_m_tarjeta"><i class="far fa-credit-card"></i> Tarjeta</label>
        <input type="radio" class="btn-check" name="po_metodo" id="po_m_yape" value="Yape">
        <label class="btn btn-outline-dark" for="po_m_yape"><i class="fas fa-mobile-alt"></i> Yape</label>
      </div>
      <div id="po_tarjeta" class="text-start">
        <label class="form-label small mb-1">Número de tarjeta</label>
        <input id="po_numero" class="form-control mb-2" inputmode="numeric" autocomplete="off" maxlength="23" placeholder="0000 0000 0000 0000">
        <div class="row g-2">
          <div class="col-6"><label class="form-label small mb-1">Vence (MM/AA)</label><input id="po_venc" class="form-control" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="MM/AA"></div>
          <div class="col-6"><label class="form-label small mb-1">CVV</label><input id="po_cvv" class="form-control" inputmode="numeric" autocomplete="off" maxlength="4" type="password" placeholder="123"></div>
        </div>
      </div>
      <div id="po_yape" class="text-start d-none">
        <label class="form-label small mb-1">Celular Yape</label>
        <input id="po_celular" class="form-control mb-2" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="9XXXXXXXX">
        <label class="form-label small mb-1">Código de aprobación (6 dígitos, en la app Yape)</label>
        <input id="po_codigo" class="form-control" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="000000">
      </div>`;
  }

  function enlazarFormulario(popup) {
    const $ = (id) => popup.querySelector('#' + id);
    const mostrar = (m) => { $('po_tarjeta').classList.toggle('d-none', m !== 'Tarjeta'); $('po_yape').classList.toggle('d-none', m !== 'Yape'); };
    popup.querySelectorAll('input[name=po_metodo]').forEach(r => r.addEventListener('change', () => mostrar(r.value)));
    $('po_numero').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 '); });
    $('po_venc').addEventListener('input', (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); e.target.value = v.length > 2 ? v.slice(0, 2) + '/' + v.slice(2) : v; });
    const proximoAnio = String((new Date().getFullYear() + 2) % 100).padStart(2, '0');
    popup.querySelectorAll('.po-tarjeta').forEach(a => a.addEventListener('click', (e) => {
      e.preventDefault();
      $('po_m_tarjeta').checked = true; mostrar('Tarjeta');
      $('po_numero').value = a.dataset.num.replace(/(\d{4})(?=\d)/g, '$1 ');
      $('po_venc').value = '12/' + proximoAnio; $('po_cvv').value = '123';
    }));
    popup.querySelectorAll('.po-yape').forEach(a => a.addEventListener('click', (e) => {
      e.preventDefault();
      $('po_m_yape').checked = true; mostrar('Yape');
      $('po_celular').value = a.dataset.cel; $('po_codigo').value = '123456';
    }));
    $('po_numero').focus();
  }

  async function tokenizar(popup) {
    const $ = (id) => popup.querySelector('#' + id).value.trim();
    const metodo = popup.querySelector('input[name=po_metodo]:checked').value;
    const cuerpo = metodo === 'Yape'
      ? { metodo, celular: $('po_celular'), codigo: $('po_codigo') }
      : { metodo, numero: $('po_numero'), vencimiento: $('po_venc'), cvv: $('po_cvv') };
    const res = await fetch('/api/pasarela/tokenizar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Datos de pago inválidos');
    return d.token;
  }

  // Pide los datos, cobra y llama al endpoint. Si la tarjeta se rechaza, permite reintentar con otro medio.
  async function pagar({ url, cuerpo, monto, concepto }) {
    let cfg;
    try { cfg = await config(); } catch (e) { await Swal.fire('Pasarela no disponible', e.message, 'error'); return null; }

    for (;;) {
      const intento = clave();
      const r = await Swal.fire({
        title: 'Pago en línea',
        html: htmlFormulario(cfg, monto, concepto),
        showCancelButton: true,
        confirmButtonText: `Pagar ${soles(monto)}`,
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#198754',
        allowOutsideClick: false,
        focusConfirm: false,
        didOpen: enlazarFormulario,
        showLoaderOnConfirm: true,
        preConfirm: async () => {
          const popup = Swal.getPopup();
          let token;
          try { token = await tokenizar(popup); } catch (e) { Swal.showValidationMessage(escaparHTML(e.message)); return false; }
          try {
            const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...cuerpo, token, clave: intento }) });
            const datos = await res.json().catch(() => ({}));
            return { ok: res.ok, status: res.status, datos };
          } catch (e) {
            Swal.showValidationMessage('Sin conexión con el servidor. Revisa la red y vuelve a pulsar Pagar (no se cobrará dos veces).');
            return false;
          }
        }
      });
      if (!r.isConfirmed) return null;
      const { ok, status, datos } = r.value;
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
