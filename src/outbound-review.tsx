import React,{useState} from 'react';
import {decimal} from './display-format';
import {DetailModal} from './detail-modal';

const labels={
  outbound_1_2:'1–2 seconds',
  outbound_3_5:'3–5 seconds',
  outbound_conflict:'Possible overlap',
  outbound_other:'Other exceptions',
};
export type OutboundGroup={key:keyof typeof labels;count:number;amount:number;unknown:number;first:string;last:string;daily?:{date:string;count:number;amount:number}[];token:string|null};
export const outboundLabel=(g:OutboundGroup)=>labels[g.key];
const count=(n:number)=>n.toLocaleString('en-US');
const money=(n:number)=>'Rp '+decimal(n);
const range=(g:OutboundGroup)=>g.first===g.last?g.first:g.first+' – '+g.last;
const groupInfo='Connected domestic calls with a username and a matching OLX rate. Telkom has outbound data for that day, with no available record for the number and no Telkom call within ±5 seconds to that number.';
export function OutboundSummary({groups,disabled,active,open}:{groups:OutboundGroup[];disabled:boolean;active:string;open:(key:string)=>void}){
  const pending=groups.reduce((n,g)=>n+g.count,0);
  if(!pending)return null;
  return <section className="outbound-summary">
    <h4>Pending outbound · {count(pending)}</h4>
    <p>Choose a duration to review all eligible calls together. Short duration alone does not determine the charge.</p>
    <div className="outbound-bands">{groups.filter(g=>g.count>0).map(g=>
      <button key={g.key} type="button" disabled={disabled} aria-pressed={active===g.key} onClick={()=>open(g.key)}>
        <span>{labels[g.key]}</span><strong>{count(g.count)} calls</strong>
        <span>{money(g.amount)} original{g.unknown>0?' + '+count(g.unknown)+' unknown':''}</span>
        <b>{g.token?'Review all '+count(g.count)+' calls':'Inspect individually'} →</b>
      </button>)}</div>
  </section>;
}

type BulkDecision={action:'manual_charge'|'waive';ids:string[];outboundGroup:string;groupToken:string;reason:string};
export function OutboundPreview({group,month,disabled,canReview,onSubmit,pageOnly,onPageOnly,pageCount,offset}:{
  pageOnly:boolean;onPageOnly:(value:boolean)=>void;pageCount:number;offset:number;group:OutboundGroup;month:string;disabled:boolean;canReview:boolean;onSubmit:(action:BulkDecision)=>Promise<void>}){
  const [open,setOpen]=useState(false),[choice,setChoice]=useState<BulkDecision['action']|null>(null);
  const [reason,setReason]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState('');
  if(!group.count)return <p role="status" className="chart-note">No pending calls left in this group. Return to the review summary to continue.</p>;
  if(!group.token)return <p className="chart-note">{group.key==='outbound_conflict'?'Check for an available Telkom candidate, a nearby carrier call or a repeated MiiTel start time.':'Check longer calls, missing coverage, source details or tariff differences.'} These calls are excluded from group decisions.</p>;
  function close(){if(!saving){setOpen(false);setChoice(null);setReason('');setError('');}}
  async function save(){
    if(pageOnly||!group.token||!choice||!reason.trim()||saving||disabled)return;
    setSaving(true);setError('');
    try{await onSubmit({action:choice,ids:[],outboundGroup:group.key,groupToken:group.token,reason:reason.trim()});setOpen(false);}
    catch(e){setError(e instanceof Error?e.message:'Unable to save this group');}
    finally{setSaving(false);}
  }
  const title='Review all '+count(group.count)+' calls';
  return <div className="outbound-preview">
    <div className="outbound-scope">
      <div><strong>Outbound · {labels[group.key]} · {range(group)} WIB</strong>
        <p>{groupInfo}</p></div>
      {canReview&&<div role="group" aria-label="Review scope" className="outbound-switch">
        <button type="button" disabled={disabled} aria-pressed={!pageOnly} onClick={()=>onPageOnly(false)}>All pages ({count(group.count)})</button>
        <button type="button" disabled={disabled} aria-pressed={pageOnly} onClick={()=>onPageOnly(true)}>This page ({count(pageCount)})</button>
      </div>}
    </div>
    {!pageOnly&&<>
      <div className="outbound-total">
        <div><strong>{count(group.count)} calls across all pages · {money(group.amount)} original</strong>
          <p>Showing calls {count(offset+1)}–{count(offset+pageCount)} below. The group decision covers all {count(group.count)} calls.</p></div>
        {canReview&&<button type="button" className="primary-button small" disabled={disabled} onClick={()=>setOpen(true)}>{title}</button>}
      </div>
      {!!group.daily?.length&&<details className="outbound-days">
        <summary>Check daily totals across all pages · {group.daily.length} {group.daily.length===1?'day':'days'}</summary>
        <div className="table-scroll"><table><thead><tr><th>Date (WIB)</th><th>Calls</th><th>Original charge</th></tr></thead>
          <tbody>{group.daily.map(day=><tr key={day.date}><td>{day.date}</td><td>{count(day.count)}</td><td>{money(day.amount)}</td></tr>)}</tbody>
          <tfoot><tr><th>All days</th><th>{count(group.count)}</th><th>{money(group.amount)}</th></tr></tfoot>
        </table></div>
      </details>}
    </>}
    {pageOnly&&<p>Only the calls you select on this page will be reviewed. Choose <strong>All pages</strong> to review the whole group.</p>}
    {open&&<DetailModal label={title} onClose={close}><section className="card page-stack">
      <h3>{title}</h3>
      <div><strong>OLX · {month} · {labels[group.key]} · All pages</strong><p>{groupInfo}</p>
      <p>Original MiiTel total <strong>{money(group.amount)}</strong>. This decision covers every call in the group, including other pages. It creates no Telkom match.</p></div>
      <label className="checkbox-row"><input type="radio" name="outboundDecision" checked={choice==='manual_charge'} disabled={saving} onChange={()=>setChoice('manual_charge')}/> Charge without match · {money(group.amount)} at the active OLX tariff</label>
      <label className="checkbox-row"><input type="radio" name="outboundDecision" checked={choice==='waive'} disabled={saving} onChange={()=>setChoice('waive')}/> No Charge · Rp 0 for this group</label>
      <label className="field"><span>Review reason (required)</span><textarea maxLength={500} rows={3} value={reason} disabled={saving} onChange={e=>setReason(e.target.value)}/></label>
      {error&&<div className="error-box" role="alert">{error}</div>}
      <div className="action-buttons"><button className="outline-button" disabled={saving} onClick={close}>Cancel</button>
        <button className="primary-button" disabled={disabled||saving||!choice||!reason.trim()} onClick={()=>void save()}>{saving?'Saving…':!choice?'Choose a decision':(choice==='waive'?'Confirm No Charge':'Confirm '+money(group.amount))+' · '+count(group.count)+' calls'}</button>
      </div>
    </section></DetailModal>}
  </div>;
}
