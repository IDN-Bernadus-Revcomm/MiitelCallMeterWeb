import React,{useEffect,useState} from 'react';
import {LayoutDashboard,ClipboardList,FileSpreadsheet,ShieldCheck,LogOut,Download,CalendarDays,Menu,Search,ChevronLeft,ChevronRight,PhoneCall,RefreshCw,ArrowLeft} from 'lucide-react';
import {OlxAgentSelect} from './olx-agent-select';
import {durationMMSS,durationSeconds} from './display-format';

type DirectionStat={direction:string;cdrs:string};

type Month={month:string;cdrs:string;directionStats:DirectionStat[];reconciliationStatus?:string;approvedRevision?:number;approvedAt?:string;reconciledAt?:string|null;customerApprovalEnabled?:boolean;customerApprovedAt?:string|null};
function ReconciliationBadge({month}:{month?:Month}){
  if(!month?.approvedRevision)return null;
  const approvedAt=month.approvedAt?new Date(month.approvedAt).toLocaleString('en-GB',{timeZone:'Asia/Jakarta'}):null;
  return <span className="badge green" title={approvedAt?`Approved ${approvedAt} WIB`:undefined}>Recon v{month.approvedRevision}</span>;
}
function OlxApprovalStatus({approvedAt}:{approvedAt?:string|null}){
  if(!approvedAt)return <span className="badge gray">Awaiting OLX approval</span>;
  const date=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(approvedAt));
  return <><span className="badge green">Approved by OLX</span><span className="cell-sub">{date} WIB</span></>;
}
type Row={id:string;sequence_id:string;username:string|null;call_at:string|null;caller:string|null;recipient:string|null;direction:string;call_zone?:'JJ'|'LK';outcome:string;duration:number|null;charge_status:'Charged'|'Not charged'|'Pending';billing_duration_seconds?:number;billable_seconds?:number;billing_duration_basis?:'telkom'|'miitel'};
type Data={month:string;agents?:string[];rows:Row[];directionStats:DirectionStat[];hasMore:boolean;approvedRevision?:number;approvedAt?:string};
const base='/api/master/workspace?';
const blank={agentNames:[] as string[],username:'',a:'',b:'',direction:'',from:'',to:'',outcome:'',chargeStatus:'',durationMin:'',durationMax:''};
const count=(n:unknown)=>new Intl.NumberFormat('en-US').format(Number(n)||0);
const displayMonth=(m:string)=>m==='unknown'?'Unknown month':new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
async function json<T>(path:string,options:RequestInit={}):Promise<T>{const r=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});const d=await r.json().catch(()=>null);if(!r.ok||d===null)throw new Error(d?.message||'Unable to load data');return d;}
function callCount(stats:DirectionStat[],direction:string){
  return count(stats.reduce((sum,row)=>sum+(row.direction===direction?Number(row.cdrs):0),0));
}
function OlxOverview({months,period,onInspect}:{months:Month[];period:string;onInspect:(month:string)=>void}){
  const rows=months.filter(month=>period==='all'||month.month===period);
  return <section className="card table-card">
    <div className="card-title"><div><h3>Monthly CDR records</h3><p>Open a month to check charge status for individual calls.</p></div></div>
    <div className="table-scroll"><table>
      <thead><tr><th>Call month</th><th>Total CDRs</th><th>Inbound</th><th>Outbound</th><th>Reconciliation</th><th>OLX approval</th><th>Actions</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.month}><td>{displayMonth(row.month)}</td><td>{count(row.cdrs)}</td><td>{callCount(row.directionStats,'inbound')}</td><td>{callCount(row.directionStats,'outbound')}</td><td><ReconciliationBadge month={row}/></td><td><OlxApprovalStatus approvedAt={row.customerApprovedAt}/></td><td><button className="outline-button small" onClick={()=>onInspect(row.month)}>Inspect</button></td></tr>)}</tbody>
    </table></div>
  </section>;
}
export function OlxPortal({directUploadBase,onExit}:{directUploadBase?:string|null;onExit:()=>void}){
  const [page,setPage]=useState<'dashboard'|'cdrs'|'report'>('dashboard'),[mobile,setMobile]=useState(false),[months,setMonths]=useState<Month[]>([]),[month,setMonth]=useState(''),[data,setData]=useState<Data|null>(null),[loading,setLoading]=useState(true),[monthLoading,setMonthLoading]=useState(true),[error,setError]=useState(''),[downloadError,setDownloadError]=useState(''),[busy,setBusy]=useState<'xlsx'|'pdf'|null>(null),[revision,setRevision]=useState(0),[draft,setDraft]=useState(blank),[filters,setFilters]=useState(blank),[offset,setOffset]=useState(0);
  const [filterError,setFilterError]=useState('');
  const [typeAgent,setTypeAgent]=useState(false);
  const agents=data?.month===month?data.agents??[]:[];
  function changeAgent(value:string){
    setDraft(d=>({...d,username:value}));
  }
  function changeMonth(value:string){
    setMonth(value);
    setTypeAgent(false);
    setDraft(d=>({...d,agentNames:[],username:''}));
    setFilters(f=>({...f,agentNames:[],username:''}));
  }
  function resetFilters(){
    setTypeAgent(false);
    setDraft(blank);
    setFilters(blank);
    setFilterError('');
    setOffset(0);
  }
  function searchCalls(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    try{
      const durationMin=durationSeconds(draft.durationMin),durationMax=durationSeconds(draft.durationMax);
      if(durationMin!==''&&durationMax!==''&&Number(durationMin)>Number(durationMax))
        throw new Error('Minimum duration exceeds maximum duration.');
      if(new URLSearchParams({agentNames:JSON.stringify(draft.agentNames)}).toString().length>7000)
        throw new Error('Too many names for one search. Select fewer agents.');
      setFilterError('');
      setFilters({...draft,username:draft.username.trim(),a:draft.a.trim(),b:draft.b.trim(),durationMin,durationMax});
      setOffset(0);
    }catch(e){setFilterError(e instanceof Error?e.message:'Invalid duration.');}
  }
  const [period,setPeriod]=useState('all');
  const [approving,setApproving]=useState(false),[approvalError,setApprovalError]=useState('');
  const inspectedMonth=months.find(record=>record.month===month&&record.month===data?.month&&record.approvedRevision===data.approvedRevision);

  async function approveRecon(){
    if(approving||!inspectedMonth?.customerApprovalEnabled||inspectedMonth.customerApprovedAt||!inspectedMonth.approvedRevision)return;
    const {month:callMonth,approvedRevision}=inspectedMonth;
    if(!window.confirm(`Approve Recon v${approvedRevision} for ${displayMonth(callMonth)}?`))return;
    setApprovalError('');
    setApproving(true);
    try{
      const result=await json<{approvedAt:string}>(base+'resource=olx-approve',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({month:callMonth,revision:approvedRevision})
      });
      setMonths(records=>records.map(record=>record.month===callMonth&&record.approvedRevision===approvedRevision
        ? {...record,customerApprovedAt:result.approvedAt}:record));
    }catch(error){setApprovalError(error instanceof Error?error.message:'Unable to approve reconciliation');}
    finally{setApproving(false);}
  }
  useEffect(()=>{let current=true;const c=new AbortController();setMonthLoading(true);setError('');json<{rows:Month[]}>(base+'resource=olx-months',{signal:c.signal}).then(d=>{if(current){const approved=d.rows.filter(r=>r.reconciliationStatus==='approved'&&r.approvedRevision);setMonths(approved);setMonth(m=>approved.some(r=>r.month===m)?m:approved[0]?.month||'');setPeriod(m=>m==='all'||approved.some(r=>r.month===m)?m:'all');}}).catch(e=>{if(current)setError(e.message)}).finally(()=>{if(current)setMonthLoading(false)});return()=>{current=false;c.abort()}},[revision]);
  const {agentNames,...fields}=page==='cdrs'?filters:blank;
  const applied={...fields,...(agentNames.length?{agentNames:JSON.stringify(agentNames)}:{})};
  const filtered=Object.values(applied).some(Boolean);
  const query=page!=='dashboard'&&month?new URLSearchParams({resource:'olx-cdrs',month,...applied,offset:String(page==='cdrs'?offset:0)}).toString():'';
  useEffect(()=>{if(!query){setData(null);setLoading(false);return;}let current=true;const c=new AbortController();setLoading(true);setError('');setData(null);json<Data>(base+query,{signal:c.signal}).then(d=>{if(current)setData(d.approvedRevision?d:null)}).catch(e=>{if(current)setError(e.message)}).finally(()=>{if(current)setLoading(false)});return()=>{current=false;c.abort()}},[query,revision]);
  function navigate(p:typeof page,selectedMonth?:string){if(selectedMonth){setMonth(selectedMonth);resetFilters();}else if(page==='dashboard'&&p!=='dashboard'&&period!=='all'){setMonth(period);resetFilters();}setApprovalError('');setPage(p);setMobile(false);setOffset(0);setDownloadError('');window.scrollTo(0,0);}
  async function logout(){try{await json('/api/auth/logout',{method:'POST'})}finally{onExit()}}
  async function download(format:'xlsx'|'pdf'){if(busy||!month)return;setBusy(format);setDownloadError('');try{
    const report={month,format,...(filtered?{revision:data?.approvedRevision,filters:applied}:{})};
    const post={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)};
    let response:Response|undefined;
    if(directUploadBase){
      const permit=await fetch(base+'resource=olx-report-permit',{...post,credentials:'same-origin'});
      const p=await permit.json().catch(()=>null);
      if(permit.ok&&p?.token){
        try{
          const path=filtered?'/olx-portal/filtered-download':'/olx-portal/download';
          response=await fetch(new URL(path,directUploadBase),{
            ...(filtered?post:{}),credentials:'omit',cache:'no-store',
            headers:{...(filtered?post.headers:{}),Authorization:'Bearer '+p.token}
          });
        }catch{/* Retry with the same report scope through the portal. */}
      }else if(p?.message!=='Direct report download is not enabled for this origin'&&p?.message!=='Direct download unavailable'){
        throw new Error(p?.message||'Could not authorize download');
      }
    }
    if(!response){
      response=filtered
        ?await fetch(base+'resource=olx-filtered-report',{...post,credentials:'same-origin',cache:'no-store'})
        :await fetch(base+new URLSearchParams({resource:'olx-report',month,format}),{credentials:'same-origin',cache:'no-store'});
    }
    const type=format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if(!response.ok||!response.headers.get('Content-Type')?.startsWith(type)){const d=await response.json().catch(()=>null);throw new Error(d?.message||'Unable to download report');}
    const url=URL.createObjectURL(await response.blob()),a=document.createElement('a');a.href=url;a.download=response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||`OLX-${month}-v${data?.approvedRevision||months.find(m=>m.month===month)?.approvedRevision||1}-CDR${filtered?'-filtered':''}.${format}`;document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){setDownloadError(e instanceof Error?e.message:'Download failed');}finally{setBusy(null)}}
  const downloads=<div className="cdr-report-actions">{(['xlsx','pdf'] as const).map(f=><button key={f} className="outline-button" disabled={!month||Boolean(busy)||(filtered&&!data?.directionStats.some(row=>Number(row.cdrs)>0))} onClick={()=>void download(f)}><Download size={16}/> {busy===f?'Preparing…':f==='xlsx'?'Download Excel':'Download PDF'}</button>)}</div>;
  const nav=[{id:'dashboard' as const,label:'Dashboard',icon:LayoutDashboard},{id:'cdrs' as const,label:'CDR Explorer',icon:ClipboardList},{id:'report' as const,label:'Call Status Report',icon:FileSpreadsheet}];
  const title=nav.find(n=>n.id===page)?.label;
  return <div className="app-shell olx-shell">{mobile&&<button className="mobile-overlay" aria-label="Close menu" onClick={()=>setMobile(false)}/>}<aside className={'sidebar '+(mobile?'sidebar-open':'')}><div className="brand"><div className="brand-symbol"><img src="/miitel-symbol.png" alt="MiiTel"/></div><div><div className="brand-name">Call<span>Meter</span></div><div className="brand-subtitle">OLX CUSTOMER PORTAL</div></div></div><nav className="sidebar-navigation" aria-label="OLX portal navigation"><div className="sidebar-group"><span className="sidebar-label">OLX WORKSPACE</span>{nav.map(n=><button key={n.id} className={'nav-item '+(page===n.id?'nav-active':'')} onClick={()=>navigate(n.id)} aria-current={page===n.id?'page':undefined}><n.icon size={21}/><span>{n.label}</span>{page===n.id&&<span className="nav-dot"/>}</button>)}</div></nav><div className="sidebar-bottom"><div className="side-info"><div className="side-info-icon"><ShieldCheck size={19}/></div><div><strong>OLX workspace</strong><span>CDR review and approval</span></div></div><button className="nav-item" onClick={()=>void logout()}><LogOut size={19}/> <span>Sign out</span></button></div></aside>
    <div className="main-shell"><header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={()=>setMobile(true)}><Menu size={23}/></button><span className="breadcrumbs">OLX <span>/</span> <strong>{title}</strong></span></div><div className="topbar-right"><button className="icon-button" aria-label="Refresh data" onClick={()=>setRevision(r=>r+1)}><RefreshCw size={19}/></button><span className="badge blue">Customer access</span><div className="profile-avatar">OLX</div></div></header><main className="content"><div className="page-stack">
      <div className="page-intro"><div>{page==='cdrs'&&<button className="text-button cdr-back" onClick={()=>navigate('dashboard')}><ArrowLeft size={16}/> Back to monthly records</button>}<h1>{title}{page==='cdrs'&&month?' · '+displayMonth(month):''}</h1><p>{page==='dashboard'?'Review approved OLX call records by month.':page==='cdrs'?'Find individual calls in your monthly records.':'Download your monthly call status report.'}</p></div><label className="company-control"><CalendarDays size={18}/><select aria-label="Call month" value={page==='dashboard'?period:month} disabled={monthLoading||!months.length} onChange={e=>{if(page==='dashboard')setPeriod(e.target.value);else changeMonth(e.target.value);setOffset(0);setDownloadError('');setApprovalError('')}}>{page==='dashboard'?<option value="all">All months</option>:<option value="">Select month</option>}{months.map(m=><option value={m.month} key={m.month}>{displayMonth(m.month)}</option>)}</select></label></div>
      {page==='dashboard'&&<div className="olx-hero"><div><span className="eyebrow">OLX CALL CHARGE WORKSPACE</span><h2>Welcome to your call dashboard</h2><p>Check call activity and charge status for each month.</p><button className="outline-button" onClick={()=>navigate('report')}>View monthly report</button><div className="hero-context"><CalendarDays size={15}/>{period==='all'?'All months':displayMonth(period)}<span>·</span>OLX</div></div><PhoneCall size={84} strokeWidth={1.5}/></div>}
      {error&&<div className="error-box" role="alert">{error}</div>}{(monthLoading||(page!=='dashboard'&&loading))&&<div className="loading-card">Loading call records…</div>}{!monthLoading&&!month&&!error&&<div className="empty-card"><CalendarDays/><h3>No approved reports available</h3><p>MiiTel will publish your call records after reconciliation and invoice approval.</p></div>}
      {page==='dashboard'&&!monthLoading&&months.length>0&&<OlxOverview months={months} period={period} onInspect={m=>navigate('cdrs',m)}/>}
      {page==='cdrs'&&month&&<section className="card">
        <div className="card-title"><div><h3>Search call records</h3>
          <p>Select one or more agents, then click Search. Include No agent for calls without a username.</p>
        </div></div>
        <form className="cdr-filter-grid cdr-detail-filters olx-call-filters" onSubmit={searchCalls}>
          <div className="field">
            <div className="olx-agent-heading">
              <label htmlFor="olx-agent">Agent name</label>
              <button type="button" className="text-button" onClick={()=>{setDraft(d=>({...d,agentNames:[],username:''}));setTypeAgent(v=>!v)}}>
                {typeAgent?'Use list':'Type name'}
              </button>
            </div>
            {typeAgent?<input id="olx-agent" maxLength={100} placeholder="Search all or part of a name" value={draft.username} onChange={e=>changeAgent(e.target.value)}/>:
              <OlxAgentSelect key={month} agents={agents} value={draft.agentNames} onChange={agentNames=>setDraft(d=>({...d,agentNames}))} disabled={loading}/>}
          </div>
          {([['a','A Number'],['b','B Number']] as const).map(([key,label])=>
            <label className="field" key={key}><span>{label}</span>
              <input maxLength={100} placeholder={'Search '+label} value={draft[key]} onChange={e=>setDraft(d=>({...d,[key]:e.target.value}))}/>
            </label>)}
          <label className="field"><span>Direction</span>
            <select value={draft.direction} onChange={e=>setDraft(d=>({...d,direction:e.target.value}))}>
              <option value="">All directions</option><option value="inbound">Inbound</option><option value="outbound">Outbound</option><option value="internal">Internal</option>
            </select>
          </label>
          <label className="field"><span>Outcome</span>
            <select value={draft.outcome} onChange={e=>setDraft(d=>({...d,outcome:e.target.value}))}>
              <option value="">All outcomes</option><option value="completed">Completed</option><option value="missed">Missed</option><option value="unknown">Unknown</option>
            </select>
          </label>
          <label className="field"><span>Charge status</span>
            <select value={draft.chargeStatus} onChange={e=>setDraft(d=>({...d,chargeStatus:e.target.value}))}>
              <option value="">All charge statuses</option>
              <option value="charged">Charged</option>
              <option value="not_charged">Not charged</option>
            </select>
          </label>
          <div className="field" role="group" aria-labelledby="olx-duration">
            <span id="olx-duration">Duration (seconds or mm:ss)</span>
            <div className="olx-duration-range">
              {(['durationMin','durationMax'] as const).map(k=>
                <input key={k} aria-label={k==='durationMin'?'Minimum duration':'Maximum duration'} placeholder={k==='durationMin'?'Min':'Max'}
                  maxLength={16} value={draft[k]} onChange={e=>{setFilterError('');setDraft(d=>({...d,[k]:e.target.value}))}}/>)}
            </div>
          </div>
          {(['from','to'] as const).map(k=><label className="field" key={k}><span>{k==='from'?'From date & time':'To date & time'}</span><input type="datetime-local" step="1" value={draft[k]} onChange={e=>setDraft(d=>({...d,[k]:e.target.value}))}/></label>)}
          <div className="cdr-filter-actions">
            <button className="primary-button" type="submit"><Search size={16}/> Search</button>
            <button className="outline-button" type="button" onClick={resetFilters}>Reset</button>
          </div>
        </form>
        {filterError&&<div className="error-box" role="alert">{filterError}</div>}
      </section>}
      {page!=='dashboard'&&data&&<>
      {page==='report'&&<section className="card"><div className="card-title"><div><h3>Monthly report · {displayMonth(month)}</h3><p>Download all CDRs for the selected month, charge status and Telkom zone totals.</p></div></div>{downloads}{downloadError&&<div className="error-box">{downloadError}</div>}<p className="chart-note">Only approved reconciliation snapshots are included.</p></section>}
      {page==='cdrs'&&<section className="card table-card olx-records">
        <header className="card-title olx-records-header">
          <div className="olx-records-summary">
            <div className="olx-records-heading">
              <h3>Call detail records</h3>
              <ReconciliationBadge month={inspectedMonth}/>
              {inspectedMonth&&<div className="olx-records-status">
                <OlxApprovalStatus approvedAt={inspectedMonth.customerApprovedAt}/>
              </div>}
            </div>
            <div className="olx-records-meta">
              <strong>{count(data.directionStats.reduce((total,row)=>total+Number(row.cdrs),0))} matching calls</strong>
              <div className="olx-zone-key" role="group" aria-label="Telkom call zones">
                <span title="Jarak Jauh"><b>JJ</b> Long distance</span>
                <span title="Lokal"><b>LK</b> Local</span>
                <span>— Unconfirmed</span>
              </div>
            </div>
          </div>
          <div className="olx-records-actions">
            {downloads}
            {inspectedMonth?.customerApprovalEnabled&&!inspectedMonth.customerApprovedAt&&
              <button className="primary-button" disabled={approving} onClick={()=>void approveRecon()}>
                <ShieldCheck size={17} aria-hidden="true"/>{approving?'Approving…':'Approve recon'}
              </button>}
          </div>
          {filtered&&
            <p className="olx-records-note">Excel and PDF include all matching calls across pages. Approval covers the full month.</p>}
          {approvalError&&<div className="error-box" role="alert">{approvalError}</div>}
          {downloadError&&<div className="error-box" role="alert">{downloadError}</div>}
        </header>
        {!data.rows.length?<div className="empty-card">No matching calls.</div>:<div className="table-scroll"><table><thead><tr><th>Call date & time</th><th>Username</th><th>A Number</th><th>B Number</th><th>Direction</th><th>Call Zone</th><th>Outcome</th><th>Duration</th><th>Charge status</th></tr></thead><tbody>{data.rows.map(r=><tr key={r.id}><td>{r.call_at?.replace('T',' ')||'—'}</td><td>{r.username||'—'}</td><td>{r.caller||'—'}</td><td>{r.recipient||'—'}</td><td>{r.direction}</td><td>{r.call_zone?<span className={'badge '+(r.call_zone==='JJ'?'blue':'green')} title={r.call_zone==='JJ'?'Jarak Jauh (long distance)':'Lokal (local)' }>{r.call_zone}</span>:<span title="No confirmed Telkom zone">—</span>}</td><td><span className={'badge '+(r.outcome==='completed'?'green':'gray')}>{r.outcome}</span></td><td>{durationMMSS(r.duration)}{r.billable_seconds!=null&&<span className="cell-sub" title={r.billing_duration_basis==='telkom'?'Telkom duration: '+durationMMSS(r.billing_duration_seconds):'MiiTel duration'}>Billed {durationMMSS(r.billable_seconds)}</span>}</td><td><span className={'badge '+(r.charge_status==='Charged'?'green':r.charge_status==='Not charged'?'gray':'amber')}>{r.charge_status??'Pending'}</span></td></tr>)}</tbody></table></div>}<div className="table-footer"><span>{data.rows.length?`Rows ${offset+1}–${offset+data.rows.length}`:'0 rows'}</span><div className="pagination"><button className="icon-button" aria-label="Previous page" disabled={!offset} onClick={()=>setOffset(v=>Math.max(0,v-25))}><ChevronLeft size={18}/></button><button className="icon-button" aria-label="Next page" disabled={!data.hasMore} onClick={()=>setOffset(v=>v+25)}><ChevronRight size={18}/></button></div></div></section>}</>}
      <footer className="app-footer"><span>MiiTel × OLX · CallMeter</span><span>Customer portal</span></footer>
    </div></main></div>
  </div>;
}
