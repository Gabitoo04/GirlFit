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
  {
    id: "gluteos-piernas",
    nombre: "Glúteos y piernas 3 días",
    nivel: "Intermedio",
    resumen: "Dos días de tren inferior (glúteos, piernas y femorales) y uno de torso (L·X·V).",
    porque: "Glúteos y piernas se entrenan 2×/semana con ejercicios distintos (sentadilla y prensa; peso muerto rumano y subidas), sin descuidar espalda, hombros y core.",
    dias: [
      {
        diaSemana: 1,
        musculos: [
          { nombre: "Glúteos", ejercicios: ["Sentadilla con barra", "Puente de glúteos con barra", "Zancadas con mancuernas", "Prensa de piernas 45°"] },
          { nombre: "Cuádriceps", ejercicios: ["Extensión de cuádriceps en máquina"] },
          { nombre: "Gemelos", ejercicios: ["Elevación de gemelos de pie en máquina"] },
        ],
      },
      {
        diaSemana: 3,
        musculos: [
          { nombre: "Dorsales", ejercicios: ["Jalón al pecho en polea"] },
          { nombre: "Pecho", ejercicios: ["Press inclinado con mancuernas"] },
          { nombre: "Espalda", ejercicios: ["Remo sentado en polea"] },
          { nombre: "Hombros", ejercicios: ["Elevaciones laterales con mancuernas"] },
          { nombre: "Abdominales", ejercicios: ["Plancha frontal"] },
        ],
      },
      {
        diaSemana: 5,
        musculos: [
          { nombre: "Glúteos", ejercicios: ["Peso muerto rumano con barra", "Subida al cajón con mancuernas", "Zancadas hacia atrás con mancuernas", "Caminata (monster)", "Puente (pelvic tilt into)"] },
          { nombre: "Femorales", ejercicios: ["Curl femoral tumbado en máquina"] },
        ],
      },
    ],
  },
  {
    id: "tonificacion-mancuernas",
    nombre: "Tonificación con mancuernas 3 días",
    nivel: "Principiante",
    resumen: "Todo el cuerpo con mancuernas y peso corporal, 3 veces por semana (L·X·V).",
    porque: "Solo mancuernas: fácil de aprender y de ajustar el peso. Cada músculo se trabaja 3×/semana con ejercicios variados.",
    dias: [
      {
        diaSemana: 1,
        musculos: [
          { nombre: "Glúteos", ejercicios: ["Sentadilla con mancuernas"] },
          { nombre: "Pecho", ejercicios: ["Press de banca con mancuernas"] },
          { nombre: "Espalda", ejercicios: ["Remo inclinado con mancuernas · variante 2"] },
          { nombre: "Hombros", ejercicios: ["Press de hombros sentado con mancuernas"] },
          { nombre: "Bíceps", ejercicios: ["Curl martillo con mancuernas"] },
          { nombre: "Abdominales", ejercicios: ["Dead bug"] },
        ],
      },
      {
        diaSemana: 3,
        musculos: [
          { nombre: "Glúteos", ejercicios: ["Zancadas hacia atrás con mancuernas"] },
          { nombre: "Pecho", ejercicios: ["Flexiones inclinadas", "Aperturas con mancuernas"] },
          { nombre: "Hombros", ejercicios: ["Elevaciones frontales con mancuernas"] },
          { nombre: "Tríceps", ejercicios: ["Extensión de tríceps de pie con mancuernas"] },
          { nombre: "Abdominales", ejercicios: ["Crunch inverso"] },
        ],
      },
      {
        diaSemana: 5,
        musculos: [
          { nombre: "Glúteos", ejercicios: ["Sentadilla con mancuernas en banco", "Subida al cajón con mancuernas"] },
          { nombre: "Pecho", ejercicios: ["Press inclinado con mancuernas"] },
          { nombre: "Hombros", ejercicios: ["Elevaciones laterales con mancuernas"] },
          { nombre: "Bíceps", ejercicios: ["Curl sentado con mancuernas"] },
          { nombre: "Abdominales", ejercicios: ["Giro ruso"] },
        ],
      },
    ],
  },
  {
    id: "peso-corporal",
    nombre: "Peso corporal 3 días",
    nivel: "Principiante",
    resumen: "Sin máquinas ni pesas: ideal para empezar o entrenar en casa (L·X·V).",
    porque: "Aprende los movimientos básicos con tu propio peso antes de sumar carga; mejora la técnica, la resistencia y el core.",
    dias: [
      {
        diaSemana: 1,
        musculos: [
          { nombre: "Cuádriceps", ejercicios: ["Sentadilla en tijera"] },
          { nombre: "Pecho", ejercicios: ["Flexiones inclinadas"] },
          { nombre: "Glúteos", ejercicios: ["Puente (pelvic tilt into)"] },
          { nombre: "Abdominales", ejercicios: ["Plancha frontal", "Bicicleta al aire"] },
        ],
      },
      {
        diaSemana: 3,
        musculos: [
          { nombre: "Abdominales", ejercicios: ["Oruga", "Dead bug", "Encogimiento cruzado", "Crunch inverso"] },
          { nombre: "Cardio", ejercicios: ["Salto hombre (star)"] },
          { nombre: "Gemelos", ejercicios: ["Elevación de pantorrilla de pie en un (staircase)"] },
        ],
      },
      {
        diaSemana: 5,
        musculos: [
          { nombre: "Cuádriceps", ejercicios: ["Sentadilla en tijera"] },
          { nombre: "Pecho", ejercicios: ["Flexiones inclinadas"] },
          { nombre: "Glúteos", ejercicios: ["Caminata (monster)", "Patadas (flutter)"] },
          { nombre: "Abdominales", ejercicios: ["Plancha frontal", "Giro ruso"] },
        ],
      },
    ],
  },
  {
    id: "abdomen-core",
    nombre: "Abdomen y core 2 días",
    nivel: "Todos",
    resumen: "Complemento de abdomen y core para los días libres (Ma·J).",
    porque: "Un core fuerte protege la espalda y mejora todos los demás ejercicios. Combínalo con cualquier otra plantilla.",
    dias: [
      {
        diaSemana: 2,
        musculos: [
          { nombre: "Abdominales", ejercicios: ["Plancha frontal", "Dead bug", "Crunch inverso", "Giro ruso", "Encogimientos de oblicuos en el suelo"] },
        ],
      },
      {
        diaSemana: 4,
        musculos: [
          { nombre: "Abdominales", ejercicios: ["Elevación de piernas tumbado en banco", "Encogimiento en balón de estabilidad", "Crunch de rodillas en polea", "Lateral con mancuernas", "Bicicleta al aire"] },
        ],
      },
    ],
  },
];

function plantillaPorId(id) {
  return PLANTILLAS.find((p) => p.id === id) ?? null;
}

window.PLANTILLAS = PLANTILLAS;
