export * from './radio-v031.mjs';
import {BF_A5,ByteQueue,UsbTransport,SerialTransport,usbRoute,usbFilters,describeUsb,cableSupport as oldSupport,validateProfile,hz,mhz,decode888} from './radio-v031.mjs';
const b=(...items)=>Uint8Array.from(items);
const eq=(a,c)=>a.length===c.length&&a.every((v,i)=>v===c[i]);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export const BF888='8';
export const is888=p=>p===BF_A5||p===BF888;
export const canReadSelected=(c,p)=>!!c?.readable&&(p==='0'||is888(p));
export const validateProfile040=(doc,p)=>validateProfile(doc,is888(p)?BF_A5:p);

// USB transport only: model selection cannot change USB enumeration.
// Limit vendor-specific initialization to known product IDs/revisions.
export function cableSupport(route,dev){
 if(route==='direct'){
  const {vid,pid}=describeUsb(dev);
  if(vid===0x1a86&&[0x7523,0x5523].includes(pid))return {readable:true,reason:'CH340/CH341 · WebUSB experimental, 9600 8N1.'};
  if(vid===0x067b&&pid===0x2303)return {readable:true,reason:'PL2303 · versões clássicas/HXN, WebUSB experimental.'};
 }
 return oldSupport(route,dev);
}
export function browserReport(api,secure=true){
 return {android:/Android/i.test([api.userAgentData?.platform,api.userAgent].join(' ')),secure:!!secure,webUSB:!!api.usb,webSerial:!!api.serial};
}
export async function authorisedCables(api){
 const out={usb:[],serial:[],errors:[]};
 if(api.usb)try{out.usb=(await api.usb.getDevices()).map(d=>describeUsb(d).summary);}catch(e){out.errors.push('WebUSB: '+e.message);}
 if(api.serial)try{out.serial=(await api.serial.getPorts()).map(d=>describeUsb(d).summary);}catch(e){out.errors.push('Web Serial: '+e.message);}
 return out;
}
export async function selectCable(api,alternate=false,explicitRoute=null,filtered=false){
 const route=explicitRoute||usbRoute(api,alternate);
 if(route==='direct'&&!api.usb||route==='driver'&&!api.serial||!route)throw Error('Transporte indisponível neste navegador.');
 const filters=filtered?usbFilters().map(x=>({vendorId:x.usbVendorId})): [];
 const device=route==='direct'?await api.usb.requestDevice({filters}):await api.serial.requestPort({filters:usbFilters()});
 const transport=route==='direct'?new UsbTransport040(device):new SerialTransport(device);
 return {route,transport,description:describeUsb(device),...cableSupport(route,device)};
}
function rate9600(){return b(0x80,0x25,0,0,0,0,8);}
export class UsbTransport040 extends UsbTransport{
 async open(){
  const d=this.dev,vid=d.vendorId,pid=d.productId;
  if(!((vid===0x1a86&&[0x7523,0x5523].includes(pid))||(vid===0x067b&&pid===0x2303)))return super.open();
  const out=async(request,value,index,data,requestType='vendor',recipient='device')=>{
   const r=await d.controlTransferOut({requestType,recipient,request,value,index},data);
   if(r.status!=='ok')throw Error('Controlo USB falhou: '+request.toString(16)+'/'+value.toString(16));
  };
  const input=async(request,value,index,len)=>{
   const r=await d.controlTransferIn({requestType:'vendor',recipient:'device',request,value,index},len);
   if(r.status!=='ok'||!r.data||r.data.byteLength!==len)throw Error('Resposta USB inválida: '+request.toString(16)+'/'+value.toString(16));
   return new Uint8Array(r.data.buffer,r.data.byteOffset,r.data.byteLength);
  };
  await d.open();try{
   if(!d.configuration)await d.selectConfiguration(d.configurations[0].configurationValue);
   const p=d.configuration.interfaces.flatMap(i=>i.alternates.map(a=>({i,a}))).find(({a})=>a.endpoints.some(e=>e.direction==='in'&&e.type==='bulk')&&a.endpoints.some(e=>e.direction==='out'&&e.type==='bulk'));
   if(!p)throw Error('Endpoints USB de dados não disponíveis');
   this.iface=p.i.interfaceNumber;
   this.epIn=p.a.endpoints.find(e=>e.direction==='in'&&e.type==='bulk');this.epOut=p.a.endpoints.find(e=>e.direction==='out'&&e.type==='bulk');
   await d.claimInterface(this.iface);
   if(p.a.alternateSetting!==p.i.alternate.alternateSetting)await d.selectAlternateInterface(this.iface,p.a.alternateSetting);
   if(vid===0x1a86){
    // CH34x UART setup at fixed 9600 baud; protocol register values.
    const baud=async()=>{await out(0x9a,0x1312,0xb282);await out(0x9a,0x0f2c,0x0c);};
    await input(0x5f,0,0,2);await out(0xa1,0,0);await baud();
    await input(0x95,0x2518,0,2);await out(0x9a,0x2518,0xc3);
    await input(0x95,0x0706,0,2);await out(0xa1,0x501f,0xd90a);await baud();
    await out(0xa4,0xff9f,0);await input(0x95,0x0706,0,2);await out(0x9a,0x2727,0);
   }else{
    // Prolific: classify by descriptors; HXN avoids old initialization.
    const raw=await d.controlTransferIn({requestType:'standard',recipient:'device',request:6,value:0x0100,index:0},18);
    if(raw.status!=='ok'||raw.data?.byteLength!==18)throw Error('Descritor PL2303 incompleto');
    const desc=raw.data,usb=desc.getUint16(2,true),rev=desc.getUint16(12,true),type01=desc.getUint8(4)===2||desc.getUint8(7)!==64;
    let hxn=false;
    if(!type01&&usb===0x200){
     hxn=true;
     if([0x300,0x500].includes(rev))try{await input(1,0x8080,0,1);hxn=false;}catch{}
    }
    const vendor=async(v,i)=>out(hxn?0x80:1,v,i);
    if(hxn)await vendor(7,3);else{await vendor(8,0);await vendor(9,0);}
    if(!hxn){
     for(const [op,v,i] of [['r',0x8484,0],['w',0x0404,0],['r',0x8484,0],['r',0x8383,0],['r',0x8484,0],['w',0x0404,1],['r',0x8484,0],['r',0x8383,0],['w',0,1],['w',1,0],['w',2,type01?0x24:0x44]]){if(op==='r')await input(1,v,i,1);else await vendor(v,i);}
    }
    await out(0x20,0,this.iface,rate9600(),'class','interface');
    await out(0x22,3,this.iface,undefined,'class','interface');
    if(hxn){await vendor(0x07,3);await vendor(0x0a,0xff);}else{await vendor(8,0);await vendor(9,0);await vendor(0,0);}
   }
  }catch(e){await this.close();throw Error('Falha ao abrir/configurar conversor USB: '+e.message);}
 }
}

