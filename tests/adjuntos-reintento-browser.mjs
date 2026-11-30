// Sin credenciales: el SDK real habla exclusivamente con un doble HTTP en memoria.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {createServer} from 'vite';
import {reporteClinico} from './precarga-clinica-fixtures.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const api='http://127.0.0.1:45679';
const vite=await createServer({envDir:false,cacheDir:'/tmp/drj-qa-vite-'+randomUUID(),
  define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(api),'import.meta.env.VITE_SUPABASE_ANON_KEY':'"qa-local"'},
  server:{host:'127.0.0.1',port:0,strictPort:true}});
let browser;
try {
  await vite.listen();
  const base=vite.resolvedUrls.local[0];
  browser=await chromium.launch({headless:true,channel:'chrome'});
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  const page=await ctx.newPage();
  page.setDefaultTimeout(9000);
  const objetos=new Map(), borradores=new Map(), intentos=[];
  let borrados=0, ocultarPdf=false;
  await ctx.route('**/*',async route=>{
    const req=route.request(), u=new URL(req.url());
    if(u.origin===new URL(base).origin) return route.continue();
    if(u.origin!==api) return route.abort();
    const url=u.pathname, method=req.method();
    const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(url.startsWith('/auth/v1/')){
      const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
      const jwt=[enc({alg:'HS256',typ:'JWT'}),enc({sub:'qa',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600}),'cWE'].join('.');
      return json({access_token:jwt,refresh_token:'qa-local',token_type:'bearer',expires_in:3600,user:{id:'qa',identities:[],is_anonymous:true}});
    }
    if(url.includes('/object/list/')) {
      const prefijo=req.postDataJSON().prefix+'/';
      return json([...objetos].filter(([k])=>k.startsWith(prefijo)&&!(ocultarPdf&&k.endsWith('.pdf')))
        .map(([k,b])=>({name:k.slice(prefijo.length),metadata:{size:b.length}})));
    }
    if(url.startsWith('/storage/v1/object/estudios/') && method==='POST') {
      const key=decodeURIComponent(url.slice('/storage/v1/object/estudios/'.length));
      const raw=req.postDataBuffer(), tipo=req.headers()['content-type'];
      const form=tipo.includes('multipart/') ? await new Response(raw,{headers:{'content-type':tipo}}).formData() : null;
      const file=form && [...form.values()].find(f=>typeof f.arrayBuffer==='function');
      objetos.set(key,file?Buffer.from(await file.arrayBuffer()):raw);
      return json({Key:'estudios/'+key,Id:randomUUID()});
    }
    if(url.startsWith('/storage/') && method==='DELETE') { borrados++; return json([]); }
    if(url.includes('/rpc/')){
      const d=req.postDataJSON();
      if(url.endsWith('/guardar_borrador_preconsulta')) borradores.set(d.p_token,d.p_contenido);
      if(url.endsWith('/leer_borrador_preconsulta')) return json(borradores.get(d.p_token)||null);
      if(url.endsWith('/borrar_borrador_preconsulta')) borradores.delete(d.p_token);
      return json(true);
    }
    if(url==='/rest/v1/respuestas' && method==='POST'){
      intentos.push(req.postDataJSON());
      return intentos.length===1 ? json({code:'PGRST000',message:'Prueba temporal'},503) : json(null,201);
    }
    return json({message:'Ruta de prueba no prevista'},404);
  });
  await page.goto(base);
  await page.evaluate(r=>sessionStorage.setItem('drj_preconsulta_borrador_v3',JSON.stringify({guardadoEn:Date.now(),pasoId:'envio',
    demografia:{nombre:'Prueba Sintética',edad:44},hc:{...r.autoReporte.hc,motivo:'Control sintético',visitaSeguimiento:true,
      temasConsulta:['dolor'],seguimientoActual:{evolucion:'mejor',nuevosSintomas:'no',diasConMolestia7:'2',detalle_dolor:'Dato ficticio'},
      numeroExpediente:'123',telefono:'5500000011',correo:'qa@example.invalid',senalesUrgencia:['ninguna']},
    mrs:{},dolor:{},atribucion:{booking_channel:'consultorio',patient_reported_source:'no_recuerdo_prefiero_no_responder'}})),reporteClinico);
  await page.reload();
  const autorizar=()=>page.locator('#consentimiento input').check();
  await autorizar();
  await page.getByRole('button',{name:'Sí, los agregaré',exact:true}).click();
  const pdf=await page.pdf(), png=await page.screenshot();
  await page.getByLabel('Adjuntar archivos',{exact:true}).setInputFiles([
    {name:'qa.pdf',mimeType:'application/pdf',buffer:pdf},{name:'qa.png',mimeType:'image/png',buffer:png}]);
  const listos=()=>page.waitForFunction(()=>document.querySelectorAll('.pc-estudios-estado.is-listo').length===2,null,{timeout:10000});
  await listos();
  await page.getByRole('button',{name:'Continuar después'}).click();
  await page.waitForURL('**/#continuar=*');
  await page.goto(base);
  await page.getByRole('link',{name:'Retomar mi cuestionario y mis estudios'}).click();
  await autorizar(); await listos();
  assert.equal(objetos.size,2);
  await page.waitForTimeout(2100);
  const enviar=()=>page.getByRole('button',{name:'Enviar cuestionario y estudios',exact:true}).click();
  ocultarPdf=true;
  await enviar();
  await page.locator('.pc-estudios-estado.is-error').waitFor();
  assert.equal(intentos.length,0);
  assert.equal(await page.locator('.pc-estudios-estado.is-listo').count(),1);
  ocultarPdf=false;
  await page.reload(); await autorizar(); await listos(); await page.waitForTimeout(2100);
  await enviar();
  await page.getByText('No se pudieron enviar tus respuestas.',{exact:false}).first().waitFor();
  assert.equal(await page.locator('.portal-recibo').count(),0);
  await enviar();
  await page.locator('.portal-recibo').waitFor();
  assert.equal(await page.locator('.portal-recibo li').count(),2);
  assert.equal(intentos.length,2);
  assert.equal(intentos[0].id,intentos[1].id);
  const r=intentos[1].contenido;
  assert.deepEqual(r.adjuntos,intentos[0].contenido.adjuntos);
  for(const a of r.adjuntos) assert.equal(objetos.get(a.ruta).length,a.bytes);
  assert.ok(objetos.get(r.adjuntos.find(a=>a.nombre==='qa.pdf').ruta).equals(pdf));
  assert.equal(r.paciente.numeroExpediente,'123');
  assert.equal(r.autoReporte.seguimiento.diasConMolestia7,'2');
  assert.equal(borrados,0);
  console.log('OK: PDF y foto, original/continuación, verificación parcial, fallo de insert, reintento y recibo del mismo folio; seguimiento sin cuenta.');
} finally {await browser?.close(); await vite.close();}
