// SPDX-License-Identifier: Apache-2.0
import * as React from 'react';
import { px } from '@kgx/ir';
import { Button, Image, Row, Stack, Text } from '@kgx/ui';
import type { MoviesSession, PairingCode } from './types.js';

export function Pairing({session,provider,serverUrl,mirror,onNotice}:{
  readonly session:MoviesSession;
  readonly provider:'cub'|'jellyfin';
  readonly serverUrl?:string;
  readonly mirror?:string;
  readonly onNotice:(message:string|null)=>void;
}):React.ReactElement|null{
  const [pair,setPair]=React.useState<PairingCode|null>(null);
  const [busy,setBusy]=React.useState(false);
  const request=React.useRef(0);
  const client=session.pairing;
  const cub=provider==='cub';
  React.useEffect(()=>{
    request.current++;
    setPair(null);
    setBusy(false);
    return ()=>{request.current++;};
  },[provider,serverUrl,mirror]);
  React.useEffect(()=>{
    if(!client||!pair)return;
    let disposed=false;
    let complete=false;
    let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{
      try{
        const result=await client.poll(pair.id);
        if(disposed)return;
        if(result.connected){
          complete=true;
          onNotice(cub?'Signed in. Loading extensions…':'Connected to Jellyfin');
          void session.refreshAccount(provider).then(()=>onNotice(null),e=>onNotice(String(e)));
        }else timer=setTimeout(poll,1000*(result.interval??pair.interval));
      }catch(e){
        if(!disposed){onNotice(String(e));setPair(null);}
      }
    };
    timer=setTimeout(poll,pair.interval*1000);
    return ()=>{
      disposed=true;
      clearTimeout(timer);
      if(!complete)void client.cancel(pair.id).catch(e=>onNotice(String(e)));
    };
  },[pair,client,session,onNotice,provider,cub]);
  if(!client)return null;
  const start=async()=>{
    const id=++request.current;
    onNotice(null);
    setBusy(true);
    try{
      const result=await client.start(provider,serverUrl,mirror);
      if(request.current===id)setPair(result);
      else await client.cancel(result.id);
    }catch(e){if(id===request.current)onNotice(String(e));}
    finally{if(id===request.current)setBusy(false);}
  };
  if(!pair)return <Button variant="primary" disabled={busy||(!cub&&!serverUrl?.trim())} onPress={()=>void start()}>
    {busy?'Connecting…':cub?'Sign in with QR Code':'Quick Connect'}
  </Button>;
  return <Row align="center" gapPx={16}>
    {cub&&pair.qr&&<Image src={'data:image/svg+xml,'+encodeURIComponent(pair.qr)} alt="CUB activation" objectFit="contain" style={{layout:{width:px(148),height:px(148)}}}/>}
    <Stack gapPx={8} style={{layout:{flexGrow:1,minWidth:px(0)}}}>
      <Text size={13}>{cub?'Scan or enter this code at cub.best/activate':'Enter this code in Jellyfin → Quick Connect'}</Text>
      <Text size={24} weight={600}>{pair.code}</Text>
      <Button variant="secondary" size="sm" onPress={()=>setPair(null)}>Cancel</Button>
    </Stack>
  </Row>;
}