// Write plan: channel bytes only. Unknown settings stay untouched.
// For BF-A5, no write command is enabled until actual read and explicit
// independent model validation. Only no-tone memories supported in this release.
function encodeBCD(n,count){
 if(!Number.isSafeInteger(n)||n<0||n>=100**count)throw Error('BCD fora dos limites');
 const a=new Uint8Array(count);for(let i=0;i<count;i++){const d=n%100;a[i]=((Math.floor(d/10))<<4)|(d%10);n=Math.floor(n/100);}return a;
}
export function plan888(backup,doc){
 if(backup?.image?.length!==992||!new TextDecoder().decode(backup.identity).includes('P3107'))throw Error('Captura BF-888 válida obrigatória.');
 decode888(backup);
 const errors=validateProfile(doc,BF_A5);if(errors.length)throw Error(errors.join('\n'));
 if(!doc.rows.length)throw Error('Lista vazia.');
 const original=backup.image, image=original.slice(),notes=[],channels=[];
 for(const r of doc.rows){
  const n=Number(r.Location),p=n*16;
  if(!Object.hasOwn(r,'Duplex'))throw Error('Canal '+n+': coluna Duplex obrigatória para confirmar RX/TX.');
  if(r.Tone)throw Error('Canal '+n+': escrita com CTCSS/DCS ainda não validada; usa apenas canais sem tom.');
  if(original.slice(p,p+4).every(v=>v===255)||original.slice(p,p+4).every(v=>v===0))throw Error('Canal '+n+': memória vazia; criação de memórias novas ainda não validada.');
  if(r.Power&&!['Low','High'].includes(r.Power))throw Error('Canal '+n+': potência desconhecida.');
  if(r.Skip&&!['S'].includes(r.Skip))throw Error('Canal '+n+': valor Skip não suportado.');
  const rx=hz(r.Frequency),duplex=r.Duplex||'',tx=duplex==='off'?null:duplex==='split'?hz(r.Offset):duplex==='+'?rx+hz(r.Offset):duplex==='-'?rx-hz(r.Offset):rx;
  const quant=(v,label)=>{let stored=Math.floor(v/10)*10;if(stored!==v)notes.push('Canal '+n+' '+label+': '+mhz(v)+' → '+mhz(stored)+' MHz (resolução 10 Hz).');return encodeBCD(stored/10,4);};
  image.set(quant(rx,'RX'),p);image.set(tx===null?b(255,255,255,255):quant(tx,'TX'),p+4);
  image.fill(255,p+8,p+12);
  let flags=image[p+12];flags=(flags&~4)|(r.Mode==='NFM'?4:0);if(r.Power)flags=(flags&~8)|(r.Power==='High'?8:0);flags=(flags&~16)|(r.Skip==='S'?16:0);image[p+12]=flags;
  channels.push(n);
 }
 const blocks=[];
 for(let addr=16;addr<272;addr+=8)if(!eq(image.slice(addr,addr+8),original.slice(addr,addr+8)))blocks.push(addr);
 return {original:original.slice(),identity:backup.identity.slice(),image,blocks,notes,channels};
}
// Re-read and compare entire memory in the SAME programming session before
// emitting any W command. After each write, read back; then verify whole image.
export async function apply888(t,backup,doc,{confirmed=false,onProgress=()=>{}}={}){
 if(!confirmed)throw Error('Confirmação explícita obrigatória.');
 const plan=plan888(backup,doc);
 if(!plan.blocks.length)return {written:0,verified:true,image:plan.image};
 const q=new ByteQueue(t);let entered=false,writes=0,attempted=false;
 const readBlock=async(a)=>{
  await q.send(b(0x52,a>>8,a&255,8));
  if(!eq(await q.receive(4),b(0x57,a>>8,a&255,8)))throw Error('Cabeçalho de leitura inválido: '+a.toString(16));
  const data=await q.receive(8);await q.send(b(6));await q.ack();return data;
 };
 try{
  await q.send(b(2));await sleep(100);await q.send(new TextEncoder().encode('PROGRAM'));await q.ack();entered=true;
  await q.send(b(2));const identity=await q.receive(8);await q.send(b(6));await q.ack();
  if(!eq(identity,plan.identity))throw Error('Identificação mudou; nenhum bloco escrito.');
  const total=248+plan.blocks.length;let n=0;
  for(let a=0;a<992;a+=8){
   if(!eq(await readBlock(a),plan.original.slice(a,a+8)))throw Error('Memória original mudou; leitura nova obrigatória.');
   onProgress(++n,total);
  }
  for(const a of plan.blocks){
   attempted=true;await q.send(b(0x57,a>>8,a&255,8,...plan.image.slice(a,a+8)));await q.ack();writes++;
   onProgress(++n,total);
  }
  for(let a=0;a<992;a+=8){
   if(!eq(await readBlock(a),plan.image.slice(a,a+8)))throw Error('Verificação posterior divergente no bloco '+a.toString(16));
   onProgress(++n,total);
  }
  return {written:writes,verified:true,image:plan.image};
 }catch(e){throw Error((attempted?'Escrita iniciada; estado possivelmente parcial. Não desligues durante uma operação ativa; guarda o BIN e volta a ler. ':'Nada escrito. ')+e.message);}
 finally{if(entered)await q.send(b(0x45)).catch(()=>{});}
}
