export async function makeEditorialPreview(file){
 const img=await createImageBitmap(file);
 const canvas=document.createElement('canvas');
 try{
  for(const [max,quality] of [[1024,.75],[880,.68],[720,.62],[560,.58]]){
   const ratio=Math.min(1,max/Math.max(img.width,img.height));
   canvas.width=Math.max(1,Math.round(img.width*ratio));
   canvas.height=Math.max(1,Math.round(img.height*ratio));
   const ctx=canvas.getContext('2d',{alpha:false});
   ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const preview=canvas.toDataURL('image/jpeg',quality);
   if(preview.startsWith('data:image/jpeg;base64,')&&preview.length<=165000)return preview;
  }
  throw Error('Non riesco a preparare un’anteprima JPEG per l’agente.');
 }finally{img.close();canvas.width=canvas.height=1;}
}
