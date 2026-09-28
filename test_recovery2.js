const { pool } = require('./backend/src/config/db');
(async () => {
    try {
        const [users] = await pool.execute('SELECT id, nombre FROM usuarios WHERE correo = ? AND estado != "Eliminado"', ['roquegabriel922@gmail.com']);
        console.log('Users found:', users);
        if (users.length > 0) {
            const usuario = users[0];
            const codigo = '123456';
            const expira = new Date(Date.now() + 15 * 60000);
            await pool.execute('INSERT INTO codigos_recuperacion (usuario_id, codigo, expira_en) VALUES (?, ?, ?)', [usuario.id, codigo, expira]);
            console.log('Inserted correctly');
        } else {
            console.log('User not found');
        }
    } catch(e) {
        console.error('Error:', e);
    }
    process.exit();
})();
