// La lista de pantallas del servidor (config/pantallasPanel.js) debe ser la misma que el menú del panel React
const { it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PANTALLAS = require('../src/config/pantallasPanel');

it('las pantallas del servidor coinciden con el menú del panel React', () => {
  const fuente = fs.readFileSync(path.join(__dirname, '../../frontend/panel-react/src/nucleo/modulos.js'), 'utf8');
  const grupos = fuente.slice(fuente.indexOf('export const GRUPOS'), fuente.indexOf('];', fuente.indexOf('export const GRUPOS')));
  const delMenu = [...grupos.matchAll(/\['([a-z_]+)', 'fa-/g)].map(m => m[1]);
  assert.deepEqual([...delMenu].sort(), [...PANTALLAS].sort());
});
