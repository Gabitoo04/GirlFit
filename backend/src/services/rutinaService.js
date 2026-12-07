const { marca } = require('../utils/marca');
const RutinaRepository = require("../repositories/rutinaRepository");
const asignaciones = require("../repositories/asignacionRutinaRepository");
const { AppError, soloCampos } = require("../utils/errores");
const { fechaLocal, sumarDias } = require("../utils/constantes");
const DIAS_RUTINA = 30; // duración por defecto de una rutina asignada (los beneficios dicen "se renueva cada mes")
const validarDato = require("../utils/validar");
const emailService = require("./emailService");

const CAMPOS = ['nombre', 'dias_semana', 'grupos_musculares', 'ejercicios', 'estado'];

function validar(datos, esNuevo) {
  if (esNuevo || datos.nombre !== undefined) datos.nombre = validarDato.nombreCosa(datos.nombre, { campo: 'El nombre de la rutina', max: 150 });
  if (datos.estado !== undefined && !['Activa', 'Inactiva'].includes(datos.estado)) throw new AppError('Estado inválido (para eliminar usa el botón Eliminar).');
}

// DNI con sus últimos 4 dígitos ("••••5678") y sin correo
function sinDatosPersonales(fila) {
  const { correo, ...resto } = fila;
  const dni = String(resto.documento || '');
  return { ...resto, documento: dni ? '••••' + dni.slice(-4) : null };
}

class RutinaService {
  // Cada rutina con cuántas clientas la tienen asignada ahora
  async getAll() {
    const [rutinas, conteo] = await Promise.all([RutinaRepository.findAll(), asignaciones.conteoPorRutina()]);
    return rutinas.map(r => ({ ...r.toJSON(), clientas: conteo.get(r.id) || 0 }));
  }
  async getById(id) {
    return await RutinaRepository.findById(id);
  }
  // Si ya hay una rutina ELIMINADA con ese nombre, se reactiva con lo nuevo (no se duplica: misma rutina, mismo
  // historial de asignaciones). Si hay una activa o desactivada con ese nombre, se avisa para no tener dos iguales.
  async create(data) {
    const datos = soloCampos(data, CAMPOS);
    validar(datos, true);
    const reutilizar = require('../utils/reutilizar');
    await reutilizar.exigirNombreLibre('rutinas', datos.nombre, { eliminado: 'Eliminada', que: 'una rutina llamada' });
    const eliminada = await reutilizar.eliminadoConNombre('rutinas', datos.nombre, { eliminado: 'Eliminada' });
    if (eliminada) {
      const r = await RutinaRepository.update(eliminada, { ...datos, estado: datos.estado || 'Activa' });
      r.recuperada = true;
      return r;
    }
    return await RutinaRepository.create(datos);
  }
  async update(id, data) {
    const datos = soloCampos(data, CAMPOS);
    validar(datos, false);
    if (datos.nombre !== undefined) await require('../utils/reutilizar').exigirNombreLibre('rutinas', datos.nombre, { eliminado: 'Eliminada', excepto: id, que: 'una rutina llamada' });
    return await RutinaRepository.update(id, datos);
  }
  async delete(id) {
    const ok = await RutinaRepository.delete(id);
    if (ok) await asignaciones.finalizarDeRutina(id, fechaLocal());
    return ok;
  }

  // ---------- Rutinas asignadas a clientas ----------
  // El módulo Rutinas (entrenadoras) no necesita el DNI completo ni el correo de las clientas: el DNI se muestra
  // con sus últimos 4 dígitos (basta para distinguir a dos con el mismo nombre) y el correo no sale.
  async asignaciones({ rutina_id, cliente_id, activas }) {
    const filas = await asignaciones.listar({ rutinaId: Number(rutina_id) || null, clienteId: Number(cliente_id) || null, soloActivas: activas === '1' || activas === 'true' });
    return filas.map(sinDatosPersonales);
  }

  async buscarClientas(q) {
    const texto = String(q || '').trim();
    if (texto.length < 2) return [];
    return (await asignaciones.buscarClientas(texto.slice(0, 60))).map(sinDatosPersonales);
  }

