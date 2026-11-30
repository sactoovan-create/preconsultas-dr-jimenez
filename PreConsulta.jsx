import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, LoaderCircle, Send, ClipboardList, ShieldCheck, HeartPulse, History, Paperclip, Save } from 'lucide-react';
import { ENTREVISTA_VERSION, limpiarEntrevista } from './core/entrevista.js';
import Seguimiento, { MedidaSeguimiento } from './paciente/Seguimiento.jsx';
import { aplicarPrioridadIntima, esSeguimiento, intervaloYaReportado, PREGUNTA_PROBLEMA, seguimientoBreve, temaPrincipal } from './core/seguimiento.js';
import EntrevistaDirigida from './paciente/EntrevistaDirigida.jsx';
import AreaClinica from './core/AreaClinica.jsx';
import { estiloArea } from './core/areasClinicas.js';
import RevisionPreconsulta from './paciente/RevisionPreconsulta.jsx';
import { usePaciente } from './core/PacienteContext.jsx';
import {
  alertaUrgente,
  expandirPasosProfundos,
  filtrarHistoriaActiva,
  FORMULARIO_VERSION,
  GRUPOS_PASOS,
  grupoPaso,
  normalizarTelefonoMexicano,
  pasosPara,
  porcentajePaso,
  senalFuerzaDolor,
  senalFuerzaSangrado,
  TEMAS_CONSULTA,
  validarPaso,
} from './core/preconsultaFlow.js';
import {
  filtrarProfundizacionesActivas,
  profundizacionesSugeridas,
} from './core/profundos/index.js';
import Profundizaciones from './paciente/Profundizaciones.jsx';
import {
  combinarAlertaSeguridad,
  cuestionariosParaEnviar,
  cuestionariosSugeridos,
  esPasoCuestionario,
  insertarPasosCuestionarios,
  recordatorioCuestionario,
} from './core/cuestionarios/index.js';
import CuestionarioValidado, { AvisoCrisisPhq9 } from './paciente/CuestionariosValidados.jsx';
import {
  CampoNumero,
  CampoTexto,
  CampoSelect,
  EscalaNumerica,
  GrupoMultiple,
  GrupoOpciones,
} from './paciente/CamposPreconsulta.jsx';
import './PreConsulta.css';
import { atribucionDesdeEnlace, normalizarAtribucion, validarAtribucion, CANALES_RESERVA, FUENTES_DECLARADAS } from './core/atribucion.js';
import { OPCIONES_ENTIDADES_FEDERATIVAS, limpiarEntradaCp, normalizarDomicilio, tieneDatosDomicilio } from './core/domicilio.js';

const MRS = [
  ['mrs_bochornos', 'Bochornos o sudoraciones repentinas'],
  ['mrs_cardiaco', 'Palpitaciones o sensación de latidos fuertes'],
  ['mrs_sueno', 'Dificultad para dormir'],
  ['mrs_musculo', 'Dolores de músculos o articulaciones'],
  ['mrs_animo', 'Sentirte triste o desanimada'],
  ['mrs_irritable', 'Irritabilidad o cambios de humor'],
  ['mrs_ansiedad', 'Nerviosismo o ansiedad'],
  ['mrs_agotamiento', 'Cansancio físico o mental'],
  ['mrs_sexual', 'Cambios o molestias en tu vida sexual'],
  ['mrs_vejiga', 'Molestias al orinar o para controlar la orina'],
  ['mrs_sequedad', 'Sequedad vaginal'],
];
const ESCALA_MRS = ['Nada', 'Leve', 'Moderado', 'Intenso', 'Muy intenso'];

const ETAPAS = [
  { valor: 'menstrua_regular', etiqueta: 'Tengo menstruaciones regulares' },
  { valor: 'menstrua_irregular', etiqueta: 'Mis menstruaciones son irregulares' },
  { valor: 'sin_regla_menos_12m', etiqueta: 'No menstruo desde hace menos de 12 meses' },
  { valor: 'sin_regla_12m', etiqueta: 'No menstruo desde hace 12 meses o más' },
  { valor: 'histerectomia', etiqueta: 'Me retiraron la matriz (histerectomía)' },
  { valor: 'no_se', etiqueta: 'No estoy segura' },
];

const SENALES_URGENCIA = [
  { id: 'dolor_subito_intenso', etiqueta: 'Dolor súbito o muy intenso en abdomen o pelvis' },
  { id: 'sangrado_abundante', etiqueta: 'Sangrado que empapa una toalla o tampón cada hora durante 2 horas o más' },
  { id: 'desmayo_mareo', etiqueta: 'Desmayo, mareo intenso o debilidad marcada' },
  { id: 'dolor_hombro', etiqueta: 'Dolor en el hombro junto con dolor abdominal o sangrado' },
  { id: 'dificultad_respirar', etiqueta: 'Dificultad para respirar o dolor en el pecho' },
  { id: 'fiebre_dolor', etiqueta: 'Fiebre junto con dolor pélvico intenso' },
  { id: 'ninguna', etiqueta: 'Ninguna de estas' },
];

const ANTECEDENTES = [
  ['diabetes', 'Diabetes'],
  ['hipertension', 'Presión alta'],
  ['tiroides', 'Problemas de tiroides'],
  ['corazon', 'Enfermedad del corazón o evento vascular cerebral'],
  ['trombosis', 'Trombosis o embolia'],
  ['migraña_aura', 'Migraña con aura'],
  ['hepatica', 'Enfermedad del hígado'],
  ['renal', 'Enfermedad del riñón'],
  ['cancer_mama', 'Cáncer de mama'],
  ['cancer_ginecologico', 'Cáncer de útero, cuello uterino u ovario'],
  ['osteoporosis', 'Osteoporosis o fractura por fragilidad'],
  ['ninguna', 'Ninguna de estas'],
];

const ANTECEDENTE_CAMPO = {
  diabetes: 'enfDiabetes',
  hipertension: 'enfHipertension',
  tiroides: 'enfTiroides',
  corazon: 'enfCorazon',
  trombosis: 'enfTrombosis',
  migraña_aura: 'migranaAura',
  hepatica: 'enfHepatica',
  renal: 'enfRenal',
  cancer_mama: 'cancerMamaPersonal',
  cancer_ginecologico: 'cancerGinecologicoPersonal',
  osteoporosis: 'enfOsteoporosis',
};

const BORRADOR = 'drj_preconsulta_borrador_v3';
const BORRADOR_VIGENCIA_MS = 4 * 60 * 60 * 1000;
function leerBorrador(ambito, folio) {
  try {
    const valor = JSON.parse(sessionStorage.getItem(BORRADOR) || 'null');
    if (!valor || Date.now() - Number(valor.guardadoEn || 0) > BORRADOR_VIGENCIA_MS) {
      sessionStorage.removeItem(BORRADOR);
      return null;
    }
    return (valor.ambito || '') === ambito && (!folio || !valor.folio || valor.folio === folio) ? valor : null;
  } catch (_) { return null; }
}
function guardarBorrador(valor) {
  try { sessionStorage.setItem(BORRADOR, JSON.stringify({ ...valor, guardadoEn: Date.now() })); } catch (_) { /* sin almacenamiento de sesión */ }
}
export function borrarBorrador(ambito, folio) {
  if (!leerBorrador(ambito, folio)) return;
  try { sessionStorage.removeItem(BORRADOR); } catch (_) { /* sin almacenamiento de sesión */ }
}

