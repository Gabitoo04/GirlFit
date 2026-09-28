const authController = require('./backend/src/controllers/authController');
const req = { body: { correo: 'roquegabriel922@gmail.com' } };
const res = { 
    status: (s) => ({ json: (data) => console.log('STATUS', s, 'DATA', data) }),
    json: (data) => console.log('JSON', data)
};
authController.solicitarRecuperacion(req, res).then(() => {
    console.log('Done');
    process.exit();
}).catch(e => {
    console.error('Crash', e);
    process.exit();
});
