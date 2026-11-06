// =============================================
// GIRL FIT - Historial de una clienta que vuelve
// =============================================
// Cuando la cámara reconoce a alguien, recepción debe saber si es una clienta que "volvió": desde su última
// visita estuvo al menos un día sin membresía (se fue, se dio de baja, se le venció y renovó tarde) o tuvo un
// congelamiento. En ese caso se arma su historial: cuánto tiempo fue socia, sus membresías con las asistencias
// de cada una y sus congelamientos. Si no hay nada que avisar, devuelve null.
const { pool } = require('../config/db');

const DIA = 86400000;
const fechaCorta = (f) => `${f.slice(8, 10)}/${f.slice(5, 7)}`;
const aDia = (f) => Math.floor(Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10)) / DIA);

// 1 día · 12 días · 3 meses · 1 año y 2 meses
function textoDuracion(dias) {
  if (dias < 1) dias = 1;
  if (dias < 60) return `${dias} ${dias === 1 ? 'día' : 'días'}`;
  const meses = Math.round(dias / 30.44);
  if (meses < 12) return `${meses} meses`;
  const anios = Math.floor(meses / 12), resto = meses % 12;
  const a = `${anios} ${anios === 1 ? 'año' : 'años'}`;
  return resto ? `${a} y ${resto} ${resto === 1 ? 'mes' : 'meses'}` : a;
}

// Tiempo exacto entre dos fechas 'AAAA-MM-DD' contando el calendario: "3 años, 1 mes y 5 días"
function duracionExacta(desde, hasta) {
  const [a1, m1, d1] = desde.split('-').map(Number);
  const [a2, m2, d2] = hasta.split('-').map(Number);
  // "desde" + n meses (el 31/01 + 1 mes es el 28/02, no el 03/03)
  const masMeses = (n) => { const ult = new Date(Date.UTC(a1, m1 - 1 + n + 1, 0)).getUTCDate(); return Date.UTC(a1, m1 - 1 + n, Math.min(d1, ult)); };
  const fin = Date.UTC(a2, m2 - 1, d2);
  let total = (a2 - a1) * 12 + (m2 - m1);
  if (masMeses(total) > fin) total--;
  const dias = Math.round((fin - masMeses(total)) / DIA);
  const anios = Math.floor(total / 12), meses = total % 12;
  const partes = [];
  if (anios > 0) partes.push(`${anios} ${anios === 1 ? 'año' : 'años'}`);
  if (meses > 0) partes.push(`${meses} ${meses === 1 ? 'mes' : 'meses'}`);
  if (dias > 0) partes.push(`${dias} ${dias === 1 ? 'día' : 'días'}`);
  if (!partes.length) return '0 días';
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}
const conDias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;

// Une rangos [desde, hasta] de días (incluidos) que se tocan o se pisan
function unir(rangos) {
  const orden = [...rangos].sort((a, b) => a[0] - b[0]);
  const res = [];
  for (const [d, h] of orden) {
    const ult = res[res.length - 1];
    if (ult && d <= ult[1] + 1) ult[1] = Math.max(ult[1], h);
    else res.push([d, h]);
  }
  return res;
}

