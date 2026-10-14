// =============================================
// GIRL FIT - Mapa del cuerpo: qué músculos trabaja un ejercicio (frente y espalda)
// =============================================
// MapaCuerpo.svg('Glúteos', ['Cuádriceps', 'Femorales']) -> SVG en texto. Lo usan el sistema (armador de
// rutinas) y la página web (Mi cuenta). Principal en rosado fuerte, secundarios en rosado claro.
(function () {
  const COLOR = { base: '#ece3e7', borde: '#d9c9d1', principal: '#d6578f', secundario: '#f4b6d0', piel: '#f6eff2' };

  // Zonas: [vista, forma, atributos]. Las formas tienen su reflejo (izquierda/derecha) donde corresponde.
  const par = (cx, d) => [cx, 100 - cx].map(x => ({ ...d, cx: x }));
  const ZONAS = {
    'f-trapecios': [{ t: 'polygon', points: '41,30 50,27 59,30 56,34 44,34' }],
    'f-hombros': par(31, { t: 'ellipse', cy: 39, rx: 7.5, ry: 7 }),
    'f-pecho': par(42, { t: 'ellipse', cy: 46, rx: 8.5, ry: 6.5 }),
    'f-biceps': par(25.5, { t: 'ellipse', cy: 57, rx: 4.6, ry: 9.5 }),
    'f-antebrazos': par(21.5, { t: 'ellipse', cy: 79, rx: 4, ry: 11 }),
    'f-abdominales': [{ t: 'rect', x: 44, y: 54, width: 12, height: 30, rx: 4 }],
    'f-oblicuos': par(38.5, { t: 'ellipse', cy: 67, rx: 4, ry: 10 }),
    'f-flexores': par(44.5, { t: 'ellipse', cy: 89, rx: 3.8, ry: 3.6 }),
    'f-abductores': par(34, { t: 'ellipse', cy: 97, rx: 3.4, ry: 8 }),
    'f-cuadriceps': par(41, { t: 'ellipse', cy: 114, rx: 7.5, ry: 19 }),
    'f-aductores': par(47.6, { t: 'ellipse', cy: 104, rx: 2.4, ry: 10 }),
    'f-gemelos': par(41.5, { t: 'ellipse', cy: 160, rx: 4.6, ry: 15 }),
    'b-trapecios': [{ t: 'polygon', points: '39,30 50,26 61,30 56,46 50,50 44,46' }],
    'b-hombros': par(31, { t: 'ellipse', cy: 39, rx: 7.5, ry: 7 }),
    'b-romboides': [{ t: 'rect', x: 45, y: 40, width: 10, height: 13, rx: 2 }],
    'b-dorsales': par(39, { t: 'ellipse', cy: 60, rx: 6.5, ry: 12 }),
    'b-lumbares': [{ t: 'rect', x: 44, y: 70, width: 12, height: 14, rx: 3 }],
    'b-triceps': par(25.5, { t: 'ellipse', cy: 57, rx: 4.6, ry: 9.5 }),
    'b-antebrazos': par(21.5, { t: 'ellipse', cy: 79, rx: 4, ry: 11 }),
    'b-gluteos': par(44, { t: 'ellipse', cy: 95, rx: 7.5, ry: 8 }),
    'b-femorales': par(42, { t: 'ellipse', cy: 121, rx: 6.8, ry: 18 }),
    'b-gemelos': par(42, { t: 'ellipse', cy: 158, rx: 5.6, ry: 14 })
  };

  // Nombre del músculo en el catálogo -> zonas que se pintan
  const MUSCULOS = {
    'Abdominales': ['f-abdominales'], 'Abdominales inferiores': ['f-abdominales'], 'Oblicuos': ['f-oblicuos'],
    'Core': ['f-abdominales', 'f-oblicuos', 'b-lumbares'], 'Pecho': ['f-pecho'], 'Pecho superior': ['f-pecho'],
    'Hombros': ['f-hombros', 'b-hombros'], 'Deltoides': ['f-hombros', 'b-hombros'], 'Manguito rotador': ['f-hombros', 'b-hombros'],
    'Deltoides posterior': ['b-hombros'], 'Bíceps': ['f-biceps'], 'Braquial': ['f-biceps'], 'Tríceps': ['b-triceps'],
    'Antebrazos': ['f-antebrazos', 'b-antebrazos'], 'Muñecas': ['f-antebrazos', 'b-antebrazos'], 'Agarre': ['f-antebrazos', 'b-antebrazos'],
    'Extensores de muñeca': ['b-antebrazos'], 'Flexores de muñeca': ['f-antebrazos'],
    'Espalda': ['b-dorsales', 'b-romboides', 'b-trapecios'], 'Dorsales': ['b-dorsales'], 'Espalda alta': ['b-romboides', 'b-trapecios'],
    'Romboides': ['b-romboides'], 'Trapecios': ['f-trapecios', 'b-trapecios'], 'Lumbares': ['b-lumbares'], 'Glúteos': ['b-gluteos'],
    'Cuádriceps': ['f-cuadriceps'], 'Femorales': ['b-femorales'], 'Gemelos': ['b-gemelos', 'f-gemelos'], 'Sóleo': ['b-gemelos'],
    'Tobillos': ['f-gemelos'], 'Aductores': ['f-aductores'], 'Abductores': ['f-abductores'], 'Flexores de cadera': ['f-flexores']
  };

  // Silueta base (cabeza, cuello, torso, brazos, manos, piernas, pies)
  const SILUETA = '<circle cx="50" cy="15" r="10"/><rect x="45" y="24" width="10" height="8" rx="3"/>' +
    '<path d="M30 32 Q50 26 70 32 L74 44 L72 88 Q66 96 60 98 L40 98 Q34 96 28 88 L26 44 Z"/>' +
    '<rect x="20" y="34" width="11" height="58" rx="5.5"/><rect x="69" y="34" width="11" height="58" rx="5.5"/>' +
    '<circle cx="23" cy="95" r="4.5"/><circle cx="77" cy="95" r="4.5"/>' +
    '<rect x="33" y="92" width="16" height="85" rx="7"/><rect x="51" y="92" width="16" height="85" rx="7"/>' +
    '<ellipse cx="40" cy="180" rx="7" ry="3.5"/><ellipse cx="60" cy="180" rx="7" ry="3.5"/>';

  const forma = (z, color) => {
    const { t, ...a } = z;
    return `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')} fill="${color}" stroke="${COLOR.borde}" stroke-width="0.6"/>`;
  };

  function figura(vista, pintadas, titulo, dx) {
    let s = `<g transform="translate(${dx},0)"><g fill="${COLOR.piel}" stroke="${COLOR.borde}" stroke-width="0.8">${SILUETA}</g>`;
    for (const [id, formas] of Object.entries(ZONAS)) {
      if (!id.startsWith(vista)) continue;
      const color = pintadas[id] === 'p' ? COLOR.principal : pintadas[id] === 's' ? COLOR.secundario : COLOR.base;
      s += formas.map(z => forma(z, color)).join('');
    }
    return s + `<text x="50" y="196" text-anchor="middle" font-size="8" fill="#888" font-family="sans-serif">${titulo}</text></g>`;
  }

  function svg(principal, secundarios = [], { ancho = 220 } = {}) {
    const pintadas = {};
    for (const m of secundarios || []) (MUSCULOS[m] || []).forEach(z => { pintadas[z] = 's'; });
    (MUSCULOS[principal] || []).forEach(z => { pintadas[z] = 'p'; }); // el principal manda
    return `<svg viewBox="0 0 210 200" width="${ancho}" role="img" aria-label="Músculos: ${principal || ''}" xmlns="http://www.w3.org/2000/svg">` +
      figura('f', pintadas, 'Frente', 0) + figura('b', pintadas, 'Espalda', 108) + '</svg>';
  }

  const leyenda = () => `<span style="display:inline-flex;align-items:center;gap:4px;margin-right:12px"><i style="width:10px;height:10px;border-radius:3px;background:${COLOR.principal};display:inline-block"></i>Principal</span>` +
    `<span style="display:inline-flex;align-items:center;gap:4px"><i style="width:10px;height:10px;border-radius:3px;background:${COLOR.secundario};display:inline-block"></i>Secundarios</span>`;

  window.MapaCuerpo = { svg, leyenda, conocidos: Object.keys(MUSCULOS) };
})();
