const fs = require('fs');

function replaceFile(path, replacements) {
  let c = fs.readFileSync(path, 'utf8');
  for (let r of replacements) {
    c = c.replace(new RegExp(r.from, 'g'), r.to);
  }
  fs.writeFileSync(path, c, 'utf8');
}

// 1. membresias.html
replaceFile('frontend/views/membresias.html', [
  { from: '<th>Usuario</th>', to: '<th>Cliente</th>' },
  { from: '<label class="form-label">Usuario</label>', to: '<label class="form-label">Cliente</label>' },
  { from: 'Selecciona un usuario...', to: 'Selecciona un cliente...' }
]);

// 2. pagos.html
replaceFile('frontend/views/pagos.html', [
  { from: '<th>Usuario</th>', to: '<th>Cliente</th>' },
  { from: '<label class="form-label">Usuario</label>', to: '<label class="form-label">Cliente</label>' },
  { from: 'Selecciona un usuario...', to: 'Selecciona un cliente...' }
]);

// 3. membresias.js
replaceFile('frontend/js/membresias.js', [
  { from: 'Selecciona un usuario...', to: 'Selecciona un cliente...' },
  { from: 'usuario_id: document.getElementById\\(\\\'membresia_usuario\\\'\\).value', to: 'cliente_id: document.getElementById(\'membresia_usuario\').value' },
  { from: 'document.getElementById\\(\\\'membresia_usuario\\\'\\).value = m.usuario_id;', to: 'document.getElementById(\'membresia_usuario\').value = m.cliente_id;' },
  { from: 'usuario_nombre', to: 'cliente_nombre' },
  { from: 'usuario_correo', to: 'cliente_correo' }
]);

// 4. pagos.js
replaceFile('frontend/js/pagos.js', [
  { from: 'Selecciona un usuario...', to: 'Selecciona un cliente...' },
  { from: 'usuario_id: document.getElementById\\(\\\'pago_usuario\\\'\\).value', to: 'cliente_id: document.getElementById(\'pago_usuario\').value' },
  { from: 'document.getElementById\\(\\\'pago_usuario\\\'\\).value = p.usuario_id;', to: 'document.getElementById(\'pago_usuario\').value = p.cliente_id;' },
  { from: 'usuario_id: user\\.id', to: 'cliente_id: user.id' },
  { from: 'usuario_nombre', to: 'cliente_nombre' },
  { from: 'usuario_correo', to: 'cliente_correo' }
]);

console.log("Renombrado de usuario_id a cliente_id y textos a Cliente aplicados.");
