import {olxReportRequest,olxFilterKeys} from './olx-report.mjs';
import { createSession, equalSecret, verifySession } from './auth.mjs';

const cookieName='callmeter_session';
const attempts=new Map();
const expires=8*60*60;
const baseHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
function reply(data,status=200,headers={}){
  return Response.json(data,{status,headers:{...baseHeaders,...headers}});
}
function cookieValue(request){
  return (request.headers.get('cookie')||'').split(';').map(v=>v.trim())
    .find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1);
}
function sessionHeader(value,maxAge){
  return `${cookieName}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}
function config(){
  const secret=process.env.APP_ACCESS_TOKEN||'';
  const apiToken=process.env.BACKEND_API_TOKEN||'';
  const admin=process.env.ADMIN_ACCESS_TOKEN||'';
  const olx=process.env.OLX_ACCESS_TOKEN||'';
  const olxValid=olx.length>=32&&olx!==secret&&olx!==apiToken&&olx!==admin;
  return {
    secret,apiToken,admin:admin.length>=32&&admin!==secret&&admin!==apiToken?admin:'',configured:secret.length>=32&&apiToken.length>=32&&(!olx||olxValid),
    olx:olxValid?olx:'',
    backend:process.env.BACKEND_URL||'https://miitelcallmeterapi.onrender.com',
    importEnabled:process.env.ENABLE_CDR_IMPORT==='true',
    // Reserve space for multipart overhead below Vercel's request limit.
    maxUploadBytes:process.env.VERCEL_SUPPORT_LARGE_REQUEST_BODY==='1' ? 19*1024*1024 : 4*1024*1024
  };
}
function directUploadBase(cfg,origin){
  const custom=process.env.CALLMETER_CUSTOM_ORIGIN?.trim()??'';
  const extra=/^https:\/\/[a-z0-9.-]+\/?$/i.test(custom)?custom.toLowerCase().replace(/\/$/,''):null;
  if(origin!=='https://miitel-call-meter-web.vercel.app'&&origin!==extra)return null;
  try{const backend=new URL(cfg.backend);return backend.origin==='https://miitelcallmeterapi.onrender.com'&&!backend.username&&!backend.password?backend.origin:null;}catch{return null;}
}
async function proxy(cfg,path,options={},binary=false){
  try{
    const destination=new URL(path,cfg.backend.endsWith('/')?cfg.backend:cfg.backend+'/');
    if(destination.protocol!=='https:')return reply({message:'Backend URL must use HTTPS'},503);
    const response=await fetch(destination,{
      ...options,headers:{...options.headers,Authorization:`Bearer ${cfg.apiToken}`},
      redirect:'error',signal:AbortSignal.timeout(110000)
    });
    if(binary&&response.ok){const type=response.headers.get('content-type');if(!['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/pdf'].includes(type?.split(';')[0]||'')||!response.body)return reply({message:'Backend returned an invalid report'},502);return new Response(response.body,{status:200,headers:{...baseHeaders,'Content-Type':type,'Content-Disposition':response.headers.get('content-disposition')||'attachment'}});}
    const data=await response.json().catch(()=>null);
    if(!response.ok)return reply({
      message:typeof data?.message==='string'&&data.message.length<180?data.message:'Backend request failed'
    },response.status);
    if(data===null)return reply({message:'Backend returned an invalid response'},502);
    return reply(data);
  }catch{return reply({message:'Could not reach CallMeter API. Please retry.'},502);}
}

// Each Vercel function supplies a fixed route; there is no open proxy.
export async function handleVercelRequest(request,route){
  const cfg=config();
  const url=new URL(request.url);
  const isAdmin=cfg.configured&&Boolean(cfg.admin)&&verifySession(cookieValue(request),cfg.admin);
  const isOlx=cfg.configured&&Boolean(cfg.olx)&&verifySession(cookieValue(request),cfg.olx);
  const internal=cfg.configured&&(isAdmin||verifySession(cookieValue(request),cfg.secret));
  const authed=internal||isOlx;
  const isPost=request.method==='POST';
  const origin=request.headers.get('origin');
  if(isPost&&origin&&origin!==url.origin)return reply({message:'Origin not allowed'},403);
  if(route==='session'&&request.method==='GET')return reply({
    authenticated:authed,configured:cfg.configured,demo:false, masterWriteEnabled:isAdmin,
    role:isOlx?'olx':isAdmin?'admin':'user',importEnabled:cfg.importEnabled&&internal&&!isOlx,maxUploadBytes:cfg.maxUploadBytes,directUploadBase:authed?directUploadBase(cfg,url.origin):null,deployment:'vercel'
  });
  if(route==='health'&&request.method==='GET')return reply({status:'ok',configured:cfg.configured,ratingMode:'SIMULATION_ONLY'});
  if(route==='login'&&isPost){
    if(!cfg.configured)return reply({message:'Application access is not configured'},503);
    const key=(request.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim();
    const now=Date.now();
    const previous=attempts.get(key);
    const record=previous&&previous.until>now?previous:{count:0,until:now+10*60*1000};
    if(record.count>=5)return reply({message:'Too many attempts. Try again in 10 minutes.'},429);
    const body=await request.json().catch(()=>null);
    const adminLogin=Boolean(cfg.admin)&&equalSecret(body?.token,cfg.admin);
    const olxLogin=Boolean(cfg.olx)&&equalSecret(body?.token,cfg.olx);
    if(!adminLogin&&!olxLogin&&!equalSecret(body?.token,cfg.secret)){
      record.count++;attempts.set(key,record);
      return reply({message:'Invalid access key'},401);
    }
    attempts.delete(key);
    return reply({authenticated:true},200,{'Set-Cookie':sessionHeader(createSession(olxLogin?cfg.olx:adminLogin?cfg.admin:cfg.secret),expires)});
  }
  if(route==='logout'&&isPost)return reply({authenticated:false},200,{'Set-Cookie':sessionHeader('',0)});
  if(!authed)return reply({message:'Please sign in'},401);
  // External sessions never enter any internal proxy route, even if the
  // requested customer or resource is changed in the browser.
  if(isOlx){
    if(route!=='master-workspace')return reply({message:'Not available in OLX portal'},403);
    const resource=url.searchParams.get('resource');
    if(resource==='olx-approve'&&isPost){
      if(origin!==url.origin)return reply({message:'Origin not allowed'},403);
      const body=await request.json().catch(()=>null);
      return proxy(cfg,'olx-portal/approve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({month:body?.month,revision:body?.revision})});
    }
    if(resource==='olx-months'&&request.method==='GET')return proxy(cfg,'olx-portal/months');
    if(resource==='olx-cdrs'&&request.method==='GET'){const qs=new URLSearchParams();for(const key of ['month',...olxFilterKeys,'offset']){const value=url.searchParams.get(key);if(value!==null)qs.set(key,value);}return proxy(cfg,'olx-portal/cdrs?'+qs);}
    if(resource==='olx-report'&&request.method==='GET'){const qs=new URLSearchParams();for(const key of ['month','format']){const value=url.searchParams.get(key);if(value!==null)qs.set(key,value);}return proxy(cfg,'olx-portal/download?'+qs,{},true);}
    if((resource==='olx-report-permit'||resource==='olx-filtered-report')&&isPost){
      if(origin!==url.origin)return reply({message:'Origin not allowed'},403);
      const report=olxReportRequest(await request.json().catch(()=>null));
      const permit=resource==='olx-report-permit';
      if(!report||(!permit&&!report.filters))return reply({message:'Invalid report request'},400);
      if(permit&&!directUploadBase(cfg,url.origin))return reply({message:'Direct download unavailable'},403);
      return proxy(cfg,permit?'olx-portal/permit':'olx-portal/filtered-download',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(permit?{...report,origin:url.origin}:report)
      },!permit);
    }
    return reply({message:'Not available in OLX portal'},403);
  }
  if(route==='master-workspace'){
    const resource=url.searchParams.get('resource');
    if(resource==='import-jobs'&&request.method==='GET'){const qs=new URLSearchParams();for(const key of ['company','id']){const value=url.searchParams.get(key);if(value!==null)qs.set(key,value);}return proxy(cfg,'cdr/import-jobs?'+qs);}
    if(['reconciliation-customers','reconciliation-approval-status','reconciliation-config','reconciliation-report','reconciliation-run','reconciliation-candidates'].includes(resource)&&!isAdmin)return reply({message:'Admin access required'},403);
    if(resource==='reconciliation-customers'&&request.method==='GET')return proxy(cfg,'cdr/reconciliation-customers');
    if(resource==='reconciliation-approval-status'&&request.method==='GET')return proxy(cfg,'cdr/reconciliation-approval-status?'+new URLSearchParams({company:url.searchParams.get('company')||'',month:url.searchParams.get('month')||''}));
    if(resource==='approved-invoice-versions'&&request.method==='GET')return proxy(cfg,'cdr/approved-invoice-versions?'+new URLSearchParams({company:url.searchParams.get('company')||'',month:url.searchParams.get('month')||''}));
    if(resource==='reconciliation-compare'&&request.method==='GET'){const qs=new URLSearchParams();for(const key of ['company','month','from','to','direction','change','offset']){const value=url.searchParams.get(key);if(value!==null)qs.set(key,value);}return proxy(cfg,'cdr/reconciliation-compare?'+qs);}
    if(resource==='reconciliation-approval'&&isPost){if(!isAdmin)return reply({message:'Admin access required'},403);const body=await request.json().catch(()=>null);return proxy(cfg,'cdr/reconciliation-approval',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
    if(resource==='olx-approved-months'&&request.method==='GET')return proxy(cfg,'olx-portal/months?pricing=internal');
    if(resource==='olx-approved-cdrs'&&request.method==='GET'){const qs=new URLSearchParams();for(const key of ['month','direction','username','a','b','from','to','offset']){const value=url.searchParams.get(key);if(value!==null)qs.set(key,value);}qs.set('pricing','internal');return proxy(cfg,'olx-portal/cdrs?'+qs);}
    if(resource==='olx-approved-report'&&request.method==='GET')return proxy(cfg,'olx-portal/download?'+new URLSearchParams({month:url.searchParams.get('month')||'',format:url.searchParams.get('format')||'xlsx',revision:url.searchParams.get('revision')||'',pricing:'internal'}),{},true);
    if(resource==='olx-approved-report-permit'&&isPost){if(!directUploadBase(cfg,url.origin))return reply({message:'Direct download unavailable'},403);const body=await request.json().catch(()=>null);if(!body||typeof body!=='object'||Array.isArray(body))return reply({message:'Invalid report request'},400);return proxy(cfg,'olx-portal/permit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({month:body.month,format:body.format,revision:body.revision,origin:url.origin,includePricing:true})});}
    if(resource==='reconciliation-config'&&request.method==='GET')return proxy(cfg,'cdr/reconciliation-config?'+new URLSearchParams({company:url.searchParams.get('company')||''}));
    if(resource==='reconciliation-config'&&isPost){if(!isAdmin)return reply({message:'Admin access required'},403);const body=await request.json().catch(()=>null);return proxy(cfg,'cdr/reconciliation-config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
    if(resource==='reconciliation-report'&&request.method==='GET'){const qs=new URLSearchParams();for(const key of ['company','month','assume_jakarta','offset','status','direction']){const value=url.searchParams.get(key);if(value!==null)qs.set(key,value);}return proxy(cfg,'cdr/reconciliation-report?'+qs);}
    if(resource==='reconciliation-candidates'&&request.method==='GET'){if(!isAdmin)return reply({message:'Admin access required'},403);const qs=new URLSearchParams();for(const key of ['company','month','assume_jakarta','call_id','vendor_key','call_ids','vendor_keys']){const value=url.searchParams.get(key);if(value!==null)qs.set(key,value);}return proxy(cfg,'cdr/reconciliation-candidates?'+qs);}
    if(resource==='reconciliation-review'&&isPost){if(!isAdmin)return reply({message:'Admin access required'},403);const body=await request.json().catch(()=>null);return proxy(cfg,'cdr/reconciliation-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
    if(resource==='reconciliation-timezone'&&isPost){if(!isAdmin)return reply({message:'Admin access required'},403);const body=await request.json().catch(()=>null);return proxy(cfg,'cdr/reconciliation-timezone',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
    if(resource==='reconciliation-run'&&isPost){const body=await request.json().catch(()=>null);if(!body||typeof body!=='object'||Array.isArray(body))return reply({message:'Invalid reconciliation request'},400);return proxy(cfg,'cdr/reconciliation-run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({company:body.company,month:body.month,assumeJakarta:body.assumeJakarta,revalidate:body.revalidate,validationVersion:body.validationVersion})});}
    if(resource==='cdr-report-permit'&&isPost){if(!directUploadBase(cfg,url.origin))return reply({message:'Direct download unavailable'},403);const body=await request.json().catch(()=>null);if(!body||typeof body!=='object'||Array.isArray(body))return reply({message:'Invalid report request'},400);if(body.kind==='reconciliation'&&!isAdmin)return reply({message:'Admin access required'},403);return proxy(cfg,'cdr-report/permit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({company:body.company,month:body.month,format:body.format,kind:body.kind,assumeJakarta:body.assumeJakarta,from:body.from,to:body.to,direction:body.direction,change:body.change,origin:url.origin})});}
    if(resource==='cdr-report'&&request.method==='GET'){if(url.searchParams.get('kind')==='reconciliation'&&!isAdmin)return reply({message:'Admin access required'},403);const qs=new URLSearchParams();for(const key of ['company','month','format','kind','assume_jakarta','from','to','direction','change']){const value=url.searchParams.get(key);if(value!==null)qs.set(key,value);}return proxy(cfg,'cdr-report/download?'+qs,{},true);}
    if(resource==='cdr-upload-permit'&&isPost){
      if(!directUploadBase(cfg,url.origin))return reply({message:'Direct upload is unavailable on this deployment'},403);
      const body=await request.json().catch(()=>null);if(!body||typeof body!=='object'||Array.isArray(body))return reply({message:'Invalid upload request'},400);
      if(['vendor-preview-upload','vendor-import-upload'].includes(body.mode)&&!isAdmin)return reply({message:'Admin access required'},403);
      if(['import-upload','vendor-import-upload','queue-import-upload','username-import-upload'].includes(body.mode)&&!cfg.importEnabled)return reply({message:'CDR import is disabled on the web deployment'},403);
      return proxy(cfg,'cdr/upload-permit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,origin:url.origin})});
    }
    if(resource==='import-history'&&request.method==='GET'){
      const query=new URLSearchParams();for(const key of ['company','q','status','limit','offset']){const value=url.searchParams.get(key);if(value!==null)query.set(key,value);}
      return proxy(cfg,'cdr/import-history?'+query);
    }
    if(['number-actions','vendor-save','pricing-save','pricing-lifecycle','rating-simulate'].includes(resource)&&isPost){
      if(resource!=='rating-simulate'&&!isAdmin)return reply({message:'Admin access required'},403);
      const body=await request.json().catch(()=>null);if(!body||typeof body!=='object'||Array.isArray(body))return reply({message:'Invalid number data'},400);
      return proxy(cfg,'master/'+resource,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    }
    if(request.method!=='GET'||!['number-options','area-options','catalog','pricing-options','pricing-record','active-cdrs','gp-options','gp-estimate','gp-auto','rating-customer-numbers'].includes(resource))return reply({message:'Method not allowed'},405);
    const query=new URLSearchParams();for(const key of ['q','country','kind','status','limit','offset','id','company','assume_jakarta','direction','month','rate_code','assume_legacy']){const value=url.searchParams.get(key);if(value!==null)query.set(key,value);}
    return proxy(cfg,'master/'+resource+'?'+query);
  }
  if(route==='number-details'&&request.method==='GET'){
    const query=new URLSearchParams();const id=url.searchParams.get('id');if(id!==null)query.set('id',id);
    return proxy(cfg,'master/number-details?'+query);
  }
  if(route==='customers'&&isPost){
    if(!isAdmin)return reply({message:'Admin access required'},403);
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=='object'||Array.isArray(body))return reply({message:'Invalid customer data'},400);
    return proxy(cfg,'master/customers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  if((route==='customers'||route==='numbers')&&request.method==='GET'){
    const query=new URLSearchParams();
    for(const key of ['q','limit','offset','status',...(route==='numbers'?['vendor','type','country','area','ownership','condition','availability','usage','migration','sli','variant','grade']:[])]){const value=url.searchParams.get(key);if(value!==null)query.set(key,value);}
    return proxy(cfg,'master/'+route+'?'+query);
  }
  if(route==='summary'&&request.method==='GET'){
    const query=new URLSearchParams();
    const company=url.searchParams.get('company');if(company)query.set('company',company);
    return proxy(cfg,'call-charge/summary?'+query);
  }
  if(route==='cdrs'&&request.method==='GET'){
    const query=new URLSearchParams();
    for(const key of ['company','status','limit','offset','mode','month','q','username','a','b','from','to','direction']){
      const value=url.searchParams.get(key);if(value!==null)query.set(key,value);
    }
    return proxy(cfg,'call-charge/cdrs?'+query);
  }
  if((route==='preview-upload'||route==='import-upload')&&isPost){
    if(route==='import-upload'&&!cfg.importEnabled)return reply({message:'CDR import is disabled on the web deployment'},403);
    const form=await request.formData().catch(()=>null);
    const file=form?.get('file'),company=form?.get('companyKey');
    if(!(file instanceof File)||typeof company!=='string'||!/^[a-z0-9][a-z0-9._-]{0,99}$/i.test(company))
      return reply({message:'Company key and CDR file required'},400);
    if(file.size>cfg.maxUploadBytes)return reply({message:'File exceeds this deployment upload limit'},413);
    const outgoing=new FormData();outgoing.append('companyKey',company);outgoing.append('file',file,file.name);
    const vendor=url.searchParams.get('source')==='telkom',history=url.searchParams.get('source')==='history';
    if(vendor&&!isAdmin)return reply({message:'Admin access required'},403);
    for(const key of ['sourceTimezone','sourceCurrency','previewHash',...(vendor?['month']:[])]){const value=form.get(key);if(typeof value==='string')outgoing.append(key,value);}
    const queue=!vendor&&!history&&route==='import-upload'&&url.searchParams.get('background')==='true';
    return proxy(cfg,'cdr/'+(history?'username-':vendor?'vendor-':queue?'queue-':'')+route,{method:'POST',body:outgoing});
  }
  return reply({message:'Method not allowed'},405);
}
