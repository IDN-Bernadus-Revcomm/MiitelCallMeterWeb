const decimalFormatter=new Intl.NumberFormat('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2});
export function decimal(value:unknown):string{
  if(value==null||value==='')return '—';
  const n=Number(value);return Number.isFinite(n)?decimalFormatter.format(n):'—';
}
export function percentage(value:unknown):string{const formatted=decimal(value);return formatted==='—'?'—':`${formatted}%`;}
export function durationMMSS(value:unknown):string{
  if((typeof value!=='number'&&typeof value!=='string')||String(value).trim()==='')return '—';
  const seconds=Number(value);if(!Number.isSafeInteger(seconds)||seconds<0)return '—';
  const minutes=String(Math.floor(seconds/60)%60).padStart(2,'0'), remainder=String(seconds%60).padStart(2,'0');
  return seconds>=3600?`${String(Math.floor(seconds/3600)).padStart(2,'0')}:${minutes}:${remainder}`:`${minutes}:${remainder}`;
}
export function displayDecimal(value:unknown):string{
  if(value==null||value==='')return '—';
  if(typeof value==='number'&&!Number.isInteger(value)||typeof value==='string'&&/^[+-]?\d+\.\d+$/.test(value))return decimal(value);
  return String(value);
}

// Match the elapsed time shown in the CDR table. A single number is seconds.
export function durationSeconds(input:string):string{
  const text=input.trim();
  if(!text)return '';
  if(!/^\d+(?::[0-5]\d){0,2}$/.test(text))throw new Error('Enter seconds, MM:SS or HH:MM:SS for duration.');
  const seconds=text.split(':').reduce((sum,part)=>sum*60+Number(part),0);
  if(seconds>2147483647)throw new Error('Duration is too long.');
  return String(seconds);
}
