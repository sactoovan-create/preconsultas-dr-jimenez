import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  FileText,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Printer,
} from 'lucide-react';
import { PacienteProvider } from '../core/PacienteContext.jsx';
import PreConsulta, { borrarBorrador } from '../PreConsulta.jsx';
import { guardarRespuesta, modoAlmacenamiento, nuevaRespuestaId } from '../core/respuestas.js';
import { bloqueoEnvioEstudios } from '../core/estudios.js';
import { AvisoCrisisPhq9 } from './CuestionariosValidados.jsx';
import { CREDITO } from '../core/marca.js';
import SubirEstudios from './SubirEstudios.jsx';
import { invitacionCitaDesdeHash, invitacionDelBorrador } from '../core/invitacionCita.js';
import { construirRegistro } from '../core/registroPreconsulta.js';
import {
  borrarIntentoEnvio,
  cargarIntentoEnvio,
  continuacionDelOrigen,
  separarOrigen,
  trasladarIntentoAContinuacion,
  guardarAdjuntosIntento,
} from '../core/intentoEnvio.js';
import {
  borrarBorradorRemoto,
  BORRADOR_REMOTO_VIGENCIA_HORAS,
  construirEnlaceContinuacion,
  guardarBorradorRemoto,
  leerBorradorRemoto,
  nuevoTokenContinuacion,
  tokenContinuacionDesdeHash,
} from '../core/borradores.js';
import './PortalPaciente.css';

// El registro que viaja a Supabase se arma en un módulo puro (sin React ni CSS) para que las
// pruebas de Node y el contrato con el ERP (tests/fixtures/contrato-cuestionarios.json) usen
// exactamente la misma función que el envío real.
export { construirRegistro };

/**
 * Portal público de la paciente: un "dossier" editorial. Se comparte por enlace;
 * la paciente responde desde casa y, al enviar, sus respuestas llegan al consultorio.
 *
 * Reutiliza el cuestionario de la pre-consulta (síntomas e historia) y le añade
 * el contacto, el consentimiento, el envío y la confirmación.
 */

/** Textura de grano fino sobre todo el lienzo (sensación de papel premium). */
function Grano() {
  return <div className="portal-grano" aria-hidden="true" />;
}

export default function PortalPaciente() {
  const [hash, setHash] = useState(() => globalThis.location?.hash || '');
  useEffect(() => {
    const cambiarEnlace = () => setHash(globalThis.location?.hash || '');
    globalThis.addEventListener?.('hashchange', cambiarEnlace);
    return () => globalThis.removeEventListener?.('hashchange', cambiarEnlace);
  }, []);
  return (
    <PacienteProvider key={hash} persistirTrabajo={false}>
      <EntradaPortal hash={hash} />
    </PacienteProvider>
  );
}

function EntradaPortal({hash}) {
  const cita = invitacionCitaDesdeHash(hash);
  const origen = cita ? 'cita:'+cita : '';
  const [continuacion, elegir] = useState(() => tokenContinuacionDesdeHash(hash) || cita === 'invalida' ? '' : continuacionDelOrigen(origen));
  if (continuacion) return <div className="portal portal-centro"><section className="portal-tarjeta-fin">
    <h1>Hay un cuestionario guardado en esta pestaña</h1>
    <a className="portal-imprimir-recibo" href={construirEnlaceContinuacion(continuacion)}>Retomar mi cuestionario y mis estudios</a>
    <button type="button" onClick={() => { separarOrigen(origen); borrarBorrador(origen); elegir(''); }}>Empezar otro cuestionario</button>
  </section></div>;
  return <PortalInterno hash={hash}/>;
}

