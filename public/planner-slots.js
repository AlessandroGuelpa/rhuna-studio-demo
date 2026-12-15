import {shiftDay} from './publication-dates.js';

export const MAX_PLANNED_POSTS=17;
// The backend enforces the same 90-day horizon by exact publication time.
// Include the boundary local day in the scan, then let canPublish reject it if needed.
export function plannerDays(start,{occupied=new Set(),canPublish,limit=91}){
 if(typeof start!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(start))return [];
 const instant=new Date(start+'T12:00:00Z');
 if(!Number.isFinite(+instant)||instant.toISOString().slice(0,10)!==start)return [];
 const days=[];
 for(let i=0;i<91&&days.length<limit;i++){
  const day=shiftDay(start,i);
  if(canPublish(day)&&!occupied.has(day))days.push(day);
 }
 return days;
}
