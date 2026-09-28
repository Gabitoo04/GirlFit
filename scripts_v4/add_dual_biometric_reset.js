const fs = require('fs');

// 1. Añadir borrarHuellas al clienteController.js
let ctrl = fs.readFileSync('backend/src/controllers/clienteController.js', 'utf8');
if (!ctrl.includes('async borrarHuellas(req, res)')) {
    ctrl = ctrl.replace(
        /async borrarPatrones\(req, res\) \{[\s\S]*?\}\s*\}/,
        `async borrarPatrones(req, res) {
    try {
      const { id } = req.params;
      const { pool } = require('../config/db');
      await pool.execute('DELETE FROM patrones_faciales WHERE cliente_id = ?', [id]);
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Error borrando patrones' });
    }
  }

  async borrarHuellas(req, res) {
    try {
      const { id } = req.params;
      const { pool } = require('../config/db');
      await pool.execute('DELETE FROM credenciales_huella_clientes WHERE cliente_id = ?', [id]);
      await pool.execute('DELETE FROM credenciales_biometricas WHERE cliente_id = ?', [id]);
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Error borrando huellas' });
    }
  }`
    );
    fs.writeFileSync('backend/src/controllers/clienteController.js', ctrl, 'utf8');
}

// 2. Añadir la ruta en clienteRoutes.js
let route = fs.readFileSync('backend/src/routes/clienteRoutes.js', 'utf8');
if (!route.includes('router.delete(\'/:id/huellas\'')) {
    route = route.replace(
        /router\.delete\('\/:id\/patrones'.*;/g,
        "router.delete('/:id/patrones', requireRole('Admin', 'Recepcionista'), clienteController.borrarPatrones);\nrouter.delete('/:id/huellas', requireRole('Admin', 'Recepcionista'), clienteController.borrarHuellas);"
    );
    fs.writeFileSync('backend/src/routes/clienteRoutes.js', route, 'utf8');
}

// 3. Modificar clientes.js para mostrar el SweetAlert con dos opciones
let js = fs.readFileSync('frontend/js/clientes.js', 'utf8');
const oldSwal = /async function limpiarPatronesRapido\(id\) \{[\s\S]*?Swal\.fire\(\`Restablecido\`, `El cliente ha sido formateado\. Ya puedes escanearlo desde cero\.\`, `success`\);\s*cargarClientes\(\);\s*\}\s*catch \(e\) \{\s*console\.error\(e\);\s*\}\s*\}/;

const newSwal = `async function limpiarPatronesRapido(id) {
    const res = await Swal.fire({
        title: \`Restablecer Biometría\`,
        text: \`¿Qué datos biométricos deseas borrar de este cliente?\`,
        icon: \`question\`,
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonColor: \`#f192b9\`,
        denyButtonColor: \`#6f42c1\`,
        cancelButtonColor: \`#6c757d\`,
        confirmButtonText: \`<i class="fas fa-camera"></i> Solo Rostro\`,
        denyButtonText: \`<i class="fas fa-fingerprint"></i> Solo Huella\`,
        cancelButtonText: \`Cancelar\`
    });
    
    if (res.isConfirmed) {
        try {
            await fetch(\`/api/clientes/\${id}/patrones\`, { method: \`DELETE\` });
            Swal.fire(\`Restablecido\`, \`El rostro ha sido borrado exitosamente.\`, \`success\`);
            cargarClientes();
        } catch (e) {
            console.error(e);
        }
    } else if (res.isDenied) {
        try {
            await fetch(\`/api/clientes/\${id}/huellas\`, { method: \`DELETE\` });
            Swal.fire(\`Restablecido\`, \`La huella ha sido borrada exitosamente.\`, \`success\`);
            cargarClientes();
        } catch (e) {
            console.error(e);
        }
    }
}`;

if (js.includes('function limpiarPatronesRapido(id)')) {
    js = js.replace(oldSwal, newSwal);
    fs.writeFileSync('frontend/js/clientes.js', js, 'utf8');
}

console.log('Dual biometric reset added.');
