const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const { requireRole } = require('../middlewares/authMiddleware');

const LOGOS_DIR = path.join(__dirname, '../../../frontend/img/logos');
const LOGO_ACTIVO = path.join(__dirname, '../../../frontend/img/logo.png');
const CONFIG_FILE = path.join(__dirname, '../../config_web.json');

// Ensure directories exist
if (!fs.existsSync(LOGOS_DIR)) {
    fs.mkdirSync(LOGOS_DIR, { recursive: true });
}

// 1. Get all logos
router.get('/logos', (req, res) => {
    try {
        const files = fs.readdirSync(LOGOS_DIR).filter(f => f.endsWith('.png') || f.endsWith('.jpg') || f.endsWith('.jpeg'));
        res.json(files);
    } catch (e) {
        res.status(500).json({ error: 'Error leyendo logos' });
    }
});

// 2. Upload logo
router.post('/logos/upload', requireRole('Admin'), (req, res) => {
    try {
        const { logo_base64 } = req.body;
        if (!logo_base64) return res.status(400).json({ error: 'Falta imagen' });

        const base64Data = logo_base64.replace(/^data:image\/\w+;base64,/, "");
        const filename = `logo_${Date.now()}.png`;
        fs.writeFileSync(path.join(LOGOS_DIR, filename), base64Data, 'base64');

        res.json({ success: true, filename });
    } catch (e) {
        res.status(500).json({ error: 'Error subiendo logo' });
    }
});

// 3. Set active logo
router.post('/logos/set_active', requireRole('Admin'), (req, res) => {
    try {
        const { filename } = req.body;
        const srcPath = path.join(LOGOS_DIR, filename);
        if (!fs.existsSync(srcPath)) return res.status(404).json({ error: 'Archivo no encontrado' });

        fs.copyFileSync(srcPath, LOGO_ACTIVO);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: 'Error activando logo' });
    }
});

// 4. Delete logo
router.delete('/logos/:filename', requireRole('Admin'), (req, res) => {
    try {
        const { filename } = req.params;
        const srcPath = path.join(LOGOS_DIR, filename);
        if (fs.existsSync(srcPath)) {
            fs.unlinkSync(srcPath);
        }
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: 'Error eliminando logo' });
    }
});

// 5. Get Web Config
router.get('/config_web', (req, res) => {
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            const data = fs.readFileSync(CONFIG_FILE, 'utf8');
            res.json(JSON.parse(data));
        } else {
            res.json({});
        }
    } catch (e) {
        res.status(500).json({ error: 'Error leyendo configuracion' });
    }
});

// 6. Save Web Config
router.post('/config_web', requireRole('Admin'), (req, res) => {
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(req.body, null, 2));
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: 'Error guardando configuracion' });
    }
});

module.exports = router;
