import { usarPlantilla } from "../../../../controllers/controladorPlantillas.js";
import { manejar } from "../../../../lib/respuestas.js";

export const POST = manejar(usarPlantilla);
