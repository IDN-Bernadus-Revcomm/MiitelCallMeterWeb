const decimalFormatter=new Intl.NumberFormat('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
export function decimal(value:unknown):string{
  if(value==null||value==='')return '—';
  const n=Number(value);return Number.isFinite(n)?decimalFormatter.format(n):'—';
}
export function percentage(value:unknown):string{const formatted=decimal(value);return formatted==='—'?'—':`${formatted}%`;}
export function displayDecimal(value:unknown):string{
  if(value==null||value==='')return '—';
  if(typeof value==='number'&&!Number.isInteger(value)||typeof value==='string'&&/^[+-]?\d+\.\d+$/.test(value))return decimal(value);
  return String(value);
}
