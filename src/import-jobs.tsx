import React,{useEffect,useRef,useState} from 'react';
import {decimal} from './display-format';

export type ImportJob={id:string;company_key:string;source_reference:string;status:'queued'|'processing'|'completed'|'failed';phase:string;total_rows:number|null;processed_rows:number;result?:{inserted:number;duplicateSkipped:number;customerPricing?:{created:number;existing:number;held:number;heldRows:number;reason?:string}};error_message?:string;created_at:string;updated_at:string};
const n=(v:number)=>v.toLocaleString('en-US');
const progress=(job:ImportJob)=>job.status==='completed'?100:job.total_rows?Math.min(100,100*job.processed_rows/job.total_rows):null;
export function ImportJobsPanel({id,company='',onUpdate,initial,revision=0}:{id?:string;company?:string;onUpdate?:(jobs:ImportJob[])=>void;initial?:ImportJob;revision?:number}){
  const [jobs,setJobs]=useState<ImportJob[]>(initial?[initial]:[]),[error,setError]=useState(''),[ready,setReady]=useState<boolean|null>(null),[loading,setLoading]=useState(true);
  const update=useRef(onUpdate);update.current=onUpdate;
  useEffect(()=>{
    let active=true;let timer:number|undefined;let controller:AbortController|undefined;
    setError('');setReady(null);setLoading(true);setJobs(initial?[initial]:[]);
    async function poll(){
      controller=new AbortController();
      try{const q=new URLSearchParams({resource:'import-jobs',...(company?{company}:{}),...(id?{id}:{})});const r=await fetch('/api/master/workspace?'+q,{credentials:'same-origin',cache:'no-store',signal:controller.signal});const body=await r.json();if(!r.ok)throw new Error(body.message||'Unable to check import status');if(!Array.isArray(body.rows))throw new Error('Deploy the latest API to monitor background imports');if(!active)return;setJobs(body.rows);setReady(body.ready);setError('');update.current?.(body.rows);if(id&&body.rows.length&&['completed','failed'].includes(body.rows[0].status))return;}
      catch(e){if(active)setError(e instanceof Error?e.message:'Unable to check import status');}
      finally{if(active)setLoading(false);}
      if(active)timer=window.setTimeout(poll,2500);
    }
    void poll();return()=>{active=false;controller?.abort();if(timer!==undefined)window.clearTimeout(timer);};
  },[id,company,revision]);
  return <section id={id?'import-job-'+id:undefined} className="card import-jobs-card"><div className="card-title"><div><h3>{id?'Import progress':'Background import jobs'}</h3><p>Upload processing continues on the server while you use other menus.</p></div></div>
    {ready===false&&<p className="chart-note">Run migration 013C to enable background imports.</p>}
    {error&&<div className="error-box" role="alert">{error} · Retrying status check.</div>}
    {loading&&!jobs.length&&<p className="chart-note">Checking job status…</p>}
    {!loading&&ready&&!jobs.length&&<p className="chart-note">{id?'Import job not found.':'No background imports yet.'}</p>}
    {jobs.map(job=>{const pct=progress(job),terminal=job.status==='completed'||job.status==='failed',phase=job.status==='queued'?'Waiting in queue':job.status==='failed'?'Import rolled back':job.status==='completed'?'Saved successfully':job.phase==='validating'?'Validating uploaded file':job.phase==='finalizing'?'Finalizing transaction and pricing':'Saving CDR batches';return <div className="import-job" key={job.id}><div className="import-job-heading"><div><strong>{job.source_reference}</strong><span className="cell-sub">{job.company_key}</span></div><span className={'badge '+(job.status==='completed'?'green':job.status==='failed'?'amber':job.status==='processing'?'blue':'gray')}>{job.status.charAt(0).toUpperCase()+job.status.slice(1)}</span></div>
      <div className="import-job-progress"><span>{phase}</span><strong>{pct==null?'—':decimal(pct)+'%'}</strong></div><div className="import-progress-track"><div className={pct==null&&!terminal?'import-progress-fill indeterminate':'import-progress-fill'} style={pct==null?undefined:{width:pct+'%'}} role="progressbar" aria-label="Import progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct??undefined}/></div>
      {job.total_rows!=null&&<p className="chart-note">{n(job.processed_rows)} / {n(job.total_rows)} CDRs processed{!terminal?' · records commit together at completion':''}</p>}
      {job.status==='completed'&&job.result&&<p className="success-box">{n(job.result.inserted)} imported · {n(job.result.duplicateSkipped)} duplicates skipped.{job.result.customerPricing? ' Customer pricing: '+n(job.result.customerPricing.created)+' drafts, '+n(job.result.customerPricing.existing)+' existing, '+n(job.result.customerPricing.held)+' held.':''}</p>}
      {job.status==='failed'&&<p className="error-box" role="alert">{job.error_message||'Import failed. No partial records were saved.'}</p>}
    </div>})}
  </section>;
}
