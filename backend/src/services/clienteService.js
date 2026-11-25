// =============================================
// GIRL FIT - Clientas (alta, edición, baja y verificación del correo)
// =============================================
const clienteRepository = require('../repositories/clienteRepository');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { datosClienta } = require('../utils/validar');
const { leerPaginacion, respuesta } = require('../utils/paginacion');
const { diferencias } = require('./bitacoraService');
const { nombreModelo } = require('./facial');
const galeria = require('./facial/galeria');
const consentimiento = require('./consentimientoService');
const verificacionCorreo = require('./verificacionCorreoService');

// Nombre de RENIEC en el formato de la clienta (nombre completo, nombres y apellidos)
const nombreOficial = (o) => ({
  nombre: o.nombre_completo, nombres: o.nombres,
  apellidos: [o.apellido_paterno, o.apellido_materno].filter(Boolean).join(' '), nombre_verificado: true
});

const CAMPOS_AUDITADOS = ['documento', 'nombre', 'telefono', 'correo', 'direccion'];

async function buscarActiva(id) {
  const c = await clienteRepository.findById(id);
  if (!c || c.estado === 'Eliminado') throw new AppError('Clienta no encontrada.', 404);
  return c;
}

class ClienteService {
  // Lista con la cantidad de patrones faciales (del modelo activo; los antiguos requieren re-escanear) y huellas.
  // Con ?pagina=N devuelve { filas, total, pagina, paginas } (búsqueda con ?q=); sin ella, la lista completa.
  async obtenerClientes(query = {}) {
    const p = leerPaginacion(query);
    if (p) {
      const membresia = query.membresia ? String(query.membresia) : null;
      const { filas, total } = await clienteRepository.buscarPagina({ ...p, activos: query.activos === '1', id: parseInt(query.id, 10) || null, membresia });
      const ids = filas.map(c => c.id);
      const r = respuesta(await this.conBiometria(filas, ids), total, p);
      // Clientes (?resumen=1): membresía actual, vencimiento, estado, última visita y cuántas hay en cada estado
      if (query.resumen === '1') {
        const [resumen, conteo] = await Promise.all([clienteRepository.resumenMembresias(ids), clienteRepository.conteoMembresias(p)]);
        r.filas = r.filas.map(c => { const m = resumen.get(c.id) || {}; return { ...c, membresia: m.membresia || null, vence: m.vence || null,
          dias_restantes: m.dias_restantes ?? null, estado_membresia: m.estado_membresia || 'Sin membresía', ultima_visita: m.ultima_visita || null,
          foto_version: m.foto_version ? Number(m.foto_version) : null }; });
        r.conteo = conteo;
      }
      return r;
    }
    return this.conBiometria(await clienteRepository.findAll());
  }

  // Ficha lateral de Clientes: la membresía actual (con su estado), las 5 últimas asistencias y desde cuándo es socia
  async ficha(id) {
    const c = await buscarActiva(id);
    const [resumen, [asistencias], [[membresia]]] = await Promise.all([
      clienteRepository.resumenMembresias([c.id]),
      pool.query(`SELECT fecha_hora FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso' ORDER BY fecha_hora DESC LIMIT 5`, [c.id]),
      pool.query(`SELECT id, DATE_FORMAT(fecha_inicio, '%Y-%m-%d') AS inicio FROM clientes_membresias WHERE cliente_id = ? AND estado <> 'Cancelada'
        ORDER BY fecha_vencimiento DESC, id DESC LIMIT 1`, [c.id])
    ]);
    const m = resumen.get(c.id) || {};
    return {
      id: c.id, membresia_id: membresia ? membresia.id : null, membresia: m.membresia || null, inicio: membresia ? membresia.inicio : null,
      vence: m.vence || null, dias_restantes: m.dias_restantes ?? null, estado_membresia: m.estado_membresia || 'Sin membresía',
      asistencias: asistencias.map(a => a.fecha_hora), socia_desde: c.fecha_registro
    };
  }