function PortalInterno({hash}) {
  const entradaCita = invitacionCitaDesdeHash(hash);
  const tokenInicial = tokenContinuacionDesdeHash(hash);
  const [ambito] = useState(() => {
    if (tokenInicial) return 'continuar:' + tokenInicial;
    if (entradaCita === 'invalida') return 'cita-invalida:' + nuevaRespuestaId();
    return entradaCita ? 'cita:' + entradaCita : '';
  });
  const [intentoEnvio] = useState(() => cargarIntentoEnvio({ambito}));
  const adjuntosRef = useRef(intentoEnvio.adjuntos || []);
  const pendientesRef = useRef(intentoEnvio.pendientesSeleccion || []);
  const tokenInicialRef = useRef(tokenInicial);
  const [tokenContinuacion, setTokenContinuacion] = useState(tokenInicialRef.current);
  const [restauracion, setRestauracion] = useState(() => ({
    cargando: !!tokenInicialRef.current,
    borrador: null,
  }));
  const [enlaceContinuacion, setEnlaceContinuacion] = useState(() => (
    tokenInicialRef.current ? construirEnlaceContinuacion(tokenInicialRef.current) : ''
  ));
  const [guardandoParaDespues, setGuardandoParaDespues] = useState(false);
  const [mensajeContinuacion, setMensajeContinuacion] = useState('');
  const [enviado, setEnviado] = useState(null);
  const [error, setError] = useState('');
  const estudiosFolder = intentoEnvio.estudiosFolder;
  const respuestaId = intentoEnvio.respuestaId;
  const [estudiosEstado, setEstudiosEstado] = useState({
    total: 0, subiendo: false, listos: 0, pendientes: 0, errores: 0, decision: null, archivos: [],
  });
  const estudiosRef = useRef(null);
  const confirmacionRef = useRef(null);
  const temporizadorBorradorRef = useRef(null);
  const escrituraBorrador = useRef(Promise.resolve());

  useEffect(() => {
    const token = tokenInicialRef.current;
    if (!token) return;
    let activo = true;
    leerBorradorRemoto(token)
      .then((borrador) => {
        if (!activo) return;
        if (!borrador) {
          setError('Este enlace de continuación venció o ya fue utilizado. Puedes iniciar un cuestionario nuevo.');
          setTokenContinuacion('');
          setEnlaceContinuacion('');
        } else {
          setMensajeContinuacion('Recuperamos tu cuestionario privado. Puedes continuar donde lo dejaste.');
        }
        setRestauracion({ cargando: false, borrador });
      })
      .catch(() => {
        if (!activo) return;
        setError('No pudimos recuperar el cuestionario guardado. Revisa tu conexión o empieza uno nuevo.');
        setRestauracion({ cargando: false, borrador: null });
      });
    return () => { activo = false; };
  }, []);

  useEffect(() => () => clearTimeout(temporizadorBorradorRef.current), []);

  useEffect(() => {
    if (!enviado) return;
    requestAnimationFrame(() => confirmacionRef.current?.focus());
  }, [enviado]);

  const onEstudiosEstado = useCallback((estado) => {
    adjuntosRef.current = estado.archivos;
    pendientesRef.current = estado.pendientesSeleccion;
    setEstudiosEstado(estado);
    guardarAdjuntosIntento(estado.archivos, undefined, respuestaId, estado.pendientesSeleccion);
  }, [respuestaId]);

  const copiarEnlace = useCallback(async (enlace = enlaceContinuacion) => {
    if (!enlace) return false;
    try {
      if (!globalThis.navigator?.clipboard?.writeText) throw new Error('clipboard no disponible');
      await globalThis.navigator.clipboard.writeText(enlace);
      setMensajeContinuacion('Enlace privado copiado. Guárdalo o envíatelo; vence en 48 horas.');
      return true;
    } catch (_) {
      setMensajeContinuacion('El cuestionario quedó guardado. Selecciona y copia el enlace de abajo.');
      return false;
    }
  }, [enlaceContinuacion]);

  const citaRestaurada = invitacionDelBorrador(restauracion.borrador);
  const invitacionCita = tokenInicial
    ? (entradaCita && entradaCita !== citaRestaurada ? 'invalida' : citaRestaurada || (restauracion.borrador ? '' : 'invalida'))
    : entradaCita;
  const borradorParaContinuar = useCallback(borrador => {
    const { ambito: ambitoLocal, ...datos } = borrador;
    return invitacionCita ? { ...datos, invitacionCita } : datos;
  }, [invitacionCita]);

  const onGuardarParaDespues = useCallback(async (borrador) => {
    setGuardandoParaDespues(true);
    setError('');
    try {
      const token = tokenContinuacion || nuevoTokenContinuacion();
      await guardarBorradorRemoto(token, borradorParaContinuar(borrador));
      trasladarIntentoAContinuacion(respuestaId, token);
      const enlace = construirEnlaceContinuacion(token);
      setTokenContinuacion(token);
      setEnlaceContinuacion(enlace);
      globalThis.history?.replaceState({}, '', `#continuar=${token}`);
      await copiarEnlace(enlace);
    } catch (_) {
      setError('No pudimos crear el enlace para continuar después. Tu avance sigue guardado en este dispositivo.');
    } finally {
      setGuardandoParaDespues(false);
    }
  }, [borradorParaContinuar, copiarEnlace, respuestaId, tokenContinuacion]);

  const onBorradorCambio = useCallback((borrador) => {
    if (!tokenContinuacion) return;
    clearTimeout(temporizadorBorradorRef.current);
    temporizadorBorradorRef.current = setTimeout(() => {
      escrituraBorrador.current = escrituraBorrador.current.then(() => guardarBorradorRemoto(tokenContinuacion, borradorParaContinuar(borrador))).catch(() => {
        setMensajeContinuacion('No se pudo actualizar el enlace; tu avance sigue guardado en este dispositivo.');
      });
    }, 900);
  }, [borradorParaContinuar,tokenContinuacion]);

  const onEnviar = async (datos) => {
    setError('');
    let archivos = [];
    try {
      archivos = estudiosFolder && estudiosRef.current
        ? await estudiosRef.current.subirPendientes()
        : [];
      if (estudiosEstado.decision === 'si' && (!archivos.length || archivos.length !== estudiosEstado.total)) {
        throw Object.assign(new Error('Aún no están confirmados todos los archivos seleccionados.'), { code:'estudios' });
      }
      guardarAdjuntosIntento(archivos, undefined, respuestaId);
      const guardado = await guardarRespuesta(construirRegistro(
        { ...datos, invitacionCita },
        estudiosFolder,
        archivos,
        respuestaId,
        estudiosEstado.decision,
      ));
      if (tokenContinuacion) {
        clearTimeout(temporizadorBorradorRef.current);
        await escrituraBorrador.current;
        await borrarBorradorRemoto(tokenContinuacion).catch(() => {});
        globalThis.history?.replaceState({}, '', globalThis.location?.pathname || '/');
      }
      borrarIntentoEnvio(undefined, respuestaId);
      if (intentoEnvio.origen != null) borrarBorrador(intentoEnvio.origen, respuestaId);
      setEnviado(guardado);
    } catch (e) {
      // Un fallo al guardar las respuestas no invalida archivos ya confirmados.
      // Un problema de configuración del consultorio no se resuelve reintentando:
      // se distingue del fallo de red para no mandar a la paciente a reintentar en
      // vano. El error se lanza con un mensaje claro que PreConsulta muestra junto
      // al botón (no se relanza el error crudo, que quedaba sin capturar).
      const config = e && e.message && /no est[aá] configurada|not configured/i.test(e.message);
      const msg = e?.code === 'estudios'
        ? `No pudimos enviar uno de tus estudios. ${e.message || 'Quítalo o inténtalo de nuevo.'}`
        : e?.code === 'folio_distinto'
        ? 'Ya existe un envío con este folio. No podemos confirmar que incluya tus cambios o todos estos archivos. Contacta al consultorio antes de volver a enviarlo.'
        : archivos.length && !e?.code
        ? 'No pudimos confirmar el envío por un corte de conexión. Tus estudios siguen listos: presiona Enviar nuevamente.'
        : config
        ? 'No pudimos enviar tus respuestas por un problema del consultorio, no por tu conexión. Por favor avísale a la clínica.'
        : 'No se pudieron enviar tus respuestas. Revisa tu conexión e inténtalo de nuevo.';
      setError(msg);
      throw new Error(msg);
    }
  };

  if (enviado) {
    const local = modoAlmacenamiento() === 'local';
    const primerNombre = enviado.paciente?.nombre ? enviado.paciente.nombre.trim().split(/\s+/)[0] : '';
    const partesEstudios = [];
    const estudiosRecibidos = enviado.adjuntos?.length || 0;
    if (estudiosRecibidos > 0) partesEstudios.push(`También recibimos ${estudiosRecibidos === 1 ? 'el estudio que subiste' : `los ${estudiosRecibidos} estudios que subiste`}.`);
    // No callar los estudios que fallaron: la paciente podría creer que llegaron.
    if (estudiosEstado.errores > 0) partesEstudios.push(`No pudimos recibir ${estudiosEstado.errores === 1 ? 'uno de tus estudios' : `${estudiosEstado.errores} de tus estudios`}; si quieres, llévalos impresos a tu consulta.`);
    const estudiosTexto = partesEstudios.length ? ' ' + partesEstudios.join(' ') : '';
    const urgente = enviado.alertaSeguridad?.urgente === true;
    const crisisPhq9 = enviado.alertaSeguridad?.phq9?.positivo === true;
    const folio = String(enviado.id || '').slice(0, 8).toUpperCase() || 'CONFIRMADO';
    const enviadoEn = new Date(enviado.submittedAtClient || Date.now());
    const fechaEnvio = Number.isNaN(enviadoEn.getTime())
      ? 'Enviado correctamente'
      : new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(enviadoEn);
    return (
      <div className="portal portal-centro">
        <Grano />
        <div className="portal-tarjeta-fin" ref={confirmacionRef} tabIndex={-1} role="status" aria-live="polite">
          <img className="portal-logo" src="/marca/logo_maestro_web.svg" alt="dr. jiménez, ginecología" />
          <CheckCircle2 className="portal-fin-check" aria-hidden="true" />
          <h1>Gracias{primerNombre ? `, ${primerNombre}` : ''}.</h1>
          <p>{local ? 'Prueba guardada solo en este navegador. No se envió al consultorio ni a Supabase.' : <>Tus respuestas llegaron al consultorio del Dr. Iván Jiménez Martínez.{estudiosTexto} Las revisará antes de tu consulta para dedicarle el tiempo a lo que más te importa.</>}</p>
          <div className="portal-recibo" aria-label="Comprobante de envío">
            <div><span>Folio</span><b>{folio}</b></div>
            <div><span>{local ? 'Guardado local' : 'Enviado'}</span><b>{fechaEnvio}</b></div>
            <div><span>Archivos</span><b>{estudiosRecibidos}</b></div>
            {estudiosRecibidos > 0 && (
              <ul>
                {enviado.adjuntos.map((archivo) => (
                  <li key={archivo.ruta || archivo.nombre}><FileText aria-hidden="true" />{archivo.nombre}</li>
                ))}
              </ul>
            )}
          </div>
          {crisisPhq9 && <AvisoCrisisPhq9 final />}
          {urgente ? (
            <div className="portal-fin-urgente" role="alert">
              <b>El envío no sustituye atención urgente.</b>
              <p>No esperes a que el consultorio revise el cuestionario. Busca atención médica de urgencia ahora.</p>
            </div>
          ) : (
            <p className="portal-fin-nota">{local ? 'Este comprobante es únicamente de prueba.' : 'No necesitas volver a enviarlo. Ya puedes cerrar esta ventana.'}</p>
          )}
          <button type="button" className="portal-imprimir-recibo" onClick={() => globalThis.print?.()}>
            <Printer aria-hidden="true" />Imprimir o guardar comprobante
          </button>
          <div className="portal-credito">{CREDITO}</div>
        </div>
      </div>
    );
  }

  if (restauracion.cargando) {
    return (
      <div className="portal portal-centro">
        <Grano />
        <div className="portal-tarjeta-fin portal-restaurando" role="status">
          <LoaderCircle className="is-spinning" aria-hidden="true" />
          <h1>Recuperando tu cuestionario</h1>
          <p>Estamos abriendo tu enlace privado.</p>
        </div>
      </div>
    );
  }

  if (tokenInicial && !restauracion.borrador) {
    return <div className="portal portal-centro"><Grano />
      <div className="portal-tarjeta-fin" role="alert">
        <h1>No pudimos abrir tu cuestionario</h1><p>{error}</p>
        <button type="button" className="portal-imprimir-recibo" onClick={() => globalThis.location.reload()}>Reintentar</button>
        <a href="#cita=invalida">Empezar un cuestionario nuevo</a>
      </div>
    </div>;
  }

  return (
    <div className="portal">
      <Grano />
      <header className="portal-hero">
        <div className="portal-hero-inner">
          <div className="portal-masthead">
            <div className="portal-marca">
              <img className="portal-hero-logo" src="/marca/logo_maestro_web.svg" alt="dr. jiménez, ginecología" />
              <p className="portal-hero-titulo">Preconsulta ginecológica</p>
            </div>
            <a href="/privacidad" target="_blank" rel="noopener noreferrer"><LockKeyhole size={16} aria-hidden="true" />Aviso de privacidad</a>
          </div>
        </div>
      </header>
      {error && <div className="portal-error">{error}</div>}
      {enlaceContinuacion && (
        <aside className="portal-continuacion" aria-live="polite">
          <Link2 aria-hidden="true" />
          <div>
            <b>{mensajeContinuacion || 'Tu cuestionario quedó guardado.'}</b>
            <span>Vence en {BORRADOR_REMOTO_VIGENCIA_HORAS} horas. Quien tenga el enlace puede abrir tus respuestas. En esta misma pestaña verificaremos tus estudios; en otro dispositivo tendrás que adjuntarlos otra vez. La autorización no se guarda.</span>
            <input value={enlaceContinuacion} readOnly aria-label="Enlace privado para continuar el cuestionario" onFocus={(e) => e.target.select()} />
          </div>
          <button type="button" onClick={() => copiarEnlace()} title="Copiar enlace" aria-label="Copiar enlace privado">
            <Copy aria-hidden="true" />
          </button>
        </aside>
      )}
      <div className="portal-form">
        <PreConsulta
          key={tokenInicialRef.current || 'nuevo'}
          onEnviar={onEnviar}
          ambito={ambito}
          folio={respuestaId}
          borradorInicial={tokenInicialRef.current ? (restauracion.borrador || {}) : null}
          onGuardarParaDespues={onGuardarParaDespues}
          onBorradorCambio={onBorradorCambio}
          guardandoParaDespues={guardandoParaDespues}
          enlaceContinuacion={enlaceContinuacion}
          extraAntesDeEnviar={({ consentimientoAceptado, enviando }) => (
            estudiosFolder
              ? (
                <SubirEstudios
                  ref={estudiosRef}
                  folder={estudiosFolder}
                  habilitado={consentimientoAceptado}
                  bloqueado={enviando}
                  archivosIniciales={adjuntosRef.current}
                  pendientesIniciales={pendientesRef.current}
                  onEstadoCambio={onEstudiosEstado}
                />
              )
              : <div className="pc-grupo">
                  <p>El buzón de estudios no está disponible en esta vista. No se enviarán archivos.</p>
                  <label className="pc-consentimiento">
                    <input type="checkbox" checked={estudiosEstado.decision === 'no'} onChange={e => setEstudiosEstado(s => ({ ...s, decision: e.target.checked ? 'no' : null }))} />
                    <span>No adjuntaré estudios en este envío.</span>
                  </label>
                </div>
          )}
          envioBloqueado={!!bloqueoEnvioEstudios(estudiosEstado)}
          envioBloqueadoMensaje={bloqueoEnvioEstudios(estudiosEstado)}
          estudiosEstado={estudiosEstado}
        />
        <footer className="portal-colofon">
          <img className="portal-footer-logo" src="/marca/logo_maestro_web.svg" alt="dr. jiménez, ginecología" />
          <div className="portal-credito">{CREDITO}</div>
        </footer>
      </div>
    </div>
  );
}
