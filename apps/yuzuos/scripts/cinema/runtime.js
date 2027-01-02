// SPDX-License-Identifier: Apache-2.0
// Loaded only into a sandboxed, opaque-origin frame. Never put a CUB bearer token in this context.
function createLampa(input, notify) {
  const emit=(event,detail='')=>notify('event',{event,detail:String(detail).slice(0,140)});
  const scriptUrl=new URL(input.src);
  const email=new TextDecoder().decode(Uint8Array.from(atob(scriptUrl.searchParams.get('email')||''),c=>c.charCodeAt(0)));
  const plugin={url:input.original,status:1};
  const account={email,profile:{}};
  const subscriptions=new Map();
  const defaults={account,account_email:email,account_use:true,language:'ru',tmdb_lang:'ru',source:'cub',plugins:[plugin]};
  const cloneValue=v=>v&&typeof v==='object'?(()=>{try{return structuredClone(v);}catch{return v;}})():v;
  const storage=new Map(Object.entries(input.storage??{}).filter(([k,v])=>{
    if(typeof k!=='string'||k.length>128||Object.hasOwn(defaults,k))return false;
    try{const b=JSON.stringify(v);return Boolean(b)&&b.length<=16384;}catch{return false;}
  }));
  const {urlKind,reportPlayback,reportVideoReply}=createCinemaPlayback(scriptUrl,emit,notify);
  let cardGeneration=0;
  const get=(key,fallback='')=>storage.has(key)?cloneValue(storage.get(key)):Object.hasOwn(defaults,key)?defaults[key]:fallback;
  const set=(key,value)=>{
    if(typeof key!=='string'||key.length>128||Object.hasOwn(defaults,key))return;
    let buf;try{buf=JSON.stringify(value);}catch{return;}
    if(!buf||buf.length>16384)return;
    const copy=JSON.parse(buf);storage.set(key,copy);notify('storage',{key,value:copy});
  };
  const events=()=>{
    const list=new Map();
    return {
      follow(name,fn){if(!list.has(name))list.set(name,new Set());list.get(name).add(fn);},
      send(name,payload){
        for(const fn of [...(list.get(name)??[])]){
          try{fn(payload);}catch(error){errors(error);}
        }
      },
      remove(name,fn){list.get(name)?.delete(fn);}
    };
  };
  const errors=(err)=>{
    const message=String(err?.message||err);
    const method=message.match(/(?:Lampa\.)?[a-zA-Z_$][a-zA-Z_$0-9.]{0,50} is not (?:defined|a function|a constructor)/)?.[0]??
      message.match(/reading '[a-zA-Z_$][\w$]{0,32}'/)?.[0]??err?.name??'script';
    const stack=String(err?.stack||'').split('\n').slice(1);
    const frame=stack.find(line=>line.includes('<anonymous>'))??stack[0]??'';
    const location=frame.match(/:(\d+):(\d+)\)?$/);
    const call=frame.match(/^\s*at (?:new )?([\w$.]{1,40})\s/)?.[1];
    emit('Ошибка API',[method,call,location?'L'+location[1]:null].filter(Boolean).join(' · '));
  };
  window.addEventListener('error',e=>errors(e.error||e.message));
  window.addEventListener('unhandledrejection',e=>errors(e.reason));
  class Reguest{
    limit=9000;
    requests=new Set();
    timeout(ms){if(Number.isFinite(Number(ms)))this.limit=Math.min(90000,Math.max(1000,Number(ms)));}
    clear(){for(const req of this.requests)req.abort();this.requests.clear();}
    errorDecode(e){return 'HTTP '+(e?.status??0);}
    errorCode(e){return e?.status??0;}
    native(...args){return this.silent(...args);}
    quiet(...args){return this.silent(...args);}
    silent(url,ok,fail,post,params={}){
      const generation=cardGeneration;
      const dest=new URL(url,scriptUrl);
      if(dest.protocol==='http:')dest.protocol='https:';
      if(dest.protocol!=='https:')throw new Error('Unsupported URL');
      emit('Запрос',dest.hostname+' '+dest.pathname.split('/').filter(k=>/^[a-z_-]{1,18}$/i.test(k)).join('/')+' · '+(post?'POST':'GET')+' · '+this.limit+' мс');
      const request=window.jQuery.ajax({
        url:dest.href,type:post?'POST':'GET',data:post||undefined,
        headers:params.headers,dataType:params.dataType||'json',timeout:this.limit,
      });
      this.requests.add(request);
      request.done(data=>{
        emit('Ответ',typeof data==='string'?'text '+data.length:Object.keys(data??{}).filter(k=>/^[a-z_]{1,16}$/i.test(k)).slice(0,12).join(', '));
        if(data && typeof data==='object' && data.data){
          const payload=data.data;
          if([true,1,'1','true'].includes(payload.auth))emit('Ответ расширения о входе','подтверждён');
          else if([false,0,'0','false'].includes(payload.auth))emit('Ответ расширения о входе','требуется вход');
          emit('Данные',Array.isArray(payload)?'items '+payload.length:typeof payload==='object'?Object.keys(payload).filter(k=>/^[a-z_]{1,22}$/i.test(k)).slice(0,16).join(', '):typeof payload);
        }
        if(data&&typeof data==='object'){
          if(generation===cardGeneration)reportVideoReply(data);
          for(const key of ['online','sources','items','results','videos','voices','files','subtitles','streams','tasks']){
            const v=data[key];
            if(!v)continue;
            const fields=Object.keys(Array.isArray(v)?(v[0]??{}):v).filter(k=>/^[a-z_]{1,24}$/i.test(k)).slice(0,15).join(' ');
            emit(key,(Array.isArray(v)?v.length:typeof v)+' '+fields);
          }
          if(window.cinemaHeadless&&generation===cardGeneration){
            const vList=Array.isArray(data.voice)?data.voice:Array.isArray(data.voices)?data.voices:Array.isArray(data.folder)?data.folder:null;
            if(vList&&vList.length){
              const names=vList.slice(0,60).map(v=>typeof v==='string'?v:v?.voice_name||v?.name||v?.title||'').map(s=>String(s).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
              if(names.length)notify('voices',{items:[...new Set(names)]});
            }
          }
          const offers=Array.isArray(data.online)?data.online:Array.isArray(data.data?.online)?data.data.online:[];
          if(generation===cardGeneration&&(Array.isArray(data.online)||Array.isArray(data.data?.online))){
            const labels=value=>{
              if(Array.isArray(value))return value.map(item=>typeof item==='string'?item:item?.title||item?.name||item?.lang||item?.quality||item?.label||'').filter(Boolean).map(String).slice(0,16);
              if(value&&typeof value==='object')return Object.keys(value).slice(0,16);
              return typeof value==='string'?value.split(/[,|]/).map(item=>item.trim()).filter(Boolean).slice(0,16):[];
            };
            notify('offers',{items:offers.slice(0,30).map((item,index)=>({
              index,
              title:String(item?.title||item?.name||'Вариант').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,120),
              time:String(item?.time||'').slice(0,40),
              languages:labels(item?.langs),
              subtitles:labels(item?.subs),
              qualities:labels(item?.qualities),
              urlKind:urlKind(item?.url),
            }))});
          }
        }
        try{ok?.(data);}catch(error){errors(error);}
      }).fail((err,status)=>{
        emit('Ошибка сети',String(err.status)+' '+status);
        fail?.(err,status);
      }).always(()=>this.requests.delete(request));
      return request;
    }
  }
  class PluginDatabase {
    listener=events();
    constructor(name,tables=[]){
      this.prefix='db:'+name+':';
      this.tables=tables;
    }
    async openDatabase(){
      for(const table of this.tables)if(!storage.has(this.prefix+table))set(this.prefix+table,[]);
      this.listener.send('open',this.tables);
    }
    async getData(table,key,lifetime=-1,meta=false){
      const rows=get(this.prefix+table,[]);
      if(key===undefined||key===null)return meta?rows:rows.map(item=>item.value);
      const row=rows.find(entry=>entry.key===key);
      if(!row||(lifetime>=0 && Date.now()-row.time>=lifetime*60000))return null;
      return meta?row:row.value;
    }
    getDataAnyCase(...args){return this.getData(...args);}
    async rewriteData(table,key,value){
      const rows=get(this.prefix+table,[]).filter(item=>item.key!==key);
      rows.push({key,value,time:Date.now()});
      while(rows.length>1&&JSON.stringify(rows).length>16384)rows.shift();
      set(this.prefix+table,rows);
    }
    async addData(table,key,value){
      if(await this.getData(table,key,-1,true))throw new Error('Duplicate key');
      await this.rewriteData(table,key,value);
    }
    async updateData(table,key,value){
      if(!await this.getData(table,key,-1,true))throw new Error('Missing key');
      await this.rewriteData(table,key,value);
    }
    async deleteData(table,key){set(this.prefix+table,get(this.prefix+table,[]).filter(item=>item.key!==key));}
    async clearTable(table){set(this.prefix+table,[]);}
    async clearAll(exclude=[]){for(const t of this.tables)if(!exclude.includes(t))await this.clearTable(t);}
  }
  const components=new Map();
  const routes=new Map();
  const rows=new Set();
  const dictionary=new Map();
  const settings=new Map();
  const {dialogs,modal,pickDialog}=createCinemaDialog(window.jQuery,events,notify);
  const menu=window.jQuery('<div>');
  const notices={};
  const timers=new Map();
  const channels=events();
  let plugins=[plugin];
  const listeners=events();
  const $=window.jQuery;
  let pendingFull;
  function sendFull(){
    const data={movie:mov};
    const object={...mov,card:mov,movie:mov,component:'full',activity};
    const props={...data,get:key=>data[key],all:()=>data};
    const header=root.find('.full-start-new');
    const lifecycle=events();
    const item={card:mov,data,html:header,render:raw=>raw?header[0]:header,on:lifecycle.follow,emit:lifecycle.send};
    const link={object,activity,props,items:[item],render:activity.render};
    const base={link,props,body:root,data};
    listeners.send('full',{...base,type:'start',object});
    listeners.send('full',{...base,type:'build',name:'start',item});
    listeners.send('full',{...base,type:'complite',object});
    item.emit('groupButtons');
    showCardActions();
  }
  const follow=listeners.follow;
  listeners.follow=(key,callback)=>{
    emit('Событие',key);follow(key,callback);
    if(key==='full'){clearTimeout(pendingFull);pendingFull=setTimeout(sendFull,200);}
  };
  const ticket=(aud,refresh)=>{
    emit('Запрос пропуска',aud);
    const id=crypto.randomUUID();
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{window.removeEventListener('message',receive);reject(new Error('No grant'));},12000);
      function receive(e){
        if(e.source!==parent||e.data.id!==id)return;
        clearTimeout(timer);
        window.removeEventListener('message',receive);
        if(e.data.value)resolve(e.data.value);
        else reject(new Error('Grant declined'));
      }
      window.addEventListener('message',receive);
      notify('ticket',{aud,refresh,id});
    });
  };
  const templates=new Map();
  const fillTpl=(key,vars)=>String(templates.get(key)||'<div>').replace(/\{([a-zA-Z0-9_]+)\}/g,(_,k)=>vars&&vars[k]!==undefined?String(vars[k]):'');
  let mov=input.movie;
  let currentSelect=null;
  const makeCard=()=>window.jQuery(`<div class="activity"><div class="full-start full-start-new">
    <div class="full-start-new__body"><div class="full-start-new__right">
      <div class="full-start-new__rate-line"></div>
      <div class="full-start__buttons full-start-new__buttons">
        <button class="full-start__button selector button--play" data-cinema-slot><span>Смотреть</span></button>
      </div>
    </div></div>
    <div class="buttons--container">
      <div class="full-start__button view--trailer" data-cinema-slot></div>
    </div></div></div>`);
  let root=makeCard();
  const cardActions=()=>root.find('*').not('.hide,[disabled]').filter(function(){
    if($(this).closest('.hide,[hidden]').not('.buttons--container').length)return false;
    const handlers=$._data(this,'events');
    if(this.hasAttribute('data-cinema-slot')){
      return this.matches('.button--play')&&Boolean(handlers?.['hover:enter']||handlers?.click);
    }
    return Boolean(handlers?.['hover:enter']||handlers?.click)||
      this.matches('.selector,.full-start__button,button,[role=button],[class*=view--]');
  });
  function showCardActions(){
    const values=cardActions().toArray().slice(0,60).map((node,i)=>({
      i,text:$(node).text().trim().slice(0,100)||node.getAttribute('title')||node.className.slice(0,65),
      ...(window.cinemaHeadless?{classes:String(node.className).slice(0,120)}:{})
    }));
    notify('buttons',{values});
  }
  const observer=new MutationObserver(showCardActions);
  document.body.append(root[0]);
  observer.observe(root[0],{childList:true,subtree:true,attributes:true,attributeFilter:['class','disabled']});
  window.addEventListener('message',event=>{
    if(event.source!==parent||!event.data)return;
    if(event.data.movie){
      cardGeneration++;
      activities.splice(0);
      clearTimeout(pendingFull);
      currentSelect=null;
      modal.close();
      observer.disconnect();
      const replacement=makeCard();
      root.replaceWith(replacement);
      root=replacement;
      mov=event.data.movie;
      observer.observe(root[0],{childList:true,subtree:true,attributes:true,attributeFilter:['class','disabled']});
      sendFull();
      return;
    }
    if(typeof event.data.component==='string'&&components.has(event.data.component)){
      try{window.Lampa.Activity.push({...mov,component:event.data.component,movie:mov,card:mov,source:mov.source||'tmdb',search:mov.title,search_one:mov.title,search_date:mov.release_date});}catch(error){errors(error);}
      return;
    }
    if(Number.isInteger(event.data.dialogPick)){pickDialog(event.data.dialogPick);return;}
    if(Number.isInteger(event.data.selectPick)){
      const item=currentSelect?.items?.[event.data.selectPick];
      const choose=item!==undefined&&(currentSelect.onSelect||currentSelect.onChoose);
      if(typeof choose==='function')try{choose(item,event.data.selectPick);}catch(error){errors(error);}
      return;
    }
    if(typeof event.data.openFilter==='string'){
      const btn=root.find('.filter--'+event.data.openFilter).not('.hide').first();
      if(btn.length){const cb=window.jQuery._data(btn[0],'events');btn.trigger(cb?.['hover:enter']?'hover:enter':'click');}
      return;
    }
    if(Number.isInteger(event.data.pick)){
      const el=cardActions().eq(event.data.pick),cb=el[0]&&window.jQuery._data(el[0],'events');
      el.trigger(cb?.['hover:enter']?'hover:enter':'click');
    }
  });
  const activity={render:()=>root,loader:()=>{},toggle:()=>{}};
  const activities=[];
  const fullActivity=()=>({...mov,component:'full',card:mov,movie:mov,activity});
  window.lampa_settings={account_use:true,plugins:true,plugins_use:true};
  window.appready=true;
  const playerPanel=$('<div class="player-panel">');
  const playerRoot=$('<div class="player"><div class="player-video"></div></div>').append(playerPanel);
  const playerEvents=events();
  const controllers=new Map();
  let controllerName='content';
  const controller={
    listener:events(),collection:null,
    add:(name,definition)=>controllers.set(name,definition),
    collectionSet:node=>{controller.collection=$(node);},
    collectionFocus:(node,within)=>$(node||$(within??controller.collection).find('.selector').first()).trigger('hover:focus'),
    enabled:()=>({name:controllerName,...controllers.get(controllerName)}),
    enable:name=>controller.toggle(name),
    own:()=>controller.collection??dialogs,
    toggle:name=>{
      if(name!==controllerName)controllers.get(controllerName)?.gone?.();
      controllerName=name;
      controllers.get(name)?.toggle?.();
      channels.send('controller',name);
    },
  };
  const cardBackground=card=>{
    if(typeof card?.background_image==='string')return card.background_image;
    return typeof card?.backdrop_path==='string'&&/^\/[\w./-]+$/.test(card.backdrop_path)
      ?'https://image.tmdb.org/t/p/w780'+card.backdrop_path:'';
  };
  window.Navigator.focus=node=>controller.collectionFocus(node);
  let playerItem,playerCallback,playerFlows;
  window.Lampa={
    ContentRows:{add:row=>rows.add(row),remove:row=>rows.delete(row),call:(screen,params,lines)=>{
      for(const row of rows)if(!row.screen||row.screen===screen)lines.splice(row.index||0,0,()=>row.call(params));
    }},
    Router:{add:(name,callback)=>routes.set(name,callback),get:name=>routes.get(name),call:(name,data)=>{
      if(name==='full'){Object.assign(mov,data);return sendFull();}
      const route=routes.get(name);
      window.Lampa.Activity.push({component:name,...route?.(data)});
    }},
    DB:PluginDatabase,Cache:new PluginDatabase("cache"),Subscribe:events,
    Manifest:{app_version:'3.5.8',app_digital:358,cub_domain:'cub.best',plugins:[plugin]},
    Layer:{visible:node=>$(node).addClass('visible')},
    Background:{immediately:value=>{
      if(!get('background',false))return;
      const url=typeof value==='string'&&URL.canParse(value)?new URL(value):null;
      document.body.style.backgroundImage=url?.protocol==='https:'?`url(${JSON.stringify(url.href)})`:'';
    }},
    Keypad:{listener:events()},
    Controller:controller,
    Settings:{listener:events(),main:()=>({render:()=>menu}),update:()=>channels.send('settings',settings)},
    SettingsApi:{
      addComponent:entry=>settings.set(entry.component,entry),
      addParam:entry=>settings.set(entry.param?.name,entry),
      getParam:key=>settings.get(key)
    },
    Menu:{addButton:options=>menu.append($('<button>').text(options.title||'').on('click',options.onSelect))},
    NoticeClassLampa:class {
      constructor({name,db_name}={}){this.name=name;this.key='notice:'+db_name;}
      items(){return get(this.key,[]);}
      viewed(){set(this.key+':read',Date.now());}
      count(){return this.items().filter(row=>row.time>get(this.key+':read',0)).length;}
      push(value,resolve,reject){
        if(this.items().some(item=>item.id===value.id))return reject?.('Duplicate notification');
        set(this.key,[value,...this.items()].slice(0,25));
        channels.send('notice',value);resolve?.();
      }
    },
    Notice:{listener:events(),classes:notices,addClass:(key,Class)=>{notices[key]=Class;},pushNotice:item=>channels.send('notice',item)},
    Lang:{codes:()=>['ru','en','uk'],add:pack=>Object.entries(pack).forEach(([k,v])=>dictionary.set(k,v)),
      translate:key=>dictionary.get(key)?.ru??dictionary.get(key)?.en??(/_mb$/i.test(key)?'Mb':/_gb$/i.test(key)?'GB':/_reset$/i.test(key)?'Сбросить':/_season$/i.test(key)?'Сезон':/_voice$/i.test(key)?'Озвучка':key)},
    Timer:{add:(ms,fn)=>{const id=setInterval(fn,Math.max(ms,500));timers.set(fn,id);return id;},remove:fn=>clearInterval(timers.get(fn)??fn)},
    Params:{values:{player:{}},select:(key,choices,fallback)=>{
      window.Lampa.Params.values[key]=choices;
      defaults[key]=fallback;
    },trigger:(key,value)=>window.Lampa.Params.select(key,{true:'Да',false:'Нет'},value)},
    Api:{sources:{}},
    Explorer:class {
      html=$('<div class="explorer"><div class="explorer__left"></div><div class="explorer__files-head"></div><div class="explorer__files-body"></div></div>');
      scroll=new window.Lampa.Scroll();listener=events();
      constructor(object={}){
        this.object=object;
        this.params=object.params||{};
        this.html.find('.explorer__left').append(this.scroll.render());
        root.append(this.html);
      }
      appendFiles(node){this.html.find('.explorer__files-body').append(node);}
      appendLeft(node){this.scroll.append(node);}
      appendHead(node){this.html.find('.explorer__files-head').append(node);}
      clearFiles(){this.html.find('.explorer__files-body').empty();}
      clearLeft(){this.scroll.clear();}
      clearHead(){this.html.find('.explorer__files-head').empty();}
      render(raw){return raw?this.html[0]:this.html;}
      on(name,fn){this.listener.follow(name,fn);}
      emit(key,payload){this.listener.send(key,payload);}
      toggle(){this.emit('toggle');}
      destroy(){this.scroll.destroy();this.html.remove();}
    },
    Filter:createCinemaFilter($,events,()=>window.Lampa.Select,(key,items)=>{if(window.cinemaHeadless)notify('filter-set',{key,items});}),
    Scroll:class {
      frame=$('<div class="scroll"></div>');content=$('<div class="scroll__body"></div>');
      constructor(options={}){this.options=options;this.frame.append(this.content);}
      params(){return this.options;}
      render(raw){return raw?this.frame[0]:this.frame;}
      body(raw){return raw?this.content[0]:this.content;}
      append(nodes){this.content.append(nodes);}
      prepend(nodes){this.content.prepend(nodes);}
      clear(){this.content.empty();}
      destroy(){this.frame.remove();}
      reset(){this.frame.scrollTop(0);}
      update(node){$(node)[0]?.scrollIntoView?.({block:'nearest'});}
      height(offset=0){this.frame.height(Math.max(0,innerHeight-offset));}
      minus(offset){this.height(offset);}
      position(){return this.frame.scrollTop();}
      vieport(){return {position:this.frame[0].scrollTop,body:this.content[0].scrollHeight,content:this.frame[0].clientHeight};}
    },
    PlayerVideo:{listener:events()},PlayerPlaylist:{listener:events(),get:()=>get('playlist',[])},
    Loading:{start:()=>emit('Загрузка'),stop:()=>emit('Загрузка окончена')},
    Select:{listener:events(),show:options=>{
      currentSelect=options;
      const items=(options.items||[]).slice(0,80).map((item,index)=>({
        index,
        title:String(typeof item==='string'?item:item?.title||item?.name||item?.voice||item?.quality||item?.label||'Вариант').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').slice(0,140),
        subtitle:String(typeof item==='object'?item?.subtitle||item?.description||'':'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').slice(0,140),
      }));
      emit('Список',items.length);
      notify('options',{title:String(options.title||'Выбрать вариант').slice(0,120),items});
    },hide:()=>{currentSelect=null;notify('options',{items:[]});},
    close:()=>window.Lampa.Select.hide()},
    Timeline:{view:hash=>({hash,...get('timeline_'+hash,{time:0,duration:0,percent:0})}),render:data=>$('<progress>').attr('value',data.percent).attr('max',100)},
    Platform:{tv:()=>false,screen:()=>({width:innerWidth,height:innerHeight}),is:k=>k==='browser',get:()=> 'browser'},
    Utils:{shortText:(str,len)=>String(str).slice(0,len),isTouchDevice:()=>false,
      cardImgBackground:cardBackground,parseTime:formatCinemaTime,calcBitrate:calcCinemaBitrate,
      addUrlComponent:(url,component)=>{
        const target=String(url),value=String(component),index=target.indexOf('#');
        if(!value)return target;
        const base=index<0?target:target.slice(0,index),hash=index<0?'':target.slice(index);
        return base+(base.includes('?')?'&':'?')+value+hash;
      },
      addSource:(data,source)=>{for(const row of data.results||[data].flat())row.source??=source;return data;},
      secondsToTime:sec=>new Date(sec*1000).toISOString().slice(11,19),isPWA:()=>false,protocol:()=> 'https://',uid:(n=8)=>crypto.randomUUID().replaceAll('-','').slice(0,n),
    hash:input=>{
      const value=String(input||'');
      let h=0;
      for(let i=0;i<value.length;i++)h=(Math.imul(h,31)+value.charCodeAt(i))|0;
      return value?String(Math.abs(h)):0;
    },putScriptAsync:(urls,success,fail)=>{
      Promise.all([urls].flat().map(url=>new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src=url;script.onload=resolve;script.onerror=reject;document.head.append(script);
      }))).then(success,fail??errors);
    }},
    Storage:{get,set,
      sync:(key,type)=>{
        subscriptions.set(key,type);
        if(!storage.has(key))set(key,type==='array'?[]:{});
      },
      clean:key=>{if(subscriptions.has(key))set(key,Array.isArray(get(key))?[]:{});},
      cache:(key,limit,fallback)=>get(key,fallback),field:key=>get(key),value:key=>get(key),listener:events()},
    Account:{pluginToken:ticket,Api:{plugins:callback=>callback(plugins)},Permit:{account,access:true,use:true,sync:true},logged:()=>true,working:()=>true,user:()=>account},
    Favorite:{add:(list,movie,limit=100)=>{
      if(typeof list!=='string'||!movie?.id)return;
      const key='favorites:'+list;
      const saved=storage.get(key)??[];
      const card={id:movie.id,title:movie.title??movie.name};
      storage.set(key,[card,...saved.filter(item=>item.id!==card.id)].slice(0,Math.min(100,limit)));
    }},
    Plugins:{get:()=>plugins.slice(),remove:p=>{plugins=plugins.filter(v=>v!==p);},save:()=>set('plugin_list',plugins)},
    Base64:{encode:text=>btoa(unescape(encodeURIComponent(text))),decode:text=>decodeURIComponent(escape(atob(text)))},
    Reguest,
    Noty:{show:text=>{emit('Уведомление',String(text).replace(/<[^>]*>|https?:\S+|\S+@\S+/g,'').slice(0,100));}},
    Listener:listeners,
    Component:{add:(key,ctor)=>{
      components.set(key,ctor);
      notify('components',{names:[...components.keys()]});
    },get:key=>components.get(key)},
    Plugin:{register:(meta,resolve)=>{
      if(typeof resolve==='function')return Promise.resolve(resolve(mov)).then(items=>{
        for(const item of Array.isArray(items)?items:[items])if(item)notify('player-item',{item,provider:meta?.name});
      }).catch(errors);
    }},
    Activity:{all:()=>[fullActivity(),...activities],active:()=>activities.at(-1)??fullActivity(),push:params=>{
      const Ctor=components.get(params.component);if(!Ctor)return;
      let instance;
      const view={...activity,render:(...args)=>instance?.render?.(...args)??root};
      const item={...params,activity:view};
      emit('Открытие компонента',item.component);
      instance=new Ctor(item);
      instance.activity=view;
      activities.push(item);
      const screen=(type)=>listeners.send('activity',{type,component:item.component,object:item});
      emit('Создание компонента',item.component);
      screen('init');
      instance.create?.();
      screen('create');
      emit('Запуск компонента',item.component);
      instance.start?.();
      screen('start');
    }},
    PlayerPanel:{render:()=>playerPanel,listener:events(),setFlows:flows=>{playerFlows=flows;}},
    Player:{listener:playerEvents,opened:()=>false,render:()=>playerRoot,playdata:()=>playerItem??{},
      play:item=>{playerItem={...item,flows:playerFlows};reportPlayback([playerItem]);if(window.cinemaHeadless)notify('player-item',{item:playerItem});},playlist:items=>reportPlayback(Array.isArray(items)?items:[]),
      callback:callback=>{playerCallback=typeof callback==='function'?callback:undefined;},
      close:()=>{const callback=playerCallback;playerCallback=undefined;callback?.();playerEvents.send('close',{data:playerItem});}},
    Template:{js:(key,vars)=>$(fillTpl(key,vars))[0],add:(name,html)=>templates.set(name,html),get:(key,vars)=>window.jQuery(fillTpl(key,vars))},
    TMDB:{image:u=>{const p=String(u||'').replace(/^\/+/,'');return p?'https://image.tmdb.org/'+p:'';},api:u=>'https://api.themoviedb.org/3/'+String(u||'').replace(/^\/+/,'')},
    Arrays:{isObject:v=>typeof v==='object'&&v!==null&&!Array.isArray(v),getValues:o=>o&&typeof o==='object'?Object.values(o):[],remove:(a,v)=>{const i=Array.isArray(a)?a.indexOf(v):-1;if(i>=0)a.splice(i,1);},isArray:Array.isArray,getKeys:o=>o&&typeof o==='object'?Object.keys(o):[],clone:o=>{try{return structuredClone(o);}catch{return o;}},extend:(a,b)=>Object.assign(a??{},b)},
    Helper:{show:()=>{},destroy:()=>{}},
    Modal:modal,
  };
  const missing=new Set();
  window.Lampa=new Proxy(window.Lampa,{get(target,key){
    if(!(key in target)&&typeof key==='string'&&!missing.has(key)){missing.add(key);emit('Не вызвано',key);}
    return target[key];
  }});
  return ()=>{
    listeners.send('app',{type:'ready'});
    emit('Обработчики',components.size);
  };
}