  // Historial de la ficha: todas sus membresías (con lo pagado por cada una) y todos sus pagos, del más reciente al más
  // antiguo. Los pagos en partes muestran cada método; los anulados se ven marcados pero no suman.
  async historial(id) {
    const c = await buscarActiva(id);
    const { detalleMetodo } = require('../utils/pagoPartes');
    const [[membresias], [pagos]] = await Promise.all([
      pool.query(`SELECT cm.id, cm.tipo, cm.precio, DATE_FORMAT(cm.fecha_inicio, '%Y-%m-%d') AS inicio, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') AS vence,
          CASE WHEN cm.estado = 'Cancelada' THEN 'Cancelada'
            WHEN EXISTS (SELECT 1 FROM congelamientos g WHERE g.membresia_id = cm.id AND g.estado = 'Activo' AND g.desde <= CURDATE() AND g.hasta >= CURDATE()) THEN 'Congelada'
            WHEN cm.fecha_inicio > CURDATE() THEN 'Por empezar'
            WHEN cm.fecha_vencimiento >= CURDATE() THEN 'Activa'
            ELSE 'Vencida' END AS estado,
          (SELECT COALESCE(SUM(p.monto), 0) FROM pagos p WHERE p.membresia_id = cm.id AND p.estado = 'Pagado') AS pagado
        FROM clientes_membresias cm WHERE cm.cliente_id = ? ORDER BY cm.fecha_inicio DESC, cm.id DESC LIMIT 200`, [c.id]),
      pool.query(`SELECT p.id, p.fecha_pago, p.concepto, p.monto, p.metodo_pago, ${detalleMetodo('p')} AS metodo_detalle, p.canal, p.estado,
          p.comprobante, p.anulado_motivo,
          CASE WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = p.id AND v.tipo_entrega = 'Delivery') THEN 'Delivery'
            WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = p.id) THEN 'Tienda'
            WHEN p.concepto LIKE 'Compra%' THEN IF(p.concepto LIKE '%delivery%', 'Delivery', 'Tienda')
            WHEN p.membresia_id IS NOT NULL OR p.concepto LIKE '%membres%' THEN 'Membresía' ELSE 'Otro' END AS tipo
        FROM pagos p WHERE p.cliente_id = ? ORDER BY p.fecha_pago DESC, p.id DESC LIMIT 500`, [c.id])
    ]);
    const suma = (lista) => Math.round(lista.reduce((t, x) => t + Number(x.monto), 0) * 100) / 100;
    return {
      membresias: membresias.map(m => ({ ...m, precio: Number(m.precio), pagado: Number(m.pagado) })),
      pagos: pagos.map(p => ({ ...p, monto: Number(p.monto) })),
      resumen: {
        membresias: membresias.filter(m => m.estado !== 'Cancelada').length,
        pagado: suma(pagos.filter(p => p.estado === 'Pagado')),
        en_membresias: suma(pagos.filter(p => p.estado === 'Pagado' && p.tipo === 'Membresía')),
        en_tienda: suma(pagos.filter(p => p.estado === 'Pagado' && p.tipo !== 'Membresía' && p.tipo !== 'Otro')),
        pendiente: suma(pagos.filter(p => p.estado === 'Pendiente'))
      }
    };
  }

  // ids: con una página se cuentan solo sus clientas (no toda la base)
  async conBiometria(clientes, ids = null) {
    const [{ patrones, huellas }, rutinas] = await Promise.all([
      clienteRepository.conteosBiometria(nombreModelo(), ids), require('../repositories/asignacionRutinaRepository').activasPorCliente(ids)]);
    const porCliente = new Map(patrones.map(r => [r.cliente_id, r]));
    const huellasPorCliente = new Map(huellas.map(r => [r.cliente_id, r.c]));
    return clientes.map(c => ({
      ...c.toJSON(),
      patrones_count: Number(porCliente.get(c.id)?.actuales || 0),
      patrones_antiguos: Number(porCliente.get(c.id)?.antiguos || 0),
      huella_count: huellasPorCliente.get(c.id) || 0,
      rutina_actual: rutinas.get(c.id) || null
    }));
  }

