// =============================================
// GIRL FIT - Routers de la API con los ids revisados
// =============================================
// Todas las rutas con :id (y :membresiaId) esperan un número entero positivo. Si llega "abc", "-1",
// "1' OR '1'='1" o un número gigante, se responde 404 antes de llegar a la base de datos (antes, un id que no era
// número llegaba como NaN y la consulta se caía con un error 500). Todos los archivos de routes/ usan crearRouter().
const express = require('express');

const ENTERO = /^[1-9]\d{0,9}$/;
const MAX_INT = 2147483647; // INT de MySQL

function idValido(req, res, next, valor) {
  if (ENTERO.test(String(valor)) && Number(valor) <= MAX_INT) return next();
  return res.status(404).json({ error: 'No encontramos ese registro.' });
}

function crearRouter() {
  const router = express.Router();
  router.param('id', idValido);
  router.param('membresiaId', idValido);
  return router;
}

module.exports = { crearRouter, idValido };
