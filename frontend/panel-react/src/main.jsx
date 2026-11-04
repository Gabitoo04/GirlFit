// =============================================
// GIRL FIT - Panel del personal en React
// =============================================
// El menú lateral y el cambio de módulo viven aquí y no se recargan nunca. Los módulos están en src/modulos/
// y se registran en nucleo/modulos.js.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './estilos/comun.css';
import './estilos/dashboard.css';
import App from './App.jsx';

createRoot(document.getElementById('raiz')).render(<StrictMode><App /></StrictMode>);
