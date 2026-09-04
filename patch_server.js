const fs = require('fs');

let server = fs.readFileSync('server.js', 'utf8');

const middlewareCode = `
// =============================================
// MIDDLEWARE: VERIFICACIÓN DE ROL
// =============================================
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.userId) return res.status(401).json({ error: 'No autorizado' });
    if (roles.length > 0 && !roles.includes(req.session.userPerfil)) {
      return res.status(403).json({ error: 'No tienes permiso para esta acción' });
    }
    next();
  };
}

// =============================================
// API: LOGIN`;

const apiCode = `
// =============================================
// API: MÓDULO DE MEMBRESÍAS (CRUD)
// =============================================

app.get('/api/membresias', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'No autorizado' });
  try {
    const [membresias] = await pool.execute(\`
      SELECT m.*, u.nombre as usuario_nombre, u.correo as usuario_correo
      FROM membresias m
      JOIN usuarios u ON m.usuario_id = u.id
      ORDER BY m.id DESC
    \`);
    res.json(membresias);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo membresías' });
  }
});

app.post('/api/membresias', requireRole('Admin', 'Recepcionista'), async (req, res) => {
  try {
    const { usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones } = req.body;
    await pool.execute(
      'INSERT INTO membresias (usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [usuario_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones || null]
    );
    await registrarBitacora(req.session.userId, 'CREACION', \`Creó membresía \${tipo} para usuario ID: \${usuario_id}\`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error creando membresía' });
  }
});

app.put('/api/membresias/:id', requireRole('Admin', 'Recepcionista'), async (req, res) => {
  try {
    const { id } = req.params;
    const { tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones } = req.body;
    await pool.execute(
      'UPDATE membresias SET tipo=?, precio=?, fecha_inicio=?, fecha_vencimiento=?, estado=?, observaciones=? WHERE id=?',
      [tipo, precio, fecha_inicio, fecha_vencimiento, estado, observaciones || null, id]
    );
    await registrarBitacora(req.session.userId, 'MODIFICACION', \`Actualizó membresía ID: \${id}\`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error actualizando membresía' });
  }
});

app.delete('/api/membresias/:id', requireRole('Admin'), async (req, res) => {
  try {
    const { id } = req.params;
    await pool.execute('DELETE FROM membresias WHERE id=?', [id]);
    await registrarBitacora(req.session.userId, 'ELIMINACION', \`Eliminó membresía ID: \${id}\`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error eliminando membresía' });
  }
});

// =============================================
// API: MÓDULO DE PAGOS (CRUD)
// =============================================

app.get('/api/pagos', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'No autorizado' });
  try {
    const [pagos] = await pool.execute(\`
      SELECT p.*, u.nombre as usuario_nombre
      FROM pagos p
      JOIN usuarios u ON p.usuario_id = u.id
      ORDER BY p.id DESC
    \`);
    res.json(pagos);
  } catch (error) {
    res.status(500).json({ error: 'Error obteniendo pagos' });
  }
});

app.post('/api/pagos', requireRole('Admin', 'Recepcionista'), async (req, res) => {
  try {
    const { usuario_id, membresia_id, concepto, monto, metodo_pago, estado, comprobante } = req.body;
    await pool.execute(
      'INSERT INTO pagos (usuario_id, membresia_id, concepto, monto, metodo_pago, estado, comprobante) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [usuario_id, membresia_id || null, concepto, monto, metodo_pago, estado, comprobante || null]
    );
    await registrarBitacora(req.session.userId, 'CREACION', \`Registró pago de S/. \${monto} - \${concepto}\`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error creando pago' });
  }
});

app.put('/api/pagos/:id', requireRole('Admin', 'Recepcionista'), async (req, res) => {
  try {
    const { id } = req.params;
    const { concepto, monto, metodo_pago, estado, comprobante } = req.body;
    await pool.execute(
      'UPDATE pagos SET concepto=?, monto=?, metodo_pago=?, estado=?, comprobante=? WHERE id=?',
      [concepto, monto, metodo_pago, estado, comprobante || null, id]
    );
    await registrarBitacora(req.session.userId, 'MODIFICACION', \`Actualizó pago ID: \${id}\`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error actualizando pago' });
  }
});

app.delete('/api/pagos/:id', requireRole('Admin'), async (req, res) => {
  try {
    const { id } = req.params;
    await pool.execute('DELETE FROM pagos WHERE id=?', [id]);
    await registrarBitacora(req.session.userId, 'ELIMINACION', \`Eliminó pago ID: \${id}\`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error eliminando pago' });
  }
});

// =============================================
// API: ESTADÍSTICAS DEL DASHBOARD`;

const statsCode = `
    // 7. Membresías activas
    const [memActivas] = await pool.execute(
      'SELECT COUNT(*) as total FROM membresias WHERE estado = "Activa"'
    );

    // 8. Ingresos totales del mes (pagos)
    const [ingMes] = await pool.execute(
      'SELECT COALESCE(SUM(monto), 0) as total FROM pagos WHERE MONTH(fecha_pago) = MONTH(CURDATE()) AND YEAR(fecha_pago) = YEAR(CURDATE()) AND estado = "Pagado"'
    );
    
    // 6. Productos con bajo stock`;

server = server.replace('// =============================================\r\n// API: LOGIN', middlewareCode);
server = server.replace('// =============================================\n// API: LOGIN', middlewareCode);

server = server.replace('// =============================================\r\n// API: ESTADÍSTICAS DEL DASHBOARD', apiCode);
server = server.replace('// =============================================\n// API: ESTADÍSTICAS DEL DASHBOARD', apiCode);

server = server.replace('// 6. Productos con bajo stock', statsCode);

server = server.replace('productosBajos: lowStock[0].total,', 'productosBajos: lowStock[0].total,\n        membresiasActivas: memActivas[0].total,\n        ingresosMes: ingMes[0].total,');

fs.writeFileSync('server.js', server, 'utf8');
console.log('Update completado');
