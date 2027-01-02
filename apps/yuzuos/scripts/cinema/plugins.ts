// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto';

export interface PluginAccount {
  cubConnected?: boolean;
  cubEmail?: string;
  lampaPlugins?: {url:string;enabled:boolean}[];
}
export function extensions(account:PluginAccount, origin:string) {
  if(!account.cubConnected)return [];
  const email=account.cubEmail?.includes('@')?account.cubEmail:undefined;
  return (account.lampaPlugins??[]).flatMap(({enabled,url})=>{
    if(!enabled||!URL.canParse(url))return [];
    const destination=new URL(url);
    if(!['http:','https:'].includes(destination.protocol)||destination.username||destination.password)return [];
    destination.protocol='https:';
    if(email)destination.searchParams.set('email', Buffer.from(email).toString('base64'));
    destination.searchParams.set('logged','true');
    destination.searchParams.set('origin',Buffer.from(origin).toString('base64'));
    const scope=createHash('sha256').update(email??'').update('\0').update(url).digest('hex');
    return [{host:destination.host,src:destination.href,original:url,scope}];
  });
}

