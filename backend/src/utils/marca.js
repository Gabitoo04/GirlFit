// =============================================
// Nombre del gimnasio para los textos que ve la gente (correos, PDF, notificaciones, web, app)
// =============================================
// Sale de Configuración → Datos del gimnasio (nombre comercial y ciudad), para instalar el sistema en otro gimnasio
// sin tocar el código. Se lee en cada uso: si lo cambian, lo nuevo sale al instante.
const empresa = () => require('../services/configWebService').leerEmpresa();

const marca = () => empresa().nombre_comercial;
const ciudad = () => empresa().ciudad;
// Gimnasio solo para mujeres (GIRL FIT) o mixto: cambia los textos que lo afirman (web, términos, PDF)
const soloMujeres = () => empresa().publico !== 'mixto';
// Para nombres de archivo: "GIRL FIT" -> "GIRLFIT", "Gym Ñandú" -> "GymNandu"
const marcaArchivo = () => marca().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]/g, '') || 'Gimnasio';
// Lo que sale en el estado de cuenta de la tarjeta (Mercado Pago: hasta 22 letras o números, en mayúsculas)
const marcaTarjeta = () => marcaArchivo().toUpperCase().slice(0, 22);

module.exports = { marca, ciudad, soloMujeres, marcaArchivo, marcaTarjeta };
