// SPDX-License-Identifier: Apache-2.0
// Run with node apps/yuzuos/scripts/cinema/server.ts after building yuzu-mediad.
import { extensions, type PluginAccount } from './plugins.ts';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const host = '127.0.0.1';
const port = Number(process.env.CINEMA_PORT ?? 43871);
const binary = new URL('../../daemons/target/debug/yuzu-mediad', import.meta.url);
const worker = new URL('../../dist/daemons/lampa-worker.mjs', import.meta.url);
if (!existsSync(binary) || !existsSync(worker)) {
  console.error('Cinema requires a built yuzu-mediad and lampa-worker.mjs');
  process.exit(1);
}
const folder = mkdtempSync('/tmp/yuzu-cinema-');
const socket = join(folder, 'media.sock');
const daemon = spawn(fileURLToPath(binary), [], {
  env: {
    ...process.env,
    YUZU_MEDIAD_SOCKET: socket,
    YUZU_MEDIA_TESTBENCH: '1',
    YUZU_LAMPA_WORKER: fileURLToPath(worker),
    YUZU_NODE_BIN: process.execPath,
    RUST_LOG: 'off',
  },
  stdio: 'ignore',
});
daemon.on('error', () => { console.error('Build yuzu-mediad first'); process.exit(1); });
daemon.on('exit', () => process.exit(1));
process.on('exit', () => {
  daemon.kill();
  rmSync(folder, { recursive: true, force: true });
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));

type Input = Record<string,string>;
interface Output extends PluginAccount {
  connected?: boolean;
  code?: string;
  qr?: string;
  ticket?: string;
  interval?: number;
  id?: string;
  cubConnected?: boolean;
  jellyfinConnected?: boolean;
  syncedPlugins?: number;
  pluginsOk?: boolean;
  bookmarks?: number;
  timeline?: number;
  items?: {id:string; name:string; series?:string}[];
  total?: number;
  versions?: {quality:string; hdr:boolean; audio:string[]; subs:string[]}[];
  lampa?: {status:string; enabled:number; loaded:number; ticketsIssued:number; ticketsFailed:number;
    authorization:boolean|null; offers:number|null; pluginErrors:number};
  sources?: {provider:string; quality:string; hdr:boolean; url:string; audioTracks:unknown[]; subtitleTracks:unknown[]}[];
}

