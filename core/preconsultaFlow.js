/**
 * Reglas puras del cuestionario adaptativo de pre-consulta.
 *
 * Este archivo no renderiza nada ni emite diagnósticos. Define qué pasos necesita
 * cada paciente, qué campos mínimos hacen interpretable una respuesta y cuándo el
 * portal debe mostrar una orientación de seguridad inmediata.
 */

import { validarEntrevista } from './entrevista.js';
import { esSeguimiento, seguimientoBreve, validarSeguimiento } from './seguimiento.js';
import { validarDomicilio } from './domicilio.js';
// 2026.10.1: cuestionarios validados PHQ-9 (siempre) y CSI-Sp (con dolor pélvico).
export const FORMULARIO_VERSION = '2026.11.3';

export const TEMAS_CONSULTA = [
  { id: 'control', etiqueta: 'Revisión o chequeo ginecológico' },
  { id: 'sangrado', etiqueta: 'Sangrado o cambios en la menstruación' },
  { id: 'dolor', etiqueta: 'Dolor pélvico o cólicos' },
  { id: 'ciclos', etiqueta: 'Ciclos irregulares, acné o vello' },
  { id: 'climaterio', etiqueta: 'Bochornos, sueño o menopausia' },
  { id: 'anticoncepcion', etiqueta: 'Anticoncepción' },
  { id: 'fertilidad', etiqueta: 'Fertilidad o búsqueda de embarazo' },
  { id: 'urinario', etiqueta: 'Orina, urgencia o escapes' },
  { id: 'intimidad', etiqueta: 'Sequedad, dolor o salud sexual' },
  { id: 'mama', etiqueta: 'Molestia o revisión de mama' },
  { id: 'metabolico', etiqueta: 'Peso, metabolismo o riesgo cardiovascular' },
  { id: 'osea', etiqueta: 'Huesos, osteoporosis o fracturas' },
  { id: 'cervical', etiqueta: 'VPH, Papanicolaou o resultado alterado' },
  { id: 'vulvar', etiqueta: 'Flujo, comezón o cambios en la vulva' },
  { id: 'piso-pelvico', etiqueta: 'Bulto vaginal, presión o dificultad para vaciar' },
  { id: 'otro', etiqueta: 'Otro motivo' },
];

export const MRS_IDS = [
  'mrs_bochornos', 'mrs_cardiaco', 'mrs_sueno', 'mrs_musculo',
  'mrs_animo', 'mrs_irritable', 'mrs_ansiedad', 'mrs_agotamiento',
  'mrs_sexual', 'mrs_vejiga', 'mrs_sequedad',
];

export const SENAL_NINGUNA = 'ninguna';
export const OPCION_NINGUNA = 'ninguna';

const PASO_TEMA = {
  sangrado: { id: 'sangrado', titulo: 'Tu sangrado' },
  dolor: { id: 'dolor', titulo: 'Tu dolor' },
  ciclos: { id: 'ciclos', titulo: 'Tus ciclos' },
  climaterio: { id: 'climaterio', titulo: 'Síntomas de climaterio' },
  urinario: { id: 'urinario', titulo: 'Salud urinaria' },
  intimidad: { id: 'intimidad', titulo: 'Salud íntima' },
  mama: { id: 'mama', titulo: 'Salud mamaria' },
  cervical: { id: 'cervical', titulo: 'Tus resultados cervicales' },
  vulvar: { id: 'vulvar', titulo: 'Molestias vaginales y vulvares' },
  metabolico: { id: 'metabolico', titulo: 'Tu salud metabólica' },
  osea: { id: 'osea', titulo: 'Tu salud ósea' },
  'piso-pelvico': { id: 'piso-pelvico', titulo: 'Tu piso pélvico' },
};

const ETAPAS_NO_OBSTETRICAS = new Set([
  'menstrua_regular', 'menstrua_irregular', 'sin_regla_menos_12m',
  'menopausia', 'sin_regla_12m', 'histerectomia', 'no_se',
]);
function lista(valor) {
  return Array.isArray(valor) ? valor : [];
}

export function senalFuerzaDolor(hc = {}) {
  return lista(hc.senalesUrgencia).some((id) => [
    'dolor_subito_intenso', 'dolor_hombro', 'fiebre_dolor',
  ].includes(id));
}

export function senalFuerzaSangrado(hc = {}) {
  return lista(hc.senalesUrgencia).includes('sangrado_abundante');
}

/** Quita respuestas que pertenecen a módulos que la paciente desmarcó.
 * Se aplica otra vez al enviar para cubrir borradores de versiones anteriores. */
