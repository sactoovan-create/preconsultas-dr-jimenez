// Node 22.18+; no red ni credenciales. Simula las dos salidas de la función.
import assert from 'node:assert/strict';
import test from 'node:test';

const id = '1b2fed2e-63aa-410a-a453-c7001669c380';
const evento = { type: 'INSERT', schema: 'public', table: 'respuestas', record: { id, nombre: 'Prueba QA' } };
const entorno = {
  WEBHOOK_SECRET: 'secreto-de-pruebas',
  PRECONSULTAS_AVISO_TOKEN: 'token-de-pruebas-solo-para-el-erp',
  RESEND_API_KEY: 'correo-de-pruebas', DESTINO_CORREO: 'prueba@example.invalid',
};
const erp = 'https://consultorio-erp2.onrender.com/preconsultas/aviso/';
const correo = 'https://api.resend.com/emails';
let handler;
globalThis.Deno = { env: { get: key => entorno[key] }, serve: fn => { handler = fn; } };
await import('../supabase/functions/notificar-respuesta/index.ts');
const enviar = (body = evento, secreto = entorno.WEBHOOK_SECRET) => handler(new Request('https://local.invalid', {
  method: 'POST', body: JSON.stringify(body), headers: { 'x-webhook-secret': secreto },
}));

test('al ERP solo va el folio del INSERT autenticado; no se reenvía el expediente', async t => {
  const red = t.mock.method(globalThis, 'fetch', async url => new Response(null, { status: url === erp ? 204 : 200 }));
  assert.equal((await enviar(evento, 'no-autorizado')).status, 401);
  assert.equal(red.mock.callCount(), 0);
  assert.equal((await enviar()).status, 200);
  const llamadas = red.mock.calls.map(c => c.arguments);
  assert.deepEqual(llamadas.map(([url]) => url), [erp, correo]);
  const datos = llamadas[0][1];
  assert.equal(datos.body, id);
  assert.equal(datos.method, 'POST');
  assert.equal(datos.redirect, 'error');
  assert.equal(datos.headers.Authorization, 'Bearer ' + entorno.PRECONSULTAS_AVISO_TOKEN);
  for (const variante of [{ type: 'UPDATE' }, { table: 'otra' }, { record: { id: 'inválido' } }]) {
    await enviar({ ...evento, ...variante });
  }
  assert.equal(red.mock.calls.filter(c => c.arguments[0] === erp).length, 1);
});

test('una falla del ERP no cancela el correo, ni la falta de correo cancela el aviso', async t => {
  const red = t.mock.method(globalThis, 'fetch', async url => {
    if (url === erp) throw new Error('sin conexión');
    return new Response(null, { status: 200 });
  });
  assert.equal((await enviar()).status, 200);
  const apiKey = entorno.RESEND_API_KEY;
  delete entorno.RESEND_API_KEY;
  try {
    assert.equal((await enviar()).status, 500);
    assert.deepEqual(red.mock.calls.map(c => c.arguments[0]), [erp, correo, erp]);
  } finally {
    entorno.RESEND_API_KEY = apiKey;
  }
});
