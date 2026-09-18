// Plantillas de rutina basadas en la evidencia:
// - Frecuencia 2-3x por músculo/semana (mejor que 1x a igualdad de volumen).
// - Volumen ~10-20 series por músculo/semana; ~6-8 por sesión.
// - Enfoque en básicos compuestos y sobrecarga progresiva.
// Los nombres de ejercicios coinciden EXACTAMENTE con el catálogo
// (src/data/ejercicios.json): así el ejercicio creado enlaza con su ficha.
// diaSemana: 1=Lunes … 7=Domingo.

const PLANTILLAS = [
  {
    id: "full-body",
    nombre: "Full-body 3 días",
    nivel: "Principiante",
    resumen: "Todo el cuerpo, 3 veces por semana (L·X·V).",
    porque: "Máxima frecuencia: cada músculo se entrena 3×/semana, lo que la ciencia asocia a mejor progreso para quien empieza.",
    dias: [
      {
        diaSemana: 1,
        musculos: [
          { nombre: "Cuádriceps", ejercicios: ["Sentadilla con barra"] },
          { nombre: "Pecho", ejercicios: ["Press de banca con barra"] },
          { nombre: "Espalda", ejercicios: ["Remo inclinado con barra"] },
          { nombre: "Hombros", ejercicios: ["Press militar de pie con barra"] },
          { nombre: "Bíceps", ejercicios: ["Curl con barra"] },
          { nombre: "Tríceps", ejercicios: ["Extensión de tríceps en polea alta"] },
          { nombre: "Abdominales", ejercicios: ["Plancha frontal"] },
        ],
      },
      {
        diaSemana: 3,
        musculos: [
          { nombre: "Cuádriceps", ejercicios: ["Prensa de piernas 45°"] },
          { nombre: "Pecho", ejercicios: ["Press inclinado con mancuernas"] },
          { nombre: "Espalda", ejercicios: ["Jalón al pecho en polea"] },
          { nombre: "Hombros", ejercicios: ["Elevaciones laterales con mancuernas"] },
          { nombre: "Bíceps", ejercicios: ["Curl martillo con mancuernas"] },
          { nombre: "Tríceps", ejercicios: ["Fondos de tríceps en paralelas"] },
          { nombre: "Abdominales", ejercicios: ["Elevación de piernas colgado"] },
        ],
      },
      {
        diaSemana: 5,
        musculos: [
          { nombre: "Cuádriceps", ejercicios: ["Zancadas con mancuernas"] },
          { nombre: "Pecho", ejercicios: ["Aperturas con mancuernas"] },
          { nombre: "Espalda", ejercicios: ["Dominadas"] },
          { nombre: "Hombros", ejercicios: ["Press Arnold con mancuernas"] },
          { nombre: "Bíceps", ejercicios: ["Curl inclinado con mancuernas"] },
          { nombre: "Tríceps", ejercicios: ["Extensión de tríceps sobre la cabeza con cuerda en polea"] },
          { nombre: "Abdominales", ejercicios: ["Crunch de rodillas en polea"] },
        ],
      },
    ],
  },

  {
    id: "torso-pierna",
    nombre: "Torso / Pierna 4 días",
    nivel: "Intermedio",
    resumen: "Torso (L·J) y Pierna (M·V).",
    porque: "Cada músculo 2×/semana con más volumen que full-body; gran relación resultado/tiempo.",
    dias: [
      {
        diaSemana: 1,
        musculos: [
          { nombre: "Pecho", ejercicios: ["Press de banca con barra", "Press inclinado con mancuernas"] },
          { nombre: "Espalda", ejercicios: ["Remo inclinado con barra", "Jalón al pecho en polea"] },
          { nombre: "Hombros", ejercicios: ["Press militar de pie con barra"] },
          { nombre: "Bíceps", ejercicios: ["Curl con barra"] },
          { nombre: "Tríceps", ejercicios: ["Extensión de tríceps en polea alta"] },
        ],
      },
      {
        diaSemana: 4,
        musculos: [
          { nombre: "Pecho", ejercicios: ["Aperturas con mancuernas", "Fondos de tríceps en paralelas"] },
          { nombre: "Espalda", ejercicios: ["Dominadas", "Remo sentado en polea"] },
          { nombre: "Hombros", ejercicios: ["Elevaciones laterales con mancuernas", "Aperturas posteriores con mancuernas (pájaro)"] },
          { nombre: "Bíceps", ejercicios: ["Curl martillo con mancuernas"] },
          { nombre: "Tríceps", ejercicios: ["Press francés de pie con barra Z"] },
        ],
      },
      {
        diaSemana: 2,
        musculos: [
          { nombre: "Cuádriceps", ejercicios: ["Sentadilla con barra", "Prensa de piernas 45°"] },
          { nombre: "Femorales", ejercicios: ["Curl femoral tumbado en máquina"] },
          { nombre: "Gemelos", ejercicios: ["Elevación de gemelos de pie en máquina"] },
          { nombre: "Abdominales", ejercicios: ["Plancha frontal"] },
        ],
      },
      {
        diaSemana: 5,
        musculos: [
          { nombre: "Femorales", ejercicios: ["Peso muerto rumano con barra"] },
          { nombre: "Cuádriceps", ejercicios: ["Extensión de cuádriceps en máquina", "Zancadas con mancuernas"] },
          { nombre: "Glúteos", ejercicios: ["Puente de glúteos con barra"] },
          { nombre: "Gemelos", ejercicios: ["Elevación de gemelos sentado en máquina"] },
          { nombre: "Abdominales", ejercicios: ["Crunch de rodillas en polea"] },
        ],
      },
    ],
  },

  {
    id: "ppl",
    nombre: "Empuje / Tirón / Pierna 6 días",
    nivel: "Avanzado",
    resumen: "Empuje (L·J), Tirón (M·V), Pierna (X·S).",
    porque: "Alto volumen con cada músculo 2×/semana. Para quien ya tiene base y puede recuperar 6 días.",
    dias: [
      {
        diaSemana: 1,
        musculos: [
          { nombre: "Pecho", ejercicios: ["Press de banca con barra", "Press inclinado con mancuernas"] },
          { nombre: "Hombros", ejercicios: ["Press militar de pie con barra", "Elevaciones laterales con mancuernas"] },
          { nombre: "Tríceps", ejercicios: ["Extensión de tríceps en polea alta"] },
        ],
      },
      {
        diaSemana: 4,
        musculos: [
          { nombre: "Pecho", ejercicios: ["Press inclinado con barra", "Aperturas con mancuernas"] },
          { nombre: "Hombros", ejercicios: ["Press de hombros sentado con mancuernas", "Elevaciones laterales con mancuernas"] },
          { nombre: "Tríceps", ejercicios: ["Fondos de tríceps en paralelas"] },
        ],
      },
      {
        diaSemana: 2,
        musculos: [
          { nombre: "Espalda", ejercicios: ["Peso muerto con barra", "Dominadas", "Remo inclinado con barra"] },
          { nombre: "Bíceps", ejercicios: ["Curl con barra"] },
          { nombre: "Trapecios", ejercicios: ["Encogimientos de hombros con barra"] },
        ],
      },
      {
        diaSemana: 5,
        musculos: [
          { nombre: "Espalda", ejercicios: ["Jalón al pecho en polea", "Remo sentado en polea"] },
          { nombre: "Bíceps", ejercicios: ["Curl martillo con mancuernas", "Curl inclinado con mancuernas"] },
          { nombre: "Trapecios", ejercicios: ["Encogimientos de hombros con mancuernas"] },
        ],
      },
      {
        diaSemana: 3,
        musculos: [
          { nombre: "Cuádriceps", ejercicios: ["Sentadilla con barra", "Prensa de piernas 45°"] },
          { nombre: "Femorales", ejercicios: ["Curl femoral tumbado en máquina"] },
          { nombre: "Gemelos", ejercicios: ["Elevación de gemelos de pie en máquina"] },
          { nombre: "Abdominales", ejercicios: ["Plancha frontal"] },
        ],
      },
      {
        diaSemana: 6,
        musculos: [
          { nombre: "Femorales", ejercicios: ["Peso muerto rumano con barra"] },
          { nombre: "Cuádriceps", ejercicios: ["Extensión de cuádriceps en máquina", "Zancadas con mancuernas"] },
          { nombre: "Glúteos", ejercicios: ["Puente de glúteos con barra"] },
          { nombre: "Gemelos", ejercicios: ["Elevación de gemelos sentado en máquina"] },
        ],
      },
    ],
  },
];

function plantillaPorId(id) {
  return PLANTILLAS.find((p) => p.id === id) ?? null;
}

window.PLANTILLAS = PLANTILLAS;
