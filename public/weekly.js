import { demoFetch } from './demo-client.js';
import {buildPhotoPrompt} from './photo-prompt.js';
import {occupiedDays} from './publication-dates.js';
import {plannerDays,MAX_PLANNED_POSTS} from './planner-slots.js';
// Isolated weekly workflow. Uses the existing private workspace session and endpoints.
const $=id=>document.getElementById(id);
const SERIES=['Maligator Diaries','Built, Not Born','Into the Wild','Damage Report','Growing Up'];
const MAX=12, dialog=$('weekly-dialog');
let agentPlan=null;
let media=[],calendar=[],cfg={},picks=new Set(),exported=[],reviews=null,entries=[],working=false;
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const msg=(id,t)=>{$(id).textContent=t;};
const dayKey=x=>String(x||'').slice(0,10);
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'});
function plus(day,n){const d=new Date(day+'T12:00:00Z');if(!Number.isFinite(+d))return '';d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function slot(day){if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return NaN;const n=new Date(day+'T12:00:00Z');if(!Number.isFinite(+n)||dayKey(n.toISOString())!==day)return NaN;const h=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',hour:'2-digit',hourCycle:'h23'}).format(n));return Date.parse(day+'T16:30:00Z')-(h-12)*3600000;}
const future=d=>{const time=slot(d),now=Date.now();return time>now&&time<=now+90*86400000;};
const dateLabel=day=>new Date(day+'T12:00:00Z').toLocaleDateString('it-IT',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
async function call(base,action,body){
 const res=await demoFetch('/api/session?base='+encodeURIComponent(base)+'&action='+encodeURIComponent(action),{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const data=await res.json();if(!res.ok)throw Error(data.error||'Operazione non riuscita.');return data;
}
async function load(){[media,cfg,calendar]=await Promise.all([call('index','list'),call('studio','config'),call('studio','planner-calendar')]);}
const free=r=>r.mime==='image/jpeg'&&r.url&&['draft','approved'].includes(r.status)&&(!r.auto_state||r.auto_state==='cancelled')&&!r.scheduled_at&&!r.auto_publish_at&&!r.container_id&&!r.ig_media_id;
const captionFor=r=>r.caption?.trim()?r.caption:[r.ai_review?.caption,(r.ai_review?.hashtags||[]).join(' ')].filter(Boolean).join('\n\n');
const available=()=>media.filter(free);
const occupied=()=>occupiedDays([...calendar,...media]);
const photo=r=>{const img=node('img');img.src=r.url;img.alt=r.filename;img.loading='lazy';return img;};
function syncDates(){
 const start=$('weekly-start').value;if(!start)return;
 const reserved=occupied();
 for(const e of entries){
  if(e.done)continue;
  const previous=e.date.value||e.initialDay||'';e.initialDay='';
  const used=new Set(entries.filter(other=>other!==e&&(other.include.checked||other.done)).map(other=>other.date.value));
  const options=[node('option','Scegli un giorno disponibile')];options[0].value='';
  for(const day of plannerDays(start,{occupied:new Set([...reserved,...used]),canPublish:future})){
   const o=node('option',dateLabel(day));o.value=day;options.push(o);
  }
  e.date.replaceChildren(...options);
  e.date.value=options.some(o=>o.value===previous&&!o.disabled)?previous:'';
 }
}
function sync(){
 syncDates();
 $('weekly-import').disabled=working||!reviews;
 $('weekly-apply').disabled=working||!cfg.cron||!cfg.migration||!$('weekly-confirm').checked||!entries.some(e=>e.include.checked&&!e.done)||entries.some(e=>e.include.checked&&!e.done&&!e.date.value);
}
async function run(fn,where='weekly-msg'){
 if(working)return;working=true;
 const controls=[...dialog.querySelectorAll('button,input,select,textarea'),$('weekly-ai'),$('weekly-open')],before=controls.map(x=>x.disabled);
 controls.forEach(x=>x.disabled=true);
 try{await fn();}catch(e){msg(where,e.message||'Operazione non riuscita.');}
 finally{working=false;controls.forEach((x,i)=>{if(x.isConnected)x.disabled=before[i]});sync();}
}
dialog.addEventListener('cancel',e=>{if(working)e.preventDefault()});
function show(mode){
 $('weekly-review').hidden=mode!=='review';$('weekly-plan').hidden=mode!=='plan';
 if(!dialog.open)dialog.showModal();
}
function invalidate(){exported=[];reviews=null;$('weekly-prompt').value='';$('weekly-json').value='';$('weekly-reviews').replaceChildren();sync();}
function paintPicks(){
 const list=$('weekly-picks');list.replaceChildren();
 for(const r of available()){
  const label=node('label',null,'weekly-pick'),c=node('input');c.type='checkbox';c.checked=picks.has(r.id);
  c.onchange=()=>{if(c.checked&&picks.size>=MAX){c.checked=false;msg('weekly-review-msg','Massimo 12 foto per valutazione.');return;}if(c.checked)picks.add(r.id);else picks.delete(r.id);invalidate();msg('weekly-review-msg',picks.size+' / 12 foto selezionate.');};
  label.append(photo(r),c,node('span',r.filename),node('small',r.ai_review?'AI: '+r.ai_review.score+'/100':'Da valutare'));list.append(label);
 }
 msg('weekly-review-msg',picks.size+' / 12 foto selezionate.');sync();
}
function promptFor(a){return buildPhotoPrompt(a);}
async function exportSheet(){
 const a=available().filter(r=>picks.has(r.id));if(!a.length||a.length>MAX)throw Error('Seleziona da 1 a 12 foto.');
 const cols=a.length===1?1:a.length<=4?2:3,w=900,h=950,c=document.createElement('canvas');c.width=cols*w;c.height=Math.ceil(a.length/cols)*h;
 const ctx=c.getContext('2d');ctx.fillStyle='#141714';ctx.fillRect(0,0,c.width,c.height);
 try{for(let i=0;i<a.length;i++){msg('weekly-review-msg','Esportazione foto '+(i+1)+'/'+a.length);const res=await fetch(a[i].url,{credentials:'omit',referrerPolicy:'no-referrer'});if(!res.ok)throw Error('Anteprima scaduta. Riapri la valutazione.');const im=await createImageBitmap(await res.blob());const x=i%cols*w,y=Math.floor(i/cols)*h,scale=Math.min((w-32)/im.width,(h-100)/im.height);ctx.drawImage(im,x+(w-im.width*scale)/2,y+65+(h-85-im.height*scale)/2,im.width*scale,im.height*scale);im.close();ctx.fillStyle='#dbe4c8';ctx.font='bold 30px sans-serif';ctx.fillText('FOTO '+(i+1),x+18,y+42);}
 const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));if(!blob)throw Error('Esportazione non riuscita.');const u=URL.createObjectURL(blob),aTag=node('a');aTag.href=u;aTag.download='rhuna-settimana.jpg';document.body.append(aTag);aTag.click();aTag.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);exported=a;reviews=null;$('weekly-prompt').value=promptFor(a);msg('weekly-review-msg','Tavola pronta. Copia il prompt e invia entrambi a ChatGPT.');
 }finally{c.width=c.height=1;}
}
function validate(){
 reviews=null;$('weekly-reviews').replaceChildren();if(!exported.length)throw Error('Esporta prima la tavola.');let raw=$('weekly-json').value.trim();if(raw.startsWith(String.fromCharCode(96,96,96)))raw=raw.split('\n').slice(1,-1).join('\n');if(raw.length>100000)throw Error('Risposta troppo grande.');let j;try{j=JSON.parse(raw);}catch{throw Error('JSON non valido.');}
 if(!Array.isArray(j.reviews)||j.reviews.length!==exported.length||new Set(j.reviews.map(x=>x?.id)).size!==exported.length)throw Error('La risposta deve contenere tutte le foto esportate, una volta ciascuna.');
 for(const v of j.reviews){
  const r=exported.find(x=>x.id===v.id&&x.updated_at===v.revision);
  if(!r||!Number.isInteger(v.score)||v.score<0||v.score>100||!SERIES.includes(v.series)||typeof v.caption!=='string'||!v.caption.trim()||v.caption.length>450||typeof v.reason!=='string'||v.reason.length>250||typeof v.hook!=='string'||v.hook.length>100||!Array.isArray(v.hashtags)||v.hashtags.length>5||v.hashtags.some(x=>typeof x!=='string'||!/^#[a-zA-Z0-9_]{1,60}$/.test(x)))throw Error('Valutazione o revisione non valida.');
  const c=node('div',null,'weekly-pick');c.append(photo(r),node('strong',v.score+'/100'),node('p',v.caption),node('small',v.hashtags.join(' ')));$('weekly-reviews').append(c);
 }
 reviews=j.reviews;msg('weekly-review-msg','Verifica le proposte, quindi salva. Non viene ancora autorizzata alcuna pubblicazione.');sync();
}
function consent(){ $('weekly-confirm').checked=false;sync(); }
function build(){
 entries=[];$('weekly-list').replaceChildren();consent();
 const start=$('weekly-start').value,count=Number($('weekly-count').value),busyDays=occupied();
 if(!future(start)||!Number.isInteger(count)||count<1||count>MAX_PLANNED_POSTS){msg('weekly-msg','Scegli una data futura entro 90 giorni.');return;}
 const pool=available().filter(r=>(!agentPlan||agentPlan.saved.includes(r.id))&&captionFor(r).trim()).sort((a,b)=>(b.ai_review?.score??0)-(a.ai_review?.score??0)||String(b.created_at).localeCompare(String(a.created_at)));
 const requested=Math.min(count,pool.length);
 const days=plannerDays(start,{occupied:busyDays,canPublish:future,limit:requested});
 const proposed=pool.slice(0,days.length);
 for(let i=0;i<proposed.length;i++){
  const c=node('article',null,'weekly-card'),preview=node('div',null,'weekly-photo'),body=node('div',null,'weekly-fields'),include=node('input');include.type='checkbox';include.checked=true;
  const label=node('label',null,'check');label.append(include,document.createTextNode('Includi nel piano'));
  const choose=node('select');choose.setAttribute('aria-label','Foto del post '+(i+1));for(const r of pool){const o=node('option',(r.ai_review?.score??'—')+' · '+r.filename);o.value=r.id;choose.append(o);}choose.value=proposed[i].id;
  const date=node('select');date.setAttribute('aria-label','Data del post '+(i+1));const initial=node('option',days[i]);initial.value=days[i];date.append(initial);date.value=days[i];
  const series=node('select');series.setAttribute('aria-label','Format del post '+(i+1));for(const s of SERIES){const o=node('option',s);o.value=s;series.append(o);}
  const caption=node('textarea');caption.rows=4;caption.maxLength=2200;caption.setAttribute('aria-label','Caption del post '+(i+1));const result=node('p','','muted');
  const e={include,choose,date,series,caption,result,card:c,pool,done:false,initialDay:days[i]};
  const selectPhoto=()=>{const r=pool.find(x=>x.id===choose.value);preview.replaceChildren(photo(r),node('strong',r.filename));caption.value=captionFor(r);series.value=r.caption?r.series||SERIES[0]:r.ai_review?.series||SERIES[0];consent();};
  choose.onchange=selectPhoto;selectPhoto();for(const f of [include,date,series,caption])f.addEventListener('input',consent);
  body.append(label,choose,date,series,caption,result);c.append(preview,body);$('weekly-list').append(c);entries.push(e);
 }
 const short=requested-entries.length;
 msg('weekly-msg',entries.length?'Proposta: '+entries.length+(entries.length===1?' post il '+dateLabel(days[0]):' post dal '+dateLabel(days[0])+' al '+dateLabel(days.at(-1)))+'. I giorni già occupati sono esclusi.'+(short?' '+short+' restano in bozza: non ci sono altri giorni liberi entro 90 giorni.':''):requested?'Non ci sono giorni liberi entro 90 giorni.':'Nessuna bozza non pianificata con caption.');sync();
}
function plan(){show('plan');$('weekly-start').value=plus(today(),1);$('weekly-count').value=String(agentPlan?Math.min(MAX_PLANNED_POSTS,Math.max(1,agentPlan.saved.length)):7);$('weekly-agent-context').hidden=!agentPlan;if(agentPlan){msg('weekly-agent-observation',agentPlan.observation);msg('weekly-agent-test','Da provare: '+agentPlan.test);msg('weekly-agent-source',(agentPlan.hasInsights?'Insights recenti di Meta disponibili per parte del campione.':'Insights dettagliati non disponibili per questo giro.')+(agentPlan.saved.length<agentPlan.requested?' Salvate '+agentPlan.saved.length+' di '+agentPlan.requested+' valutazioni.':'')+' Nessun post è stato programmato.');}build();}
$('weekly-ai').onclick=()=>run(async()=>{show('review');await load();picks=new Set(available().filter(r=>!r.ai_review).slice(0,MAX).map(r=>r.id));invalidate();paintPicks();},'weekly-review-msg');
$('weekly-open').onclick=()=>run(async()=>{agentPlan=null;show('plan');await load();plan();});
document.addEventListener('rhuna:agent-plan',e=>run(async()=>{agentPlan=e.detail;show('plan');await load();plan();}));
$('weekly-export').onclick=()=>run(exportSheet,'weekly-review-msg');
$('weekly-copy').onclick=()=>run(async()=>{if(!$('weekly-prompt').value)throw Error('Esporta prima le foto.');await navigator.clipboard.writeText($('weekly-prompt').value);msg('weekly-review-msg','Prompt copiato.');},'weekly-review-msg');
$('weekly-json').oninput=()=>{reviews=null;$('weekly-reviews').replaceChildren();sync();};
$('weekly-preview').onclick=()=>run(validate,'weekly-review-msg');
$('weekly-import').onclick=()=>run(async()=>{
 if(!reviews)throw Error('Verifica prima la risposta.');
 let saved=0;try{for(let i=0;i<reviews.length;i+=5){const r=await call('studio','import-review',{reviews:reviews.slice(i,i+5),confirmed:true});saved+=(r.saved||[]).length;msg('weekly-review-msg','Salvate '+saved+'/'+reviews.length+' valutazioni.');}}catch(e){reviews=null;throw Error('Importazione interrotta. '+saved+' valutazioni confermate. Riapri la valutazione e controlla le bozze. '+e.message);}
 reviews=null;agentPlan=null;await load();plan();
},'weekly-review-msg');
$('weekly-build').onclick=()=>run(async()=>{await load();build();});
$('weekly-start').onchange=()=>{entries=[];$('weekly-list').replaceChildren();consent();msg('weekly-msg','Premi Genera proposta per applicare le nuove date.');};$('weekly-count').onchange=()=>{entries=[];$('weekly-list').replaceChildren();consent();msg('weekly-msg','Premi Genera proposta per applicare il nuovo numero di post.');};$('weekly-confirm').onchange=sync;
$('weekly-apply').onclick=()=>run(async()=>{
 if(!$('weekly-confirm').checked||!cfg.cron||!cfg.migration)throw Error('Conferma il piano e verifica lo scheduler.');
 const start=$('weekly-start').value;
 const batch=entries.filter(e=>e.include.checked&&!e.done).map(e=>({e,r:e.pool.find(r=>r.id===e.choose.value),day:e.date.value,series:e.series.value,caption:e.caption.value.trim()}));
 if(!batch.length||batch.length>Number($('weekly-count').value)||new Set(batch.map(x=>x.day)).size!==batch.length||new Set(batch.map(x=>x.r?.id)).size!==batch.length||batch.some(x=>!x.r||!future(x.day)||x.day<start||!x.caption||x.caption.length>2200||!SERIES.includes(x.series)))throw Error('Controlla date e foto univoche, caption e giorni liberi entro 90 giorni.');
 await load();const days=occupied();if(batch.some(x=>days.has(x.day)||!media.some(r=>r.id===x.r.id&&r.updated_at===x.r.updated_at&&free(r))))throw Error('Calendario o bozze modificati. Genera una nuova proposta.');
 let done=0;consent();
 for(const x of batch){
  x.e.result.textContent='Programmazione in corso…';
  try{
   // Approval and queue insertion are one revision-checked write.
   await call('scheduler','queue',{weekly:true,id:x.r.id,revision:x.r.updated_at,day:x.day,series:x.series,caption:x.caption,confirmed:true});
   done++;x.e.done=true;x.e.include.checked=false;x.e.result.textContent='Programmato per '+x.day+' · 16:30';x.e.card.classList.add('weekly-done');
  }catch(e){x.e.result.textContent='Verifica lo stato: '+e.message;msg('weekly-msg',done+'/'+batch.length+' programmati. Interrotto. Controlla il calendario per verificare l’esito e rigenera il piano per le bozze rimanenti.');entries=[];return;}
 }
 dialog.close();$('refresh').click();msg('notice',done+' post programmati. Controlla il calendario.');
});
sync();
