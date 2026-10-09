const express = require('express');
const router = express.Router();

// En Node.js v24, 'fetch' es nativo, así que no hace falta importarlo si no está instalado.
// Si diera error, usamos require('https')

router.get('/dni/:numero', async (req, res) => {
    try {
        const { numero } = req.params;
        if (!/^\d{8}$/.test(numero)) {
            return res.status(400).json({ error: 'DNI inválido' });
        }
        const token = process.env.DECOLECTA_TOKEN;

        if (!token) {
            return res.status(503).json({ error: 'Consulta de DNI no configurada (DECOLECTA_TOKEN)' });
        }

        const url = `https://api.decolecta.com/v1/reniec/dni?numero=${numero}`;
        
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Accept': 'application/json'
            },
            signal: AbortSignal.timeout(8000) // Evita que la inscripción se quede colgada si RENIEC no responde
        });

        if (!response.ok) {
            return res.status(response.status).json({ error: 'Error al consultar DNI' });
        }

        const data = await response.json();
        res.json(data);
    } catch (e) {
        if (e.name === 'TimeoutError') {
            return res.status(504).json({ error: 'El servicio de DNI no respondió a tiempo' });
        }
        console.error('Error en consulta DNI:', e);
        res.status(500).json({ error: 'Error de servidor' });
    }
});

module.exports = router;
