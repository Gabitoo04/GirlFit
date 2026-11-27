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
      `SELECT e.id, e.nombre, e.genero, e.especialidad, e.descripcion, e.foto, e.sede_id, e.orden, e.estado, s.nombre AS sede
       FROM entrenadoras e LEFT JOIN sedes s ON s.id = e.sede_id AND s.estado <> 'Eliminado'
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
  // Para la web: sin la foto (va por su propia dirección), solo si tiene y su versión
  async listarPublicas() {
    const [filas] = await pool.query(
      `SELECT id, titulo, texto, foto LIKE '/img/%' AS foto_ruta, IF(foto LIKE '/img/%', foto, NULL) AS ruta,
              foto IS NOT NULL AND foto <> '' AS hay_foto, LEFT(MD5(foto), 12) AS foto_v, encuadre, ajuste, boton_texto, boton_destino,
              DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta
       FROM carrusel_inicio WHERE estado = 'Activo' ORDER BY orden, id`);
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

// Reutiliza un registro eliminado con el mismo nombre (sedes, entrenadoras, espacios): vuelve activo con los datos nuevos
const TABLAS_REUTILIZABLES = new Set(['sedes', 'entrenadoras', 'espacios']);
async function reactivar(tabla, id, datos) {
  if (!TABLAS_REUTILIZABLES.has(tabla)) throw new Error('Tabla no permitida: ' + tabla);
  await pool.query("UPDATE ?? SET ? WHERE id = ? AND estado = 'Eliminado'", [tabla, { ...datos, estado: datos.estado || 'Activo' }, id]);
}

module.exports = { sedes, entrenadoras, espacios, carrusel, reactivar };
