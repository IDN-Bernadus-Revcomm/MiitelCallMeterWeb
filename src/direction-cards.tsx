import React from 'react';
import {PhoneIncoming,PhoneOutgoing,Wallet} from 'lucide-react';
import {decimal} from './display-format';

export type DirectionStat={direction:string;currency:string|null;cdrs:string|number;charge:string|number|null;missing_charge:string|number};
const count=(n:number)=>new Intl.NumberFormat('en-US').format(n);
function aggregate(stats:DirectionStat[]|undefined,direction:string,finalCharges=false){
  if(!stats)return {count:'—',charge:'—',note:'Loading source totals'};
  const rows=stats.filter(r=>r.direction===direction),calls=rows.reduce((n,r)=>n+Number(r.cdrs),0),missing=rows.reduce((n,r)=>n+Number(r.missing_charge),0);
  const known=rows.filter(r=>r.charge!=null),currencies=new Set(known.map(r=>r.currency||'Unconfirmed'));
  const mixed=rows.some(r=>r.currency==='Mixed')||currencies.size>1;
  const currency=[...currencies][0];
  const charge=mixed?'Mixed currencies':known.length?`${currency==='IDR'?'Rp':currency} ${decimal(known.reduce((n,r)=>n+Number(r.charge),0))}`:calls?'—':'Rp 0,00';
  return {count:count(calls),charge,note:missing?`${count(missing)} ${finalCharges?'pending charge':'missing charge'}`:mixed?'See individual currencies':finalCharges?'Final / confirmed charge':'Reported source charge'};
}
export function DirectionCards({stats,finalCharges=false}:{stats:DirectionStat[]|undefined;finalCharges?:boolean}){
  const inbound=aggregate(stats,'inbound',finalCharges),outbound=aggregate(stats,'outbound',finalCharges);
  return <div className="direction-kpi-grid" aria-label="Call direction summary">
    {([{label:'Inbound',value:inbound.count,note:'CDR records',icon:PhoneIncoming,tone:'teal'},{label:'Outbound',value:outbound.count,note:'CDR records',icon:PhoneOutgoing,tone:'blue'},{label:'Inbound Call Charge',value:inbound.charge,note:inbound.note,icon:Wallet,tone:'teal'},{label:'Outbound Call Charge',value:outbound.charge,note:outbound.note,icon:Wallet,tone:'blue'}]).map(c=><div className="card direction-kpi" key={c.label}><div className="direction-kpi-label"><span>{c.label}</span><span className={'direction-kpi-icon '+c.tone}><c.icon size={18}/></span></div><strong>{c.value}</strong><small>{c.note}</small></div>)}
  </div>;
}