function rpc(method:string, params:Record<string,string|boolean|number> = {}):Promise<Output> {
  return new Promise((resolve,reject) => {
    const client = createConnection(socket);
    let buffer = '';
    client.setTimeout(method==='sources.resolve' ? 55000 : 16000, () => client.destroy(new Error('Connection timed out')));
    client.once('error',reject);
    client.once('close',() => reject(new Error('offline')));
    client.once('connect',() => client.write(JSON.stringify({id:1,method,params})+'\n'));
    client.setEncoding('utf8');
    client.on('data',chunk=>{
      buffer+=chunk;
      if(!buffer.includes('\n'))return;
      client.destroy();
      try {
        const response=JSON.parse(buffer);
        if(response.error)reject(new Error(response.error));
        else resolve(response.result);
      } catch(error) {reject(error);}
    });
  });
}
const pending = new Map<string,string>();
async function run(action:string, data:Input) {
  const provider = data.provider;
  if(provider!=='cub' && provider!=='jellyfin')throw new Error('provider');
  if(action==='ticket' && provider==='cub'){
    const {ticket}=await rpc('accounts.ticket',{aud:data.aud??'',refresh:data.refresh==='true'});
    return {ticket};
  }
  if(action==='extensions'){
    return {entries:extensions(await rpc('accounts.status'),host+':'+port)};
  }
  if(action==='trace'){
    const stage=data.stage??'';
    if(!/^(script|cors|http|html|timeout)$/.test(stage))throw new Error('stage');
    const features=(data.features??'').split(',').filter(v=>/^(Account|pluginToken|Component|Listener|Reguest|Storage|Activity|Player|Modal|Select|Template|Manifest|Utils|iframe|script|jquery|jQuery|window|document|token|login|auth|email|logged|device_id|loadScript|putScript|XMLHttpRequest|fetch|WebSocket|localStorage|addEventListener|tmdb|imdb_id|quality|voice|subtitle)$/.test(v));
    console.log('plugin',stage,Number(data.status),Number(data.size),features.join(','));
    return {ok:true};
  }
  if(action==='mirrors')return {hosts:await rpc('accounts.mirrors')};
  if(action==='status'){
    const state=await rpc('accounts.status');
    return {connected:provider==='cub'?state.cubConnected:state.jellyfinConnected};
  }
  if(action==='start'||action==='stop'){
    const id=pending.get(provider);
    pending.delete(provider);
    if(id)await rpc('accounts.cancel',{id});
    if(action==='stop'){
      await rpc('accounts.'+provider+'_logout');
      return {connected:false};
    }
    const pair=await rpc('accounts.pair',{provider,serverUrl:data.serverUrl??'',...(data.mirror?{mirror:data.mirror}:{})});
    if(!pair.id || !pair.code)throw new Error('pair');
    pending.set(provider,pair.id);
    return {code:pair.code,qr:pair.qr,interval:pair.interval};
  }
  if(action==='poll'){
    const id=pending.get(provider);
    if(!id)throw new Error('Code expired');
    const result=await rpc('accounts.poll',{id});
    if(result.connected)pending.delete(provider);
    return {connected:result.connected,interval:result.interval};
  }
  if(provider==='cub'){
    if(action==='sources'){
      const imdbId=data.imdbId?.trim()??'';
      const title=data.title?.trim()??'';
      const year=Number(data.year);
      const tmdbId=Number(data.tmdbId);
      const kinopoiskId=Number(data.kinopoiskId);
      const releaseDate=data.releaseDate?.startsWith(String(year)+'-')?data.releaseDate:'';
      const lampaSource=data.lampaSource?.trim()??'';
      const lampaVoice=data.lampaVoice?.trim()??'';
      if(!/^tt\d{5,12}$/.test(imdbId)||!title||title.length>200||!Number.isInteger(year)||year<1888||year>2100||
        (data.tmdbId && (!Number.isSafeInteger(tmdbId)||tmdbId<1))||
        (data.kinopoiskId && (!Number.isSafeInteger(kinopoiskId)||kinopoiskId<1))||
        lampaSource.length>80||lampaVoice.length>80||
        (releaseDate&&!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)))throw new Error('Invalid movie details');
      const {lampa,sources}=await rpc('sources.resolve',{
        imdbId,title,year,...(tmdbId?{tmdbId}:{}),...(kinopoiskId?{kinopoiskId}:{}),
        ...(releaseDate?{releaseDate}:{}),
        ...(lampaSource?{lampaSource}:{}),
        ...(lampaVoice?{lampaVoice}:{}),
      });
      if(!lampa||!sources)throw new Error('Build yuzu-mediad again');
      return {lampa,streams:sources.filter(source=>source.provider==='lampa').map(source=>{
        const pathname=new URL(source.url).pathname;
        const format=pathname.match(/\.(m3u8|mpd|mp4|webm|mkv|mov)$/i)?.[1]?.toLowerCase()??'unknown';
        return {format,quality:source.quality,hdr:source.hdr,audio:source.audioTracks.length,subtitles:source.subtitleTracks.length};
      })};
    }
    if(action==='login'){
      await rpc('accounts.cub_login',{deviceCode:data.deviceCode??'',...(data.mirror?{mirror:data.mirror}:{})});
      return {connected:true};
    }
    if(action==='sync'){
      const res=await rpc('accounts.cub_sync');
      return {plugins:res.pluginsOk?res.syncedPlugins:null,bookmarks:res.bookmarks,timeline:res.timeline};
    }
  }else{
    if(action==='login'){
      await rpc('accounts.jellyfin_login',{serverUrl:data.serverUrl??'',username:data.username??'',password:data.password??''});
      return {connected:true};
    }
    if(action==='library'){
      const {total,items}=await rpc('diagnostics.library',{query:data.query??''});
      return {total,items};
    }
    if(action==='probe'){
      const {versions}=await rpc('diagnostics.probe',{item:data.item??''});
      return {versions};
    }
  }
  throw new Error('action');
}

