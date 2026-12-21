export const HEAD = ['Location','Name','Frequency','Duplex','Offset','Tone','rToneFreq','cToneFreq','DtcsCode','DtcsPolarity','RxDtcsCode','CrossMode','Mode','TStep','Skip','Power','Comment'];
export const families = ['UV-5R (legado)','UV-50 (variante por confirmar)','UV-5R+ / GT-3 / BF-F8','UV-82 / UV-82HP','UV-5RH / 5RM / AR-5RM','UV-17 / UV-17 Pro','UV-25 / BF-18H','BF-F8HP / UV-9R','BF-888S','Outro Baofeng CHIRP','BF-A5 · UHF / 16 canais'];
export const BF_A5='bf-a5';
export function parseCSV(input) {
  input=input.replace(/^\uFEFF/,''); let rows=[],r=[],f='',quoted=false,closed=false;
  for(let i=0;i<input.length;i++){const c=input[i];if(quoted){if(c==='"'){if(input[i+1]==='"'){f+='"';i++;}else{quoted=false;closed=true;}}else f+=c;continue;}
   if(closed&&!(',\r\n'.includes(c)))throw Error('Texto após aspas no CSV');
   if(c==='"'){if(f)throw Error('Aspas inválidas');quoted=true;continue;}
   if(c===','||c==='\n'||c==='\r'){r.push(f);f='';closed=false;if(c!==','){if(c==='\r'&&input[i+1]==='\n')i++;rows.push(r);r=[];}}else f+=c;
  }if(quoted)throw Error('Aspas por fechar no CSV');if(f||r.length||closed){r.push(f);rows.push(r);}
  const header=(rows.shift()||[]).map(x=>x.trim());if(!header.includes('Location')||!header.includes('Frequency')||new Set(header).size!==header.length)throw Error('Cabeçalho CSV inválido: Location e Frequency obrigatórios');
  return {header,rows:rows.filter(x=>!(x.length===1&&!x[0].trim())).map((x,i)=>{if(x.length!==header.length)throw Error('Número de colunas incorreto na linha '+(i+2));return Object.fromEntries(header.map((h,n)=>[h,x[n]]));})};
}
export function csv(doc){let q=s=>'"'+String(s??'').replaceAll('"','""')+'"';return [doc.header.map(q).join(','),...doc.rows.map(r=>doc.header.map(h=>q(r[h])).join(','))].join('\r\n')+'\r\n';}
export const emptyDoc=()=>({header:[...HEAD],rows:[]});
export function addRow(doc,profile){const used=new Set(doc.rows.map(r=>Number(r.Location)));const a5=profile===BF_A5;let n=a5?1:0;while(used.has(n))n++;if(a5&&(n>16||doc.rows.length>=16))throw Error('BF-A5: limite de 16 canais. Elimina um canal ou cria outra lista.');for(const h of HEAD)if(!doc.header.includes(h))doc.header.push(h);return {Location:String(n),Name:'',Frequency:a5?'433.50000':'145.50000',Duplex:'off',Offset:'0',Tone:'',Mode:'NFM',Power:'Low',Comment:''};}
export function hz(s){const str=String(s??'').trim();if(!/^\d+(?:\.\d{1,6})?$/.test(str))throw Error('Frequência inválida');const [a,b='']=str.split('.');const n=Number(a)*1e6+Number(b.padEnd(6,'0'));if(!Number.isSafeInteger(n))throw Error('Frequência inválida');return n;}
export function mhz(n){return (n/1e6).toFixed(6).replace(/0+$/,'').replace(/\.$/,'');}
export function allowed(f){return (f>=136e6&&f<=174e6)||(f>=400e6&&f<=520e6);}
export function validate(doc,legacy=false){const errors=[],seen=new Set();for(const r of doc.rows){const loc=String(r.Location??'');try{let i=Number(loc);if(!/^\d+$/.test(loc)||!Number.isSafeInteger(i)||seen.has(i)||(legacy&&i>127))errors.push('Memória '+loc+': localização inválida ou duplicada');seen.add(i);let f=hz(r.Frequency);if(f<=0||f>999999990||(legacy&&!allowed(f)))errors.push('Memória '+loc+': fora da banda do perfil');if(legacy&&(f%10||!['FM','NFM'].includes(r.Mode||'FM')||String(r.Name||'').length>7))errors.push('Memória '+loc+': modo, resolução ou nome incompatível com UV-5R');let d=r.Duplex||'';if(!['','off','+','-','split'].includes(d))errors.push('Memória '+loc+': duplex inválido');if(['+','-','split'].includes(d)){let o=hz(r.Offset);let t=d==='split'?o:d==='+'?f+o:f-o;if(t<=0||legacy&&(!allowed(t)||t%10))errors.push('Memória '+loc+': TX fora da banda');}}catch(e){errors.push('Memória '+loc+': '+e.message);}}
 return errors;}
