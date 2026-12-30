// The customer portal can request call filters, never pricing, another tenant or a page offset.
export const olxFilterKeys=['direction','username','a','b','from','to','outcome','durationMin','durationMax','chargeStatus','agentNames'];
export function olxReportRequest(body){
  if(!body||typeof body!=='object'||Array.isArray(body))return null;
  const report={month:body.month,format:body.format};
  if(body.filters===undefined)return report;
  if(!body.filters||typeof body.filters!=='object'||Array.isArray(body.filters))return null;
  const filters={};
  for(const key of olxFilterKeys){
    const value=body.filters[key];
    if(value===undefined||value==='')continue;
    if(typeof value!=='string')return null;
    filters[key]=value;
  }
  if(!Object.keys(filters).length||!Number.isSafeInteger(body.revision)||body.revision<1)return null;
  return {...report,revision:body.revision,filters};
}
