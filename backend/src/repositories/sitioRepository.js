// Acceso a datos de Sedes y Entrenadoras
const { pool } = require('../config/db');

const sedes = {
  async listar(soloActivas) {
    const [filas] = await pool.query(
      `SELECT s.id, s.nombre, s.direccion, s.horario, s.telefono, s.latitud, s.longitud, s.orden, s.estado,
              (SELECT COUNT(*) FROM entrenadoras e WHERE e.sede_id = s.id AND e.estado = 'Activo') AS entrenadoras
       FROM sedes s WHERE ${soloActivas ? "s.estado = 'Activo'" : "s.estado <> 'Eliminado'"} ORDER BY s.orden, s.nombre`);
    return filas;
  },
  async buscar(id) {
    const [[s]] = await pool.query("SELECT id, nombre FROM sedes WHERE id = ? AND estado <> 'Eliminado'", [id]);
    return s || null;
  },
  async crear(datos) {
    const [r] = await pool.query('INSERT INTO sedes SET ?', [datos]);
    return r.insertId;
  },
  async actualizar(id, datos) {
    const [r] = await pool.query("UPDATE sedes SET ? WHERE id = ? AND estado <> 'Eliminado'", [datos, id]);
    return r.affectedRows > 0;
  },
  // Baja lógica; sus entrenadoras quedan sin sede
  async eliminar(id) {
    await pool.query("UPDATE sedes SET estado = 'Eliminado' WHERE id = ?", [id]);
    await pool.query('UPDATE entrenadoras SET sede_id = NULL WHERE sede_id = ?', [id]);
    await pool.query('UPDATE espacios SET sede_id = NULL WHERE sede_id = ?', [id]);
  }
};

const entrenadoras = {
  async listar(soloActivas) {
    const [filas] = await pool.query(
      `SELECT e.id, e.nombre, e.genero, e.especialidad, e.descripcion, e.foto, e.sede_id, e.usuario_id, e.orden, e.estado, s.nombre AS sede, u.nombre AS usuario
       FROM entrenadoras e LEFT JOIN sedes s ON s.id = e.sede_id AND s.estado <> 'Eliminado'
       LEFT JOIN usuarios u ON u.id = e.usuario_id AND u.estado = 'Activo'
       WHERE ${soloActivas ? "e.estado = 'Activo'" : "e.estado <> 'Eliminado'"} ORDER BY e.orden, e.nombre`);
    return filas;
  },
  async buscar(id) {
    const [[e]] = await pool.query("SELECT id, nombre FROM entrenadoras WHERE id = ? AND estado <> 'Eliminado'", [id]);
    return e || null;
  },
  async crear(datos) {
    const [r] = await pool.query('INSERT INTO entrenadoras SET ?', [datos]);
    return r.insertId;
  },
  async actualizar(id, datos) {
    const [r] = await pool.query("UPDATE entrenadoras SET ? WHERE id = ? AND estado <> 'Eliminado'", [datos, id]);
    return r.affectedRows > 0;
  },
  async eliminar(id) {
    await pool.query("UPDATE entrenadoras SET estado = 'Eliminado', foto = NULL WHERE id = ?", [id]);
  },
  // Membresías que pueden elegir a cada entrenadora (Map id -> [{ id, nombre }]; sin filas = todas)
  async membresiasPorEntrenadora() {
    const [filas] = await pool.query(
      `SELECT em.entrenadora_id, m.id, m.nombre FROM entrenadora_membresias em JOIN membresias m ON m.id = em.membresia_id
       WHERE m.estado <> 'Eliminado' ORDER BY m.duracion_dias, m.precio`);
    const mapa = new Map();
    for (const f of filas) { if (!mapa.has(f.entrenadora_id)) mapa.set(f.entrenadora_id, []); mapa.get(f.entrenadora_id).push({ id: f.id, nombre: f.nombre }); }
    return mapa;
  },
  // Es configuración (qué membresías la pueden elegir), no un registro: se reemplaza la lista completa
  async ponerMembresias(id, ids) {
    await pool.query('DELETE FROM entrenadora_membresias WHERE entrenadora_id = ?', [id]);
    if (ids.length) await pool.query('INSERT INTO entrenadora_membresias (entrenadora_id, membresia_id) VALUES ?', [ids.map(m => [id, m])]);
  }
};

const espacios = {
  async listar(soloActivos) {
    const [filas] = await pool.query(
      `SELECT e.id, e.nombre, e.descripcion, e.icono, e.fotos, e.orden, e.estado, e.sede_id, s.nombre AS sede
       FROM espacios e LEFT JOIN sedes s ON s.id = e.sede_id AND s.estado <> 'Eliminado'
       WHERE ${soloActivos ? "e.estado = 'Activo'" : "e.estado <> 'Eliminado'"} ORDER BY e.orden, e.nombre`);
    return filas;
  },
  async buscar(id) {
    const [[e]] = await pool.query("SELECT id, nombre FROM espacios WHERE id = ? AND estado <> 'Eliminado'", [id]);
    return e || null;
  },
  async crear(datos) {
    const [r] = await pool.query('INSERT INTO espacios SET ?', [datos]);
    return r.insertId;
  },
  async actualizar(id, datos) {
    const [r] = await pool.query("UPDATE espacios SET ? WHERE id = ? AND estado <> 'Eliminado'", [datos, id]);
    return r.affectedRows > 0;
  },
  async eliminar(id) {
    await pool.query("UPDATE espacios SET estado = 'Eliminado', fotos = NULL WHERE id = ?", [id]);
  }
};

// Diapositivas del carrusel del inicio de la web
const carrusel = {
  async listar(soloActivas) {
    const [filas] = await pool.query(
      `SELECT id, titulo, texto, foto, encuadre, ajuste, boton_texto, boton_destino,
              DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta, orden, estado
       FROM carrusel_inicio WHERE ${soloActivas ? "estado = 'Activo'" : "estado <> 'Eliminado'"} ORDER BY orden, id`);
    return filas;
  },
  async tieneFoto(id) {
    const [[d]] = await pool.query('SELECT foto IS NOT NULL AS hay FROM carrusel_inicio WHERE id = ?', [id]);
    return !!(d && d.hay);
  },
  async buscar(id) {
    const [[d]] = await pool.query("SELECT id, COALESCE(titulo, 'Banner sin título') AS titulo FROM carrusel_inicio WHERE id = ? AND estado <> 'Eliminado'", [id]);
    return d || null;
  },
  async crear(datos) {
    const [r] = await pool.query('INSERT INTO carrusel_inicio SET ?', [datos]);
    return r.insertId;
  },
  async actualizar(id, datos) {
    const [r] = await pool.query("UPDATE carrusel_inicio SET ? WHERE id = ? AND estado <> 'Eliminado'", [datos, id]);
    return r.affectedRows > 0;
  },
  async eliminar(id) {
    await pool.query("UPDATE carrusel_inicio SET estado = 'Eliminado', foto = NULL WHERE id = ?", [id]);
  }
};

module.exports = { sedes, entrenadoras, espacios, carrusel };