// BF-A5: perfil de planeamento CSV, não um driver de clonagem.
export function validateProfile(doc,profile){
 if(profile!==BF_A5)return validate(doc,profile==='0'||profile===true);
 const errors=validate(doc),seen=new Set();
 if(doc.rows.length>16)errors.push('BF-A5: máximo de 16 canais.');
 for(const r of doc.rows){
  const n=Number(r.Location),prefix='Memória '+r.Location+': ';
  if(!Number.isInteger(n)||n<1||n>16||seen.has(n))errors.push(prefix+'BF-A5: posição de 1 a 16, sem duplicados.');
  seen.add(n);
  if(!['FM','NFM'].includes(r.Mode))errors.push(prefix+'BF-A5: apenas FM ou NFM analógica.');
  try{
   const rx=hz(r.Frequency),d=r.Duplex||'';
   const inBand=f=>f>=400e6&&f<=470e6;
   if(!inBand(rx))errors.push(prefix+'BF-A5: RX fora de 400–470 MHz.');
   const tx=d==='off'?null:d==='split'?hz(r.Offset):d==='+'?rx+hz(r.Offset):d==='-'?rx-hz(r.Offset):rx;
   if(tx!==null&&!inBand(tx))errors.push(prefix+'BF-A5: TX fora de 400–470 MHz.');
  }catch{}
 }
 return [...new Set(errors)];
}
export function a5Candidates(doc){
 return doc.rows.filter(r=>{
  try{const f=hz(r.Frequency);return f>=400e6&&f<=470e6&&['FM','NFM'].includes(r.Mode);}
  catch{return false;}
 });
}
export function a5RxList(doc){
 const out={header:[...new Set([...HEAD,...doc.header])],rows:[]};
 out.rows=a5Candidates(doc).slice(0,16).map((r,i)=>({...r,Location:String(i+1),Duplex:'off',Offset:'0'}));
 return out;
}
export async function readZip(buffer){const bytes=new Uint8Array(buffer),d=new DataView(buffer);let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(d.getUint32(i,true)===0x06054b50&&i+22+d.getUint16(i+20,true)===bytes.length){end=i;break;}if(end<0)throw Error('ZIP inválido');let pos=d.getUint32(end+16,true),count=d.getUint16(end+10,true);if(count>100)throw Error('ZIP excede limite de 100 ficheiros');let out=[],total=0;for(let n=0;n<count;n++){if(pos+46>bytes.length||d.getUint32(pos,true)!==0x02014b50)throw Error('Diretório ZIP inválido');let flags=d.getUint16(pos+8,true),method=d.getUint16(pos+10,true),size=d.getUint32(pos+20,true),uncompressed=d.getUint32(pos+24,true),nl=d.getUint16(pos+28,true),el=d.getUint16(pos+30,true),cl=d.getUint16(pos+32,true),offset=d.getUint32(pos+42,true);let name=new TextDecoder().decode(bytes.slice(pos+46,pos+46+nl));pos+=46+nl+el+cl;if(!/\.csv$/i.test(name)||name.startsWith('__MACOSX'))continue;if(flags&1||uncompressed>1e6||(total+=uncompressed)>5e6)throw Error('ZIP encriptado ou demasiado grande');if(offset+30>bytes.length||d.getUint32(offset,true)!==0x04034b50)throw Error('Entrada ZIP inválida');let start=offset+30+d.getUint16(offset+26,true)+d.getUint16(offset+28,true);if(start+size>bytes.length)throw Error('Entrada ZIP incompleta');let data=bytes.slice(start,start+size);if(method===8){const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));const reader=stream.getReader();let parts=[],length=0;try{for(;;){let x=await reader.read();if(x.done)break;length+=x.value.length;if(length>uncompressed||length>1e6)throw Error('Limite de descompressão excedido');parts.push(x.value);}}finally{await reader.cancel();}data=new Uint8Array(length);let off=0;for(let p of parts){data.set(p,off);off+=p.length;}}else if(method!==0)throw Error('Método ZIP não suportado');if(data.length!==uncompressed)throw Error('Tamanho ZIP inválido');out.push({name:name.split('/').pop(),doc:parseCSV(new TextDecoder().decode(data))});}if(!out.length)throw Error('ZIP sem CSV');return out;}
const b=(...items)=>Uint8Array.from(items);
const eq=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export class ByteQueue {
 constructor(transport){this.t=transport;this.buf=[];}
 async send(data){await this.t.send(data);}
 async receive(n){const due=Date.now()+2400;while(this.buf.length<n){if(Date.now()>due)throw Error('Tempo de resposta excedido');const x=await this.t.receive(Math.max(1,due-Date.now()));if(x.length>65536)throw Error('Resposta demasiado grande');this.buf.push(...x);}return b(...this.buf.splice(0,n));}
 async ack(){if(!eq(await this.receive(1),b(6)))throw Error('ACK inválido');}
}
export async function cloneRead(transport,onProgress=()=>{},onIdentify=()=>{}){
 const q=new ByteQueue(transport);for(const v of b(0x50,0xBB,0xFF,0x20,0x12,0x07,0x25)){await q.send(b(v));await sleep(10);}await q.ack();await q.send(b(2));const identity=await q.receive(8);if(identity[0]!==0xAA||identity[7]!==0xDD)throw Error('Identificação desconhecida');await q.send(b(6));await q.ack();
 const image=new Uint8Array(0x2000).fill(255);
 async function block(a){await q.send(b(0x53,a>>8,a&255,64));if(!eq(await q.receive(4),b(0x58,a>>8,a&255,64)))throw Error('Resposta inesperada no bloco 0x'+a.toString(16));const data=await q.receive(64);await q.send(b(6));await q.ack();image.set(data,a);}
 for(let a=0x1EC0;a<0x2000;a+=64)await block(a);let firmware=new TextDecoder().decode(image.slice(0x1EF0,0x1EFE)).replace(/[^\x20-\x7e]/g,'');if(!/(BFB|BFS|N5R-2)/.test(firmware))throw Error('Firmware não confirmado: '+firmware);
 onIdentify({brand:'Baofeng (família compatível)',model:'Família UV-5R legado',firmware,confidence:'family',exact:false});
 for(let a=0;a<0x1800;a+=64){await block(a);onProgress(a/64+1,96);}
 return {identity,image,firmware};
}
const DCS=[23,25,26,31,32,36,43,47,51,53,54,65,71,72,73,74,114,115,116,122,125,131,132,134,143,145,152,155,156,162,165,172,174,205,212,223,225,226,243,244,245,246,251,252,255,261,263,265,266,271,274,306,311,315,325,331,332,343,346,351,356,364,365,371,411,412,413,423,431,432,445,446,452,454,455,462,464,465,466,503,506,516,523,526,532,546,565,606,612,624,627,631,632,645,654,662,664,703,712,723,731,732,734,743,754];
function bcd(img,start){let n=0;for(let i=3;i>=0;i--){let d=img[start+i],h=d>>4,l=d&15;if(h>9||l>9)throw Error('BCD inválido');n=n*100+h*10+l;}return n*10;}
const blank=(img,a)=>img.slice(a,a+4).every(x=>x===255);
const toneMode=t=>t===0||t===65535?'':t>=600?'Tone':'DTCS';
function dtcs(t){if(t<1||t>2*DCS.length)throw Error('DTCS inválido');return String(DCS[(t-1)%DCS.length]).padStart(3,'0');}
const polarity=t=>t>DCS.length&&t<=2*DCS.length?'R':'N';
export function decode(backup){let img=backup.image;if(img.length!==8192)throw Error('Imagem inválida');let doc=emptyDoc();for(let i=0;i<128;i++){let a=i*16;if(blank(img,a))continue;let rx=bcd(img,a);if(!allowed(rx))throw Error('RX inválido na memória '+i);let tx=blank(img,a+4)?null:bcd(img,a+4);if(tx!==null&&!allowed(tx))throw Error('TX inválido na memória '+i);let name='';for(let j of img.slice(0x1000+i*16,0x1007+i*16)){if(j===255||j===0)break;if(j>=32&&j<=126)name+=String.fromCharCode(j);}
 let rn=img[a+8]|img[a+9]<<8,tn=img[a+10]|img[a+11]<<8,rm=toneMode(rn),tm=toneMode(tn);let tone=!rm&&!tm?'':tm==='Tone'&&!rm?'Tone':rm===tm&&rn===tn?tm==='Tone'?'TSQL':'DTCS':'Cross';
 let r={Location:String(i),Name:name,Frequency:mhz(rx),Duplex:tx===null?'off':tx===rx?'':'split',Offset:tx!==null&&tx!==rx?mhz(tx):'0',Tone:tone,CrossMode:tm+'->'+rm,DtcsPolarity:polarity(tn)+polarity(rn),Mode:img[a+15]&64?'FM':'NFM',Skip:img[a+15]&4?'':'S',Power:(img[a+14]&3)===0?'High':(img[a+14]&3)===1?'Low':'',Comment:'Leitura experimental; confirmar com CHIRP'};
 if(tm==='Tone')r.rToneFreq=String(tn/10);if(rm==='Tone')r.cToneFreq=String(rn/10);if(tm==='DTCS')r.DtcsCode=dtcs(tn);if(rm==='DTCS')r.RxDtcsCode=dtcs(rn);doc.rows.push(r);}return doc;}
