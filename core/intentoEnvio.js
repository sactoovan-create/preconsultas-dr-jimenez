import { buzonActivo, nuevaCarpeta } from './estudios.js';
import { nuevaRespuestaId } from './respuestas.js';

export const CLAVE_INTENTO_ENVIO = 'drj_preconsulta_intento_envio_v2';
export const VIGENCIA_INTENTO_MS = 4 * 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CARPETA = /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/;
const ARCHIVO = 'drj_intentos_privados_v1';
const HORAS_48 = 48 * 60 * 60 * 1000;

function vigente(i, ahora) {
  return i && UUID.test(i.respuestaId) && ahora < (i.venceEn || Number(i.creadoEn) + VIGENCIA_INTENTO_MS);
}
function privados(storage, ahora) {
  const filas = JSON.parse(storage?.getItem(ARCHIVO) || '[]');
  return Array.isArray(filas) ? filas.filter(i => vigente(i, ahora) && i.ambito) : [];
}
function persistir(i, storage, ahora) {
  const filas = privados(storage, ahora).filter(f => f.respuestaId !== i.respuestaId && f.ambito !== i.ambito);
  if (i.ambito) filas.push(i);
  storage?.setItem(ARCHIVO, JSON.stringify(filas));
  storage?.setItem(CLAVE_INTENTO_ENVIO, JSON.stringify(i));
}
export function continuacionDelOrigen(origen, storage = globalThis.sessionStorage) {
  try {
    return privados(storage, Date.now()).reverse().find(i => i.origen === origen && i.ambito.startsWith('continuar:'))?.ambito.slice('continuar:'.length) || '';
  } catch { return ''; }
}
export function separarOrigen(origen, storage = globalThis.sessionStorage) {
  try {
    const filas = privados(storage, Date.now());
    for (const i of filas) if (i.origen === origen) delete i.origen;
    storage.setItem(ARCHIVO, JSON.stringify(filas));
    const activo = JSON.parse(storage.getItem(CLAVE_INTENTO_ENVIO) || 'null');
    if (activo && activo.origen === origen) {
      delete activo.origen;
      storage.setItem(CLAVE_INTENTO_ENVIO, JSON.stringify(activo));
    }
  } catch { /* El enlace privado sigue siendo válido. */ }
}

function adjuntosValidos(adjuntos) {
  if (!Array.isArray(adjuntos)) return [];
  return adjuntos.slice(0, 10).flatMap((archivo) => {
    const path = String(archivo?.path || '');
    if (!/^[^/]+\/[^/]+$/.test(path)) return [];
    return [{
      path,
      nombre: String(archivo?.nombre || 'estudio').slice(0, 160),
      size: Number(archivo?.size || 0),
    }];
  });
}

function nombresPendientes(nombres) {
  return Array.isArray(nombres) ? nombres.slice(0,10).filter(n=>typeof n==='string' && n.trim()).map(n=>n.slice(0,160)) : [];
}

export function cargarIntentoEnvio({
  storage = globalThis.sessionStorage,
  backendActivo = buzonActivo(),
  ahora = Date.now(),
  ambito = '',
  crearId = nuevaRespuestaId,
  crearCarpeta = nuevaCarpeta,
} = {}) {
  const crear = () => ({
    respuestaId: crearId(),
    estudiosFolder: backendActivo ? crearCarpeta() : null,
    adjuntos: [],
    creadoEn: ahora,
    ambito,
  });
  try {
    const actual = JSON.parse(storage?.getItem(CLAVE_INTENTO_ENVIO) || 'null');
    if (vigente(actual, ahora) && actual.ambito && actual.ambito !== ambito) persistir(actual, storage, ahora);
    const guardado = vigente(actual, ahora) && (actual.ambito || '') === ambito
      ? actual : privados(storage, ahora).find(i => i.ambito === ambito);
    const intento = guardado
      ? {
        ...guardado,
        adjuntos: adjuntosValidos(guardado.adjuntos),
        pendientesSeleccion: nombresPendientes(guardado.pendientesSeleccion),
        estudiosFolder: backendActivo
          ? (CARPETA.test(String(guardado.estudiosFolder || ''))
            ? guardado.estudiosFolder
            : crearCarpeta())
          : null,
      }
      : crear();
    persistir(intento, storage, ahora);
    return intento;
  } catch (_) {
    return crear();
  }
}

export function guardarAdjuntosIntento(adjuntos, storage = globalThis.sessionStorage, respuestaId = null, pendientes = []) {
  try {
    const guardado = JSON.parse(storage?.getItem(CLAVE_INTENTO_ENVIO) || 'null');
    if (!guardado || (respuestaId && guardado.respuestaId !== respuestaId)) return;
    persistir({
      ...guardado,
      adjuntos: adjuntosValidos(adjuntos),
      pendientesSeleccion: nombresPendientes(pendientes),
    }, storage, Date.now());
  } catch (_) { /* sin almacenamiento */ }
}

export function trasladarIntentoAContinuacion(respuestaId, token, storage = globalThis.sessionStorage) {
  try {
    const guardado = JSON.parse(storage?.getItem(CLAVE_INTENTO_ENVIO) || 'null');
    if (guardado?.respuestaId === respuestaId) {
      const origen = guardado.origen ?? guardado.ambito ?? '';
      persistir({...guardado, origen, ambito:'continuar:'+token, venceEn:Date.now()+HORAS_48}, storage, Date.now());
    }
  } catch (_) { /* sin almacenamiento */ }
}
export function borrarIntentoEnvio(storage = globalThis.sessionStorage, respuestaId = null) {
  try {
    const id = JSON.parse(storage?.getItem(CLAVE_INTENTO_ENVIO) || 'null')?.respuestaId;
    storage?.setItem(ARCHIVO, JSON.stringify(privados(storage, Date.now()).filter(i => i.respuestaId !== (respuestaId || id))));
    if (respuestaId && id !== respuestaId) return;
    storage?.removeItem(CLAVE_INTENTO_ENVIO);
  } catch (_) { /* sin almacenamiento */ }
}
