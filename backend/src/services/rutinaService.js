const RutinaRepository = require("../repositories/rutinaRepository");
const asignaciones = require("../repositories/asignacionRutinaRepository");
const { AppError, soloCampos } = require("../utils/errores");
const { fechaLocal } = require("../utils/constantes");
const validarDato = require("../utils/validar");
const emailService = require("./emailService");

const CAMPOS = ['nombre', 'dias_semana', 'grupos_musculares', 'ejercicios', 'estado'];

function validar(datos, esNuevo) {
  if (esNuevo && (!datos.nombre || !String(datos.nombre).trim())) throw new AppError('El nombre de la rutina es obligatorio.');
  if (datos.estado !== undefined && !['Activa', 'Inactiva'].includes(datos.estado)) throw new AppError('Estado inválido (para eliminar usa el botón Eliminar).');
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
  async create(data) {
    const datos = soloCampos(data, CAMPOS);
    validar(datos, true);
    return await RutinaRepository.create(datos);
  }
  async update(id, data) {
    const datos = soloCampos(data, CAMPOS);
    validar(datos, false);
    return await RutinaRepository.update(id, datos);
  }
  async delete(id) {
    const ok = await RutinaRepository.delete(id);
    if (ok) await asignaciones.finalizarDeRutina(id, fechaLocal());
    return ok;
  }

  // ---------- Rutinas asignadas a clientas ----------
  async asignaciones({ rutina_id, cliente_id, activas }) {
    return asignaciones.listar({ rutinaId: Number(rutina_id) || null, clienteId: Number(cliente_id) || null, soloActivas: activas === '1' || activas === 'true' });
  }

  async buscarClientas(q) {
    const texto = String(q || '').trim();
    if (texto.length < 2) return [];
    return asignaciones.buscarClientas(texto.slice(0, 60));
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
    const observaciones = validarDato.textoLibre(data.observaciones, { campo: 'Las indicaciones', max: 255 });
    const clienta = await asignaciones.clientaActiva(clienteId || 0);
    if (!clienta) throw new AppError('Elige una clienta activa.');
    const id = await asignaciones.asignar({ clienteId, rutinaId: rutina.id, desde, observaciones, usuarioId });
    if (clienta.correo) this.enviarRutina(clienta, rutina, observaciones).catch(e => console.error('[rutinas] correo:', e.message));
    return { id, cliente: clienta.nombre, rutina: rutina.nombre };
  }

  async finalizar(id) {
    const a = await asignaciones.buscar(id);
    if (!a) throw new AppError('Asignación no encontrada.', 404);
    if (!await asignaciones.finalizar(id, fechaLocal())) throw new AppError('Esa rutina ya estaba finalizada.');
    return a;
  }

  // Correo con la rutina por días (formato del armador) o el texto libre de la rutina
  async enviarRutina(clienta, rutina, observaciones) {
    const DIAS = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };
    const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let detalle = '';
    try {
      const dias = JSON.parse(rutina.ejercicios || '');
      detalle = dias.sort((a, b) => a.diaSemana - b.diaSemana).map(d =>
        `<h3 style="color:#8A2F57; margin:18px 0 6px; font-size:16px;">${esc(DIAS[d.diaSemana] || 'Día')}</h3>` +
        d.musculos.map(m => `<p style="margin:4px 0;"><strong>${esc(m.nombre)}:</strong> ${esc(m.ejercicios.join(', '))}</p>`).join('')).join('');
    } catch (e) {
      detalle = `<p style="white-space:pre-line;">${esc(rutina.ejercicios || '')}</p>`;
    }
    await emailService.enviar({
      to: clienta.correo, subject: `Tu nueva rutina: ${rutina.nombre} · GIRL FIT`,
      html: emailService.plantilla('Tu nueva rutina',
        `<h2 style="color:#333335;">Hola, ${esc(clienta.nombre)}</h2><p>Tu entrenadora te asignó la rutina <strong>${esc(rutina.nombre)}</strong>.</p>` +
        emailService.detalle([['Días', rutina.dias_semana], ['Enfoque', rutina.grupos_musculares], ['Indicaciones', observaciones]]) + detalle)
    });
  }
}

module.exports = new RutinaService();