export function filtrarHistoriaActiva(hc = {}) {
  const limpia = { ...hc };
  const temas = lista(limpia.temasConsulta).filter((tema) => tema !== 'embarazo');
  limpia.temasConsulta = temas;
  // El antiguo formulario usaba este ID solo por llevar 12 meses sin regla.
  // Al retomar un borrador se pide la causa; no se modifica la respuesta guardada.
  if (limpia.etapaReproductiva === 'menopausia') limpia.etapaReproductiva = 'sin_regla_12m';

  // La práctica no ofrece atención obstétrica. Se limpian datos de borradores
  // creados antes de retirar esa ruta, sin perder antecedentes obstétricos previos.
  if (['embarazada', 'posparto'].includes(limpia.etapaReproductiva)) {
    limpia.etapaReproductiva = null;
  }
  limpia.posibleEmbarazo = null;
  if (limpia.objetivoReproductivo === 'embarazada') limpia.objetivoReproductivo = null;
  limpia.senalesMaternas = [];
  limpia.semanasEmbarazo = null;
  limpia.semanasPosparto = null;
  limpia.lactancia = null;

  if (!temas.includes('sangrado') && !senalFuerzaSangrado(limpia)) {
    limpia.sangrado = false;
    limpia.sangradoTipos = [];
    limpia.sangradoAhora = null;
    limpia.sangradoDuracionDias = null;
    limpia.sangradoDesde = '';
  }
  if (!temas.includes('urinario')) {
    limpia.sintomasUrinarios = [];
    limpia.urinarioDetalle = '';
    limpia.escapesOrina = false;
  }
  if (!temas.includes('intimidad')) limpia.molestiasIntimas = [];
  if (!temas.includes('mama')) {
    limpia.sintomasMama = [];
    limpia.mamaDetalle = '';
  }
  if (!temas.includes('ciclos')) {
    limpia.cambiosAndrogenicos = [];
    limpia.acne = false;
    limpia.hirsutismo = false;
    limpia.caidaCabello = false;
    limpia.diasEntreReglas = null;
  }
  if (!temas.some((tema) => ['anticoncepcion', 'fertilidad'].includes(tema))) {
    limpia.objetivoReproductivo = null;
    limpia.mesesBuscandoEmbarazo = null;
  }
  return limpia;
}

export function digitosTelefono(valor) {
  return String(valor || '').replace(/\D/g, '');
}

/** Convierte un teléfono mexicano a sus diez dígitos. Rechaza números de otros
 * países para que el ERP nunca los trunque y los confunda con una paciente local. */
export function normalizarTelefonoMexicano(valor) {
  const digitos = digitosTelefono(valor);
  if (digitos.length === 10) return digitos;
  if (digitos.length === 12 && digitos.startsWith('52')) return digitos.slice(2);
  // Prefijo móvil mexicano antiguo +521, todavía presente en algunas agendas.
  if (digitos.length === 13 && digitos.startsWith('521')) return digitos.slice(3);
  return '';
}

export function telefonoValido(valor) {
  return normalizarTelefonoMexicano(valor).length === 10;
}

export function correoValido(valor) {
  const correo = String(valor || '').trim();
  return !correo || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo);
}

/** Alterna una opción múltiple y hace mutuamente exclusiva la opción "ninguna". */
export function alternarOpcion(actual, id, exclusiva = OPCION_NINGUNA) {
  const valores = lista(actual);
  if (id === exclusiva) return valores.includes(exclusiva) ? [] : [exclusiva];
  const sinExclusiva = valores.filter((x) => x !== exclusiva);
  return sinExclusiva.includes(id)
    ? sinExclusiva.filter((x) => x !== id)
    : [...sinExclusiva, id];
}

export function mrsRespondidos(mrs) {
  const datos = mrs || {};
  return MRS_IDS.filter((id) => {
    if (typeof datos[id] !== 'number') return false;
    const n = Number(datos[id]);
    return Number.isInteger(n) && n >= 0 && n <= 4;
  }).length;
}

export function mrsCompleta(mrs) {
  return mrsRespondidos(mrs) === MRS_IDS.length;
}

export function hayProfundizaciones(tamizaje) {
  const ar = tamizaje || {};
  const mrs = ar.mrs || {};
  const dolor = ar.dolor || {};
  const hc = ar.hc || {};
  const temas = lista(hc.temasConsulta);
  return (
    dolor.tiene === true
    || hc.reglasRegulares === false
    || hc.acne === true
    || hc.hirsutismo === true
    || hc.caidaCabello === true
    || lista(hc.sintomasUrinarios).includes('escapes')
    || temas.includes('intimidad')
    || Number(mrs.mrs_vejiga) >= 2
    || Number(mrs.mrs_sequedad) >= 2
    || Number(mrs.mrs_sexual) >= 2
  );
}

