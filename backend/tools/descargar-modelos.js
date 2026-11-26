// =============================================
// GIRL FIT - Descarga de los modelos de reconocimiento facial (InsightFace)
// =============================================
// Uso:  npm run descargar-modelos      (necesario en cada PC nueva: los modelos no van en git)
// Descarga los paquetes oficiales de InsightFace y conserva solo los 4 modelos que usa el sistema.
// LICENCIA: modelos solo para uso NO comercial (ver documentacion/GIRLFIT_Informe_General.docx).
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const DESTINO = path.resolve(process.env.MODELOS_DIR || path.join(__dirname, '../models-ia'));
const RELEASE = 'https://github.com/deepinsight/insightface/releases/download/v0.7';
const PAQUETES = {
  buffalo_s: ['det_500m.onnx', 'w600k_mbf.onnx'],
  buffalo_l: ['det_10g.onnx', 'w600k_r50.onnx']
};
const IMAGEN_PRUEBA = 'https://raw.githubusercontent.com/deepinsight/insightface/master/python-package/insightface/data/images/t1.jpg';

const existe = (f) => fs.existsSync(f) && fs.statSync(f).size > 0;

// tar del sistema (Windows 10/11). Desde Git Bash, "tar" sería GNU tar, que toma "C:" como un host remoto.
function rutaTar() {
  const windowsTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  return process.platform === 'win32' && fs.existsSync(windowsTar) ? windowsTar : 'tar';
}

async function descargar(url, archivo) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Descarga fallida (${r.status}): ${url}`);
  const total = Number(r.headers.get('content-length')) || 0;
  const salida = fs.createWriteStream(archivo);
  let recibido = 0, ultimoAviso = 0;
  for await (const trozo of r.body) {
    salida.write(trozo);
    recibido += trozo.length;
    if (total && recibido - ultimoAviso > total / 10) {
      ultimoAviso = recibido;
      process.stdout.write(`  ${Math.round(recibido / total * 100)}%`);
    }
  }
  await new Promise((res, rej) => salida.end(err => (err ? rej(err) : res())));
  process.stdout.write('\n');
}

// Busca un archivo dentro de la carpeta extraída (el zip puede traer o no una subcarpeta)
function buscar(dir, nombre) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const ruta = path.join(dir, e.name);
    if (e.isDirectory()) { const r = buscar(ruta, nombre); if (r) return r; }
    else if (e.name === nombre) return ruta;
  }
  return null;
}

async function main() {
  fs.mkdirSync(DESTINO, { recursive: true });
  for (const [paquete, archivos] of Object.entries(PAQUETES)) {
    const destinoPaquete = path.join(DESTINO, paquete);
    if (archivos.every(a => existe(path.join(destinoPaquete, a)))) {
      console.log(`✔ ${paquete}: ya descargado`);
      continue;
    }
    const temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'girlfit-modelos-'));
    try {
      const zip = path.join(temporal, `${paquete}.zip`);
      console.log(`↓ Descargando ${paquete}...`);
      await descargar(`${RELEASE}/${paquete}.zip`, zip);
      // Windows: su tar abre .zip. Linux: el tar de GNU no, se usa unzip.
      if (process.platform === 'win32') execFileSync(rutaTar(), ['-xf', zip, '-C', temporal]);
      else execFileSync('unzip', ['-o', '-q', zip, '-d', temporal]);
      fs.mkdirSync(destinoPaquete, { recursive: true });
      for (const a of archivos) {
        const origen = buscar(temporal, a);
        if (!origen) throw new Error(`El paquete ${paquete} no contiene ${a}`);
        fs.copyFileSync(origen, path.join(destinoPaquete, a));
      }
      console.log(`✔ ${paquete}: ${archivos.join(', ')}`);
    } finally {
      fs.rmSync(temporal, { recursive: true, force: true }); // zip y modelos que no se usan
    }
  }
  const imagen = path.join(DESTINO, 't1.jpg');
  if (!existe(imagen)) {
    await descargar(IMAGEN_PRUEBA, imagen);
    console.log('✔ Imagen de prueba para "npm run benchmark-facial"');
  }
  console.log(`\nModelos listos en ${DESTINO}`);
}

main().catch(e => { console.error('❌', e.message); process.exit(1); });
