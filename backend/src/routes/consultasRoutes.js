const express = require('express');
const router = express.Router();

// En Node.js v24, 'fetch' es nativo, así que no hace falta importarlo si no está instalado.
// Si diera error, usamos require('https')

router.get('/dni/:numero', async (req, res) => {
    try {
        const { numero } = req.params;
        const token = process.env.DECOLECTA_TOKEN;

        if (!token) {
            return res.status(500).json({ error: 'Token de API no configurado en el servidor' });
        }

        const url = `https://api.decolecta.com/v1/reniec/dni?numero=${numero}`;
        
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Accept': 'application/json'
            }
        });

        if (!response.ok) {
            return res.status(response.status).json({ error: 'Error al consultar DNI' });
        }

        const data = await response.json();
        res.json(data);
    } catch (e) {
        console.error('Error en consulta DNI:', e);
        res.status(500).json({ error: 'Error de servidor' });
    }
});

module.exports = router;
