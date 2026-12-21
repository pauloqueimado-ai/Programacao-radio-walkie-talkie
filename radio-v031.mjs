export * from './radio-v030.mjs';
import {BF_A5,ByteQueue,emptyDoc,mhz,canReadSelected as legacyCanRead} from './radio-v030.mjs';

// Independent implementation of the documented BF-888/H777 wire protocol.
// Reference: https://github.com/kk7ds/chirp/blob/master/chirp/drivers/h777.py
// BF-A5 compatibility is a hypothesis, not a confirmed model identification.
const bytes=(...a)=>Uint8Array.from(a);
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const hex=a=>Array.from(a,v=>v.toString(16).padStart(2,'0')).join(' ');
export function canReadSelected(cable,profile){
 return legacyCanRead(cable,profile)||!!cable?.readable&&profile===BF_A5;
}
export async function read888(t,onProgress=()=>{},onIdentify=()=>{}){
 const q=new ByteQueue(t);let entered=false;
 try{
  await q.send(bytes(2));await new Promise(r=>setTimeout(r,100));
  await q.send(new TextEncoder().encode('PROGRAM'));await q.ack();entered=true;
  await q.send(bytes(2));const identity=await q.receive(8);
  await q.send(bytes(6));await q.ack();
  if(!new TextDecoder().decode(identity).includes('P3107'))throw Error('Assinatura incompatível com BF-888: '+hex(identity));
  onIdentify({signature:hex(identity),family:'BF-888 / H777',exact:false});
  const image=new Uint8Array(0x3e0);
  for(let address=0;address<image.length;address+=8){
   await q.send(bytes(0x52,address>>8,address&255,8));
   const header=await q.receive(4);
   if(!same(header,bytes(0x57,address>>8,address&255,8)))throw Error('Resposta inválida no bloco '+address.toString(16));
   image.set(await q.receive(8),address);
   await q.send(bytes(6));await q.ack();onProgress(address/8+1,image.length/8);
  }
  return {identity,image,firmware:hex(identity)};
 }finally{
  if(entered)await q.send(bytes(0x45)).catch(()=>{});
 }
}
function decimalBCD(a){
 let n=0;for(let i=a.length-1;i>=0;i--){const hi=a[i]>>4,lo=a[i]&15;if(hi>9||lo>9)throw Error('BCD inválido');n=n*100+hi*10+lo;}return n;
}
function frequency(a){if(a.every(v=>v===255))return null;return decimalBCD(a)*10;}
function tone(a){
 if(a[0]===255&&a[1]===255)return {mode:'',pol:'N'};
 const digital=!!(a[1]&128),pol=digital&&(a[1]&64)?'R':'N';
 const n=decimalBCD(bytes(a[0],a[1]&63));
 if(!digital&&(n<600||n>3000))throw Error('Tom analógico inesperado: '+n/10);
 if(digital&&!/^[0-7]{1,3}$/.test(String(n)))throw Error('Código DCS inválido');
 return {mode:digital?'DTCS':'Tone',value:digital?String(n).padStart(3,'0'):String(n/10),pol};
}
export function decode888(backup){
 const image=backup.image;if(image.length!==0x3e0)throw Error('Captura BF-888 incompleta');
 const doc=emptyDoc();
 for(let i=1;i<=16;i++){
  const p=i*16;const rx=frequency(image.slice(p,p+4));
  if(rx===null||rx===0)continue;
  const tx=frequency(image.slice(p+4,p+8)),band=f=>f>=400e6&&f<=470e6;
  if(!band(rx)||tx!==null&&!band(tx))throw Error('Canal '+i+': frequência fora da banda BF-A5; guarda o BIN para análise.');
  const r=tone(image.slice(p+8,p+10)),t=tone(image.slice(p+10,p+12)),flags=image[p+12];
  const row={Location:String(i),Name:'',Frequency:mhz(rx),Duplex:tx===null?'off':tx===rx?'':'split',Offset:tx!==null&&tx!==rx?mhz(tx):'0',Mode:flags&4?'NFM':'FM',Power:flags&8?'High':'Low',Skip:flags&16?'S':'',Tone:'',DtcsPolarity:t.pol+r.pol,Comment:'Leitura experimental BF-888; confirmar com CHIRP'};
  if(t.mode==='Tone')row.rToneFreq=t.value;
  if(r.mode==='Tone')row.cToneFreq=r.value;
  if(t.mode==='DTCS')row.DtcsCode=t.value;
  if(r.mode==='DTCS')row.RxDtcsCode=r.value;
  if(t.mode==='Tone'&&!r.mode)row.Tone='Tone';
  else if(t.mode&&t.mode===r.mode&&t.value===r.value)row.Tone=t.mode==='Tone'?'TSQL':'DTCS';
  else if(t.mode||r.mode){row.Tone='Cross';row.CrossMode=t.mode+'->'+r.mode;}
  doc.rows.push(row);
 }
 return doc;
}
