const pool = require('../backend/src/config/database');

async function updateRoutes() {
    try {
        const [result] = await pool.query("UPDATE opciones SET ruta = REPLACE(ruta, '.html', '')");
        console.log(`Routes updated. Affected rows: ${result.affectedRows}`);
    } catch (e) {
        console.error(e);
    } finally {
        process.exit(0);
    }
}

updateRoutes();