function avisoUrgenteTexto(alerta) {
  if (!alerta.urgente) return null;
  return (
    <div className="pc-urgente" role="alert">
      <b>Busca atención médica de urgencia ahora.</b>
      <p>Este formulario no se revisa continuamente y no sustituye una valoración urgente. No esperes una respuesta del consultorio para acudir a un servicio de urgencias.</p>
    </div>
  );
}

function EscalaMrs({ mrs, onChange }) {
  return (
    <div className="pc-mrs" id="mrs">
      {MRS.map(([id, texto]) => (
        <fieldset className="pc-mrs-fila" key={id}>
          <legend>{texto}</legend>
          <select
            className="pc-mrs-select"
            aria-label={texto}
            value={mrs[id] ?? ''}
            onChange={(e) => onChange(id, e.target.value === '' ? null : Number(e.target.value))}
          >
            <option value="">Selecciona una opción</option>
            {ESCALA_MRS.map((etiqueta, n) => (
              <option key={n} value={n}>{n} · {etiqueta}</option>
            ))}
          </select>
          <div className="pc-mrs-opciones">
            {ESCALA_MRS.map((etiqueta, n) => (
              <button
                type="button"
                key={n}
                className={mrs[id] === n ? 'on' : ''}
                aria-pressed={mrs[id] === n}
                aria-label={`${texto}: ${n}, ${etiqueta}`}
                onClick={() => onChange(id, n)}
              >
                <b>{n}</b><span>{etiqueta}</span>
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export default function PreConsulta({
  onEnviar,
  extraAntesDeEnviar = null,
  envioBloqueado = false,
  envioBloqueadoMensaje = 'Espera a que terminen de subir tus estudios para enviar.',
  estudiosEstado = null,
  borradorInicial = null,
  ambito = '',
  folio = null,
  onGuardarParaDespues = null,
  onBorradorCambio = null,
  guardandoParaDespues = false,
  enlaceContinuacion = '',
}) {
  const { paciente, actualizar, guardarAutoReporte } = usePaciente();
  const dem = paciente.demografia;
  const ar = paciente.autoReporte || {};
  const borradorRef = useRef(onEnviar ? (borradorInicial || leerBorrador(ambito, folio)) : null);
  const borrador = borradorRef.current;
  const [atribucion, setAtribucion] = useState(() => normalizarAtribucion(borrador?.atribucion || atribucionDesdeEnlace()));
  const [mrs, setMrs] = useState(() => ({ ...(ar.mrs || {}), ...(borrador?.mrs || {}) }));
  const [dolor, setDolor] = useState(() => ({
    ...(ar.dolor || {}),
    ...(borrador?.dolor || {}),
    tiene: borrador?.dolor?.tiene ?? ar.dolor?.tiene ?? null,
  }));
  const [hc, setHc] = useState(() => filtrarHistoriaActiva({
    ...(ar.hc || {}),
    ...(borrador?.hc || {}),
  }));
  const [profundos, setProfundos] = useState(() => borrador?.profundos || ar.profundos || {});
  // Cuestionarios validados: { phq9: { version, respuestas }, csi: {...} }.
  const [cuestionarios, setCuestionarios] = useState(() => borrador?.cuestionarios || {
    ...(ar.phq9 ? { phq9: ar.phq9 } : {}),
    ...(ar.csi ? { csi: ar.csi } : {}),
  });
  // Pasos donde ya se mostró el recordatorio suave; el segundo «Continuar» avanza.
  const [recordatoriosVistos, setRecordatoriosVistos] = useState([]);
  const [pasoId, setPasoId] = useState(() => borrador?.pasoId || 'inicio');
  const [acepto, setAcepto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [bloqueo, setBloqueo] = useState('');
  const [campoError, setCampoError] = useState('');
  const [volverRevision, setVolverRevision] = useState(false);
  const trampaRef = useRef(null);
  const inicioRef = useRef(Date.now());
  const pasoRef = useRef(null);
  const alertaRef = useRef(null);

  const sugeridas = useMemo(
    () => profundizacionesSugeridas({ hc, mrs, dolor }),
    [dolor, hc, mrs],
  );
  const cuestionariosOfrecidos = useMemo(
    () => cuestionariosSugeridos({ hc, dolor }),
    [dolor, hc],
  );
  const pasos = useMemo(
    () => insertarPasosCuestionarios(
      expandirPasosProfundos(pasosPara({ hc, mrs, dolor }), sugeridas),
      cuestionariosOfrecidos,
    ),
    [cuestionariosOfrecidos, dolor, hc, mrs, sugeridas],
  );
  const indice = Math.max(0, pasos.findIndex((p) => p.id === pasoId));
  const paso = pasos[indice] || pasos[0];
  const alerta = useMemo(() => alertaUrgente({ hc, dolor }), [hc, dolor]);
  const progreso = useMemo(() => porcentajePaso(paso.id, pasos), [paso.id, pasos]);
  const profundosSeguros = useMemo(
    () => filtrarProfundizacionesActivas({ mrs, dolor, hc }, profundos),
    [dolor, hc, mrs, profundos],
  );
  // Solo los cuestionarios que siguen ofrecidos, con reactivos y valores válidos.
  const cuestionariosSeguros = useMemo(
    () => cuestionariosParaEnviar({ hc, dolor }, cuestionarios),
    [cuestionarios, dolor, hc],
  );
  const crisisPhq9 = Number(cuestionariosSeguros.phq9?.respuestas?.item9) > 0;

  useEffect(() => {
    if (!borrador?.demografia) return;
    if (borrador.demografia.nombre) actualizar('demografia', 'nombre', borrador.demografia.nombre);
    if (borrador.demografia.edad != null) actualizar('demografia', 'edad', borrador.demografia.edad);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    guardarAutoReporte({
      mrs, dolor, hc, profundos: profundosSeguros,
      phq9: cuestionariosSeguros.phq9 || null,
      csi: cuestionariosSeguros.csi || null,
    });
  }, [mrs, dolor, hc, profundosSeguros, cuestionariosSeguros, guardarAutoReporte]);

  // Igual que las profundizaciones: si la paciente desmarca el tema que abrió un
  // cuestionario, sus respuestas se descartan en vez de quedar ocultas.
  useEffect(() => {
    const ofrecidos = new Set(cuestionariosOfrecidos.map((c) => c.id));
    if (Object.keys(cuestionarios).some((k) => !ofrecidos.has(k))) {
      setCuestionarios((c) => Object.fromEntries(Object.entries(c).filter(([k]) => ofrecidos.has(k))));
    }
  }, [cuestionarios, cuestionariosOfrecidos]);

  useEffect(() => {
    const actuales = Object.keys(profundos).sort().join('|');
    const vigentes = Object.keys(profundosSeguros).sort().join('|');
    if (actuales !== vigentes) setProfundos(profundosSeguros);
  }, [profundos, profundosSeguros]);

  useEffect(() => {
    if (!onEnviar) return;
    const hayDatos = dem.nombre || hc.telefono || hc.motivo || (hc.temasConsulta || []).length || tieneDatosDomicilio(hc);
    if (!hayDatos) return;
    const contenido = {
      demografia: { nombre: dem.nombre || '', edad: dem.edad ?? null },
      mrs, dolor, hc, profundos: profundosSeguros, pasoId, ambito,
      cuestionarios: cuestionariosSeguros,
      atribucion,
      formularioVersion: FORMULARIO_VERSION,
    };
    guardarBorrador({...contenido, folio});
    onBorradorCambio?.(contenido);
  }, [ambito, folio, atribucion, cuestionariosSeguros, dem.edad, dem.nombre, dolor, hc, mrs, onBorradorCambio, onEnviar, pasoId, profundosSeguros]);

  useEffect(() => {
    if (!pasos.some((p) => p.id === pasoId)) setPasoId(pasos[Math.min(indice, pasos.length - 1)].id);
  }, [indice, pasoId, pasos]);

  useEffect(() => {
    const raiz = pasoRef.current;
    if (!raiz) return;
    raiz.querySelectorAll('[aria-invalid="true"]').forEach((n) => {
      n.removeAttribute('aria-invalid');
      n.removeAttribute('aria-describedby');
    });
    if (!campoError) return;
    const campo = document.getElementById(campoError);
    const control = campo?.matches('input, textarea, select, button')
      ? campo
      : campo?.querySelector('input, textarea, select, button');
    if (control) {
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', 'pc-error');
    }
  }, [campoError, pasoId]);

  const limpiarError = () => { setBloqueo(''); setCampoError(''); };
  const setDem = (k, valor) => { actualizar('demografia', k, valor); limpiarError(); };
  const setH = (k, valor) => { setHc((p) => ({ ...p, [k]: valor })); setGuardado(false); limpiarError(); };
  const cambiarSeguimiento = cambios => {
    setHc(previa => {
      const actual = previa.seguimientoActual || {};
      const cambiaProblema = ['tema', 'problemaClave'].some(k => Object.hasOwn(cambios, k) && actual[k] !== cambios[k]);
      const seguimientoActual = cambiaProblema ? { tema: temaPrincipal(previa), ...cambios } : { ...actual, ...cambios };
      return aplicarPrioridadIntima(previa, { seguimientoActual });
    });
    setGuardado(false); limpiarError();
  };
  const setD = (k, valor) => { setDolor((p) => ({ ...p, [k]: valor })); setGuardado(false); limpiarError(); };
  const setSintoma = (id, valor) => { setMrs((p) => ({ ...p, [id]: valor })); setGuardado(false); limpiarError(); };

  const moverVista = () => {
    requestAnimationFrame(() => {
      pasoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      pasoRef.current?.focus({ preventScroll: true });
    });
  };

  const mostrarError = (resultado) => {
    setBloqueo(resultado.mensaje);
    setCampoError(resultado.campo || '');
    requestAnimationFrame(() => {
      const campo = resultado.campo && document.getElementById(resultado.campo);
      campo?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const control = campo?.matches('input, textarea, select, button')
        ? campo
        : campo?.querySelector('input, textarea, select, button');
      control?.focus({ preventScroll: true });
    });
  };

  const irPaso = (id) => {
    if (enviando || estudiosEstado?.subiendo) { setBloqueo('Espera a que terminen de verificarse tus archivos antes de cambiar de sección.'); return; }
    if (!pasos.some((p) => p.id === id)) return;
    if (paso.id === 'envio') setVolverRevision(true);
    setPasoId(id); limpiarError(); moverVista();
  };

  const siguiente = () => {
    const resultado = validarPaso(paso.id, { demografia: dem, hc, mrs, dolor });
    if (!resultado.ok) { mostrarError(resultado); return; }
    // Cuestionario validado incompleto: un recordatorio amable, una sola vez.
    // Nunca bloquea: el segundo «Continuar» avanza aunque falten respuestas.
    if (paso.cuestionarioId && !recordatoriosVistos.includes(paso.id)) {
      const aviso = recordatorioCuestionario(paso.cuestionarioId, cuestionarios[paso.cuestionarioId]?.respuestas);
      if (aviso) {
        setRecordatoriosVistos((v) => [...v, paso.id]);
        mostrarError(aviso);
        return;
      }
    }
    if (volverRevision) { setVolverRevision(false); irPaso('envio'); return; }
    const siguientePaso = pasos[indice + 1];
    if (siguientePaso) { setPasoId(siguientePaso.id); limpiarError(); moverVista(); }
  };

  const anterior = () => {
    if (enviando || estudiosEstado?.subiendo) { setBloqueo('Espera a que terminen de verificarse tus archivos antes de cambiar de sección.'); return; }
    const anteriorPaso = pasos[indice - 1];
    if (anteriorPaso) { setPasoId(anteriorPaso.id); limpiarError(); moverVista(); }
  };

  const setEtapa = (valor) => {
    const cambio = {
      etapaReproductiva: valor,
      reglasRegulares: null,
      semanasEmbarazo: null,
      semanasPosparto: null,
      lactancia: null,
      senalesMaternas: [],
    };
    if (valor === 'menstrua_regular') cambio.reglasRegulares = true;
    if (valor === 'menstrua_irregular') cambio.reglasRegulares = false;
    setHc((p) => ({ ...p, ...cambio }));
    setGuardado(false);
    limpiarError();
  };

  const setAntecedentes = (seleccion) => {
    const ninguna = seleccion.includes('ninguna');
    const cambios = {
      antecedentesSeleccionados: seleccion,
      antecedentesRevisados: true,
      enfCancer: ninguna ? false : seleccion.some((x) => ['cancer_mama', 'cancer_ginecologico'].includes(x)),
    };
    Object.entries(ANTECEDENTE_CAMPO).forEach(([id, campo]) => {
      cambios[campo] = ninguna ? false : seleccion.includes(id);
    });
    setHc((p) => ({ ...p, ...cambios }));
    limpiarError();
  };

  const reporteParaEnviar = () => {
    const domicilio = normalizarDomicilio(hc);
    const historia = limpiarEntrevista(filtrarHistoriaActiva({
      ...hc,
      ...domicilio,
      telefono: normalizarTelefonoMexicano(hc.telefono),
      entrevistaVersion: ENTREVISTA_VERSION,
    }), pasos.map(p => p.id));
    const temas = Array.isArray(historia.temasConsulta) ? historia.temasConsulta : [];
    const reportaDolor = temas.includes('dolor') || senalFuerzaDolor(historia);
    const reportaSangrado = temas.includes('sangrado') || senalFuerzaSangrado(historia);
    const breve = seguimientoBreve(historia);
    const mrsActiva = pasos.some(p=>p.id==='climaterio') ? mrs : {};
    const dolorActivo = breve ? {} : reportaDolor
      ? { ...dolor, tiene: true }
      : { tiene: false, intensidad: null, meses: null };
    const hcActiva = {
      ...(breve ? Object.fromEntries([
        'motivo','temasConsulta','telefono','correo','numeroExpediente','visitaSeguimiento','consultaTipo','seguimientoActual',
        'senalesUrgencia','etapaReproductiva','ultimaMenstruacion','anticonceptivo','histerectomiaConfirmada',
        'causaAusenciaRegla','edadMenopausiaReportada','entrevistaVersion','consultaPrioridad',
      ].filter(k=>historia[k]!=null).map(k=>[k,historia[k]])) : historia),
      ...domicilio,
      ...(!breve ? {sangrado:reportaSangrado} : {}),
      ...(intervaloYaReportado(historia) && !breve ? {diasEntreReglas:historia.sangradoIntervaloDias} : {}),
      formularioVersion: FORMULARIO_VERSION,
    };
    return {
      mrs: mrsActiva,
      dolor: dolorActivo,
      hc: hcActiva,
      profundos: breve ? {} : filtrarProfundizacionesActivas(
        { mrs: mrsActiva, dolor: dolorActivo, hc: hcActiva },
        profundos,
      ),
      // Los mismos cuestionarios que la paciente vio en pantalla (phq9 siempre, csi
      // con dolor pélvico), con su versión y solo reactivos válidos.
      ...cuestionariosSeguros,
    };
  };

  const borradorActual = () => ({
    demografia: { nombre: dem.nombre || '', edad: dem.edad ?? null },
    mrs,
    dolor,
    hc,
    profundos: profundosSeguros,
    cuestionarios: cuestionariosSeguros,
    pasoId: paso.id,
    ambito,
    formularioVersion: FORMULARIO_VERSION,
    atribucion,
  });

  const enviar = async () => {
    if (guardandoParaDespues || enviando) return;
    if (trampaRef.current?.value) return;
    if (Date.now() - inicioRef.current < 2000) {
      setBloqueo('Espera un momento antes de enviar e inténtalo de nuevo.');
      return;
    }
    for (const p of pasos) {
      if (p.id.startsWith('profundizacion:') || esPasoCuestionario(p.id) || ['prevencion', 'envio'].includes(p.id)) continue;
      const resultado = validarPaso(p.id, { demografia: dem, hc, mrs, dolor });
      if (!resultado.ok) { setVolverRevision(true); setPasoId(p.id); mostrarError(resultado); return; }
    }
    if (onEnviar) {
      const resultado = validarAtribucion(atribucion);
      if (!resultado.ok) { setPasoId('envio'); mostrarError(resultado); return; }
    }
    if (onEnviar && !acepto) {
      mostrarError({
        mensaje: 'Marca la autorización para poder enviar tus respuestas y estudios.',
        campo: 'consentimiento',
      });
      return;
    }
    if (onEnviar && envioBloqueado) {
      mostrarError({ mensaje: envioBloqueadoMensaje, campo: 'estudios' });
      return;
    }
    const reporte = reporteParaEnviar();
    setBloqueo('');
    guardarAutoReporte(reporte);
    if (!onEnviar) { setGuardado(true); return; }

    setEnviando(true);
    try {
      await onEnviar({
        ...reporte,
        contacto: {
          telefono: reporte.hc.telefono || null,
          correo: reporte.hc.correo || null,
        },
        domicilio: normalizarDomicilio(reporte.hc),
        demografia: { nombre: dem.nombre, edad: dem.edad },
        consentimiento: true,
        consentimientoFecha: new Date().toISOString(),
        formularioVersion: FORMULARIO_VERSION,
        atribucion: normalizarAtribucion(atribucion),
        alertaSeguridad: combinarAlertaSeguridad(alertaUrgente(reporte), reporte),
      });
      borrarBorrador(ambito, folio);
    } catch (e) {
      setBloqueo((e && e.message) || 'No se pudieron enviar tus respuestas. Inténtalo de nuevo.');
      alertaRef.current?.focus();
    } finally {
      setEnviando(false);
    }
  };

  const contenidoPaso = () => {
    if (['cervical', 'vulvar', 'metabolico', 'piso-pelvico'].includes(paso.id)) return null;
    if (paso.id === 'inicio') return (
      <>
        <p className="pc-paso-intro">Tus respuestas me ayudan a entender qué te pasa, orientar el diagnóstico y comparar cómo te sientes en las siguientes consultas. Puedes explicarlo con tus propias palabras.</p>
        <p className="pc-paso-intro">Ten a la mano todos los estudios que tengas sobre el motivo de tu visita, también los anteriores. Al final podrás subir los archivos o fotografiar cada hoja con tu celular.</p>
        <div className="pc-datos pc-datos-identidad">
          <CampoTexto id="nombre" etiqueta="Nombre y apellidos" requerido valor={dem.nombre} onChange={(v) => setDem('nombre', v)} placeholder="Como aparece en tu cita" />
          <CampoNumero id="edad" etiqueta="Edad" requerido min={1} max={110} valor={dem.edad} onChange={(v) => setDem('edad', v)} placeholder="años" />
          <CampoTexto id="telefono" etiqueta="Teléfono o WhatsApp de México" requerido tipo="tel" valor={hc.telefono} onChange={(v) => setH('telefono', v)} placeholder="10 dígitos; puedes incluir +52" />
          <CampoTexto id="correo" etiqueta="Correo (opcional)" tipo="email" valor={hc.correo} onChange={(v) => setH('correo', v)} placeholder="tu@correo.com" />
        </div>
        <GrupoOpciones id="visitaSeguimiento" etiqueta="¿Ya viste al Dr. Iván por el problema que quieres revisar hoy?"
          valor={hc.visitaSeguimiento} opciones={[{valor:true,etiqueta:'Sí, vengo a seguimiento'},{valor:false,etiqueta:'Es mi primera visita o es un motivo distinto'}]}
          onChange={v => {
            setHc(previa => previa.visitaSeguimiento === v ? previa : aplicarPrioridadIntima(previa, { visitaSeguimiento: v, seguimientoActual: {} }));
            limpiarError();
          }} />
        {esSeguimiento(hc) && <CampoTexto id="numeroExpediente" etiqueta="Número de expediente del consultorio (si lo conoces)"
          valor={hc.numeroExpediente} inputMode="numeric" maxLength={18}
          placeholder="El número que te dio el consultorio" onChange={v=>setH('numeroExpediente',v)} />}
        {esSeguimiento(hc) && <p className="pc-paso-intro">Usa el correo y el celular registrados en tu expediente. Si no conoces tu número o cambiaste de contacto, puedes enviar tus respuestas; el consultorio revisará la asociación.</p>}
        {(!esSeguimiento(hc) || tieneDatosDomicilio(hc)) && <div className="pc-domicilio">
          <h2 className="pc-subtitulo">Tu domicilio, como aparece en tu INE</h2>
          <p className="pc-paso-intro pc-domicilio-intro">Lo necesitamos por norma sanitaria en caso de que tu receta lo requiera.</p>
          <div className="pc-datos pc-datos-domicilio">
            <CampoTexto id="dom_calle_numero" etiqueta="Calle y número (opcional)" valor={hc.dom_calle_numero} onChange={(v) => setH('dom_calle_numero', v)} placeholder="Ej. Av. Insurgentes Sur 123, Int. 4" maxLength={200} />
            <CampoTexto id="dom_colonia" etiqueta="Colonia" requerido valor={hc.dom_colonia} onChange={(v) => setH('dom_colonia', v)} placeholder="Como aparece en tu INE" maxLength={120} />
            <CampoTexto id="dom_cp" etiqueta="C.P." requerido valor={hc.dom_cp} onChange={(v) => setH('dom_cp', limpiarEntradaCp(v))} placeholder="5 dígitos (ej. 06700)" inputMode="numeric" maxLength={5} />
            <CampoTexto id="dom_municipio" etiqueta="Municipio o alcaldía" requerido valor={hc.dom_municipio} onChange={(v) => setH('dom_municipio', v)} placeholder="Ej. Benito Juárez, Zapopan..." maxLength={120} />
            <CampoSelect id="dom_estado" etiqueta="Estado" requerido opciones={OPCIONES_ENTIDADES_FEDERATIVAS} valor={hc.dom_estado} onChange={(v) => setH('dom_estado', v)} />
          </div>
        </div>}
      </>
    );

    if (paso.id === 'seguimiento') return <Seguimiento hc={hc} cambiar={cambiarSeguimiento} irAMotivos={() => irPaso('motivo')}/>;
    if (paso.id === 'motivo') return (
      <>
        <p className="pc-paso-intro">Piensa en lo que más te preocupa o en algo que has dejado de hacer por cómo te sientes.</p>
        <CampoTexto id="motivo" etiqueta={esSeguimiento(hc) ? PREGUNTA_PROBLEMA : "¿Qué te gustaría resolver en esta consulta?"} requerido area valor={hc.motivo} onChange={(v) => setH('motivo', v)} placeholder="Cuéntalo con tus palabras; esto será lo primero que vea el doctor." />
        <GrupoMultiple
          id="temasConsulta"
          etiqueta="¿Qué temas quieres revisar?"
          requerido
          ayuda="Puedes elegir varios. Solo abriremos las preguntas relacionadas."
          opciones={TEMAS_CONSULTA}
          valor={hc.temasConsulta}
          onChange={(v) => {
            setHc((p) => {
              const siguiente = { ...p, temasConsulta: v };
              const temaPrevio = temaPrincipal(p);
              if (temaPrevio && v.includes(temaPrevio)) {
                siguiente.seguimientoActual = { ...p.seguimientoActual, tema: temaPrevio };
              } else if (temaPrevio !== temaPrincipal(siguiente)) {
                siguiente.seguimientoActual = {};
              }

              if (!v.includes('intimidad')) siguiente.molestiasIntimas = [];
              if (!v.includes('sangrado') && !senalFuerzaSangrado(siguiente)) {
                siguiente.sangrado = false;
                siguiente.sangradoTipos = [];
                siguiente.sangradoAhora = null;
                siguiente.sangradoDuracionDias = null;
                siguiente.sangradoDesde = '';
              }
              if (!v.includes('urinario')) {
                siguiente.sintomasUrinarios = [];
                siguiente.urinarioDetalle = '';
                siguiente.escapesOrina = false;
              }
              if (!v.includes('mama')) {
                siguiente.sintomasMama = [];
                siguiente.mamaDetalle = '';
              }
              if (!v.includes('ciclos')) {
                siguiente.cambiosAndrogenicos = [];
                siguiente.acne = false;
                siguiente.hirsutismo = false;
                siguiente.caidaCabello = false;
                siguiente.diasEntreReglas = null;
                if (!['menstrua_regular', 'menstrua_irregular'].includes(siguiente.etapaReproductiva)) {
                  siguiente.reglasRegulares = null;
                }
              }
              if (!v.some((t) => ['anticoncepcion', 'fertilidad'].includes(t))) {
                siguiente.objetivoReproductivo = null;
                siguiente.mesesBuscandoEmbarazo = null;
              }
              return aplicarPrioridadIntima(p,siguiente);
            });
            if (!v.includes('climaterio')) setMrs({});
            setGuardado(false);
            limpiarError();
            setDolor((p) => ({
              ...p,
              tiene: v.includes('dolor'),
              ...(!v.includes('dolor') ? { intensidad: null, meses: null, inicio: null, asociados: [] } : {}),
            }));
          }}
          exclusiva="__sin_exclusiva__"
        />
        {!esSeguimiento(hc) && <MedidaSeguimiento hc={hc} cambiar={cambiarSeguimiento}/>}
      </>
    );

    if (paso.id === 'seguridad') return (
      <>
        <p className="pc-paso-intro">Cuéntame cómo te sientes hoy. Algunas señales requieren atención antes de tu cita.</p>
        <GrupoMultiple id="senalesUrgencia" etiqueta="¿Tienes hoy alguna de estas señales?" requerido opciones={SENALES_URGENCIA} valor={hc.senalesUrgencia} onChange={(v) => setH('senalesUrgencia', v)} />
        {avisoUrgenteTexto(alerta)}
      </>
    );

    if (paso.id === 'contexto') {
      const muestraFecha = ['menstrua_regular', 'menstrua_irregular', 'sin_regla_menos_12m'].includes(hc.etapaReproductiva);
      return (
        <>
          <GrupoOpciones id="etapaReproductiva" etiqueta="¿Cuál opción describe mejor tu situación actual?" requerido opciones={ETAPAS} valor={hc.etapaReproductiva} onChange={setEtapa} />
          {muestraFecha && <CampoTexto etiqueta="Primer día de tu última menstruación (si lo recuerdas)" tipo="date" valor={hc.ultimaMenstruacion} onChange={(v) => setH('ultimaMenstruacion', v)} />}
          <CampoTexto etiqueta="Método anticonceptivo u hormonas que usas (opcional)" valor={hc.anticonceptivo} onChange={(v) => setH('anticonceptivo', v)} placeholder="Pastillas, DIU, implante, terapia hormonal, ninguno..." />
        </>
      );
    }

    if (paso.id === 'sangrado') return (
      <>
        <p className="pc-paso-intro">Saber cómo era tu regla antes y qué cambió me ayuda a decidir qué revisar contigo.</p>
        <GrupoMultiple
          id="sangradoTipos"
          etiqueta="¿Qué cambio de sangrado has notado?"
          requerido
          exclusiva="__sin_exclusiva__"
          opciones={[
            { id: 'entre_periodos', etiqueta: 'Sangrado entre menstruaciones' },
            { id: 'despues_relaciones', etiqueta: 'Sangrado después de relaciones sexuales' },
            { id: 'muy_abundante', etiqueta: 'Más abundante de lo habitual' },
            { id: 'mas_7_dias', etiqueta: 'Dura más de 7 días' },
            { id: 'ciclos_cortos_largos', etiqueta: 'Ciclos muy cortos, largos o impredecibles' },
            { id: 'despues_menopausia', etiqueta: 'Sangrado después de 12 meses sin menstruar' },
          ]}
          valor={hc.sangradoTipos}
          onChange={(v) => setH('sangradoTipos', v)}
        />
        <GrupoOpciones etiqueta="¿Estás sangrando hoy?" opciones={[{ valor: true, etiqueta: 'Sí' }, { valor: false, etiqueta: 'No' }, { valor: 'no_se', etiqueta: 'No estoy segura' }]} valor={hc.sangradoAhora} onChange={(v) => setH('sangradoAhora', v)} />
        <div className="pc-datos">
          <CampoNumero etiqueta="¿Cuántos días suele durar?" valor={hc.sangradoDuracionDias} onChange={(v) => setH('sangradoDuracionDias', v)} max={60} placeholder="días" />
          <CampoTexto etiqueta="¿Desde cuándo cambió?" valor={hc.sangradoDesde} onChange={(v) => setH('sangradoDesde', v)} placeholder="Fecha o tiempo aproximado" />
        </div>
        {avisoUrgenteTexto(alerta)}
      </>
    );

    if (paso.id === 'dolor') return (
      <>
        <p className="pc-paso-intro">El momento y el lugar del dolor me ayudan a saber qué explorar durante tu consulta.</p>
        <EscalaNumerica id="dolorIntensidad" etiqueta="¿Qué tan fuerte ha sido el dolor en su peor momento?" valor={dolor.intensidad} onChange={(v) => setD('intensidad', v)} />
        <GrupoOpciones id="dolorInicio" etiqueta="¿Cómo comenzó?" requerido opciones={[
          { valor: 'subito', etiqueta: 'De repente' },
          { valor: 'gradual', etiqueta: 'Poco a poco' },
          { valor: 'recurrente', etiqueta: 'Va y viene desde hace tiempo' },
          { valor: 'no_se', etiqueta: 'No estoy segura' },
        ]} valor={dolor.inicio} onChange={(v) => setD('inicio', v)} />
        <div className="pc-datos">
          <CampoNumero etiqueta="¿Desde hace cuántos meses?" valor={dolor.meses} onChange={(v) => setD('meses', v)} max={600} placeholder="meses" />
          <CampoTexto etiqueta="¿En qué parte lo sientes?" valor={dolor.localizacion} onChange={(v) => setD('localizacion', v)} placeholder="Centro, lado derecho, lado izquierdo..." />
        </div>
        <GrupoMultiple etiqueta="¿Cuándo aparece o qué lo acompaña?" opciones={[
          { id: 'menstruacion', etiqueta: 'Durante la menstruación' },
          { id: 'relaciones', etiqueta: 'Durante o después de relaciones' },
          { id: 'orinar', etiqueta: 'Al orinar' },
          { id: 'evacuar', etiqueta: 'Al evacuar' },
          { id: 'nausea_vomito', etiqueta: 'Con náusea o vómito' },
          { id: 'ninguna', etiqueta: 'Ninguna de estas' },
        ]} valor={dolor.asociados} onChange={(v) => setD('asociados', v)} />
        {avisoUrgenteTexto(alerta)}
      </>
    );

    if (paso.id === 'climaterio') return (
      <>
        <p className="pc-paso-intro">Piensa en las últimas 4 semanas. Para obtener una escala útil necesitamos una respuesta en cada renglón.</p>
        <EscalaMrs mrs={mrs} onChange={setSintoma} />
      </>
    );

    if (paso.id === 'ciclos') return (
      <>
        <GrupoOpciones id="reglasRegulares" etiqueta="En los últimos 12 meses, ¿tus ciclos han sido regulares?" requerido opciones={[
          { valor: true, etiqueta: 'Sí, suelen llegar de forma predecible' },
          { valor: false, etiqueta: 'No, son irregulares o pasan meses sin llegar' },
          { valor: 'no_se', etiqueta: 'No estoy segura' },
          { valor: 'no_aplica', etiqueta: 'No menstruo actualmente' },
        ]} valor={hc.reglasRegulares} onChange={(v) => setH('reglasRegulares', v)} />
        <div className="pc-datos">
          <CampoNumero etiqueta="Edad de tu primera menstruación" valor={hc.edadMenarca} onChange={(v) => setH('edadMenarca', v)} max={30} placeholder="años" />
          {intervaloYaReportado(hc) ? <div className="pc-campo"><span>Días entre una menstruación y otra</span><p>{hc.sangradoIntervaloDias} días · Respuesta de «Tu sangrado»</p><button type="button" className="pc-anterior" onClick={()=>irPaso('sangrado')}>Revisar respuesta</button></div>
          : <CampoNumero etiqueta="Días entre una menstruación y otra" valor={hc.diasEntreReglas} onChange={(v) => setH('diasEntreReglas', v)} max={180} placeholder="aprox." />}
        </div>
        <GrupoMultiple etiqueta="¿Has notado alguno de estos cambios?" opciones={[
          { id: 'acne', etiqueta: 'Acné o piel más grasa' },
          { id: 'hirsutismo', etiqueta: 'Aumento de vello en cara, pecho o abdomen' },
          { id: 'caidaCabello', etiqueta: 'Caída o adelgazamiento del cabello' },
          { id: 'ninguna', etiqueta: 'Ninguno de estos' },
        ]} valor={hc.cambiosAndrogenicos} onChange={(v) => {
          setHc((p) => ({
            ...p,
            cambiosAndrogenicos: v,
            acne: v.includes('acne'),
            hirsutismo: v.includes('hirsutismo'),
            caidaCabello: v.includes('caidaCabello'),
          }));
        }} />
      </>
    );

    if (paso.id === 'urinario') return (
      <>
        <p className="pc-paso-intro">Si a veces se te sale la orina o te cuesta vaciar la vejiga, cuéntame cuándo pasa. Así podremos elegir qué revisar y comparar cómo sigues después.</p>
        <GrupoMultiple id="sintomasUrinarios" etiqueta="¿Qué has notado en las últimas 4 semanas?" requerido opciones={[
          { id: 'escapes', etiqueta: 'Escapes de orina' },
          { id: 'urgencia', etiqueta: 'Ganas súbitas o muy frecuentes de orinar' },
          { id: 'ardor', etiqueta: 'Ardor o dolor al orinar' },
          { id: 'sangre', etiqueta: 'Sangre visible en la orina' },
          { id: 'infecciones', etiqueta: 'Infecciones urinarias repetidas' },
          { id: 'ninguna', etiqueta: 'Ninguna actualmente' },
        ]} valor={hc.sintomasUrinarios} onChange={(v) => setHc((p) => ({ ...p, sintomasUrinarios: v, escapesOrina: v.includes('escapes') }))} />
        <CampoTexto etiqueta="Algo más que quieras contar sobre estas molestias (opcional)" area valor={hc.urinarioDetalle} onChange={(v) => setH('urinarioDetalle', v)} />
      </>
    );

    if (paso.id === 'intimidad') return (
      <>
        <p className="pc-paso-intro">Este tema es privado. Puedes responder solo lo que te haga sentir cómoda.</p>
        {hc.intimidadDesdePrioridad && <p className="pc-paso-intro">Ya incluiste {hc.intimidadDesdePrioridad === 'sequedad' ? 'la resequedad vaginal' : hc.intimidadDesdePrioridad === 'deseo' ? 'los cambios en el deseo' : 'el dolor durante las relaciones'} para esta visita.</p>}
        <GrupoMultiple id="molestiasIntimas" etiqueta={hc.intimidadDesdePrioridad ? '¿Quieres revisar algo más sobre tu salud íntima?' : '¿Qué te gustaría revisar?'} requerido={!hc.intimidadDesdePrioridad} exclusiva="prefiero_no" opciones={[
          { id: 'sequedad', etiqueta: 'Sequedad, ardor o irritación' },
          { id: 'dolor_relaciones', etiqueta: 'Dolor durante las relaciones' },
          { id: 'deseo', etiqueta: 'Cambios en el deseo o interés sexual' },
          { id: 'satisfaccion', etiqueta: 'Dificultad con excitación, orgasmo o satisfacción' },
          { id: 'prefiero_no', etiqueta: 'Prefiero no responder aquí; lo hablaré en consulta' },
        ].filter(o=>o.id!==hc.intimidadDesdePrioridad)} valor={hc.molestiasIntimas} onChange={v=>
            setHc(p=>aplicarPrioridadIntima(p,{molestiasIntimas:v}))} />
      </>
    );

    if (paso.id === 'mama') return (
      <>
        <GrupoMultiple id="sintomasMama" etiqueta="¿Qué has notado recientemente?" requerido opciones={[
          { id: 'bolita', etiqueta: 'Bolita o zona endurecida nueva' },
          { id: 'secrecion', etiqueta: 'Salida de líquido o sangre por el pezón' },
          { id: 'piel_pezon', etiqueta: 'Cambio en la piel o en el pezón' },
          { id: 'dolor', etiqueta: 'Dolor o sensibilidad persistente' },
          { id: 'ninguna', etiqueta: 'Ninguna molestia actual; es revisión preventiva' },
        ]} valor={hc.sintomasMama} onChange={(v) => setH('sintomasMama', v)} />
        <CampoTexto etiqueta="¿De qué lado y desde cuándo? (opcional)" valor={hc.mamaDetalle} onChange={(v) => setH('mamaDetalle', v)} />
      </>
    );

    if (paso.id === 'plan-reproductivo') return (
      <>
        <GrupoOpciones id="objetivoReproductivo" etiqueta="Respecto a un embarazo, ¿qué te gustaría en este momento?" requerido opciones={[
          { valor: 'buscar_ahora', etiqueta: 'Estoy buscando embarazo ahora' },
          { valor: 'buscar_despues', etiqueta: 'Quiero un embarazo más adelante' },
          { valor: 'evitar', etiqueta: 'Quiero evitar un embarazo' },
          { valor: 'no_aplica', etiqueta: 'No aplica o no deseo embarazo' },
          { valor: 'prefiero_no', etiqueta: 'Prefiero hablarlo en consulta' },
        ]} valor={hc.objetivoReproductivo} onChange={(v) => setH('objetivoReproductivo', v)} />
        {hc.objetivoReproductivo === 'buscar_ahora' && (
          <CampoNumero etiqueta="¿Desde hace cuántos meses lo intentas?" valor={hc.mesesBuscandoEmbarazo} onChange={(v) => setH('mesesBuscandoEmbarazo', v)} max={240} placeholder="meses" />
        )}
        <CampoTexto etiqueta="Método anticonceptivo actual (si usas alguno)" valor={hc.anticonceptivo} onChange={(v) => setH('anticonceptivo', v)} />
      </>
    );

    if (paso.cuestionarioId) return (
      <CuestionarioValidado
        clave={paso.cuestionarioId}
        valor={cuestionarios[paso.cuestionarioId]}
        onChange={(v) => {
          setCuestionarios((c) => ({ ...c, [paso.cuestionarioId]: v }));
          setGuardado(false);
          limpiarError();
        }}
      />
    );

    if (paso.id.startsWith('profundizacion:')) return (
      <>
        <p className="pc-paso-intro">Puedes responder lo que quieras compartir y dejar lo demás para la consulta.</p>
        <Profundizaciones
          tamizaje={{ mrs, dolor, hc }}
          valor={profundos}
          onChange={(p) => setProfundos(p)}
          soloId={paso.profundoId}
        />
      </>
    );

    if (paso.id === 'antecedentes') return (
      <>
        <GrupoMultiple
          id="antecedentes"
          etiqueta="¿Te han diagnosticado alguna de estas condiciones?"
          requerido
          opciones={ANTECEDENTES.map(([id, etiqueta]) => ({ id, etiqueta }))}
          valor={hc.antecedentesSeleccionados}
          onChange={setAntecedentes}
        />
      </>
    );

    if (paso.id === 'historia') return (
      <>
        <p className="pc-paso-intro">Completa solo lo que recuerdes. Los campos de esta sección son opcionales y el doctor los verificará contigo.</p>
        <div className="pc-datos pc-datos-obstetricos">
          <CampoNumero etiqueta="Embarazos previos" valor={hc.embarazos} onChange={(v) => setH('embarazos', v)} max={30} />
          <CampoNumero etiqueta="Partos" valor={hc.partos} onChange={(v) => setH('partos', v)} max={30} />
          <CampoNumero etiqueta="Cesáreas" valor={hc.cesareas} onChange={(v) => setH('cesareas', v)} max={30} />
          <CampoNumero etiqueta="Pérdidas o abortos" valor={hc.abortos} onChange={(v) => setH('abortos', v)} max={30} />
        </div>
        <CampoTexto etiqueta="Cirugías que has tenido (opcional)" area valor={hc.cirugias} onChange={(v) => setH('cirugias', v)} placeholder="Incluye cirugías ginecológicas" />
        <CampoTexto etiqueta="Medicamentos, vitaminas o suplementos (opcional)" area valor={hc.medicamentos} onChange={(v) => setH('medicamentos', v)} />
        <CampoTexto etiqueta="Alergias a medicamentos (opcional)" valor={hc.alergias} onChange={(v) => setH('alergias', v)} />
        <GrupoOpciones etiqueta="Tabaco" opciones={[
          { valor: 'nunca', etiqueta: 'Nunca he fumado' },
          { valor: 'antes', etiqueta: 'Fumaba antes' },
          { valor: 'actual', etiqueta: 'Fumo actualmente' },
          { valor: 'prefiero_no', etiqueta: 'Prefiero no responder' },
        ]} valor={hc.tabacoEstado} onChange={(v) => setHc((p) => ({ ...p, tabacoEstado: v, fuma: v === 'actual' }))} />
      </>
    );

    if (paso.id === 'prevencion') {
      const muestraMama = Number(dem.edad) >= 40 || (hc.temasConsulta || []).includes('mama');
      return (
        <>
          <p className="pc-paso-intro">Si no recuerdas una fecha o resultado, puedes dejarlo en blanco. El doctor lo verificará contigo.</p>
          <GrupoOpciones id="tieneCuelloUterino" etiqueta="¿Conservas el cuello de la matriz (cuello uterino)?" ayuda="Si te hicieron una histerectomía y no sabes, elige “No sé”." opciones={[
            { valor: 'si', etiqueta: 'Sí' },
            { valor: 'no', etiqueta: 'No' },
            { valor: 'no_se', etiqueta: 'No sé' },
          ]} valor={hc.tieneCuelloUterino} onChange={(v) => setH('tieneCuelloUterino', v)} />
          {['si', 'no_se'].includes(hc.tieneCuelloUterino) && (
            <>
              <CampoTexto etiqueta="Fecha aproximada de tu última prueba cervical" placeholder="Mes y año, si los recuerdas" valor={hc.ultimoPapFecha} onChange={(v) => setH('ultimoPapFecha', v)} />
              <GrupoOpciones etiqueta="¿Qué resultado tuvo?" opciones={[
                { valor: 'normal', etiqueta: 'Normal' },
                { valor: 'alterado', etiqueta: 'Alterado o requirió seguimiento' },
                { valor: 'no_se', etiqueta: 'No lo recuerdo' },
                { valor: 'nunca', etiqueta: 'Nunca me la han realizado' },
              ]} valor={hc.ultimoPapResultado} onChange={(v) => setH('ultimoPapResultado', v)} />
            </>
          )}
          {muestraMama && (
            <>
              <CampoTexto etiqueta="Fecha aproximada de tu última mastografía" placeholder="Mes y año, si los recuerdas" valor={hc.ultimaMastografiaFecha} onChange={(v) => setH('ultimaMastografiaFecha', v)} />
              <GrupoOpciones etiqueta="¿Qué resultado tuvo?" opciones={[
                { valor: 'normal', etiqueta: 'Normal' },
                { valor: 'seguimiento', etiqueta: 'Pidieron seguimiento u otro estudio' },
                { valor: 'no_se', etiqueta: 'No lo recuerdo' },
                { valor: 'nunca', etiqueta: 'Nunca me la han realizado' },
              ]} valor={hc.ultimaMastografiaResultado} onChange={(v) => setH('ultimaMastografiaResultado', v)} />
            </>
          )}
          <GrupoMultiple etiqueta="Antecedentes de cáncer en familiares de sangre" opciones={[
            { id: 'mama', etiqueta: 'Cáncer de mama' },
            { id: 'ovario', etiqueta: 'Cáncer de ovario' },
            { id: 'pancreas', etiqueta: 'Cáncer de páncreas' },
            { id: 'prostata', etiqueta: 'Cáncer de próstata' },
            { id: 'ninguna', etiqueta: 'Ninguno que yo sepa' },
          ]} valor={hc.cancerFamiliarTipos} onChange={(v) => setHc((p) => ({
            ...p,
            cancerFamiliarTipos: v,
            famCancerMama: v.includes('mama'),
            famCancerOvario: v.includes('ovario'),
          }))} />
          {(hc.cancerFamiliarTipos || []).some((x) => x !== 'ninguna') && (
            <CampoTexto etiqueta="¿Quién lo tuvo y a qué edad? (si lo sabes)" area valor={hc.cancerFamiliarDetalle} onChange={(v) => setH('cancerFamiliarDetalle', v)} placeholder="Por ejemplo: mamá, cáncer de mama a los 42 años" />
          )}
        </>
      );
    }

    if (paso.id !== 'envio') return null;
    return (
      <>
        {avisoUrgenteTexto(alerta)}
        {crisisPhq9 && <AvisoCrisisPhq9 />}
        <h2 className="pc-subtitulo"><Paperclip aria-hidden="true" />Tus estudios</h2>
        {onEnviar && (
          <>
            <label className="pc-consent" id="consentimiento">
              <input
                type="checkbox"
                checked={acepto}
                onChange={(e) => { setAcepto(e.target.checked); limpiarError(); }}
              />
              <span>Autorizo que mis respuestas y los estudios que adjunte se compartan con el consultorio del Dr. Iván Jiménez Martínez para mi atención médica.</span>
            </label>
            <a className="pc-aviso-link" href="/privacidad" target="_blank" rel="noopener noreferrer">Consulta el aviso de privacidad</a>
          </>
        )}
        <div id="estudios">
          {typeof extraAntesDeEnviar === 'function'
            ? extraAntesDeEnviar({ consentimientoAceptado: acepto, enviando })
            : extraAntesDeEnviar}
        </div>
        <h2 className="pc-subtitulo"><ClipboardList aria-hidden="true" />Revisa tus respuestas</h2>
        <RevisionPreconsulta dem={dem} hc={hc} mrs={mrs} reactivosMrs={MRS} opcionesMrs={ESCALA_MRS} dolor={dolor} profundos={profundosSeguros} cuestionarios={cuestionariosSeguros} pasos={pasos} irPaso={irPaso} />
        {onEnviar && <div className="pc-atribucion">
          <h2 className="pc-subtitulo">Tu cita</h2>
          <div className="pc-datos">
            <CampoSelect id="canalReserva" requerido etiqueta="¿Por dónde reservaste?" opciones={CANALES_RESERVA} valor={atribucion.booking_channel}
              onChange={v => { setAtribucion(p => ({ ...p, booking_channel: v })); limpiarError(); }} />
            <CampoSelect id="fuenteDeclarada" requerido etiqueta="¿Dónde conociste al doctor?" opciones={FUENTES_DECLARADAS} valor={atribucion.patient_reported_source}
              onChange={v => { setAtribucion(p => ({ ...p, patient_reported_source: v })); limpiarError(); }} />
          </div>
        </div>}
        <button type="button" className="pc-guardar pc-enviar" onClick={enviar} disabled={enviando || guardandoParaDespues} aria-busy={enviando}>
          {enviando ? <LoaderCircle className="pc-boton-cargando" aria-hidden="true" /> : <Send aria-hidden="true" />}
          <span>{onEnviar ? (enviando ? 'Enviando…' : 'Enviar cuestionario y estudios') : 'Guardar respuestas'}</span>
        </button>
        {guardado && !onEnviar && <div className="pc-ok">Tus respuestas quedaron guardadas.</div>}
      </>
    );
  };

  return (
    <div className="pc">
      <div className="pc-cuerpo">
        <aside className="pc-ruta" aria-label="Secciones de la preconsulta">
          <h2>Tu preconsulta</h2>
          <ol>{GRUPOS_PASOS.map((nombre, g) => {
            const Icono = [ClipboardList, ShieldCheck, HeartPulse, History, Paperclip][g];
            const destino = pasos.find(p => grupoPaso(p.id) === g);
            return <li key={nombre} className={grupoPaso(paso.id) === g ? 'actual' : ''}>
              <button type="button" title={nombre} aria-current={grupoPaso(paso.id) === g ? 'step' : undefined} disabled={!destino || g > grupoPaso(paso.id)} onClick={() => irPaso(destino.id)}>
                <Icono aria-hidden="true" /><span>{nombre}</span>
              </button>
            </li>;
          })}</ol>
          <a href="/privacidad" target="_blank" rel="noopener noreferrer">Aviso de privacidad</a>
        </aside>
        <div className="pc-principal">
        <input ref={trampaRef} type="text" name="pc_no_rellenar" tabIndex={-1} autoComplete="off" aria-hidden="true" className="pc-trampa" />

        <div
          className="pc-progreso"
          role="progressbar"
          aria-label="Avance del recorrido, pendiente de envío"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={progreso}
        >
          <div className="pc-progreso-meta">
            <div className="pc-progreso-identidad">
              <img src="/marca/isotipo_verde.svg" alt="" aria-hidden="true" />
              <span>Paso {indice + 1} de {pasos.length}</span>
            </div>
            <b>{paso.titulo}</b>
          </div>
          <div className="pc-progreso-linea">
            <div className="pc-progreso-pista"><span style={{ width: `${progreso}%` }} /></div>
            <span>{progreso}%</span>
          </div>
        </div>
        {onGuardarParaDespues && (
          <div className="pc-continuar-despues">
            <button
              type="button"
              onClick={() => onGuardarParaDespues(borradorActual())}
              disabled={guardandoParaDespues || enviando || estudiosEstado?.subiendo}
            >
              <Save size={16} aria-hidden="true" />{guardandoParaDespues ? 'Guardando...' : 'Continuar después'}
            </button>
            {enlaceContinuacion && <span>Enlace privado actualizado</span>}
          </div>
        )}

        <section className="pc-paso" style={estiloArea(paso.id)} ref={pasoRef} tabIndex={-1} aria-labelledby="pc-paso-titulo">
          <header className="pc-paso-cab">
            <AreaClinica id={paso.id} />
            <span>{GRUPOS_PASOS[grupoPaso(paso.id)]}</span>
            <h1 id="pc-paso-titulo">{paso.titulo}</h1>
          </header>

          {bloqueo && <div id="pc-error" ref={alertaRef} tabIndex={-1} className="pc-bloqueo" role="alert">{bloqueo}</div>}
          {contenidoPaso()}
          {!(paso.id === 'climaterio' && seguimientoBreve(hc)) && <EntrevistaDirigida paso={paso.id} hc={hc} onChange={setH} />}

          {(
            <nav className="pc-navegacion" aria-label="Navegación del cuestionario">
              <button type="button" className="pc-anterior" onClick={anterior} disabled={indice === 0 || enviando}>
                <ArrowLeft aria-hidden="true" /><span>Anterior</span>
              </button>
              {paso.id !== 'envio' && <button type="button" className="pc-siguiente" onClick={siguiente}>
                <span>{volverRevision ? 'Volver a la revisión' : 'Continuar'}</span><ArrowRight aria-hidden="true" />
              </button>}
            </nav>
          )}
        </section>

        <p className="pc-privacidad-breve">Tus respuestas son privadas. El cuestionario orienta la consulta, pero no sustituye una valoración médica ni emite diagnósticos.</p>
        </div>
      </div>
    </div>
  );
}
