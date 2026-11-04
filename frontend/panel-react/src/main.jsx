// =============================================
// GIRL FIT - Panel del personal en React
// =============================================
// El menú lateral y el cambio de módulo viven aquí y no se recargan nunca. Los módulos que todavía no se
// pasaron a React se muestran dentro de un marco (componentes/ModuloAntiguo.jsx); los ya migrados están en
// src/modulos/ y se registran en nucleo/modulos.js.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './estilos/comun.css';
import './estilos/dashboard.css';
import App from './App.jsx';

// Los módulos antiguos (dentro del marco) saben que están en el panel React: esconden su propio menú
// (frontend/panel/js/tema.js -> clase "embebido") y piden los cambios de módulo y del menú a esta página.
window.GF_PANEL_REACT = true;

createRoot(document.getElementById('raiz')).render(<StrictMode><App /></StrictMode>);
