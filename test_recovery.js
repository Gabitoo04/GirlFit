const { pool } = require('./backend/src/config/db');
const nodemailer = require('nodemailer');
(async () => {
    try {
        const [users] = await pool.execute('SELECT id, nombre FROM usuarios WHERE correo = ?', ['roquegabriel922@gmail.com']);
        console.log('Users found:', users);
        if (users.length > 0) {
            const testAccount = await nodemailer.createTestAccount();
            console.log('Test account:', testAccount);
        }
    } catch(e) {
        console.error('Error:', e);
    }
    process.exit();
})();
