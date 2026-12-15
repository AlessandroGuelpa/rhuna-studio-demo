import { demoFetch } from './demo-client.js';
// Scheduler monitor. Uses the existing private workspace session.
const $=id=>document.getElementById(id);
const panel=$('scheduler-monitor'),dialog=$('scheduler-recovery');
let active=false,loading=false,target=null;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const fmt=x=>x?new Date(x).toLocaleString('it-IT',{timeZone:'Europe/Rome',dateStyle:'short',timeStyle:'medium'}):'—';
const localDay=x=>x?new Date(x).toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'}):'';
async function request(action,body){
 const res=await demoFetch('/api/session?base=scheduler&action='+action,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const data=await res.json();if(!res.ok)throw Error(data.error||'Errore di comunicazione.');return data;
}
const names={running:'In corso / esito non registrato',published:'Pubblicato',review:'Da verificare',skipped:'Nessuna pubblicazione',error:'Errore'};
function render(data){
 const rows=Array.isArray(data.records)?data.records:[],day=data.today,slot=new Date(data.due).getUTCHours()===14?'summer':'winter';
 const todayRuns=rows.filter(r=>(r.source==='schedule'||r.source==='cron'&&r.slot===slot)&&localDay(r.startedAt)===day);
 const latest=todayRuns[0];
 const summary=$('scheduler-summary');summary.replaceChildren();
 const metric=(label,value)=>{const d=el('div',null,'monitor-stat');d.append(el('small',label),el('strong',value));summary.append(d);};
 metric('Configurazione',data.cronConfigured?'Scheduler simulato':'Da configurare');
 metric('Orario previsto',fmt(data.due));
 metric('Schedule di oggi',!data.historyAvailable?'Registro non disponibile':latest?names[latest.state]||'Ricevuto':Date.now()<Date.parse(data.due)?'In attesa':'Non ancora registrato');
 const state=data.status;
 metric('Post di oggi',state?.status==='published'?'Pubblicato':state?.auto_state==='running'?'In elaborazione':state?.auto_state==='review'||state?.status==='review'||state?.status==='error'?'Da verificare':data.target?'In coda':state?'Da verificare':'Nessuna pubblicazione autorizzata');
 const list=$('scheduler-runs');list.replaceChildren();
 if(!data.historyAvailable)list.append(el('p','Archivio persistente non disponibile. Lo scheduler non viene bloccato; verifica direttamente Instagram.','muted'));
 else if(!rows.length)list.append(el('p','Nessuna esecuzione registrata dalla data di attivazione del monitor.','muted'));
 else for(const r of rows){
  const line=el('div',null,'monitor-run');const desc=el('div');desc.append(el('strong',r.source==='manual'?'Manuale':r.source==='schedule'?'Vercel Schedule':'Cron legacy · '+r.slot),el('small',fmt(r.startedAt)+' → '+fmt(r.finishedAt)));
  if(r.executionId)desc.append(el('small','Execution ID: '+r.executionId));if(r.scheduledAt)desc.append(el('small','Prevista: '+fmt(r.scheduledAt)));const result=el('div');result.append(el('strong',names[r.state]||r.state),el('small',r.reason||''));line.append(desc,result);list.append(line);
 }
 target=data.target?.preview?data.target:null;$('scheduler-recover').hidden=!target;$('scheduler-recover').disabled=!target;$('scheduler-recover').textContent=target?.retry?'Riprova pubblicazione · post di oggi':'Pubblica ora · post di oggi';
 $('scheduler-note').textContent='Ultima lettura: '+fmt(new Date().toISOString())+'. Il registro non ricostruisce le esecuzioni precedenti alla sua attivazione.'+(state?.last_error?' Ultimo errore: '+state.last_error:'');
}
async function refresh(){
 if(loading||$('dashboard').hidden||dialog.open)return;loading=true;$('scheduler-refresh').disabled=true;
 try{render(await request('history'));}catch(e){target=null;$('scheduler-recover').hidden=true;$('scheduler-summary').replaceChildren();$('scheduler-runs').replaceChildren();$('scheduler-note').textContent='Monitor non disponibile: '+e.message;}finally{loading=false;$('scheduler-refresh').disabled=false;}
}
$('scheduler-refresh').onclick=refresh;
$('scheduler-recover').onclick=()=>{
 if(!target||loading)return;
 const chosen={...target};const p=$('scheduler-recovery-preview');p.replaceChildren();
 if(chosen.preview){const media=el(chosen.mime==='video/mp4'?'video':'img');media.src=chosen.preview;if(chosen.mime==='video/mp4'){media.controls=true;media.muted=true;}else media.alt=chosen.filename;p.append(media);}
 p.append(el('strong',chosen.filename),el('p',chosen.caption||'(Caption vuota)'));if(chosen.retry)p.append(el('p','Tentativo precedente senza ID container registrato. Controlla prima il profilo Instagram: il nuovo tentativo è autorizzato solo se il contenuto non è già pubblicato.'));
 $('scheduler-recovery-check').disabled=false;$('scheduler-recovery-check').checked=false;$('scheduler-recovery-go').disabled=true;$('scheduler-recovery-msg').textContent='';
 $('scheduler-recovery-check').onchange=()=>{$('scheduler-recovery-go').disabled=!$('scheduler-recovery-check').checked;};
 $('scheduler-recovery-go').onclick=async()=>{
  if(!$('scheduler-recovery-check').checked||loading)return;
  loading=true;$('scheduler-recovery-go').disabled=true;$('scheduler-recovery-check').disabled=true;$('scheduler-recovery-close').disabled=true;
  $('scheduler-recovery-msg').textContent='Richiesta in corso. Non chiudere o ripetere la pubblicazione.';
  try{const r=await request('run-now',{id:chosen.id,revision:chosen.revision,due:chosen.due,retry:chosen.retry===true,confirmed:true});
   $('scheduler-recovery-msg').textContent=r.published?'Pubblicazione confermata.':r.review?('Esito da verificare su Instagram. '+(r.reason||'Causa non disponibile')+'. Non ripetere il tentativo senza verificare.'):'Nessuna pubblicazione: controlla lo stato e il registro.';
  }catch(e){$('scheduler-recovery-msg').textContent='Esito non confermato: '+e.message+'. Controlla Instagram prima di ogni nuovo tentativo.';}
  finally{loading=false;target=null;$('scheduler-recovery-check').checked=false;$('scheduler-recovery-check').disabled=true;$('scheduler-recovery-close').disabled=false;$('scheduler-recover').hidden=true;}
 };
 dialog.showModal();
};
$('scheduler-recovery-close').onclick=()=>{if(!loading)dialog.close();};
dialog.addEventListener('cancel',e=>{if(loading)e.preventDefault();});
dialog.addEventListener('close',()=>{refresh();$('refresh').click();});
const observe=()=>{const visible=!$('dashboard').hidden;if(visible&&!active)refresh();active=visible;};
new MutationObserver(observe).observe($('dashboard'),{attributes:true,attributeFilter:['hidden']});
observe();
setInterval(()=>{if(active&&!document.hidden)refresh();},60000);