const files=new Map([['/', ['index.html','text/html']],['/style.css',['style.css','text/css']],['/app.js',['app.js','text/javascript']]]);
files.set('/extension.html',['extension.html','text/html']);
files.set('/extension.js',['extension.js','text/javascript']);
files.set('/jquery.js',['../../node_modules/jquery/dist/jquery.min.js','text/javascript']);
files.set('/runtime.js',['runtime.js','text/javascript']);
files.set('/plugins.js',['plugins.js','text/javascript']);
const busy=new Set<string>();
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'");
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  const route=req.url??'';
  if(req.headers.host!==host+':'+port)return res.writeHead(403).end();
  if(route==='/extension.html')res.setHeader('Content-Security-Policy', "default-src 'none'; script-src blob: https: 'unsafe-eval' http://"+host+":"+port+"; connect-src https:; img-src data: https:; style-src 'unsafe-inline'; frame-ancestors 'self'; form-action 'none'; base-uri 'none'; sandbox allow-scripts");
  const file=files.get(route);
  if(req.method==='GET' && file){
    return res.writeHead(200,{'Content-Type':file[1]+'; charset=utf-8'}).end(readFileSync(new URL(file[0],import.meta.url)));
  }
  const action=route.slice(1);
  if(req.method!=='POST'||req.headers.origin!=='http://'+host+':'+port||req.headers['content-type']!=='application/json'||
    !/^\/(start|stop|poll|login|ticket|extensions|trace|mirrors|status|sync|library|probe|sources)$/.test(route))return res.writeHead(403).end();
  const start=Date.now();
  let provider='';
  res.setHeader('Content-Type','application/json');
  try {
    let body='';
    req.setEncoding('utf8');
    for await(const part of req){
      body+=part;
      if(body.length>8192)return res.writeHead(413).end();
    }
    const data:Input=JSON.parse(body);
    if(!['jellyfin','cub'].includes(data.provider)||Object.values(data).some(x=>typeof x!=='string'))return res.writeHead(400).end();
    if(action==='extensions' || action==='trace' || action==='ticket')return res.end(JSON.stringify(await run(action,data)));
    const lock=action==='sources'?'sources':data.provider;
    if(busy.has(lock))return res.writeHead(409).end(JSON.stringify({error:'Запрос уже выполняется'}));
    provider=data.provider;
    busy.add(lock);
    let out;
    try{out=await run(action,data);}
    finally{busy.delete(lock);}
    const stats='versions' in out ? out.versions?.map(v=>[v.quality,v.hdr,v.audio.length,v.subs.length]):
      'total' in out ? out.total : 'plugins' in out ? out : 'connected' in out ? out.connected : 'issued';
    console.log(provider,action,Date.now()-start,'ms',action==='ticket'?'granted':JSON.stringify(stats));
    res.end(JSON.stringify(out));
  }catch(error){
    const message=error instanceof Error?error.message:'';
    const reason=/^(HTTP \d{3}|Code expired( or declined)?|Connection timed out|Invalid Jellyfin URL|Connection failed, check server URL and TLS|Unexpected server response|CUB did not authorize this device|CUB sync returned no usable data|Invalid movie details|Build yuzu-mediad again)$/.test(message)?message:'Ошибка запроса';
    console.log(provider,action,Date.now()-start,'ms',reason);
    res.writeHead(400).end(JSON.stringify({error:reason}));
  }
});
for(let retry=0; ;retry++){
  try{await rpc('accounts.status');break;}
  catch(error){if(retry>=50)throw error;await delay(100);}
}
server.listen(port,host,()=>console.log('Cinema http://'+host+':'+port));
