const fs = require('fs');

let html = fs.readFileSync('frontend/views/perfiles.html', 'utf8');

const originalModulos = /<div class="row p-3 rounded" style="background: #2a2a2a; border: 1px solid #444;"\s*id="modulos-container">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<\/div>/;

const newModulos = `<div class="row p-3 rounded" style="background: #2a2a2a; border: 1px solid #444;" id="modulos-container">
                  <!-- Dashboard -->
                  <div class="col-6 mb-2">
                    <div class="form-check">
                      <input class="form-check-input chk-modulo" type="checkbox" id="chk-dashboard" value="Dashboard">
                      <label class="form-check-label text-white" for="chk-dashboard">Dashboard</label>
                    </div>
                  </div>
                  <!-- Usuarios -->
                  <div class="col-6 mb-2">
                    <div class="form-check">
                      <input class="form-check-input chk-modulo" type="checkbox" id="chk-usuarios" value="Usuarios">
                      <label class="form-check-label text-white" for="chk-usuarios">Usuarios</label>
                    </div>
                  </div>
                  <!-- Perfiles -->
                  <div class="col-6 mb-2">
                    <div class="form-check">
                      <input class="form-check-input chk-modulo" type="checkbox" id="chk-perfiles" value="Perfiles">
                      <label class="form-check-label text-white" for="chk-perfiles">Perfiles</label>
                    </div>
                  </div>
                  <!-- Membresías -->
                  <div class="col-6 mb-2">
                    <div class="form-check">
                      <input class="form-check-input chk-modulo" type="checkbox" id="chk-membresias" value="Membresías">
                      <label class="form-check-label text-white" for="chk-membresias">Membresías</label>
                    </div>
                  </div>
                  <!-- Pagos -->
                  <div class="col-6 mb-2">
                    <div class="form-check">
                      <input class="form-check-input chk-modulo" type="checkbox" id="chk-pagos" value="Pagos">
                      <label class="form-check-label text-white" for="chk-pagos">Pagos</label>
                    </div>
                  </div>
                  <!-- Productos -->
                  <div class="col-6 mb-2">
                    <div class="form-check">
                      <input class="form-check-input chk-modulo" type="checkbox" id="chk-productos" value="Productos">
                      <label class="form-check-label text-white" for="chk-productos">Productos</label>
                    </div>
                  </div>
                  <!-- Rutinas -->
                  <div class="col-6 mb-2">
                    <div class="form-check">
                      <input class="form-check-input chk-modulo" type="checkbox" id="chk-rutinas" value="Rutinas">
                      <label class="form-check-label text-white" for="chk-rutinas">Rutinas</label>
                    </div>
                  </div>
                  <!-- Gestión de Tienda -->
                  <div class="col-6 mb-2">
                    <div class="form-check">
                      <input class="form-check-input chk-modulo" type="checkbox" id="chk-tienda" value="Gestión de Tienda">
                      <label class="form-check-label text-white" for="chk-tienda">Gestión de Tienda</label>
                    </div>
                  </div>
                  <!-- Historial Ventas -->
                  <div class="col-6 mb-2">
                    <div class="form-check">
                      <input class="form-check-input chk-modulo" type="checkbox" id="chk-historial" value="Historial Ventas">
                      <label class="form-check-label text-white" for="chk-historial">Historial Ventas</label>
                    </div>
                  </div>
                  <!-- Configuración -->
                  <div class="col-6 mb-2">
                    <div class="form-check">
                      <input class="form-check-input chk-modulo" type="checkbox" id="chk-config" value="Configuración">
                      <label class="form-check-label text-white" for="chk-config">Configuración</label>
                    </div>
                  </div>
                </div>`;

html = html.replace(originalModulos, newModulos);
fs.writeFileSync('frontend/views/perfiles.html', html, 'utf8');
console.log('HTML de perfiles actualizado.');