export function diff(current,planned){
 const map=new Map(current.rows.map(r=>[String(Number(r.Location)),r]));const cols=['Name','Frequency','Duplex','Offset','Mode','Tone','rToneFreq','cToneFreq','DtcsCode','DtcsPolarity','RxDtcsCode','CrossMode','Power','Skip'];
 return planned.rows.map(r=>{const old=map.get(String(Number(r.Location)));const changes=old?cols.filter(c=>String(old[c]??'')!==String(r[c]??'')):cols;return {location:r.Location,name:r.Name,frequency:r.Frequency,status:!old?'Nova':changes.length?'Alterar':'Igual',changes};});
}
export const USB_IDS={0x0403:'FTDI',0x10c4:'CP210x',0x1a86:'CH34x',0x067b:'PL2303'};
// VID/PID identify the USB device or bridge, not necessarily the radio.
export const usbFilters=()=>Object.keys(USB_IDS).map(v=>({usbVendorId:Number(v)}));
export function describeUsb(device){
 const info=typeof device.getInfo==='function'?device.getInfo():device;
 const vendorId=info.usbVendorId??info.vendorId,productId=info.usbProductId??info.productId;
 const manufacturer=String(info.manufacturerName??''),product=String(info.productName??'');
 const bridge=USB_IDS[vendorId]||'USB';
 const hex=v=>Number.isInteger(v)?v.toString(16).padStart(4,'0'):'????';
 const label=[manufacturer,product].filter(Boolean).join(' · ');
 // Cables can advertise a radio model in their product name; retain the
 // descriptor as a hint only, never treat it as verified radio identity.
 const explicit=/\b(?:BAOFENG|POFUNG)\b/i.test(label);
 const match=explicit&&label.match(/\b(UV-5RH|UV-5R\+|UV-50|UV-5R|UV-82HP|UV-82|UV-17(?: PRO)?|UV-25|BF-F8HP|BF-888S|BF-A5|UV-9R|5RM|AR-5RM)(?=$|[^A-Z0-9+])/i);
 return {bridge,vid:vendorId,pid:productId,label,summary:bridge+' · '+hex(vendorId)+':'+hex(productId)+(label?' · '+label:''),hint:match?{brand:'Baofeng/Pofung',model:match[1].toUpperCase(),confidence:'descriptor',exact:false}:null};
}
export function usbRoute(api,alternate=false){
 const android=/Android/i.test([api.userAgentData?.platform,api.userAgent].join(' '));
 const route=android&&api.usb?'direct':api.serial?'driver':api.usb?'direct':null;
 return alternate&&api.usb&&api.serial?(route==='driver'?'direct':'driver'):route;
}
// User-selected descriptor only: never open, claim, configure or send data.
export async function inspectUsb(api){
 if(!api.usb)throw Error('USB direto indisponível neste navegador');
 const device=await api.usb.requestDevice({filters:[]});
 return describeUsb(device);
}
// The browser chooser grants access to the selected cable only. Selection
// never opens a data interface, changes line state or probes the radio.
export function cableSupport(route,device){
 const d=describeUsb(device);
 if(route==='driver')return {readable:!!USB_IDS[d.vid],reason:USB_IDS[d.vid]?'Conversor USB reconhecido pelo sistema.':'Conversor USB desconhecido.'};
 if(['FTDI','CP210x'].includes(d.bridge))return {readable:true,reason:d.bridge+' · transporte experimental disponível.'};
 if(['CH34x','PL2303'].includes(d.bridge))return {readable:false,reason:d.bridge+' · driver USB direto ainda pendente.'};
 const cdc=device.deviceClass===2||device.configurations?.some(c=>c.interfaces?.some(i=>i.alternates?.some(a=>a.interfaceClass===2)));
 return {readable:!!cdc,reason:cdc?'Interface CDC · transporte experimental.':'Dispositivo identificado; conversor não validado.'};
}
export async function selectCable(api,alternate=false){
 const route=usbRoute(api,alternate);if(!route)throw Error('USB indisponível neste navegador.');
 const device=route==='direct'?await api.usb.requestDevice({filters:[]}):await api.serial.requestPort({filters:usbFilters()});
 const transport=route==='direct'?new UsbTransport(device):new SerialTransport(device);
 return {route,transport,description:describeUsb(device),...cableSupport(route,device)};
}
export function canReadSelected(cable,profile){return !!cable?.readable&&profile==='0';}
export class UsbTransport{
 constructor(dev){this.dev=dev;}
 static async choose(){if(!navigator.usb)throw Error('WebUSB indisponível neste navegador');return new UsbTransport(await navigator.usb.requestDevice({filters:Object.keys(USB_IDS).map(v=>({vendorId:Number(v)})).concat([{classCode:2}])}));}
 async control(request,value,index,data,recipient='device'){let r=await this.dev.controlTransferOut({requestType:'vendor',recipient,request,value,index},data);if(r.status!=='ok')throw Error('Falha configuração USB');}
 async open(){const d=this.dev,kind=USB_IDS[d.vendorId];if(kind==='CH34x'||kind==='PL2303')throw Error(kind+' reconhecido; driver WebUSB ainda não validado. Usa FTDI/CP210x no Android ou tenta a outra ligação USB no computador.');await d.open();try{if(!d.configuration)await d.selectConfiguration(1);const pair=d.configuration.interfaces.flatMap(i=>i.alternates.map(a=>({i,a}))).find(({a})=>a.endpoints.some(e=>e.direction==='in'&&e.type==='bulk')&&a.endpoints.some(e=>e.direction==='out'&&e.type==='bulk'));if(!pair)throw Error('Interface USB bulk indisponível');this.iface=pair.i.interfaceNumber;this.epIn=pair.a.endpoints.find(e=>e.direction==='in'&&e.type==='bulk');this.epOut=pair.a.endpoints.find(e=>e.direction==='out'&&e.type==='bulk');await d.claimInterface(this.iface);if(pair.a.alternateSetting!==pair.i.alternate.alternateSetting)await d.selectAlternateInterface(this.iface,pair.a.alternateSetting);
  if(kind==='FTDI'){let idx=this.iface+1;await this.control(0,0,idx);await this.control(3,0x4138,idx);await this.control(4,8,idx);await this.control(1,0x0303,idx);this.ftdi=true;}
  else if(kind==='CP210x'){await this.control(0,1,this.iface,undefined,'interface');const rate=new Uint8Array(4);new DataView(rate.buffer).setUint32(0,9600,true);await this.control(0x1e,0,this.iface,rate,'interface');await this.control(3,0x0800,this.iface,undefined,'interface');await this.control(7,0x0303,this.iface,undefined,'interface');}
  else{const ctrl=d.configuration.interfaces.find(i=>i.alternate.interfaceClass===2);if(!ctrl)throw Error('Dispositivo USB não suportado');this.ctrl=ctrl.interfaceNumber;if(this.ctrl!==this.iface)await d.claimInterface(this.ctrl);const rate=new Uint8Array(7);new DataView(rate.buffer).setUint32(0,9600,true);rate[6]=8;for(let [req,val,data] of [[0x20,0,rate],[0x22,3,undefined]]){let x=await d.controlTransferOut({requestType:'class',recipient:'interface',request:req,value:val,index:this.ctrl},data);if(x.status!=='ok')throw Error('Configuração CDC falhou');}}
 }catch(e){await this.close();throw e;}}
 async send(data){let r=await this.dev.transferOut(this.epOut.endpointNumber,data);if(r.status!=='ok'||r.bytesWritten!==data.length)throw Error('Falha de envio USB');}
 async receive(timeout){let timer;try{let r=await Promise.race([this.dev.transferIn(this.epIn.endpointNumber,this.epIn.packetSize*4),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Tempo USB excedido; desliga e volta a ligar o cabo')),timeout))]);if(r.status!=='ok'||!r.data)throw Error('Falha de receção USB');let bytes=new Uint8Array(r.data.buffer,r.data.byteOffset,r.data.byteLength);if(!this.ftdi)return bytes;let out=[];for(let i=0;i<bytes.length;i+=this.epIn.packetSize)out.push(...bytes.slice(i+2,Math.min(i+this.epIn.packetSize,bytes.length)));return b(...out);}catch(e){await this.close();throw e;}finally{clearTimeout(timer);}}
 async close(){try{if(this.dev.opened)await this.dev.close();}catch{}}
}
export class SerialTransport{
 constructor(port){this.port=port;}
 static async choose(){const port=await navigator.serial.requestPort({filters:usbFilters()});const info=port.getInfo();if(!USB_IDS[info.usbVendorId])throw Error('Apenas cabos USB de programação reconhecidos são permitidos.');return new SerialTransport(port);}
 async open(){await this.port.open({baudRate:9600,dataBits:8,stopBits:1,parity:'none',flowControl:'none'});try{await this.port.setSignals({dataTerminalReady:true,requestToSend:true});}catch{}this.reader=this.port.readable.getReader();this.writer=this.port.writable.getWriter();}
 async send(data){await this.writer.write(data);}
 async receive(timeout){let timer;try{let r=await Promise.race([this.reader.read(),new Promise((_,r)=>timer=setTimeout(()=>r(Error('Tempo série excedido')),timeout))]);if(r.done)throw Error('Porta fechada');return r.value;}catch(e){await this.close();throw e;}finally{clearTimeout(timer);}}
 async close(){try{await this.reader?.cancel();this.reader?.releaseLock();}catch{}try{await this.writer?.close();this.writer?.releaseLock();}catch{}try{await this.port.close();}catch{}}
}