  // La clienta queda con esta rutina (la anterior pasa al historial) y la recibe por correo
  async asignar(data, usuarioId) {
    const rutina = await RutinaRepository.findById(data.rutina_id);
    if (!rutina || rutina.estado !== 'Activa') throw new AppError('Elige una rutina activa.');
    const clienteId = Number(data.cliente_id);
    const desde = data.desde ? String(data.desde) : fechaLocal();
    const [a, m, d] = desde.split('-').map(Number);
    const f = new Date(a, (m || 0) - 1, d);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || f.getMonth() !== m - 1 || f.getDate() !== d) throw new AppError('Fecha de inicio inválida.');
    require('../utils/validar').fecha(desde, { campo: 'La fecha de inicio', tipo: 'cercano' });
    // Fecha límite: la elegida o "dias" desde el inicio (por defecto 1 mes). Al vencer, la clienta pide una nueva.
    let vence = data.vence ? String(data.vence) : null;
    if (!vence) {
      const dias = validarDato.entero(data.dias, { campo: 'La duración', min: 7, max: 180, obligatorio: false, porDefecto: DIAS_RUTINA });
      vence = sumarDias(desde, dias);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vence) || isNaN(new Date(vence + 'T00:00:00'))) throw new AppError('Fecha límite inválida.');
    if (vence <= desde) throw new AppError('La fecha límite debe ser posterior al inicio.');
    if (vence > sumarDias(desde, 180)) throw new AppError('La rutina puede durar como máximo 6 meses.');
    const observaciones = validarDato.textoLibre(data.observaciones, { campo: 'Las indicaciones', max: 255, real: true });
    const clienta = await asignaciones.clientaActiva(clienteId || 0);
    if (!clienta) throw new AppError('Elige una clienta activa.');
    const id = await asignaciones.asignar({ clienteId, rutinaId: rutina.id, desde, vence, observaciones, usuarioId });
    // Menor sin correo propio: la rutina le llega a su apoderado
    if (clienta.correo || clienta.apoderado_correo) this.enviarRutina(clienta, rutina, observaciones, vence).catch(e => console.error('[rutinas] correo:', e.message));
    // Notificación en la app: ya puede ver su rutina nueva
    require('./pushService').aClientes([clienteId], { titulo: '🏋️ Tienes una rutina nueva', cuerpo: `${rutina.nombre}: ábrela en la pestaña Rutina.`, datos: { pestana: 'rutina' } });
    return { id, cliente: clienta.nombre, rutina: rutina.nombre, vence };
  }

  async finalizar(id) {
    const a = await asignaciones.buscar(id);
    if (!a) throw new AppError('Asignación no encontrada.', 404);
    if (!await asignaciones.finalizar(id, fechaLocal())) throw new AppError('Esa rutina ya estaba finalizada.');
    return a;
  }

  // Correo con la rutina por días (formato del armador) o el texto libre de la rutina
  async enviarRutina(clienta, rutina, observaciones, vence = null) {
    const DIAS = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };
    const esc = require('../utils/html').escaparHtml;
    let detalle = '';
    try {
      const dias = JSON.parse(rutina.ejercicios || '');
      detalle = dias.sort((a, b) => a.diaSemana - b.diaSemana).map(d =>
        `<h3 style="color:#8A2F57; margin:18px 0 6px; font-size:16px;">${esc(DIAS[d.diaSemana] || 'Día')}</h3>` +
        d.musculos.map(m => `<p style="margin:4px 0;"><strong>${esc(m.nombre)}:</strong> ${esc(m.ejercicios.join(', '))}</p>`).join('')).join('');
    } catch (e) {
      detalle = `<p style="white-space:pre-line;">${esc(rutina.ejercicios || '')}</p>`;
    }
    // Cómo hacer cada ejercicio: fotos, pasos y músculos en "Mi cuenta" de la página web
    const web = (process.env.WEB_URL_PUBLICA || '').replace(/\/+$/, '');
    const guia = '<p style="margin-top:18px;">Toca cada ejercicio en <strong>Mi cuenta</strong> de nuestra página web para ver fotos de cómo se hace, los pasos y los músculos que trabaja.' +
      (web ? ` <a href="${esc(web)}/paginaweb/pages/mi-cuenta.html" style="color:#d6578f;">Abrir Mi cuenta</a>` : '') + '</p>';
    const alApoderado = !clienta.correo;
    await emailService.enviar({
      to: clienta.correo || clienta.apoderado_correo, subject: `${alApoderado ? 'Nueva rutina de ' + clienta.nombre.split(' ')[0] : 'Tu nueva rutina: ' + rutina.nombre} · ${marca()}`,
      html: emailService.plantilla(alApoderado ? 'Nueva rutina' : 'Tu nueva rutina',
        (alApoderado
          ? `<h2 style="color:#333335;">Hola${clienta.apoderado_nombre ? ', ' + esc(clienta.apoderado_nombre.split(' ')[0]) : ''}</h2><p>La entrenadora le asignó a <strong>${esc(clienta.nombre)}</strong> la rutina <strong>${esc(rutina.nombre)}</strong>.</p>`
          : `<h2 style="color:#333335;">Hola, ${esc(clienta.nombre)}</h2><p>Tu entrenadora te asignó la rutina <strong>${esc(rutina.nombre)}</strong>.</p>`) +
        emailService.detalle([['Días', rutina.dias_semana], ['Enfoque', rutina.grupos_musculares], ['Indicaciones', observaciones], ['Vigente hasta', vence ? vence.split('-').reverse().join('/') : null]]) + detalle + guia)
    });
  }
}

module.exports = new RutinaService();
