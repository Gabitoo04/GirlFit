// =============================================
// GIRL FIT - Panel del personal en React
// =============================================
// El menú lateral y el cambio de módulo viven aquí y no se recargan nunca. Los módulos están en src/modulos/
// y se registran en nucleo/modulos.js.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './estilos/comun.css';
import './estilos/dashboard.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/nunito/900.css';
import App from './App.jsx';
import { instalarLimitesFecha } from './nucleo/fechas';

// Ninguna fecha fuera de rango en todo el panel (también en las ventanas de SweetAlert)
instalarLimitesFecha();
createRoot(document.getElementById('raiz')).render(<StrictMode><App /></StrictMode>);