  async crearCliente(data) {
    const datos = datosClienta(data);
    const oficial = await require('./consultaDniService').datosOficiales(datos.documento); // nombre de RENIEC, si se consultó
    if (oficial) Object.assign(datos, nombreOficial(oficial));
    const existe = await clienteRepository.findByDocumentoOrCorreo(datos.documento, datos.correo);
    if (existe) {
      // Una clienta eliminada que vuelve: se reutiliza su registro
      if (existe.estado === 'Eliminado') {
        // Vuelve: su biometría anterior no se hereda (rostro y huella se registran de nuevo con autorización)
        await require('./biometriaService').borrarHuellas(existe.id);
        await pool.execute('DELETE FROM patrones_faciales WHERE cliente_id = ?', [existe.id]);
        require('./facial/galeria').invalidar(existe.id);
        await require('./miCuentaService').cerrarSesiones(existe.id); // vuelve a ingresar con su DNI y contraseña
        return await clienteRepository.update(existe.id, { ...datos, consentimiento_biometrico: false, estado: 'Activo' });
      }
      // Pidió eliminar su cuenta y no pasaron los 30 días: la recupera ella entrando a Mi cuenta; después se puede
      // inscribir de nuevo como cuenta nueva (sin historial)
      if (existe.estado === 'Inactivo' && existe.eliminacion_pedida_en) {
        const hasta = new Date(new Date(existe.eliminacion_pedida_en).getTime() + 30 * 86400000);
        const fecha = require('../utils/constantes').fechaLocal(hasta).split('-').reverse().join('/');
        throw new AppError(`Esta persona pidió eliminar su cuenta. Puede recuperarla entrando a Mi cuenta con su DNI y contraseña hasta el ${fecha}; después se podrá inscribir de nuevo como cuenta nueva.`, 409);
      }
      throw new AppError('El DNI o el correo ya está registrado en otra clienta.');
    }
    return await clienteRepository.create({ ...datos, estado: 'Activo' });
  }

  // Devuelve la clienta actualizada y los cambios (para la bitácora)
  async actualizarCliente(id, data) {
    const payload = datosClienta(data);
    const existe = await clienteRepository.findByDocumentoOrCorreo(payload.documento, payload.correo, parseInt(id, 10));
    if (existe) throw new AppError('El DNI o el correo ya pertenece a otra clienta.');

    const previo = await buscarActiva(id);
    const antes = previo.toJSON();
    // Nombre validado con RENIEC: no se cambia a mano. Si cambia el DNI, manda el nombre oficial del nuevo DNI (si ya
    // se consultó); si no, el nombre queda como no validado.
    if (previo.nombre_verificado && previo.documento === payload.documento && payload.nombre !== previo.nombre) {
      throw new AppError('El nombre fue validado con RENIEC y no se puede cambiar.');
    }
    const oficial = await require('./consultaDniService').datosOficiales(payload.documento);
    if (oficial) {
      Object.assign(payload, nombreOficial(oficial));
    } else if (!(previo.nombre_verificado && previo.documento === payload.documento)) {
      payload.nombre_verificado = false;
    }
    if ((previo.correo || null) !== (payload.correo || null)) payload.correo_verificado = false; // correo nuevo: sin verificar
    const actualizado = await clienteRepository.update(id, payload);
    galeria.invalidar(id); // el nombre que muestra el escáner puede haber cambiado
    return { cliente: actualizado, cambios: diferencias(antes, actualizado.toJSON(), CAMPOS_AUDITADOS) };
  }

  // Baja lógica: se cancelan sus membresías activas y se borra su biometría (Ley 29733, minimización)
  async eliminarCliente(id, { usuarioId = null, ip = null } = {}) {
    const eliminado = await clienteRepository.logicalDelete(id);
    if (!eliminado) throw new AppError('Clienta no encontrada.', 404);
    const membresiasCanceladas = await clienteRepository.cancelarMembresiasActivas(eliminado.id, 'Cancelada al eliminar a la clienta');
    const biometria = await consentimiento.revocar(eliminado.id, 'Clienta eliminada', { usuarioId, ip, interno: true });
    // Sus reservas de clases que aún no empiezan se cancelan: el cupo pasa a la siguiente de la lista de espera
    const reservasCanceladas = await require('./clasesService').cancelarReservasFuturas(eliminado.id);
    await require('./miCuentaService').cerrarSesiones(eliminado.id); // su celular sale de Mi cuenta al instante
    galeria.invalidar(eliminado.id);
    return { cliente: eliminado, membresiasCanceladas, biometria, reservasCanceladas };
  }

  // Verificación del correo desde recepción: código al correo registrado
  async enviarCodigoCorreo(id, ip) {
    const c = await buscarActiva(id);
    if (!c.correo) throw new AppError('La clienta no tiene correo registrado. Edítala primero.');
    return await verificacionCorreo.solicitar(c.correo, ip);
  }

  async verificarCorreo(id, codigo) {
    const c = await buscarActiva(id);
    if (!c.correo) throw new AppError('La clienta no tiene correo registrado.');
    await verificacionCorreo.verificar(c.correo, codigo);
    await verificacionCorreo.marcarCliente(c.id, c.correo);
    return c;
  }
}

module.exports = new ClienteService();
