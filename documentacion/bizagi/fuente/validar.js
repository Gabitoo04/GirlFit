// Abre cada .bpmn con bpmn-js (visor BPMN estándar): reporta errores/advertencias de importación y guarda un PNG
const fs = require('fs');
const path = require('path');
const puppeteer = require('C:/Users/gabri/GIRLFIT/backend/node_modules/puppeteer-core');
const DIR = process.argv[2], PNG = process.argv[3];
fs.mkdirSync(PNG, { recursive: true });
(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: 'new' });
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8">
      <link rel="stylesheet" href="https://unpkg.com/bpmn-js@17.11.1/dist/assets/bpmn-js.css">
      <style>html,body,#c{margin:0;width:100%;height:100%;background:#fff}</style></head>
      <body><div id="c"></div><script src="https://unpkg.com/bpmn-js@17.11.1/dist/bpmn-viewer.production.min.js"></script></body></html>`, { waitUntil: 'networkidle0', timeout: 60000 });
    for (const f of fs.readdirSync(DIR).filter(x => x.endsWith('.bpmn')).sort()) {
      const xml = fs.readFileSync(path.join(DIR, f), 'utf8');
      const r = await page.evaluate(async (xml) => {
        if (!window.visor) window.visor = new BpmnJS({ container: '#c' });
        try {
          const { warnings } = await window.visor.importXML(xml);
          const canvas = window.visor.get('canvas'); canvas.zoom('fit-viewport');
          const caja = canvas.viewbox().inner;
          return { ok: true, avisos: warnings.map(w => w.message), w: Math.round(caja.width), h: Math.round(caja.height) };
        } catch (e) { return { ok: false, error: e.message }; }
      }, xml);
      console.log(f.padEnd(32), r.ok ? `OK ${r.w}x${r.h}${r.avisos.length ? ' AVISOS: ' + r.avisos.join(' | ') : ''}` : 'ERROR ' + r.error);
      if (r.ok) {
        const vp = { width: Math.min(3800, r.w + 40), height: Math.min(2600, r.h + 40) };
        await page.setViewport(vp);
        await page.evaluate(() => window.visor.get('canvas').zoom('fit-viewport'));
        await page.screenshot({ path: path.join(PNG, f.replace('.bpmn', '.png')) });
      }
    }
  } finally { await browser.close(); }
})();
