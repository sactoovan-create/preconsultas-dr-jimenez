import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer as httpServer} from 'node:http';
import {createServer} from 'vite';
import {randomUUID} from 'node:crypto';

test('SDK del portal: PDF y PNG íntegros, reanudar el folio y reintentar sin perder ni duplicar estudios',async()=>{
  const api='http://127.0.0.1:45679', objetos=new Map(), envios=[];
  const memoria=new Map();
  const storage={getItem:k=>memoria.get(k)??null,setItem:(k,v)=>memoria.set(k,v),removeItem:k=>memoria.delete(k)};
  const vite=await createServer({envDir:false,server:{middlewareMode:true,watch:null,hmr:{server:httpServer()}},
    appType:'custom',optimizeDeps:{noDiscovery:true,include:[]},
    define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(api),'import.meta.env.VITE_SUPABASE_ANON_KEY':'"qa-local"'}});
  const original=globalThis.fetch;
  globalThis.window={sessionStorage:storage};
  let ocultar='', rechazar=true, duplicado=false;
  globalThis.fetch=async(input,init)=>{
    const req=new Request(input,init), u=new URL(req.url);
    assert.equal(u.origin,api);
    const p=u.pathname;
    if(p==='/auth/v1/signup') {
      const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
      return Response.json({access_token:[enc({alg:'HS256'}),enc({sub:'qa',exp:Math.floor(Date.now()/1000)+3600}),'cWE'].join('.'),
        refresh_token:'qa',token_type:'bearer',expires_in:3600,user:{id:'qa',identities:[],is_anonymous:true}});
    }
    if(p.includes('/object/list/')) {
      const {prefix}=await req.json();
      return Response.json([...objetos].filter(([key])=>key.startsWith(prefix+'/')&&key!==ocultar)
        .map(([key,bytes])=>({name:key.slice(prefix.length+1),metadata:{size:bytes.length}})));
    }
    if(p.startsWith('/storage/v1/object/sign/estudios/')) {
      const key=p.slice('/storage/v1/object/sign/estudios/'.length);
      if(!objetos.has(key)) return new Response(null,{status:404});
      if(req.method==='POST') return Response.json({signedURL:'/object/sign/estudios/'+key+'?token=local'});
      if(req.method==='GET' && u.searchParams.get('token')==='local') return new Response(objetos.get(key));
    }
    if(p.startsWith('/storage/v1/object/estudios/')&&req.method==='POST') {
      const key=decodeURIComponent(p.slice('/storage/v1/object/estudios/'.length));
      const form=await req.formData(), file=[...form.values()].find(v=>typeof v.arrayBuffer==='function');
      objetos.set(key,Buffer.from(await file.arrayBuffer()));
      return Response.json({Key:'estudios/'+key,Id:randomUUID()});
    }
    if(p==='/rest/v1/respuestas'&&req.method==='POST') {
      envios.push(await req.json());
      if (duplicado) return Response.json({code:'23505',message:'duplicate key: respuestas_pkey'},{status:409});
      return rechazar ? Response.json({code:'PGRST000',message:'Fallo de prueba'},{status:503}) : new Response(null,{status:201});
    }
    throw Error('Petición no prevista en la prueba aislada: '+p);
  };
  try {
    const {subirEstudio,confirmarEstudiosSubidos,listarEstudios,firmarEstudio}=await vite.ssrLoadModule('/core/estudios.js');
    const {guardarRespuesta}=await vite.ssrLoadModule('/core/respuestas.js');
    const {cargarIntentoEnvio,guardarAdjuntosIntento,trasladarIntentoAContinuacion,continuacionDelOrigen}=await vite.ssrLoadModule('/core/intentoEnvio.js');
    const {construirRegistro}=await vite.ssrLoadModule('/core/registroPreconsulta.js');
    const cargar=ambito=>cargarIntentoEnvio({storage,backendActivo:true,ambito});
    const inicial=cargar('');
    const pdf=Buffer.from('%PDF-1.4\n% PRUEBA SINTETICA\n%%EOF');
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
    const archivos=await Promise.all([subirEstudio(inicial.estudiosFolder,new File([pdf],'qa.pdf',{type:'application/pdf'})),
      subirEstudio(inicial.estudiosFolder,new File([png],'qa.png',{type:'image/png'}))]);
    assert.ok(objetos.get(archivos[0].path).equals(pdf));
    assert.ok(objetos.get(archivos[1].path).equals(png));
    guardarAdjuntosIntento(archivos,storage,inicial.respuestaId,['pendiente.pdf']);
    trasladarIntentoAContinuacion(inicial.respuestaId,'t'.repeat(43),storage);
    const rec=cargar('continuar:'+continuacionDelOrigen('',storage));
    assert.equal(rec.respuestaId,inicial.respuestaId);
    assert.deepEqual(rec.pendientesSeleccion,['pendiente.pdf']);
    ocultar=archivos[0].path;
    await assert.rejects(confirmarEstudiosSubidos(rec.estudiosFolder,rec.adjuntos,{esperas:[0]}),
      e=>e.code==='confirmacion'&&e.rutas.length===1&&e.rutas[0]===ocultar);
    assert.equal(envios.length,0);
    ocultar='';
    const listos=await confirmarEstudiosSubidos(rec.estudiosFolder,rec.adjuntos);
    const registro=construirRegistro({hc:{},dolor:{},mrs:{}},rec.estudiosFolder,listos,rec.respuestaId,'si');
    await assert.rejects(guardarRespuesta(registro),e=>e.code==='PGRST000');
    rechazar=false;
    const recibido=await guardarRespuesta(registro);
    assert.deepEqual(envios[0],envios[1]);
    assert.equal(recibido.id,inicial.respuestaId);
    assert.equal(recibido.adjuntos.length,2);
    for(const a of recibido.adjuntos) assert.equal(a.bytes,objetos.get(a.ruta).length);
    const visibles=await listarEstudios(rec.estudiosFolder);
    assert.deepEqual(visibles.map(a=>a.ruta).sort(),archivos.map(a=>a.path).sort());
    for(const [i,a] of archivos.entries()){
      const descarga=await fetch(await firmarEstudio(a.path));
      assert.ok(descarga.ok);
      assert.ok(Buffer.from(await descarga.arrayBuffer()).equals([pdf,png][i]));
    }
    duplicado=true;
    assert.equal((await guardarRespuesta(registro)).id,recibido.id);
    await assert.rejects(guardarRespuesta({...registro,adjuntos:registro.adjuntos.slice(1)}),e=>e.code==='folio_distinto');
  } finally {delete globalThis.window;globalThis.fetch=original;await vite.close();}
});
