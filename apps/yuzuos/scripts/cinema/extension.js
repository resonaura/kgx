// SPDX-License-Identifier: Apache-2.0
// This frame has an opaque origin and no access to the parent page or its account RPC.
const emit = (stage, info = {}) => parent.postMessage({stage,...info}, '*');
if(!window.cinemaHeadless){
window.addEventListener('message',async function init(event){
  if(event.source!==parent || !event.data?.src || new URL(event.data.src).protocol!=='https:')return;
  window.removeEventListener('message',init);
  const src=event.data.src;
  try {
    const res=await fetch(src,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)});
    if(!res.ok)return emit('http',{status:res.status});
    const text=await res.text();
    if(/^\s*<(?:!doctype|html)/i.test(text))return emit('html');
    const features=['Account','pluginToken','Component','Listener','Reguest','Storage','Activity','Player','Modal','Select','Template','Manifest','Utils','iframe','script','jquery','jQuery','window','document','token','login','auth','email','logged','device_id','loadScript','putScript','XMLHttpRequest','fetch','WebSocket','localStorage','addEventListener','tmdb','imdb_id','quality','voice','subtitle'];
    const api=[...new Set(text.match(/(?:Lampa|Account|Storage|Reguest|Utils|Component|window|document|jQuery|Platform|Activity|Params|Controller|Modal|Noty|Settings|Select|Listener|Template|Player|Lang|Manifest|Arrays|localStorage|network|request|req|net)(?:\.[A-Za-z_$][\w$]{0,26}){1,4}/g))];
    const keys=[...new Set([...text.matchAll(/(?:Storage|localStorage)\.(?:get|set|field|getItem|setItem)\(['"]([a-z_][a-z0-9_]{1,40})['"]/gi)].map(m=>m[1]))];
    const routes=[...new Set([...text.matchAll(/['"]((?:https?:)?\/\/[a-z0-9.-]+(?:\/[a-z_0-9-]{1,18})*|\/[a-z_/-]{2,30})[?/'"\s]/gi)].map(m=>m[1]))];
    emit('script',{size:text.length,features:features.filter(x=>text.includes(x)), api, keys, routes});
    if(event.data.run){
      const boot=createLampa(event.data,emit);
      const tag=document.createElement('script');
      tag.src=URL.createObjectURL(new Blob([text],{type:'text/javascript'}));
      tag.onload=()=>{URL.revokeObjectURL(tag.src);boot();emit('runtime-ready');};
      tag.onerror=()=>emit('event',{event:'Ошибка загрузки'});
      document.head.append(tag);
    }
  } catch(error) {emit(error.name==='TimeoutError'?'timeout':'cors');}
});
emit('ready');
}

function createCinemaDialog($,events,notify){
  const dialogs=$('<div class="modal" hidden><div class="modal__content"><div class="modal__title"></div><div class="modal__body"><div class="scroll__content"></div></div><div class="modal__footer"></div></div></div>');
  const modalBody=dialogs.find('.scroll__content');
  const modalFooter=dialogs.find('.modal__footer');
  const modalTitle=dialogs.find('.modal__title');
  let currentDialog=null;
  const dialogActions=()=>dialogs.find('button,a,[role="button"],.selector').not('.hide,[disabled]');
  const showDialogChoices=()=>{
    const items=(currentDialog?dialogActions().toArray():[]).slice(0,80).map((node,index)=>({
      index,
      title:String(node.innerText||node.textContent||node.getAttribute('title')||'Вариант').replace(/\s+/g,' ').trim().slice(0,140),
    })).filter(item=>item.title);
    notify('dialog',{title:String(currentDialog?.title||'Выбрать вариант').slice(0,120),items});
  };
  document.body.append(dialogs[0]);
  const dialogObserver=new MutationObserver(showDialogChoices);
  dialogObserver.observe(dialogs[0],{childList:true,subtree:true});
  const modalListeners=events();
  const modal={
    listener:modalListeners,
    opened:()=>Boolean(currentDialog),
    open:options=>{
      currentDialog=options;
      dialogs[0].hidden=false;
      modalListeners.send('preshow',{active:options});
      modalTitle.text(options.title||'');
      modalBody.empty().append(options.html||options.content||'');
      modalFooter.empty();
      for(const entry of options.buttons??[]){
        if(typeof entry?.onSelect!=='function')continue;
        modalFooter.append($('<button type="button" class="selector modal__button">')
          .text(entry.name||entry.title||'Выбрать').on('hover:enter',()=>entry.onSelect()));
      }
      modalListeners.send('fullshow',{active:options,html:dialogs});
      showDialogChoices();
    },
    render:()=>dialogs,
    update:node=>{
      modalBody.empty().append(node);
      modalListeners.send('update',{active:currentDialog,html:dialogs,new_html:node});
      showDialogChoices();
    },
    close:()=>{
      const previous=currentDialog;
      currentDialog=null;
      dialogs[0].hidden=true;
      modalTitle.empty();
      modalBody.empty();
      modalFooter.empty();
      if(previous)modalListeners.send('close',{active:previous});
      showDialogChoices();
    },
    title:title=>{if(currentDialog)currentDialog.title=title;modalTitle.text(title);showDialogChoices();},
  };
  function pickDialog(index){
    const target=dialogActions().eq(index);
    if(!currentDialog||!target.length)return;
    const callbacks=$._data(target[0],'events')||{};
    if(callbacks['hover:enter'])target.trigger('hover:enter');
    else if(callbacks.click)target.trigger('click');
    else if(typeof currentDialog.onSelect==='function')currentDialog.onSelect(target);
  }
  return {dialogs,modal,pickDialog};
}

function createCinemaPlayback(scriptUrl,emit,notify){
  const urlKind=value=>{
    if(typeof value!=='string'||!value.trim())return 'нет ссылки';
    try{
      const url=new URL(value,scriptUrl);
      if(url.protocol!=='http:'&&url.protocol!=='https:')return 'неподдерживаемая ссылка';
      return url.pathname.match(/\.(m3u8|mp4|webm|mpd|mkv|mov)$/i)?.[1]?.toLowerCase()??'формат не определён';
    }catch{return 'невалидная ссылка';}
  };
  const reportPlayback=(items,stage='Ссылки плеера')=>{
    const formats=items.slice(0,30).flatMap(item=>{
      const variants=typeof item?.quality==='object'&&item.quality?Object.values(item.quality):[];
      return [...new Set([item?.url??item?.link,...variants].filter(Boolean).map(urlKind))];
    });
    emit(stage,formats.length?formats.join(', '):'нет');
    const urls=new Set();
    for(const item of items.slice(0,30)){
      const variants=typeof item?.quality==='object'&&item.quality?Object.values(item.quality):[];
      for(const value of [item?.url??item?.link,...variants]){
        if(typeof value!=='string'||!value.trim())continue;
        const url=URL.canParse(value,scriptUrl)?new URL(value,scriptUrl):null;
        if(url?.protocol==='https:'&&!url.username&&!url.password)urls.add(url.href);
      }
    }
    if(urls.size)notify('playback',{urls:[...urls].slice(0,16)});
  };
  const reportVideoReply=data=>{
    if(typeof data.method!=='string'||typeof data.url!=='string'||(!data.quality&&!data.subtitles))return;
    reportPlayback([data],'Ссылки видеосервера');
    if(window.cinemaHeadless)notify('video-reply',{data});
  };
  return {urlKind,reportPlayback,reportVideoReply};
}

function formatCinemaTime(value){
    const date=new Date(value);
    if(!Number.isFinite(date.valueOf()))return {time:'',time_full:'',week:'',day:0,mouth:'',full:'',short:'',briefly:''};
    const format=options=>new Intl.DateTimeFormat('ru',options).format(date);
    const time=format({hour:'2-digit',minute:'2-digit'});
    const short=format({day:'numeric',month:'long'});
    return {time,time_full:format({hour:'2-digit',minute:'2-digit',second:'2-digit'}),
      week:format({weekday:'long'}),day:date.getDate(),mouth:format({month:'long'}),
      full:date.getFullYear()===new Date().getFullYear()?short:format({day:'numeric',month:'long',year:'numeric'}),
      short,briefly:short+' '+time};
}

function calcCinemaBitrate(byteSize,runtimeMin){
  const bytes=Number(byteSize),minutes=Number(runtimeMin);
  return bytes>0&&minutes>0?Math.round((bytes*8)/(minutes*60*1000000)*10)/10:0;
}

function createCinemaFilter($,events,picker,onSet){
  return class {
    options=new Map();
    buttons=new Map();
    listener=events();
    html=$('<div class="filter">');
    render(){return this.html;}
    append(node){this.html.append(node);}
    set(key,items){
      if(!Array.isArray(items))return;
      this.options.set(key,items);
      const title=key==='sort'?'Сортировка':key==='filter'?'Фильтры':String(key);
      if(!this.buttons.has(key)){
        const button=$('<button type="button" class="selector">').addClass('filter--'+key)
          .text(title).on('hover:enter',()=>this.show(title,key));
        this.buttons.set(key,button);
        this.html.append(button);
      }
      this.buttons.get(key).toggleClass('hide',items.length===0);
      if(typeof onSet==='function'){
        const clean=v=>String(v||'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,120);
        const mapped=items.slice(0,60).map((it,index)=>({
          index,
          title:clean(typeof it==='string'?it:it?.title||it?.name||it?.voice||it?.label),
          subtitle:clean(typeof it==='object'?it?.subtitle||it?.description:''),
          selected:Boolean(it?.selected),
          items:Array.isArray(it?.items)?it.items.slice(0,80).map((sub,si)=>({
            index:si,
            title:clean(typeof sub==='string'?sub:sub?.title||sub?.name||sub?.voice||sub?.label),
            selected:Boolean(sub?.selected),
          })):undefined,
        }));
        onSet(String(key),mapped);
      }
      this.listener.send('change',{key,items});
    }
    get(key){return this.options.get(key)??[];}
    chosen(key,values){if(values?.length)this.buttons.get(key)?.attr('title',values.join(', '));}
    selected(items){
      if(Array.isArray(items))this.chosen('filter',items.map(String));
      else if(items&&typeof items==='object'){
        for(const [k,v] of Object.entries(items))this.chosen(k,Array.isArray(v)?v.map(String):[String(v)]);
      }
      return this;
    }
    add(key,items){return this.set(key,items);}
    empty(){this.options.clear();}
    remove(){this.destroy();}
    show(title,key){
      const items=this.get(key);
      if(!items.length)return;
      picker().show({title,items,onBack:this.onBack,onSelect:item=>{
        if(!item||typeof item!=='object'||item.separator||item.hide)return;
        if(!item.noselect)for(const candidate of items){
          if(candidate&&typeof candidate==='object')candidate.selected=candidate===item;
        }
        if(Array.isArray(item.items)){
          picker().show({title:item.title,items:item.items,onBack:()=>this.show(title,key),onSelect:child=>{
            for(const c of item.items)if(c&&typeof c==='object')c.selected=c===child;
            this.onSelect?.(key,item,child);
          }});
        }else this.onSelect?.(key,item);
      }});
    }
    toggle(){this.listener.send('toggle');}
    destroy(){this.html.remove();}
  };
}
