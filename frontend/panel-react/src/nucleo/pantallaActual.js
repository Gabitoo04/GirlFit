// Pantalla (módulo) que se está mostrando: Contenido la entrega y la cabecera (Pagina) la usa para poner arriba el
// nombre de su grupo del menú ("Ventas", "Recepción"...), como en el prototipo de Claude Design.
import { createContext, useContext } from 'react';
import { MODULOS } from './modulos';

import { marca } from './marca';
export const PantallaActual = createContext(null);
export function useGrupoActual() {
  const pantalla = useContext(PantallaActual);
  return (pantalla && MODULOS[pantalla] && MODULOS[pantalla].grupo) || marca();
}
export const usePantallaActual = () => useContext(PantallaActual);