/**
 * Pasos visibles. Los módulos por tema se agregan solo si la paciente los eligió;
 * las profundizaciones, solo si una respuesta concreta las justifica.
 */
export function pasosPara({ hc, mrs, dolor } = {}) {
  const historia = hc || {};
  const temas = lista(historia.temasConsulta);
  const pasos = [
    { id: 'inicio', titulo: 'Tus datos' },
    { id: 'motivo', titulo: 'Tu consulta' },
    { id: 'seguridad', titulo: 'Primero, tu seguridad' },
    { id: 'contexto', titulo: 'Tu etapa actual' },
  ];

  if (esSeguimiento(historia)) {
    pasos.push({ id: 'seguimiento', titulo: 'Cómo sigues' });
    if (seguimientoBreve(historia)) {
      if (temas.includes('climaterio') && historia.seguimientoActual?.repetirMrs === true) {
        pasos.push(PASO_TEMA.climaterio);
      }
      pasos.push({ id: 'envio', titulo: 'Revisar y enviar' });
      return pasos;
    }
  }

  Object.keys(PASO_TEMA).forEach((tema) => {
    const forzado = (tema === 'dolor' && senalFuerzaDolor(historia))
      || (tema === 'sangrado' && senalFuerzaSangrado(historia));
    if (temas.includes(tema) || forzado) pasos.push(PASO_TEMA[tema]);
  });

  if (temas.some((t) => ['anticoncepcion', 'fertilidad'].includes(t))) {
    pasos.push({ id: 'plan-reproductivo', titulo: 'Plan reproductivo' });
  }
  if (hayProfundizaciones({ hc: historia, mrs, dolor })) {
    pasos.push({ id: 'profundizaciones', titulo: 'Preguntas específicas' });
  }

  pasos.push(
    { id: 'antecedentes', titulo: 'Tu salud general' },
    { id: 'historia', titulo: 'Historia y medicamentos' },
    { id: 'prevencion', titulo: 'Estudios preventivos' },
    { id: 'envio', titulo: 'Revisar y enviar' },
  );
  return pasos;
}

/** Convierte el contenedor de escalas profundas en una etapa por escala. Así una
 * paciente nunca recibe varias escalas largas amontonadas en la misma pantalla. */
export function expandirPasosProfundos(pasos = [], sugeridas = []) {
  return pasos.flatMap((paso) => {
    if (paso.id !== 'profundizaciones') return [paso];
    return sugeridas.map((profundizacion) => ({
      id: `profundizacion:${profundizacion.id}`,
      titulo: profundizacion.titulo,
      profundoId: profundizacion.id,
    }));
  });
}

export const GRUPOS_PASOS = ['Tu consulta', 'Seguridad y contexto', 'Tus molestias', 'Tu historia', 'Revisión y estudios'];
export function grupoPaso(id) {
  if (['inicio', 'motivo'].includes(id)) return 0;
  if (['seguridad', 'contexto'].includes(id)) return 1;
  if (['antecedentes', 'historia', 'prevencion'].includes(id)) return 3;
  return id === 'envio' ? 4 : 2;
}
/** Avance del recorrido, no porcentaje de respuestas ni confirmación de envío. */
export function porcentajePaso(id, pasos = []) {
  const indice = pasos.findIndex(p => p.id === id);
  if (indice < 0) return 0;
  return Math.round(95 * indice / Math.max(1, pasos.length - 1));
}

function error(mensaje, campo) {
  return { ok: false, mensaje, campo };
}

