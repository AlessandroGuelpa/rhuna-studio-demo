import { demoFetch } from './demo-client.js';
import {makeEditorialPreview} from './editorial-agent.js';
import {buildPhotoPrompt} from './photo-prompt.js';
import {occupiedDays,shiftDay} from './publication-dates.js';
const $=id=>document.getElementById(id);
const SERIES=['Maligator Diaries','Built, Not Born','Into the Wild','Damage Report','Growing Up'],ACCOUNT='@rhuna.demo',MAX=50*1024*1024;
let authenticated=false,rows=[],config={},selected=new Set(),view='plan',offset=0,busy=false,editing=null,confirmation=null,imported=null,localUrls=[];
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const say=(t,id='notice')=>{$(id).textContent=t;};
function button(t,fn,cls='ghost'){const b=el('button',t,cls);b.type='button';b.onclick=fn;return b;}
function modal(id){if(!$(id).open)$(id).showModal();}
function close(id){if($(id).open)$(id).close();}
async function api(action,body,base='index',signal){const r=await demoFetch('/api/session?base='+encodeURIComponent(base)+'&action='+encodeURIComponent(action),{signal,method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});let j;try{j=await r.json();}catch{throw Error('Risposta API non valida.');}if(!r.ok){if(r.status===401&&authenticated){authenticated=false;location.reload();}throw Error(j.error||'Errore API');}return j;}
async function session(action,body){const r=await demoFetch('/api/session?action='+action,{signal:action==='check'?AbortSignal.timeout(12000):undefined,method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});let j;try{j=await r.json();}catch{throw Error('Risposta sessione non valida.');}if(!r.ok)throw Error(j.error||'Sessione non disponibile.');return j;}
async function task(fn,id='notice'){if(busy)return;busy=true;const buttons=[...document.querySelectorAll('button:not(:disabled)')];buttons.forEach(b=>b.disabled=true);try{await fn();}catch(e){say(e.message||'Operazione non riuscita.',id);}finally{busy=false;buttons.forEach(b=>{if(b.isConnected)b.disabled=false;});syncControls();}}
const dkey=x=>x&&Number.isFinite(Date.parse(x))?new Date(x).toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'}):'';
const dateText=x=>x?new Date(x).toLocaleString('it-IT',{timeZone:'Europe/Rome',dateStyle:'short',timeStyle:'short'}):'';
function slotDate(day){if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return new Date(NaN);const noon=new Date(day+'T12:00:00Z');if(!Number.isFinite(+noon)||noon.toISOString().slice(0,10)!==day)return new Date(NaN);const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',hour:'2-digit',hourCycle:'h23'}).format(noon));return new Date(Date.parse(day+'T16:30:00Z')-(hour-12)*3600000);}
const utcDate=slotDate;
const plannedText=x=>x?dateText(slotDate(dkey(x)).toISOString()):'';
const todayKey=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'});
const future=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(+utcDate(d))&&dkey(utcDate(d).toISOString())===d&&+utcDate(d)>Date.now()&&+utcDate(d)<=Date.now()+90*86400000;
const eligible=r=>r.mime==='image/jpeg'&&r.url&&['draft','approved'].includes(r.status)&&!['queued','running'].includes(r.auto_state);
const queued=r=>r.status==='approved'&&r.auto_state==='queued'&&r.updated_at===r.auto_snapshot_at&&+slotDate(dkey(r.auto_publish_at))+7200000>Date.now();
const assigned=r=>queued(r)?dkey(r.auto_publish_at):dkey(r.scheduled_at||r.auto_publish_at);
function status(r){if(r.status==='published')return ['Pubblicato','good'];if(queued(r))return ['Programmato','good'];if(r.auto_state==='queued')return ['Programmazione da verificare','warn'];if(['review','error','creating','publishing','uploading'].includes(r.status)||r.auto_state==='review'||r.auto_state==='running')return ['Da verificare','bad'];if(r.status==='processing')return ['In elaborazione','warn'];if(r.status==='approved')return ['Approvato, non in coda','warn'];return [r.scheduled_at?'Bozza pianificata':'Bozza','neutral'];}
const metric=(n,v)=>{const c=el('div',null,'metric');c.append(el('strong',v),el('span',n));return c;};
function previewMedia(r,controls=false){if(!r.url)return el('span','Anteprima non disponibile','muted');const n=el(r.mime==='video/mp4'?'video':'img');n.src=r.url;if(r.mime==='video/mp4'){n.muted=true;n.preload='metadata';n.playsInline=true;n.controls=controls;}else{n.alt=r.filename;n.loading='lazy';}return n;}
const isQueued=r=>r?.status==='approved'&&r.auto_state==='queued';
const manualToday=d=>d===todayKey()&&Date.now()>=+slotDate(d)+1800000;
const canRemove=r=>!!r&&['draft','approved'].includes(r.status)&&(!r.auto_state||r.auto_state==='cancelled')&&!r.auto_publish_at&&!r.container_id&&!r.ig_media_id;
const canEdit=r=>!!r&&['draft','approved'].includes(r.status)&&!['running'].includes(r.auto_state)&&(!isQueued(r)||r.updated_at===r.auto_snapshot_at);
function card(r,compact=false){
 const c=el('article',null,'media-card'+(compact?' compact-card':'')),th=el('button',null,'thumb open-preview'),b=el('div',null,'media-body');
 th.type='button';th.setAttribute('aria-label','Apri '+r.filename);th.onclick=()=>openEditor(r.id);th.append(previewMedia(r));if(r.ai_review)th.append(el('span',r.ai_review.score+'/100','score'));
 const [label,tone]=status(r);b.append(el('span',label,'status '+tone),el('span',r.filename,'filename'),el('span',r.series||r.ai_review?.series||'Format da scegliere','format'));
 if(!compact){b.append(el('p',r.caption||r.ai_review?.caption||'Nessuna caption','caption'));}
 const date=r.auto_publish_at||r.scheduled_at;if(date)b.append(el('span',(r.status==='published'||!r.auto_publish_at?dateText(date):plannedText(date)),'card-date'));
 if(!compact&&eligible(r)){const l=el('label',null,'check'),ch=el('input');ch.type='checkbox';ch.checked=selected.has(r.id);ch.onchange=()=>{if(ch.checked){if(selected.size>=5){ch.checked=false;say('Puoi selezionare al massimo 5 foto. Per valutarne fino a 12 usa il flusso settimanale.');return;}selected.add(r.id);}else selected.delete(r.id);syncSelection();document.querySelectorAll('[data-pick]').forEach(x=>{x.checked=selected.has(x.dataset.pick);});};ch.dataset.pick=r.id;l.append(ch,document.createTextNode('Seleziona per ChatGPT'));b.append(l);}
 if(r.last_error&&r.status!=='published')b.append(el('p',compact?'Apri per verificare l’errore':r.last_error,'card-error'));
 if(!compact)b.append(button(canEdit(r)?'Apri editor':'Dettagli',()=>openEditor(r.id),'ghost card-open'));
 c.append(th,b);return c;
}
function syncSelection(){for(const id of [...selected])if(!rows.some(r=>r.id===id&&eligible(r)))selected.delete(id);$('selection-count').textContent=selected.size+' / 5 foto selezionate';$('selection-bar').hidden=!selected.size||!['plan','media'].includes(view);$('plan-ai').textContent=selected.size?'Prepara '+selected.size+' foto con ChatGPT':'Prepara con ChatGPT';}
let calendarMonth='';
const occupiedForEditor=()=>occupiedDays(rows,editing?.id);
const dateAllowed=(d,occupied=occupiedForEditor())=>canEdit(editing)&&!occupied.has(d)&&(future(d)||canRemove(editing)&&manualToday(d));
function drawCalendar(){
 const root=$('edit-calendar');if(!root)return;
 const field=$('edit-date'),selectedDay=field.value,today=todayKey(),last=shiftDay(today,90);
 const editable=canEdit(editing),occupied=occupiedForEditor();
 const minMonth=today.slice(0,7),maxMonth=last.slice(0,7);
 if(!calendarMonth)calendarMonth=selectedDay.slice(0,7)||minMonth;
 if(editable)calendarMonth=calendarMonth<minMonth?minMonth:calendarMonth>maxMonth?maxMonth:calendarMonth;
 const first=new Date(calendarMonth+'-01T12:00:00Z');
 const nav=el('div',null,'publication-calendar-nav');
 const move=n=>{const d=new Date(first);d.setUTCMonth(d.getUTCMonth()+n);calendarMonth=d.toISOString().slice(0,7);drawCalendar();};
 const prev=button('‹',()=>move(-1)),next=button('›',()=>move(1));
 prev.setAttribute('aria-label','Mese precedente');next.setAttribute('aria-label','Mese successivo');
 prev.disabled=editable&&calendarMonth<=minMonth;next.disabled=editable&&calendarMonth>=maxMonth;
 nav.append(prev,el('strong',first.toLocaleDateString('it-IT',{month:'long',year:'numeric',timeZone:'UTC'})),next);
 const grid=el('div',null,'publication-calendar-grid');
 for(const name of ['Lun','Mar','Mer','Gio','Ven','Sab','Dom'])grid.append(el('span',name,'calendar-weekday'));
 for(let i=0;i<(first.getUTCDay()+6)%7;i++)grid.append(el('span'));
 const count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 for(let i=1;i<=count;i++){
  const day=calendarMonth+'-'+String(i).padStart(2,'0'),taken=occupied.has(day),allowed=dateAllowed(day,occupied);
  const b=button(String(i),()=>{if(!dateAllowed(day))return;field.value=day;updateWindow();},'calendar-day'+(taken?' occupied':'')+(day===selectedDay?' chosen':''));
  b.disabled=!allowed;b.setAttribute('aria-pressed',String(day===selectedDay));
  b.setAttribute('aria-label',new Date(day+'T12:00:00Z').toLocaleDateString('it-IT',{dateStyle:'full',timeZone:'UTC'})+(taken?' — già occupato':allowed?' — disponibile':' — non disponibile'));
  b.title=taken?'Già occupato':allowed?'Disponibile':'Non disponibile';grid.append(b);
 }
 const legend=el('div',null,'publication-calendar-legend');
 legend.append(el('span','Disponibile','calendar-free-key'),el('span','Già occupato','calendar-busy-key'),el('span','Non disponibile','calendar-disabled-key'));
 const footer=el('div',null,'publication-calendar-footer');
 footer.append(el('span',selectedDay?'Selezionato: '+selectedDay.split('-').reverse().join('/'):'Nessuna data selezionata'));
 if(editable&&selectedDay)footer.append(button('Rimuovi data',()=>{field.value='';updateWindow();}));
 root.replaceChildren(nav,grid,legend,footer);
}
function syncControls(){const d=$('edit-date').value,occupied=occupiedForEditor(),blocked=occupied.has(d),manual=canRemove(editing)&&manualToday(d)&&!blocked;$('caption-count').textContent=$('edit-caption').value.length+' / 2200 caratteri · credito allevamento aggiunto in pubblicazione';$('date-today').disabled=!dateAllowed(todayKey(),occupied);$('date-tomorrow').disabled=!dateAllowed(shiftDay(todayKey(),1),occupied);$('schedule').hidden=!canEdit(editing)||manual;$('schedule').disabled=!(config.cron&&config.migration&&canEdit(editing)&&future(d)&&!blocked);$('manual-today').hidden=!manual;$('manual-today').disabled=!manual||!$('edit-caption').value.trim();$('edit-delete').hidden=!canRemove(editing);$('import-results').disabled=!imported;if($('edit-dialog').open)drawCalendar(); }
function setView(v){view=v;for(const k of ['plan','media','analytics','system']){$(k+'-view').hidden=k!==v;$(k+'-tab').classList.toggle('active',k===v);$(k+'-tab').setAttribute('aria-pressed',String(k===v));}$('view-title').textContent={plan:'Piano editoriale',media:'Archivio',analytics:'Statistiche',system:'Sistema'}[v];syncSelection();if(v==='system')$('scheduler-refresh').click();}
function openArchive(filter='all'){$('filter').value=filter;$('media-search').value='';setView('media');render();}
function render(){const s=$('summary');s.replaceChildren(metric('Da preparare',rows.filter(r=>r.status==='draft').length),metric('Approvati, non in coda',rows.filter(r=>r.status==='approved'&&r.auto_state!=='queued').length),metric('In coda',rows.filter(r=>r.auto_state==='queued'&&r.status!=='published').length),metric('Pubblicati',rows.filter(r=>r.status==='published').length));['draft','approved','queued','published'].forEach((filter,i)=>{const q=s.children[i];q.classList.add('metric-link');q.setAttribute('role','button');q.tabIndex=0;q.setAttribute('aria-label','Apri archivio: '+q.textContent);q.onclick=()=>openArchive(filter);q.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openArchive(filter);}};});$('agent-upload-option').hidden=!config.agent;$('agent-archive-retry').hidden=!config.agent;$('health').textContent=(config.cron&&config.migration?'Programmazione disponibile':!config.cron?'Programmazione non attiva: CRON_SECRET mancante':'Programmazione non attiva: migrazione SQL v0.3 mancante')+(config.agent?' · Agente editoriale simulato':' · ChatGPT manuale');const w=$('week');w.replaceChildren();const start=new Date(todayKey()+'T12:00:00Z');start.setUTCDate(start.getUTCDate()-((start.getUTCDay()+6)%7)+7*offset);const end=new Date(start);end.setUTCDate(end.getUTCDate()+6);$('week-label').textContent=start.toLocaleDateString('it-IT',{day:'numeric',month:'short',timeZone:'UTC'})+' – '+end.toLocaleDateString('it-IT',{day:'numeric',month:'short',timeZone:'UTC'});for(let i=0;i<7;i++){const d=new Date(start);d.setUTCDate(d.getUTCDate()+i);const key=dkey(d.toISOString()),c=el('section',null,'day'+(key===todayKey()?' today':'')),h=el('div',null,'day-head');h.append(el('span',d.toLocaleDateString('it-IT',{weekday:'short',timeZone:'UTC'})),el('strong',d.getUTCDate()));c.append(h);const items=rows.filter(r=>assigned(r)===key);if(!items.length){const empty=el('div','Nessun contenuto','empty');if((future(key)||manualToday(key))&&rows.some(r=>canRemove(r)&&r.status==='draft'&&!assigned(r)))empty.append(button('+ Assegna',()=>chooseForDay(key)));c.append(empty);}else{items.forEach(r=>c.append(card(r,true)));if(manualToday(key)&&!occupiedDays(rows).has(key)&&rows.some(r=>canRemove(r)&&r.status==='draft'&&!assigned(r)))c.append(button('+ Post manuale oggi',()=>chooseForDay(key)));}w.append(c);}const back=$('backlog');back.replaceChildren();const pending=rows.filter(r=>r.status!=='published'&&(!assigned(r)||assigned(r)<todayKey()||['review','error','creating','publishing','processing','uploading'].includes(r.status)||r.auto_state==='review'||r.auto_state==='running'||(r.auto_state==='queued'&&!queued(r)))).sort((a,b)=>Number(status(b)[1]==='bad')-Number(status(a)[1]==='bad'));
$('backlog-count').textContent=pending.length?pending.length+' contenuti da gestire · '+pending.filter(r=>status(r)[1]==='bad').length+' da verificare'+(pending.length>4?' · primi 4 in evidenza':''):'Nessun contenuto da gestire.';
pending.slice(0,4).forEach(r=>back.append(card(r)));if(!back.children.length)back.append(el('p','Tutto in ordine. Carica nuovi contenuti quando vuoi.','muted'));
renderArchive();syncControls();}
function renderArchive(){const grid=$('media-grid');grid.replaceChildren();const f=$('filter').value,query=$('media-search').value.trim().toLowerCase(),sort=$('media-sort').value;
const filtered=rows.filter(r=>(f==='all'||f==='queued'&&r.auto_state==='queued'&&r.status!=='published'||f==='review'&&status(r)[1]==='bad'||f==='approved'&&r.status==='approved'&&r.auto_state!=='queued'||f!=='approved'&&r.status===f)&&(!query||[r.filename,r.caption,r.series,r.ai_review?.caption,r.ai_review?.series].some(x=>String(x||'').toLowerCase().includes(query))));
if(sort==='score')filtered.sort((a,b)=>(b.ai_review?.score??-1)-(a.ai_review?.score??-1));if(sort==='date')filtered.sort((a,b)=>(assigned(a)||'9999').localeCompare(assigned(b)||'9999'));
$('media-count').textContent=filtered.length+' / '+rows.length+' contenuti';filtered.forEach(r=>grid.append(card(r)));if(!grid.children.length)grid.append(el('p',query?'Nessun risultato. Prova un altro termine.':'Nessun contenuto in questa vista.','muted'));syncSelection();}
function renderToday(){const panel=$('today-status'),day=todayKey(),due=slotDate(day),now=Date.now();const list=rows.filter(r=>dkey(r.auto_publish_at)===day||dkey(r.scheduled_at)===day);panel.replaceChildren(el('strong','Pubblicazioni di oggi · automatiche 16:30 / manuali dopo le 17:00'));if(!list.length){panel.append(el('p','Nessun contenuto assegnato a oggi.','muted'));}for(const r of list){let label;if(r.status==='published')label='Pubblicato (confermato dal gestionale)';else if(r.auto_state==='running'||['creating','publishing','processing'].includes(r.status))label='In elaborazione: non ancora confermato';else if(r.auto_state==='review'||['review','error'].includes(r.status))label='Da verificare su Instagram'+(r.last_error?' · '+r.last_error:'');else if(r.auto_state==='queued'&&r.status==='approved'&&r.updated_at===r.auto_snapshot_at){label=now<+due?'In coda: attende la finestra':now<=+due+7200000?'In coda: esecuzione non ancora confermata':'Finestra scaduta: pubblicazione non confermata, controlla Instagram e riprogramma';}else label=canRemove(r)&&manualToday(day)?'Disponibile per pubblicazione manuale':'Non autorizzato alla pubblicazione automatica';const line=el('div',null,'today-row');line.append(el('span',r.filename),el('span',label,'muted'),button('Dettaglio',()=>openEditor(r.id)));panel.append(line);}panel.append(button('Registro e recupero',()=>setView('system')));const a=el('a','Apri Instagram','button ghost');a.href='https://www.instagram.com/rhuna.demo/';a.target='_blank';a.rel='noopener noreferrer';panel.append(a);}
async function refresh(signal){const [r,c]=await Promise.all([api('list',undefined,'index',signal),api('config',undefined,'studio',signal)]);rows=r;config=c;render();renderToday();}

