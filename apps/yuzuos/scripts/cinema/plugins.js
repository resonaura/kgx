// SPDX-License-Identifier: Apache-2.0
const container=document.querySelector('#extensions');
const movieForm=document.querySelector('#movie-check');
const extensionChoice=document.querySelector('#extension-choice');
const showExtension=document.querySelector('#show-extension');
let active;
let starting=false;
function clearCard(){
  for(const id of ['#buttons','#stages','#choice-items','#offer-items','#playback-items'])document.querySelector(id).replaceChildren();
  document.querySelector('#choices').hidden=true;
  document.querySelector('#offers').hidden=true;
  document.querySelector('#playback').hidden=true;
}
function clearRun(){
  active?.frame.remove();
  active=undefined;
  showExtension.setAttribute('aria-pressed','false');
  showExtension.textContent='Показать диалог расширения';
  document.querySelector('#extension-components').replaceChildren();
  clearCard();
  container.querySelector('details.plugin-api')?.remove();
}
document.addEventListener('cinema:cub-disconnected',()=>{
  clearRun();
  document.querySelector('#source-report').textContent='';
  container.querySelector('output').textContent='';
  extensionChoice.replaceChildren();
});
function report(stage,info){
  const messages={
    script:'Скрипт получен',html:'Вместо скрипта пришла HTML-страница',
    http:'Ответ сервера '+info.status,timeout:'Сервер не ответил',cors:'Браузер не разрешил чтение ответа'
  };
  if(!Object.hasOwn(messages,stage))return;
  container.querySelector('output').textContent=messages[stage];
  if(info.api){
    const details=document.createElement('details');
    details.className='plugin-api';
    const summary=document.createElement('summary');
    summary.textContent='Совместимость API';
    const pre=document.createElement('div');
    pre.textContent=[info.api,info.keys,info.routes].map(list=>list.join(' · ')).join(' / ');
    details.append(summary,pre);
    container.append(details);
  }
  fetch('/trace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'cub',stage,status:String(info.status||0),size:String(info.size||0),features:info.features?.join(',')||''})})
    .then(r=>{if(!r.ok)throw new Error('trace');}).catch(()=>{container.querySelector('output').textContent+=' · журнал недоступен';});
}
window.addEventListener('message',event=>{
  if(!active||event.source!==active.frame.contentWindow||event.origin!=='null'||!event.data)return;
  if(event.data.stage==='ready')return event.source.postMessage(active.payload,'*');
  if(event.data.stage==='runtime-ready'){
    active.ready=true;
    container.querySelector('output').textContent='Сессия расширения открыта';
    return;
  }
  if(event.data.stage==='components'&&Array.isArray(event.data.names)){
    const entries=event.data.names.slice(0,40).filter(name=>typeof name==='string'&&/^[\w-]{1,50}$/.test(name));
    document.querySelector('#extension-components').replaceChildren(...entries.map(name=>{
      const button=document.createElement('button');
      button.type='button';
      button.textContent='Открыть компонент · '+name;
      button.onclick=()=>event.source.postMessage({component:name},'*');
      return button;
    }));
    return;
  }
  if(event.data.stage==='playback'&&Array.isArray(event.data.urls)){
    const links=event.data.urls.slice(0,16).flatMap(value=>{
      if(typeof value!=='string'||!URL.canParse(value))return [];
      const url=new URL(value);
      return url.protocol==='https:'&&!url.username&&!url.password?[url]:[];
    });
    const buttons=links.map((url,index)=>{
      const format=url.pathname.match(/\.(m3u8|mp4|webm|mpd|mkv|mov)$/i)?.[1]?.toUpperCase();
      const button=document.createElement('button');
      button.type='button';
      button.textContent='Открыть поток '+(index+1)+(format?' · '+format:'');
      button.onclick=()=>window.open(url.href,'_blank','noopener,noreferrer');
      const probe=document.createElement('button');
      probe.type='button';
      probe.textContent='Декодировать кадр '+(index+1)+(format?' · '+format:'');
      probe.onclick=()=>{
        const endpoint='http://127.0.0.1:43873';
        const target=window.open(endpoint,'cinema-decode');
        const timer=setTimeout(()=>window.removeEventListener('message',ready),7000);
        function ready(message){
          if(message.source!==target||message.origin!==endpoint||message.data?.cinemaProbeReady!==true)return;
          window.removeEventListener('message',ready);
          clearTimeout(timer);
          target.postMessage({stream:url.href},endpoint);
        }
        window.addEventListener('message',ready);
      };
      return [button,probe];
    });
    document.querySelector('#playback-items').replaceChildren(...buttons.flat());
    document.querySelector('#playback').hidden=buttons.length===0;
    return;
  }
  if(event.data.stage==='ticket'){
    const {id,refresh}=event.data;
    const aud=typeof event.data.aud==='string'?event.data.aud.trim().toLowerCase():'';
    const host=new URL(active.payload.src).hostname;
    if(!(aud===host||aud.endsWith('.'+host))){
      event.source.postMessage({id},'*');
      return;
    }
    const origin=event.source;
    const key=aud+':'+Boolean(refresh);
    let grant=active.grants.get(key);
    if(!grant||performance.now()-grant.at>15_000){
      const request=fetch('/ticket',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'cub',aud,refresh:String(Boolean(refresh))})})
        .then(async res=>res.ok?(await res.json()).ticket:undefined)
        .catch(()=>undefined);
      grant={at:performance.now(),request};
      active.grants.set(key,grant);
    }
    void grant.request.then(value=>{
      if(origin===active?.frame.contentWindow)origin.postMessage({id,value},'*');
    });
    return;
  }
  if(event.data.stage==='buttons'){
    const actions=document.querySelector('#buttons');
    actions.replaceChildren();
    for(const entry of event.data.values){
      if(!entry.text)continue;
      const b=document.createElement('button');b.textContent=entry.text;
      b.onclick=()=>active.frame.contentWindow.postMessage({pick:entry.i},'*');
      actions.append(b);
    }
    return;
  }
  if(event.data.stage==='options'){
    const panel=document.querySelector('#choices');
    const list=document.querySelector('#choice-items');
    const items=Array.isArray(event.data.items)?event.data.items:[];
    panel.hidden=items.length===0;
    document.querySelector('#choice-title').textContent=event.data.title||'Выбрать вариант';
    list.replaceChildren();
    for(const item of items){
      const button=document.createElement('button');
      button.textContent=[item.title,item.subtitle].filter(Boolean).join(' · ');
      button.onclick=()=>active?.frame.contentWindow.postMessage({selectPick:item.index},'*');
      list.append(button);
    }
    return;
  }
  if(event.data.stage==='dialog'){
    const panel=document.querySelector('#choices');
    const list=document.querySelector('#choice-items');
    const items=Array.isArray(event.data.items)?event.data.items:[];
    panel.hidden=items.length===0;
    document.querySelector('#choice-title').textContent=event.data.title||'Выбрать поток';
    list.replaceChildren();
    for(const item of items){
      const button=document.createElement('button');
      button.textContent=item.title;
      button.onclick=()=>active?.frame.contentWindow.postMessage({dialogPick:item.index},'*');
      list.append(button);
    }
    return;
  }
  if(event.data.stage==='offers'){
    const panel=document.querySelector('#offers');
    const list=document.querySelector('#offer-items');
    const items=Array.isArray(event.data.items)?event.data.items:[];
    panel.hidden=items.length===0;
    list.replaceChildren();
    for(const item of items){
      const card=document.createElement('article');
      const title=document.createElement('strong');
      title.textContent=item.title;
      const details=document.createElement('p');
      details.textContent=[
        item.time,
        item.languages?.length?'Озвучки · '+item.languages.join(', '):'',
        item.subtitles?.length?'Субтитры · '+item.subtitles.join(', '):'',
        item.qualities?.length?'Качество · '+item.qualities.join(', '):'',
        item.urlKind||'',
      ].filter(Boolean).join(' · ');
      card.append(title,details);
      list.append(card);
    }
    return;
  }
  if(event.data.stage==='event'){
    const line=document.createElement('div');
    line.textContent=[event.data.event,event.data.detail].join(' · ').slice(0,180);
    const stages=document.querySelector('#stages');
    if(stages.childElementCount>=60)stages.firstElementChild.remove();
    stages.append(line);
    return;
  }
  if(event.data.stage==='storage'){
    const {key,value}=event.data;
    if(typeof key==='string'&&key.length<128&&Object.keys(active.payload.storage).length<100&&JSON.stringify(value)?.length<16384){
      active.payload.storage[key]=value;
      sessionStorage.setItem(active.key,JSON.stringify(active.payload.storage));
    }
    return;
  }
  report(event.data.stage,event.data);
});
const requestCinema=async(action,fields={})=>{
  const res=await fetch('/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'cub',...fields})});
  const data=await res.json();
  if(!res.ok)throw new Error(data.error||'Ошибка запроса');
  return data;
};
const stages={
  no_plugins:'Нет включённых расширений',worker_missing:'Worker не найден',
  account_changed:'Сеанс CUB изменился',worker_unavailable:'Не удалось запустить worker',
  worker_failed:'Ошибка процесса worker',worker_invalid_reply:'Некорректный ответ worker',
  timeout:'Истекло время проверки расширения',ticket_timeout:'CUB не ответил вовремя при выдаче пропуска',
  plugin_load_failed:'Расширение не загрузилось',
  authorization_required:'Расширение сообщает, что вход не подтверждён',
  ticket_failed:'CUB не выдал пропуск расширению',plugin_failed:'Ошибка расширения при поиске',
  offers_only:'Получены предложения источников',no_offers:'Расширение вернуло пустой список предложений',
  unresolved:'Расширение не вернуло распознаваемый результат',resolved:'Расширение передало ссылки плееру',
};
container.querySelector('#check-resolver').onclick=async event=>{
  if(!movieForm.reportValidity())return;
  const status=document.querySelector('#source-report');
  const movie=Object.fromEntries(new FormData(movieForm));
  const button=event.currentTarget;
  button.disabled=true;
  status.textContent='Проверяю резолвер Cinema…';
  try{
    const {lampa,streams}=await requestCinema('sources',movie);
    status.textContent=[
      stages[lampa.status]??lampa.status,
      `Расширения · ${lampa.loaded} из ${lampa.enabled} · Ошибки · ${lampa.pluginErrors}`,
      `Пропуски CUB · ${lampa.ticketsIssued} получено · ${lampa.ticketsFailed} ошибок`,
      'Ответ расширения о входе · '+(lampa.authorization===null?'нет данных':lampa.authorization?'подтверждён':'требуется вход'),
      `Предложения · ${lampa.offers??'нет данных'} · Ссылки плеера · ${streams.length}`,
      ...streams.map(s=>[`Формат · ${s.format==='unknown'?'не определён':s.format}`,s.quality+(s.hdr?' HDR':''),`Звук · ${s.audio}`,`Субтитры · ${s.subtitles}`].join(' · ')),
    ].join('\n');
  }catch(err){status.textContent=err.message;}
  finally{button.disabled=false;}
};
async function extensionEntries(){
  const {entries}=await requestCinema('extensions');
  const selected=extensionChoice.value;
  extensionChoice.replaceChildren(...entries.map(entry=>new Option(entry.host,entry.scope)));
  extensionChoice.value=entries.some(entry=>entry.scope===selected)?selected:entries[0]?.scope??'';
  return entries;
}
document.addEventListener('cinema:cub-synced',()=>{
  void extensionEntries().catch(err=>{container.querySelector('output').textContent=err.message;});
});
container.querySelector('#check-plugin').onclick=()=>startPlugin(false);
showExtension.onclick=()=>{
  if(!active)return;
  const visible=active.frame.classList.toggle('extension-frame--visible');
  active.frame.setAttribute('aria-hidden',String(!visible));
  showExtension.setAttribute('aria-pressed',String(visible));
  showExtension.textContent=visible?'Скрыть диалог расширения':'Показать диалог расширения';
};
movieForm.onsubmit=event=>{
  event.preventDefault();
  void startPlugin(true);
};
async function startPlugin(run){
  if(starting||!movieForm.reportValidity())return;
  starting=true;
  try{
    const data=Object.fromEntries(new FormData(movieForm));
    const entries=await extensionEntries();
    const entry=entries.find(item=>item.scope===extensionChoice.value);
    const date=data.releaseDate?.startsWith(data.year+'-')?data.releaseDate:data.year;
    const movie={id:Number(data.tmdbId)||data.imdbId,imdb_id:data.imdbId,title:data.title.trim(),
      original_title:data.title.trim(),year:Number(data.year),release_date:date,
      ...(data.kinopoiskId?{kp_id:Number(data.kinopoiskId)}:{})};
    if(active&&entry?.scope===active.payload.scope&&active.payload.run){
      if(!run||!active.ready)return;
      clearCard();
      active.frame.contentWindow.postMessage({movie},'*');
      return;
    }
    clearRun();
    container.querySelector('output').textContent=entry?'Проверяю доступ…':'Нет активных расширений';
    if(!entry)return;
    const frame=document.createElement('iframe');
    frame.sandbox='allow-scripts';
    frame.className='extension-frame';
    frame.setAttribute('aria-hidden','true');
    frame.tabIndex=-1;
    frame.referrerPolicy='no-referrer';
    frame.src='/extension.html';
    const key='cinema:'+entry.scope;
    const storage=JSON.parse(sessionStorage.getItem(key)??'{}');
    active={frame,key,grants:new Map(),payload:{...entry,storage,run,movie}};
    container.append(frame);
  }catch{container.querySelector('output').textContent='Не удалось запросить расширения';}
  finally{starting=false;}
};
