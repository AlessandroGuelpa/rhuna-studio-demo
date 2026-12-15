// Editorial dates use the account timezone, not the device timezone.
export const romeDay=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'}):'';
export function occupiedDays(rows,exceptId=null){
 const result=new Set();
 for(const r of rows){
  if(r.id===exceptId||r.auto_state==='cancelled'&&!r.auto_publish_at)continue;
  for(const value of [r.scheduled_at,r.auto_publish_at]){
   const day=romeDay(value);if(day)result.add(day);
  }
 }
 return result;
}
export function shiftDay(day,offset){
 const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);
}