function openEditor(id,day){const r=rows.find(x=>x.id===id);if(!r)return say('Contenuto non trovato.');editing=r;const queuedEdit=isQueued(r),editable=canEdit(r);$('edit-title').textContent=r.filename;$('edit-image').replaceChildren(previewMedia(r,true));const useSuggestion=editable&&!queuedEdit&&!r.caption?.trim()&&r.ai_review;$('edit-series').value=useSuggestion?r.ai_review.series:r.series||SERIES[0];$('edit-caption').value=useSuggestion?[r.ai_review.caption,(r.ai_review.hashtags||[]).join(' ')].filter(Boolean).join('\n\n'):r.caption||'';$('edit-date').value=day||dkey(queuedEdit?r.auto_publish_at:r.scheduled_at||r.auto_publish_at)||'';if(editable&&occupiedForEditor().has($('edit-date').value))$('edit-date').value='';$('edit-date').min=editable?todayKey():'';$('edit-ai').textContent=r.ai_review?'ChatGPT: '+r.ai_review.score+'/100 · '+r.ai_review.reason:'Nessuna valutazione ChatGPT importata.';$('apply-ai').hidden=!editable||!r.ai_review;$('edit-series').disabled=!editable;$('edit-caption').readOnly=!editable;$('edit-date').disabled=!editable;$('save-draft').hidden=!editable||queuedEdit;$('approve-only').hidden=!editable||queuedEdit;$('schedule').hidden=!editable;$('schedule').textContent=queuedEdit?'Salva modifiche e riconferma':'Approva e programma';$('edit-state').textContent=status(r)[0]+(queuedEdit?' · Coda RHUNA STUDIO':r.status==='published'?' · Già pubblicato su Instagram':'');$('edit-state').className='status '+status(r)[1];$('edit-error').hidden=!r.last_error||r.status==='published';$('edit-error').textContent=r.last_error||'';$('edit-prepare').hidden=!(canRemove(r)&&r.status==='approved'&&(!r.scheduled_at||Date.parse(r.scheduled_at)<=Date.now())&&!manualToday(todayKey()));$('edit-check').hidden=!(r.container_id&&['processing','review','publishing'].includes(r.status));$('edit-publish').hidden=r.status!=='processing';$('edit-cancel-queue').hidden=!queuedEdit;$('edit-cancel-queue').onclick=()=>confirmCancel(r);calendarMonth=$('edit-date').value.slice(0,7)||todayKey().slice(0,7);say('','edit-msg');modal('edit-dialog');updateWindow();}
function updateWindow(){const d=$('edit-date').value;if(editing&&!canEdit(editing)){$('edit-window').textContent=editing.status==='published'?'Contenuto pubblicato: consulta il testo salvato.':'Contenuto in sola lettura: verifica lo stato prima di modificarlo.';syncControls();return;}$('edit-window').textContent=!d?'Scegli una data per programmare o pubblicare manualmente.':occupiedForEditor().has(d)?'Giorno già occupato: scegli una data libera.':canRemove(editing)&&manualToday(d)?'Oggi dopo le 17:00: pubblicazione esclusivamente manuale, senza coda automatica.':future(d)?'Finestra: '+dateText(utcDate(d).toISOString())+' (ritardo Schedule possibile).':'Scegli una data futura entro 90 giorni.';if(isQueued(editing))$('edit-window').textContent+=' · Le modifiche non cambiano la coda finché non confermi. Il post non compare nei Scheduled nativi di Instagram.';if(!(canRemove(editing)&&manualToday(d))&&!config.cron)$('edit-window').textContent+=' Pubblicazione disattivata: CRON_SECRET non disponibile nel deployment.';else if(!(canRemove(editing)&&manualToday(d))&&!config.migration)$('edit-window').textContent+=' Pubblicazione disattivata: esegui la migrazione SQL v0.3.';syncControls();}
function editorBody(){if(!editing)throw Error('Nessun contenuto selezionato.');const day=$('edit-date').value;return {id:editing.id,series:$('edit-series').value,caption:$('edit-caption').value,scheduled_at:day?(manualToday(day)&&canRemove(editing)?new Date().toISOString():utcDate(day).toISOString()):null};}
function ask(title,r,body,action,label='Conferma'){confirmation=action;$('confirm-title').textContent=title;$('confirm-body').replaceChildren(previewMedia(r,true),el('p',ACCOUNT),el('p',body.scheduled_at?'Data: '+dateText(body.scheduled_at):'Nessuna data programmata'),el('p',body.caption||'(Senza caption)','confirm-caption'));$('confirm-go').textContent=label;say('','confirm-msg');modal('confirm-dialog');}
function chooseForDay(day){const candidates=rows.filter(r=>canRemove(r)&&r.status==='draft'&&!assigned(r));if(!candidates.length)return;setView('media');say('Scegli una foto dall’archivio e imposta la data '+day+'.');if(candidates.length===1)openEditor(candidates[0].id,day);else{const dialog=$('confirm-dialog');$('confirm-title').textContent='Assegna una foto al '+day;const list=el('div',null,'preview-grid');for(const r of candidates){const c=el('div',null,'preview');c.append(previewMedia(r),el('p',r.filename),button('Scegli',()=>{close('confirm-dialog');openEditor(r.id,day);},'primary'));list.append(c);}$('confirm-body').replaceChildren(list);$('confirm-go').hidden=true;say('','confirm-msg');confirmation=null;modal('confirm-dialog');}}
function confirmCancel(r){ask('Annullare la pubblicazione programmata?',r,{caption:r.caption,scheduled_at:slotDate(dkey(r.auto_publish_at)).toISOString()},async()=>{await api('cancel',{id:r.id},'studio');await refresh();if($('edit-dialog').open)close('edit-dialog');say('Programmazione annullata.');},'Annulla programmazione');}
function confirmDelete(r){if(!canRemove(r))return say('Bozza non eliminabile.');ask('Eliminare definitivamente questa bozza?',r,{caption:r.caption,scheduled_at:r.scheduled_at},async()=>{const result=await api('delete-draft',{id:r.id,revision:r.updated_at,confirmed:true});selected.delete(r.id);if($('edit-dialog').open)close('edit-dialog');await refresh();say(result.storageRemoved?'Bozza e file eliminati.':'Bozza rimossa; pulizia del file su Storage non riuscita.');},'Elimina definitivamente');$('confirm-body').append(el('p','Verranno rimossi la bozza, la valutazione AI e il file originale. Operazione irreversibile.','muted'));}
function confirmPrepare(r){ask('Preparare il contenuto per Meta?',r,{caption:r.caption,scheduled_at:r.scheduled_at},async()=>{await api('prepare',{id:r.id});await refresh();if($('edit-dialog').open)close('edit-dialog');say('Container inviato a Meta. Controlla lo stato prima di pubblicare.');},'Prepara');}
function confirmPublish(r){ask('Pubblicare adesso su Instagram?',r,{caption:r.caption,scheduled_at:null},async()=>{await api('publish',{id:r.id});await refresh();if($('edit-dialog').open)close('edit-dialog');say('Pubblicazione simulata su '+ACCOUNT+'.');},'Pubblica adesso');}
$('confirm-go').onclick=()=>task(async()=>{if(!confirmation)return;await confirmation();confirmation=null;close('confirm-dialog');},'confirm-msg');$('confirm-cancel').onclick=()=>close('confirm-dialog');$('confirm-dialog').addEventListener('close',()=>{$('confirm-go').hidden=false;confirmation=null;});
for(const s of SERIES){const o=el('option',s);o.value=s;$('edit-series').append(o);}
$('edit-delete').onclick=()=>{if(editing)confirmDelete(editing);};$('edit-prepare').onclick=()=>{if(editing)confirmPrepare(editing);};$('edit-publish').onclick=()=>{if(editing)confirmPublish(editing);};$('edit-check').onclick=()=>task(async()=>{if(!editing)return;const id=editing.id,j=await api('check',{id});await refresh();openEditor(id);say('Stato Meta: '+(j.containerStatus||j.status),'edit-msg');},'edit-msg');function chooseEditorDate(day){if(!dateAllowed(day))return;$('edit-date').value=day;calendarMonth=day.slice(0,7);updateWindow();}
$('date-today').onclick=()=>chooseEditorDate(todayKey());$('date-tomorrow').onclick=()=>chooseEditorDate(shiftDay(todayKey(),1));
$('manual-today').onclick=()=>{const r=editing,day=$('edit-date').value;if(!canRemove(r)||!manualToday(day)||occupiedForEditor().has(day))return say('Disponibile solo oggi dopo le 17:00.','edit-msg');const b=editorBody();if(!b.caption.trim())return say('Inserisci la caption.','edit-msg');ask('Pubblicare manualmente adesso su Instagram?',r,b,async()=>{const result=await api('manual-today',{...b,day,revision:r.updated_at,confirmed:true},'scheduler');await refresh();close('edit-dialog');say(result.published?'Pubblicazione manuale simulata su '+ACCOUNT+'.':result.reason||'Esito non confermato. Controlla lo stato prima di riprovare.');},'Pubblica adesso');};
$('edit-caption').oninput=syncControls;$('edit-date').oninput=updateWindow;$('apply-ai').onclick=()=>{const v=editing?.ai_review;if(v){$('edit-series').value=v.series;$('edit-caption').value=(v.caption+'\n\n'+v.hashtags.join(' ')).trim();syncControls();}};
$('save-draft').onclick=()=>task(async()=>{const b=editorBody();await api('save',b);await refresh();close('edit-dialog');say('Bozza salvata. Nessuna pubblicazione autorizzata.');},'edit-msg');
$('approve-only').onclick=()=>{const r=editing,b=editorBody();ask('Approvare questo contenuto?',r,b,async()=>{await api('approve',{...b,confirmedRhuna:true});await refresh();close('edit-dialog');say('Contenuto approvato. Non è in coda automatica.');},'Approva');};
$('schedule').onclick=()=>{const r=editing,b=editorBody(),day=$('edit-date').value;if(!future(day)||occupiedForEditor().has(day)||!config.cron||!config.migration)return say('Data o scheduler non disponibili.','edit-msg');ask(isQueued(r)?'Conferma modifica della pubblicazione programmata':'Approva e programma su Instagram',r,b,async()=>{if(!future(day))throw Error('La data non è più disponibile.');if(occupiedDays(await api('list'),r.id).has(day))throw Error('C’è già un post programmato per questa data.');if(isQueued(r)){await api('update',{...b,day,revision:r.updated_at,previous_due:r.auto_publish_at,confirmed:true},'scheduler');await refresh();close('edit-dialog');say('Programmazione aggiornata su '+ACCOUNT+' per '+dateText(b.scheduled_at)+'.');return;}await api('approve',{...b,confirmedRhuna:true});try{await api('queue',{id:r.id,day,confirmed:true},'scheduler');}catch(e){await refresh();close('edit-dialog');close('confirm-dialog');say('Approvato, ma NON programmato: '+e.message);return;}await refresh();close('edit-dialog');say('Pubblicazione autorizzata e programmata su '+ACCOUNT+' per '+dateText(b.scheduled_at)+'.');},isQueued(r)?'Conferma modifiche':'Autorizza pubblicazione');};
function clearLocal(){for(const u of localUrls)URL.revokeObjectURL(u);localUrls=[];$('selection').replaceChildren();}
$('files').addEventListener('change',()=>{clearLocal();$('confirm-upload').checked=false;for(const f of $('files').files||[]){const c=el('div',null,'preview');if(f.type.startsWith('image/')||f.type==='video/mp4'){const u=URL.createObjectURL(f);localUrls.push(u);c.append(previewMedia({url:u,mime:f.type,filename:f.name}));}c.append(el('p',f.name),el('p',(f.size/1048576).toFixed(1)+' MiB'));$('selection').append(c);}});
$('clear-selection').onclick=()=>{$('files').value='';$('confirm-upload').checked=false;clearLocal();say('','upload-msg');};
$('add-media').onclick=()=>modal('upload-dialog');
async function prepareEditorialPlan(items,where){
 const photos=[];
 for(const item of items){
  say('Preparo le anteprime '+(photos.length+1)+'/'+items.length+'…',where);
  const blob=item.blob??await fetch(item.row.url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)}).then(r=>{if(!r.ok)throw Error('Anteprima non disponibile. Ricarica l’archivio.');return r.blob();});
  photos.push({id:item.row.id,revision:item.row.updated_at,image:null});
 }
 say('L’agente sta analizzando '+photos.length+' foto e preparando il piano…',where);
 const proposal=await api('agent-review',{photos},'studio',AbortSignal.timeout(58000));
 await refresh();
 return proposal;
}
function showEditorialPlan(proposal,n){
 setView('plan');
 say(proposal.saved.length+' valutazioni salvate. Nessun post programmato.');
 document.dispatchEvent(new CustomEvent('rhuna:agent-plan',{detail:{...proposal,requested:n}}));
}
const agentDraft=r=>r?.status==='draft'&&r.mime==='image/jpeg'&&r.url&&!r.caption?.trim()&&!r.ai_review&&!r.scheduled_at&&!r.auto_publish_at&&!r.container_id&&!r.ig_media_id&&(!r.auto_state||r.auto_state==='cancelled');
$('agent-archive-retry').onclick=()=>task(async()=>{
 if(!config.agent)return;
 await refresh();
 const photos=rows.filter(agentDraft).slice(0,17).map(row=>({row}));
 if(!photos.length)return say('Non ci sono bozze JPEG senza valutazione.');
 try{showEditorialPlan(await prepareEditorialPlan(photos,'notice'),photos.length);}
 catch(e){await refresh().catch(()=>{});say('Proposta automatica non completata. Le foto restano in archivio. '+e.message);}
});
$('uploadform').onsubmit=e=>{e.preventDefault();task(async()=>{
 const picked=Array.from($('files').files||[]);
 if(!$('confirm-upload').checked||!picked.length)throw Error('Seleziona e conferma i file.');
 for(const f of picked)if(!['image/jpeg','video/mp4'].includes(f.type)||f.size>MAX||f.size<1)throw Error('File non compatibile o troppo grande: '+f.name);
 const useAgent=config.agent&&$('agent-on-upload').checked,photoCount=picked.filter(f=>f.type==='image/jpeg').length;
 if(useAgent&&photoCount>17)throw Error('Per l’agente carica al massimo 17 foto alla volta, oppure disattiva l’analisi per questo upload.');
 let done=0;const originals=[];
 for(const f of picked){
  say('Caricamento '+(done+1)+'/'+picked.length+': '+f.name,'upload-msg');
  try{
   const u=await api('upload',{filename:f.name,mime:f.type,size:f.size,confirmedRhuna:true});
   const form=new FormData();form.append('cacheControl','3600');form.append('',f);
   const up=await demoFetch(u.uploadUrl,{method:'PUT',body:form,headers:{'x-upsert':'false'},referrerPolicy:'no-referrer'});
   if(!up.ok)throw Error('Upload storage: HTTP '+up.status);
   await api('complete',{id:u.id});
   if(f.type==='image/jpeg')originals.push({id:u.id,blob:f});
   done++;
  }catch(e){await refresh().catch(()=>{});$('files').value='';$('confirm-upload').checked=false;clearLocal();throw Error('Caricati '+done+' file; interrotto su '+f.name+': '+e.message+'. Controlla l’archivio prima di riprovare.');}
 }
 $('files').value='';$('confirm-upload').checked=false;clearLocal();
 await refresh();
 if(useAgent&&originals.length){
  try{
   const items=originals.map(x=>({row:rows.find(r=>r.id===x.id),blob:x.blob}));
   if(items.some(x=>!agentDraft(x.row)))throw Error('Non tutte le foto sono disponibili come bozze.');
   const p=await prepareEditorialPlan(items,'upload-msg');
   close('upload-dialog');showEditorialPlan(p,items.length);return;
  }catch(e){await refresh().catch(()=>{});close('upload-dialog');setView('media');say(done+' bozze salvate. Proposta automatica non completata: '+e.message+' Puoi riprovare dall’archivio.');return;}
 }
 close('upload-dialog');setView('media');say(done+' media caricati come bozze. '+(useAgent?'L’agente analizza solo le foto, non i video.':'Puoi prepararli dall’archivio.'));
},'upload-msg');};
function aiSelection(){const a=rows.filter(r=>selected.has(r.id)&&eligible(r));if(!a.length||a.length>5)throw Error('Seleziona da 1 a 5 fotografie.');return a;}
function openAI(){if(!selected.size){setView('media');say('Seleziona fino a cinque fotografie nell’archivio, poi premi Prepara con ChatGPT.');return;}const p=$('ai-picks');p.replaceChildren();for(const r of aiSelection()){const c=el('div',null,'preview');c.append(previewMedia(r),el('p',r.filename));p.append(c);}$('chat-prompt').value='';modal('ai-dialog');}
function makePrompt(a){return buildPhotoPrompt(a);}
async function decode(blob){if(typeof createImageBitmap==='function'){try{return await createImageBitmap(blob);}catch{}}const u=URL.createObjectURL(blob);try{const im=new Image();im.src=u;await im.decode();return im;}finally{URL.revokeObjectURL(u);}}
async function exportSheet(){const a=aiSelection(),cols=a.length===1?1:2,w=1000,h=1050,c=document.createElement('canvas');c.width=cols*w;c.height=Math.ceil(a.length/cols)*h;const ctx=c.getContext('2d');ctx.fillStyle='#141714';ctx.fillRect(0,0,c.width,c.height);for(let i=0;i<a.length;i++){const response=await fetch(a[i].url,{credentials:'omit',referrerPolicy:'no-referrer'});if(!response.ok)throw Error('URL foto scaduto: aggiorna.');const im=await decode(await response.blob()),iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height,x=i%cols*w,y=Math.floor(i/cols)*h,scale=Math.min((w-32)/iw,(h-100)/ih);ctx.drawImage(im,x+(w-iw*scale)/2,y+65+(h-85-ih*scale)/2,iw*scale,ih*scale);im.close?.();ctx.fillStyle='#dbe4c8';ctx.font='bold 30px sans-serif';ctx.fillText('FOTO '+(i+1),x+18,y+42);}const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));c.width=c.height=1;if(!blob)throw Error('Esportazione non riuscita.');$('chat-prompt').value=makePrompt(a);const u=URL.createObjectURL(blob),link=el('a');link.href=u;link.download='rhuna-foto-chatgpt.jpg';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);say('JPEG e prompt pronti. Invia entrambi a ChatGPT.','ai-msg');}
$('plan-ai').onclick=openAI;$('open-ai').onclick=openAI;$('selection-clear').onclick=()=>{selected.clear();render();};$('export').onclick=()=>task(exportSheet,'ai-msg');$('copy-prompt').onclick=()=>task(async()=>{if(!$('chat-prompt').value)throw Error('Esporta prima le foto.');await navigator.clipboard.writeText($('chat-prompt').value);say('Prompt copiato.','ai-msg');},'ai-msg');
function invalidateImport(){imported=null;$('import-preview').replaceChildren();syncControls();}
$('json-input').oninput=invalidateImport;$('json-file').onchange=async()=>{const f=$('json-file').files[0];if(!f)return;if(f.size>100000)return say('JSON troppo grande.','ai-msg');$('json-input').value=await f.text();invalidateImport();};
$('preview-import').onclick=()=>task(async()=>{invalidateImport();if($('json-input').value.length>100000)throw Error('JSON troppo grande.');let raw=$('json-input').value.trim();if(raw.startsWith(String.fromCharCode(96,96,96))){raw=raw.split('\n').slice(1,-1).join('\n');}let j;try{j=JSON.parse(raw);}catch{throw Error('JSON non valido.');}if(!Array.isArray(j.reviews)||j.reviews.length<1||j.reviews.length>5||new Set(j.reviews.map(x=>x?.id)).size!==j.reviews.length)throw Error('Attese 1–5 valutazioni univoche.');const matches=[];for(const v of j.reviews){const r=rows.find(x=>x.id===v.id&&eligible(x)&&x.updated_at===v.revision);if(!r)throw Error('ID o revisione non più corrispondenti: esporta di nuovo.');if(!Number.isInteger(v.score)||v.score<0||v.score>100||!SERIES.includes(v.series)||typeof v.caption!=='string'||v.caption.length>450||typeof v.reason!=='string'||v.reason.length>250||typeof v.hook!=='string'||v.hook.length>100||!Array.isArray(v.hashtags)||v.hashtags.length>5||v.hashtags.some(x=>typeof x!=='string'||!/^#[a-zA-Z0-9_]{1,60}$/.test(x)))throw Error('Valutazione non valida.');matches.push([r,v]);}for(const [r,v] of matches){const c=el('div',null,'preview');c.append(previewMedia(r),el('strong',v.score+'/100'),el('p',v.series),el('p',v.caption));$('import-preview').append(c);}imported=j.reviews;say('Verifica che foto e caption corrispondano.','ai-msg');},'ai-msg');
$('import-results').onclick=()=>task(async()=>{if(!imported)throw Error('Verifica prima il JSON.');if(!confirm('Salvare soltanto queste valutazioni? Nessuna pubblicazione.'))return;await api('import-review',{reviews:imported,confirmed:true},'studio');imported=null;$('json-input').value='';$('json-file').value='';$('import-preview').replaceChildren();selected.clear();await refresh();close('ai-dialog');setView('media');say('Valutazioni salvate. Apri un contenuto e premi Usa proposta ChatGPT, poi approva e programma.');},'ai-msg');
const insightLabels={reach:'Account raggiunti',views:'Visualizzazioni',saved:'Salvataggi',shares:'Condivisioni'};
const insightFormats={FEED:'Post',REELS:'Reel',CAROUSEL_ALBUM:'Carosello',VIDEO:'Video',IMAGE:'Foto',STORY:'Storia'};
const insightNumber=new Intl.NumberFormat('it-IT');
function formatInsight(n){return Number.isFinite(n)?insightNumber.format(n):'N/D';}
function insightReason(x){return x.reason+(x.code?' (Meta #'+x.code+(x.subcode?' / '+x.subcode:'')+')':'');}
$('load-analytics').onclick=()=>task(async()=>{
 const a=await api('analytics',undefined,'studio'),m=$('analytics-summary'),l=$('analytics-results');
 const withCounts=a.media.filter(r=>Number.isFinite(r.like_count)&&Number.isFinite(r.comments_count));
 m.replaceChildren(metric('Follower',formatInsight(a.profile.followers_count)),metric('Seguiti',formatInsight(a.profile.follows_count)),metric('Post',formatInsight(a.profile.media_count)),metric('Like + commenti ('+withCounts.length+'/'+a.media.length+' post)',withCounts.length?formatInsight(withCounts.reduce((n,r)=>n+r.like_count+r.comments_count,0)):'N/D'));
 l.replaceChildren(el('p',a.media.length+' contenuti · Aggiornati il '+dateText(a.at),'analytics-list-note'));
 if(!a.media.length)l.append(el('p','Meta non ha restituito contenuti pubblicati.'));
 for(const r of a.media){
  const type=insightFormats[r.media_type==='CAROUSEL_ALBUM'?r.media_type:r.media_product_type]||insightFormats[r.media_type]||'Contenuto';
  const line=el('article',null,'analytics-row'),desc=el('div',null,'analytics-post-copy'),detail=el('div',null,'analytics-post-detail');
  detail.setAttribute('role','status');
  const caption=r.caption||'Senza caption';
  desc.append(el('p',type+' · '+dateText(r.timestamp),'analytics-post-kicker'),el('p',caption.slice(0,150)+(caption.length>150?'…':''),'analytics-post-caption'),el('p',formatInsight(r.like_count)+' mi piace · '+formatInsight(r.comments_count)+' commenti','analytics-post-counts'));
  if(/^https:\/\/(www\.)?instagram\.com\//.test(r.permalink||'')){
   const link=el('a','Apri su Instagram');link.href=r.permalink;link.target='_blank';link.rel='noopener noreferrer';desc.append(link);
  }
  const load=button('Mostra Insights',()=>task(async()=>{
   detail.textContent='Caricamento Insights…';
   try{
    const d=await api('insights',{id:String(r.id)},'studio');
    detail.replaceChildren();
    if(d.issue){detail.append(el('p',insightReason(d.issue)));return;}
    const summary=el('dl',null,'analytics-post-metrics');
    for(const [key,label] of Object.entries(insightLabels)){
     const tile=el('div',null,'analytics-post-metric');
     tile.append(el('dt',label),el('dd',formatInsight(d.metrics?.[key])));
     summary.append(tile);
    }
    detail.append(summary);
    const missing=Object.entries(d.diagnostics||{});
    if(missing.length){
     const errors=el('details',null,'analytics-post-missing');errors.append(el('summary','Perché mancano alcuni dati?'));
     for(const [key,reason] of missing)errors.append(el('p',insightLabels[key]+': '+insightReason(reason)));
     detail.append(errors);
    }
    load.textContent='Aggiorna Insights';
   }catch(e){detail.textContent=e.message||'Impossibile caricare gli Insights di questo post.';}
  }),'ghost analytics-post-load');
  line.append(desc,load,detail);l.append(line);
 }
});
async function enterWorkspace(){await refresh(AbortSignal.timeout(18000));authenticated=true;$('token').value='';$('login').hidden=true;$('session-loading').hidden=true;$('dashboard').hidden=false;$('top-actions').hidden=false;setView('plan');say('');}
$('loginform').onsubmit=e=>{e.preventDefault();task(async()=>{try{await session('login',{token:$('token').value,remember:$('remember-session').checked});}finally{$('token').value='';}await enterWorkspace();});};
$('logout').onclick=()=>task(async()=>{await session('logout',{});authenticated=false;location.reload();});
$('verify').onclick=()=>task(async()=>{const a=await api('verify-instagram',{});say('Account verificato: @'+a.username);});$('refresh').onclick=()=>task(refresh);$('filter').onchange=renderArchive;$('media-search').oninput=renderArchive;$('media-sort').onchange=renderArchive;$('all-drafts').onclick=()=>openArchive();$('archive-ai').onclick=()=>{$('weekly-ai').click();};$('current-week').onclick=()=>{offset=0;render();};$('prev-week').onclick=()=>{offset--;render();};$('next-week').onclick=()=>{offset++;render();};for(const v of ['plan','media','analytics','system'])$(v+'-tab').onclick=()=>setView(v);for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>close(b.dataset.close);for(const d of document.querySelectorAll('dialog'))d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});

async function restoreWorkspace(){
 const splash=$('session-loading'),note=$('session-loading-note'),progress=$('session-progress'),retry=$('session-retry');
 retry.hidden=true;progress.hidden=false;note.textContent='Controllo la sessione…';
 try{
  const saved=await session('check');
  if(saved.authenticated===false){splash.hidden=true;$('login').hidden=false;return;}
  if(saved.authenticated!==true)throw Error('Stato sessione non valido.');
  note.textContent='Preparo il tuo spazio…';
  await enterWorkspace();
 }catch{
  progress.hidden=true;note.textContent='Non riesco ad aprire lo studio. Riprova tra poco.';retry.hidden=false;
 }
}
$('session-retry').onclick=restoreWorkspace;
void restoreWorkspace();
setInterval(()=>{if(!authenticated||busy||document.hidden||document.querySelector('dialog[open]'))return;const day=todayKey();if(rows.some(r=>dkey(r.auto_publish_at)===day&&['queued','running'].includes(r.auto_state)))task(refresh);},60000);
