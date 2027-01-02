// SPDX-License-Identifier: Apache-2.0
function bind(section) {
  const get=selector=>section.querySelector(selector);
  const provider=section.id;
  const status=get('[role=status]');
  const results=get('.results');
  const stop=get('.stop');
  const server=get('[type=url]');
  const list=get('.active select');
  const mirror=get('#mirror');
  let timer;
  function mode(next){
    clearTimeout(timer);
    if(provider==='cub')document.querySelector('#extensions').hidden=next!=='active';
    for(const name of ['signin','pair','active'])get('.'+name).hidden=next!==name;
    stop.hidden=next==='signin';
    stop.textContent=next==='pair'?'Отменить':'Отключить';
    if(next==='signin'){
      results.textContent='';
      get('output').textContent='';
      list?.replaceChildren();
    }
  }
  function message(text,fail=false){
    status.classList.toggle('error',fail);
    status.textContent=text;
  }
  async function request(action,values={}){
    const res=await fetch('/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider,...values})});
    const data=await res.json();
    if(!res.ok)throw new Error(data.error);
    return data;
  }
  async function task(work){
    const controls=section.querySelectorAll('input,select,button');
    try{
      controls.forEach(c=>c.disabled=true);
      await work();
    }catch(err){
      if(!get('.pair').hidden)mode('signin');
      message(err.message,true);
    }finally{controls.forEach(c=>c.disabled=false);}
  }
  async function refresh(query=''){
    results.textContent='';
    message('Подключено. Проверяю данные…');
    if(provider==='cub'){
      const data=await request('sync');
      results.textContent=['Плагины · '+(data.plugins??'ошибка'),'Закладки · '+(data.bookmarks??'ошибка'),'История · '+(data.timeline??'ошибка')].join('\n');
      message('CUB подключён');
      document.dispatchEvent(new Event('cinema:cub-synced'));
    }else{
      list.hidden=get('.probe').hidden=true;
      const {items,total}=await request('library',{query});
      list.replaceChildren(...items.map(item=>new Option([item.series,item.name].filter(Boolean).join(' · '),item.id)));
      list.hidden=get('.probe').hidden=items.length===0;
      message(items.length?'Показано '+items.length+' из '+total:'Нет фильмов и эпизодов');
    }
  }
  async function connected(){
    mode('active');
    await refresh();
  }
  function wait(seconds){
    timer=setTimeout(()=>task(async()=>{
      const result=await request('poll');
      if(result.connected)await connected();
      else wait(result.interval);
    }),seconds*1000);
  }
  get('.start').onclick=()=>{
    if(server&&!server.reportValidity())return;
    task(async()=>{
      message('Получаю код…');
      const {code,interval,qr}=await request('start',{serverUrl:server?.value.trim(),mirror:mirror?.value});
      if(qr){
        const img=get('#qr');
        img.src='data:image/svg+xml,'+encodeURIComponent(qr);
        img.hidden=false;
      }
      get('output').textContent=code;
      if(provider==='cub')get('a').href='https://cub.best/activate?code='+encodeURIComponent(code);
      mode('pair');
      message('Ожидаю подтверждения…');
      wait(interval);
    });
  };
  get('.signin form').onsubmit=event=>{
    event.preventDefault();
    if(server&&!server.reportValidity())return;
    const values=Object.fromEntries(new FormData(event.target));
    event.target.reset();
    task(async()=>{
      message('Проверяю вход…');
      await request('login',{...values,serverUrl:server?.value.trim(),mirror:mirror?.value});
      await connected();
    });
  };
  stop.onclick=()=>task(async()=>{
    clearTimeout(timer);
    await request('stop');
    if(provider==='cub')document.dispatchEvent(new Event('cinema:cub-disconnected'));
    mode('signin');
    message('Локальный сеанс закрыт');
  });
  if(list){
    get('.active form').onsubmit=event=>{
      event.preventDefault();
      task(()=>refresh(get('[type=search]').value));
    };
    list.onchange=()=>{results.textContent='';};
    get('.probe').onclick=()=>task(async()=>{
      results.textContent='';
      message('Проверяю PlaybackInfo…');
      const {versions}=await request('probe',{item:list.value});
      results.textContent=versions.map(v=>[v.quality+(v.hdr?' HDR':''),'Звук · '+(v.audio.join(', ')||'нет'),'Субтитры · '+(v.subs.join(', ')||'нет')].join('\n')).join('\n\n');
      message(versions.length?'Версий видео · '+versions.length:'Нет доступных версий');
    });
  }else get('.sync').onclick=()=>task(()=>refresh());
  task(async()=>{
    if(mirror){
      const data=await request('mirrors');
      for(const host of data.hosts)mirror.append(new Option(host,host));
    }
    if((await request('status')).connected)await connected();
  });
}
document.querySelectorAll('.grid section').forEach(bind);
