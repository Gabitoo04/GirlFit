// =============================================
// GIRL FIT - Consulta de RUC (SUNAT) para canjear una nota de venta por factura
// =============================================
// Usa los mismos proveedores y tokens que la consulta de DNI (Factiliza, APIsPERU, Decolecta), en el mismo orden.
// Trae la razón social, la dirección fiscal y si el RUC está ACTIVO y HABIDO. No se guarda en la base (son datos
// de una empresa o de un negocio): solo una memoria corta para no gastar consultas al repetir.
const { AppError } = require('../utils/errores');

const ESPERA_MS = 8000;
const RUC = /^(10|15|17|20)\d{9}$/;
const texto = (t) => String(t || '').replace(/\s+/g, ' ').trim();

// Cada proveedor devuelve { razon_social, direccion, estado, condicion } o null si el RUC no existe
const PROVEEDORES = {
  factiliza: {
    token: () => process.env.FACTILIZA_TOKEN,
    pedir: (ruc, token) => fetch(`https://api.factiliza.com/v1/ruc/info/${ruc}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }),
    leer: (d) => {
      const x = d && (d.data || d);
      return x && x.nombre_o_razon_social ? { razon_social: x.nombre_o_razon_social, direccion: x.direccion_completa || x.direccion, estado: x.estado, condicion: x.condicion } : null;
    }
  },
  apisperu: {
    token: () => process.env.APISPERU_TOKEN,
    pedir: (ruc, token) => fetch(`https://dniruc.apisperu.com/api/v1/ruc/${ruc}?token=${encodeURIComponent(token)}`, { headers: { Accept: 'application/json' } }),
    leer: (d) => (d && d.razonSocial ? { razon_social: d.razonSocial, direccion: d.direccion, estado: d.estado, condicion: d.condicion } : null)
  },
  decolecta: {
    token: () => process.env.DECOLECTA_TOKEN,
    pedir: (ruc, token) => fetch(`https://api.decolecta.com/v1/sunat/ruc?numero=${ruc}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }),
    leer: (d) => (d && d.razon_social ? { razon_social: d.razon_social, direccion: d.direccion, estado: d.estado, condicion: d.condicion } : null)
  }
};

const orden = () => String(process.env.DNI_PROVEEDORES || 'factiliza,apisperu,decolecta').split(',')
  .map(s => s.trim().toLowerCase()).filter(n => PROVEEDORES[n] && PROVEEDORES[n].token());

const memoria = new Map(); // ruc -> { datos, hasta }
const UNA_HORA = 60 * 60 * 1000;

async function consultar(ruc) {
  ruc = String(ruc || '').trim();
  if (!RUC.test(ruc)) throw new AppError('El RUC debe tener 11 números y empezar con 10, 15, 17 o 20.');
  const guardado = memoria.get(ruc);
  if (guardado && guardado.hasta > Date.now()) return guardado.datos;
  const lista = orden();
  if (!lista.length) throw new AppError('La consulta de RUC no está configurada: escribe la razón social y la dirección a mano.', 503);
  for (const nombre of lista) {
    const p = PROVEEDORES[nombre];
    try {
      const res = await Promise.race([p.pedir(ruc, p.token()), new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), ESPERA_MS))]);
      if (res.status === 404) throw new AppError('Ese RUC no existe en SUNAT.', 404);
      if (!res.ok) continue; // cuota agotada o falla: el siguiente
      const leido = p.leer(await res.json().catch(() => null));
      if (!leido) throw new AppError('Ese RUC no existe en SUNAT.', 404);
      const datos = {
        ruc, razon_social: texto(leido.razon_social).toUpperCase(), direccion: texto(leido.direccion),
        estado: texto(leido.estado).toUpperCase() || null, condicion: texto(leido.condicion).toUpperCase() || null
      };
      memoria.set(ruc, { datos, hasta: Date.now() + UNA_HORA });
      return datos;
    } catch (e) {
      if (e instanceof AppError) throw e;
      // sin respuesta: se prueba el siguiente
    }
  }
  throw new AppError('No se pudo consultar el RUC ahora: escribe la razón social y la dirección a mano.', 503);
}

module.exports = { consultar, RUC, PROVEEDORES, memoria };