async function obtener(clienteId) {
  const [[base]] = await pool.query(
    `SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS hoy,
            (SELECT DATE_FORMAT(MAX(fecha_hora), '%Y-%m-%d') FROM asistencias
              WHERE cliente_id = ? AND estado = 'Ingreso Exitoso' AND fecha_hora < CURDATE()) AS ultima,
            (SELECT COUNT(*) FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso') AS total`, [clienteId, clienteId]);
  const [membresias] = await pool.query(
    `SELECT cm.id, cm.tipo, cm.estado,
            DATE_FORMAT(cm.fecha_inicio, '%Y-%m-%d') AS inicio, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') AS vence,
            (SELECT COUNT(*) FROM asistencias a WHERE a.cliente_id = cm.cliente_id AND a.estado = 'Ingreso Exitoso'
               AND a.fecha_hora >= cm.fecha_inicio AND a.fecha_hora < cm.fecha_vencimiento + INTERVAL 1 DAY) AS asistencias
       FROM clientes_membresias cm WHERE cm.cliente_id = ? AND cm.fecha_inicio <= CURDATE() AND cm.duplicada_de IS NULL
      ORDER BY cm.fecha_inicio, cm.id`, [clienteId]);
  if (!membresias.length) return null;

  // Una membresía cancelada sin asistencias es un pago anulado: no cuenta como tiempo de socia
  const usadas = membresias.filter(m => m.estado !== 'Cancelada' || m.asistencias > 0);
  if (!usadas.length) return null;

  const [congelamientos] = await pool.query(
    `SELECT g.membresia_id, g.dias, g.motivo, g.estado,
            DATE_FORMAT(g.desde, '%Y-%m-%d') AS desde,
            DATE_FORMAT(IF(g.estado = 'Terminado' AND g.terminado_en IS NOT NULL, LEAST(g.hasta, DATE(g.terminado_en)), g.hasta), '%Y-%m-%d') AS hasta
       FROM congelamientos g WHERE g.membresia_id IN (?) AND g.estado <> 'Anulado' AND g.desde <= CURDATE()
      ORDER BY g.desde`, [usadas.map(m => m.id)]);

  const hoy = aDia(base.hoy);
  const ultima = base.ultima ? aDia(base.ultima) : null;
  // Días con membresía vigente (las canceladas ya no cubren: la clienta dejó de ser socia)
  const cubiertos = unir(usadas.filter(m => m.estado !== 'Cancelada').map(m => [aDia(m.inicio), aDia(m.vence)]));
  // Ahora: las membresías del periodo sin cortes que llega hasta hoy (con las que vuelve). Antes: todas las demás.
  const bloqueHoy = cubiertos.find(([d, h]) => d <= hoy && hoy <= h);
  const esAntes = (m) => !(bloqueHoy && m.estado !== 'Cancelada' && aDia(m.inicio) >= bloqueHoy[0] && aDia(m.inicio) <= bloqueHoy[1]);
  const antes = usadas.filter(esAntes);
  // Tiempo que fue socia antes de irse (días con membresía, sin contar dos veces los que se cruzan)
  const contar = (lista) => unir(lista.map(m => [aDia(m.inicio), Math.min(aDia(m.vence), hoy)]))
    .reduce((s, [d, h]) => s + Math.max(0, h - d + 1), 0);
  const tiempo = contar(antes.length ? antes : usadas);

  // Desde el día siguiente a su última visita (o desde su primera membresía) hasta hoy: ¿hubo días sin membresía?
  const desde = ultima !== null ? ultima + 1 : aDia(usadas[0].inicio);
  const diasSin = (d0) => {
    let n = 0;
    for (let d = d0, i = 0; d <= hoy; d++) {
      while (i < cubiertos.length && cubiertos[i][1] < d) i++;
      if (!(i < cubiertos.length && cubiertos[i][0] <= d)) n++;
    }
    return n;
  };
  const diasSinMembresia = diasSin(desde);
  // Congelamientos de ese período de los que volvió directo (sin quedarse después sin membresía): uno de hace años,
  // seguido de una ausencia larga, se ve en el detalle pero no es "vuelve de un congelamiento"
  const congelo = congelamientos.filter(g => aDia(g.hasta) >= desde && aDia(g.desde) <= hoy && !diasSin(aDia(g.hasta) + 1));
  const tieneVigente = cubiertos.some(([d, h]) => d <= hoy && hoy <= h);
  const congeladaHoy = congelo.some(g => g.estado === 'Activo' && aDia(g.desde) <= hoy && hoy <= aDia(g.hasta));

  if (!diasSinMembresia && !congelo.length) return null;

  // Cupo de congelamiento de cada membresía (lo fija su membresía del catálogo: 0, 7, 15 o 30 días)
  const cupos = await require('./congelamientoService').cupoCongelamiento(usadas.map(m => m.id));
  // Cambios de membresía (ej. "Membresía por 2 meses → Membresía por 6 meses"); los deshechos no se muestran
  const [cambios] = await pool.query(
    `SELECT membresia_id, tipo_anterior, tipo_nuevo, dias_restantes, DATE_FORMAT(creado_en, '%Y-%m-%d') AS fecha
       FROM cambios_membresia WHERE membresia_id IN (?) AND estado = 'Activo' ORDER BY id`, [usadas.map(m => m.id)]);

  // Línea corta debajo del nombre
  const partes = [];
  if (diasSinMembresia) {
    partes.push(`Fue socia ${conDias(tiempo)}${tiempo >= 60 ? ` (${textoDuracion(tiempo)})` : ''}`);
    if (ultima !== null) partes.push(`no venía hace ${duracionExacta(base.ultima, base.hoy)}`);
    if (!tieneVigente) partes.push('sin membresía vigente');
  }
  if (congelo.length) {
    const g = congelo[congelo.length - 1];
    const cupo = cupos.get(g.membresia_id);
    const resto = cupo && cupo.maximo ? ` · le quedan ${cupo.quedan} de ${cupo.maximo} días para congelar` : '';
    const tarde = hoy - (aDia(g.hasta) + 1); // días que no vino con la membresía ya corriendo
    if (congeladaHoy) {
      const faltan = aDia(g.hasta) - hoy + 1;
      partes.push(`Membresía congelada hasta el ${fechaCorta(g.hasta)} · faltan ${faltan} ${faltan === 1 ? 'día' : 'días'}`);
    } else if (tarde > 0) {
      partes.push(`Congeló su membresía ${g.dias} días · terminó el ${fechaCorta(g.hasta)} y llegó ${tarde} ${tarde === 1 ? 'día' : 'días'} después`);
    } else {
      partes.push(`Volvió de congelar su membresía ${g.dias} días${resto}`);
    }
  }

  return {
    resumen: partes.join(' · '),
    volvio: diasSinMembresia > 0,
    congelamiento: congelo.length > 0,
    sinMembresia: !tieneVigente,
    socia_desde: usadas[0].inicio,
    tiempo_socia: textoDuracion(tiempo),
    dias_socia: tiempo, // días con membresía antes de irse
    ultima_visita: base.ultima,
    ausencia: ultima !== null ? duracionExacta(base.ultima, base.hoy) : null, // "3 años, 1 mes y 5 días"
    dias_ausencia: ultima !== null ? hoy - ultima : null,
    dias_sin_membresia: diasSinMembresia, // de esos días, cuántos estuvo sin ninguna membresía
    total_asistencias: Number(base.total), // cada asistencia una vez (las membresías pueden superponerse)
    membresias: usadas.map(m => ({
      periodo: esAntes(m) ? 'antes' : 'ahora',
      tipo: m.tipo,
      inicio: m.inicio,
      vence: m.vence,
      estado: m.estado === 'Activa' && aDia(m.vence) < hoy ? 'Vencida' : m.estado,
      asistencias: Number(m.asistencias),
      cupo_congelamiento: cupos.get(m.id) || null,
      cambios: cambios.filter(c => c.membresia_id === m.id)
        .map(c => ({ fecha: c.fecha, de: c.tipo_anterior, a: c.tipo_nuevo, dias_restantes: c.dias_restantes })),
      congelamientos: congelamientos.filter(g => g.membresia_id === m.id)
        .map(g => ({ desde: g.desde, hasta: g.hasta, dias: g.dias, motivo: g.motivo, estado: g.estado }))
    })).reverse() // la más reciente primero
  };
}

module.exports = { obtener, textoDuracion, duracionExacta };
