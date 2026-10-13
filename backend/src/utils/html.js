// Escapa texto para insertarlo en HTML (correos): un nombre con "<script>" se muestra tal cual, no se ejecuta
const escaparHtml = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

module.exports = { escaparHtml };
