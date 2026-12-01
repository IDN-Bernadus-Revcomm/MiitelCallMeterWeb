const decimalFormatter=new Intl.NumberFormat('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
export function decimal(value:unknown):string{
  if(value==null||value==='')return '—';
  const n=Number(value);return Number.isFinite(n)?decimalFormatter.format(n):'—';
}
export function percentage(value:unknown):string{const formatted=decimal(value);return formatted==='—'?'—':`${formatted}%`;}
export function durationMMSS(value:unknown):string{
  if((typeof value!=='number'&&typeof value!=='string')||String(value).trim()==='')return '—';
  const seconds=Number(value);if(!Number.isSafeInteger(seconds)||seconds<0)return '—';
  return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}
export function displayDecimal(value:unknown):string{
  if(value==null||value==='')return '—';
  if(typeof value==='number'&&!Number.isInteger(value)||typeof value==='string'&&/^[+-]?\d+\.\d+$/.test(value))return decimal(value);
  return String(value);
}
