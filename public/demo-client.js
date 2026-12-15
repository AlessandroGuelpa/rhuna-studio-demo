let state=null,queue=Promise.resolve();const previews=new Map();
export function demoFetch(url,opts={}){
 if(String(url).startsWith('/demo-upload/')){const id=String(url).split('/').pop();const file=opts.body?.get('');if(!(file instanceof Blob))return Promise.resolve(new Response('File non valido',{status:400}));if(previews.has(id))URL.revokeObjectURL(previews.get(id));previews.set(id,URL.createObjectURL(file));return Promise.resolve(new Response('',{status:200}));}
 const run=async()=>{const u=new URL(url,location.origin),action=u.searchParams.get('action'),base=u.searchParams.get('base')||'',body=opts.body?JSON.parse(opts.body):{};
 if(!base){if(action==='logout'){state=null;for(const url of previews.values())URL.revokeObjectURL(url);previews.clear();return Response.json({authenticated:false});}return Response.json({authenticated:true});}
 if(action==='agent-review')body.photos=(body.photos||[]).map(({id,revision})=>({id,revision}));
 const response=await fetch('/api/demo',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({state,base,action,body})});
 const data=await response.json();if(!response.ok)return Response.json(data,{status:response.status});
 state=data.state;let result=data.result;
 if(action==='list')result=result.map(r=>({...r,url:previews.get(r.id)||r.url||null}));
 if(action==='history'&&result.target)result.target.preview=previews.get(result.target.id)||result.target.preview;
 if(action==='delete-draft'&&previews.has(body.id)){URL.revokeObjectURL(previews.get(body.id));previews.delete(body.id);}
 return Response.json(result);
 };const next=queue.then(run,run);queue=next.catch(()=>{});return next;
}