export function validarPaso(id, { demografia, hc, mrs, dolor } = {}) {
  const dem = demografia || {};
  const historia = hc || {};
  const temas = lista(historia.temasConsulta);
  const entrevista = validarEntrevista(id, historia);
  if (!entrevista.ok) return entrevista;

  if (id === 'inicio') {
    if (!String(dem.nombre || '').trim()) return error('Escribe tu nombre para poder identificar tu cuestionario.', 'nombre');
    const edad = Number(dem.edad);
    if (!Number.isInteger(edad) || edad < 1 || edad > 110) return error('Escribe una edad válida.', 'edad');
    if (!telefonoValido(historia.telefono)) return error('Escribe un teléfono mexicano válido de 10 dígitos; puedes incluir +52.', 'telefono');
    if (!correoValido(historia.correo)) return error('Revisa el formato de tu correo electrónico.', 'correo');
    if (esSeguimiento(historia) && historia.numeroExpediente && !/^[1-9][0-9]{0,17}$/.test(String(historia.numeroExpediente).trim())) return error('Escribe el número de expediente sin espacios o déjalo vacío si no lo conoces.', 'numeroExpediente');
    const domicilio = validarDomicilio(historia, { requerido: !esSeguimiento(historia) });
    if (!domicilio.ok) return domicilio;
  }

  if (id === 'motivo') {
    if (!String(historia.motivo || '').trim()) return error('Cuéntanos brevemente qué te gustaría resolver.', 'motivo');
    if (!temas.length) return error('Elige al menos un tema para adaptar las siguientes preguntas.', 'temasConsulta');
  }

  if (id === 'seguimiento') return validarSeguimiento(historia);

  if (id === 'seguridad') {
    if (!lista(historia.senalesUrgencia).length) {
      return error('Marca si tienes alguna señal de alarma o elige “Ninguna de estas”.', 'senalesUrgencia');
    }
  }

  if (id === 'contexto') {
    if (!ETAPAS_NO_OBSTETRICAS.has(historia.etapaReproductiva)) {
      return error('Elige la opción que mejor describe tu etapa actual.', 'etapaReproductiva');
    }
    if (historia.edadMenopausiaReportada != null && dem.edad != null && historia.edadMenopausiaReportada > Number(dem.edad)) return error('La edad de menopausia no puede ser mayor que tu edad actual.', 'edadMenopausiaReportada');
  }

  if (id === 'sangrado' && !lista(historia.sangradoTipos).length) {
    return error('Elige cuál cambio de sangrado has notado.', 'sangradoTipos');
  }

  if (id === 'dolor') {
    const intensidad = Number((dolor || {}).intensidad);
    if (typeof dolor?.intensidad !== 'number' || !Number.isInteger(intensidad) || intensidad < 0 || intensidad > 10) {
      return error('Marca la intensidad de tu dolor de 0 a 10.', 'dolorIntensidad');
    }
    if (!(dolor || {}).inicio) return error('Indica cómo comenzó el dolor.', 'dolorInicio');
  }

  if (id === 'climaterio' && !mrsCompleta(mrs)) {
    return error('Responde los 11 síntomas para que la escala pueda interpretarse correctamente.', 'mrs');
  }

  if (id === 'ciclos' && historia.reglasRegulares == null) {
    return error('Indica si tus ciclos suelen ser regulares.', 'reglasRegulares');
  }

  if (id === 'urinario' && !lista(historia.sintomasUrinarios).length) {
    return error('Marca qué molestia urinaria presentas o elige “Ninguna actualmente”.', 'sintomasUrinarios');
  }

  if (id === 'intimidad' && !lista(historia.molestiasIntimas).length) {
    return error('Marca qué te gustaría revisar o elige “Prefiero no responder”.', 'molestiasIntimas');
  }

  if (id === 'mama' && !lista(historia.sintomasMama).length) {
    return error('Marca qué has notado o elige “Ninguna molestia actual”.', 'sintomasMama');
  }

  if (id === 'plan-reproductivo' && !historia.objetivoReproductivo) {
    return error('Elige qué te gustaría respecto a un embarazo en este momento.', 'objetivoReproductivo');
  }

  if (
    id === 'antecedentes'
    && (
      historia.antecedentesRevisados !== true
      || !lista(historia.antecedentesSeleccionados).length
    )
  ) {
    return error('Revisa los antecedentes y confirma tu respuesta, aunque no tengas ninguno.', 'antecedentes');
  }

  return { ok: true };
}

export function alertaUrgente({ hc, dolor } = {}) {
  const historia = hc || {};
  const senales = lista(historia.senalesUrgencia).filter((x) => x !== SENAL_NINGUNA);
  const dolorImportante = senales.includes('dolor_subito_intenso')
    || Number((dolor || {}).intensidad) >= 9;
  const sangrado = senales.includes('sangrado_abundante');
  const inestabilidad = senales.some((x) => [
    'desmayo_mareo', 'dificultad_respirar', 'dolor_hombro',
  ].includes(x));
  const infeccion = senales.includes('fiebre_dolor');
  return {
    urgente: dolorImportante || sangrado || inestabilidad || infeccion,
    embarazoConSintomas: false,
    saludMental: false,
    senales,
    senalesMaternas: [],
  };
}
