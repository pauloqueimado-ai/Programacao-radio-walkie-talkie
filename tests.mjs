import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCSV,csv,validate,cloneRead,decode,diff,emptyDoc,addRow,ByteQueue,describeUsb,usbRoute,usbFilters,BF_A5,validateProfile,a5Candidates,a5RxList,inspectUsb,selectCable,canReadSelected} from './radio-v030.mjs';
test('CSV com aspas, acentos e múltiplas linhas preserva conteúdo',()=>{
 const d=parseCSV('\uFEFFLocation,Name,Frequency,Comment\r\n0,"Chamusca, A",145.50000,"Olá ""rádio""\nLinha 2"\r\n');
 assert.equal(d.rows[0].Comment,'Olá "rádio"\nLinha 2');assert.deepEqual(parseCSV(csv(d)),d);
 assert.throws(()=>parseCSV('A,B\n0,1'));assert.throws(()=>parseCSV('Location,Frequency\n1,2,3'));assert.throws(()=>parseCSV('Location,Frequency\n1,"2'));
});
test('Validação de banda, duplicados e RX exclusivo',()=>{
 const d=emptyDoc();const r=addRow(d);d.rows.push(r);assert.equal(r.Duplex,'off');assert.deepEqual(validate(d,true),[]);
 d.rows.push({...r,Location:'00',Frequency:'27.185'});assert.equal(validate(d,true).length,2);
});
test('Leitura simulada UV-5R: negociação e 101 blocos, nunca escrita de memória',async()=>{
 const img=new Uint8Array(8192).fill(255);img.set(new TextEncoder().encode('BFB297'),0x1EF0);
 img.set([0x00,0x00,0x55,0x14,255,255,255,255,255,255,255,255,0,0,1,4],0);
 img.set(new TextEncoder().encode('CHAM'),0x1000);
 let sends=[],queue=[],n=0;
 const t={async send(bytes){let a=[...bytes];sends.push(a);if(sends.length<=7){if(sends.length===7)queue.push(6);return;}if(a[0]===2){queue.push(0xAA,1,2,3,4,5,6,0xDD);return;}if(a.length===1&&a[0]===6){queue.push(6);return;}assert.equal(a[0],0x53);let address=a[1]*256+a[2];n++;queue.push(0x58,a[1],a[2],64,...img.slice(address,address+64));},async receive(){assert.ok(queue.length);return Uint8Array.from(queue.splice(0,Math.min(11,queue.length)));}};
 let identified;const backup=await cloneRead(t,()=>{},x=>identified=x);assert.equal(identified.confidence,"family");assert.equal(identified.exact,false);assert.equal(identified.firmware,"BFB297");assert.equal(n,101);assert.equal(backup.firmware,'BFB297');assert.equal(decode(backup).rows[0].Frequency,'145.5');assert.equal(decode(backup).rows[0].Duplex,'off');
 const d=decode(backup);assert.equal(diff(d,d)[0].status,'Igual');let edited=structuredClone(d);edited.rows[0].Name='NOVO';assert.equal(diff(d,edited)[0].status,'Alterar');
 assert.equal(sends.some(a=>a.length>1&&a[0]===0x58),false);
});

test('USB: identifica conversor, sem inventar o modelo do rádio',()=>{
 const x=describeUsb({vendorId:0x1a86,productId:0x7523,manufacturerName:'QinHeng',productName:'USB Serial'});
 assert.equal(x.bridge,'CH34x');assert.equal(x.hint,null);
 const y=describeUsb({getInfo:()=>({usbVendorId:0x0403,usbProductId:0x6001})});assert.equal(y.bridge,'FTDI');assert.equal(y.hint,null);
 const z=describeUsb({vendorId:0x10c4,productId:1,manufacturerName:'Baofeng',productName:'UV-5RH'});assert.equal(z.hint.model,'UV-5RH');assert.equal(z.hint.exact,false);
 const plus=describeUsb({manufacturerName:'Baofeng',productName:'UV-5R+'});assert.equal(plus.hint.model,'UV-5R+');
});
test('Seleção automática do transporte exclusivamente USB e fallback',()=>{
 assert.equal(usbRoute({usb:{}}),'direct');assert.equal(usbRoute({serial:{}}),'driver');
 assert.equal(usbRoute({serial:{},usb:{}}),'driver');assert.equal(usbRoute({serial:{},usb:{}},true),'direct');
 assert.equal(usbRoute({}),null);assert.ok(usbFilters().every(x=>Number.isInteger(x.usbVendorId)&&!x.bluetoothServiceClassId));
});

test('BF-A5: 1–16, UHF analógica, limites RX e TX',()=>{
 const d=emptyDoc();let r=addRow(d,BF_A5);d.rows.push(r);
 assert.equal(r.Location,'1');assert.equal(r.Frequency,'433.50000');assert.deepEqual(validateProfile(d,BF_A5),[]);
 for(let i=2;i<=16;i++)d.rows.push(addRow(d,BF_A5));assert.throws(()=>addRow(d,BF_A5));assert.deepEqual(validateProfile(d,BF_A5),[]);
 for(let changes of [{Location:'0'},{Frequency:'145.5'},{Frequency:'470.000001'},{Mode:'DMR'},{Duplex:'+',Offset:'40'},{Duplex:'split',Offset:'145.5'},{Location:'2'}]){
  const t=structuredClone(d);Object.assign(t.rows[0],changes);assert.ok(validateProfile(t,BF_A5).length,JSON.stringify(changes));
 }
 const t=structuredClone(d);t.rows.push({...r,Location:'17'});assert.ok(validateProfile(t,BF_A5).length);
});
test('BF-A5: cópia UHF limitada, TX desligado, original intacto',()=>{
 const d=emptyDoc();d.rows=Array.from({length:18},(_,i)=>({Location:String(i),Frequency:'433.5',Mode:'FM',Duplex:'+',Offset:'5'}));
 d.rows.push({Location:'18',Frequency:'145.5',Mode:'FM'},{Location:'19',Frequency:'434.45',Mode:'DMR'});
 const original=structuredClone(d);assert.equal(a5Candidates(d).length,18);
 const result=a5RxList(d);assert.equal(result.rows.length,16);assert.equal(result.rows[0].Location,'1');assert.equal(result.rows[15].Location,'16');assert.ok(result.rows.every(r=>r.Duplex==='off'&&r.Offset==='0'));assert.deepEqual(validateProfile(result,BF_A5),[]);assert.deepEqual(d,original);
});
test('BF-A5: descritor não confirma modelo nem abre driver',()=>{
 const x=describeUsb({manufacturerName:'Baofeng',productName:'BF-A5'});assert.equal(x.hint.model,'BF-A5');assert.equal(x.hint.exact,false);
 const y=describeUsb({manufacturerName:'Baofeng',productName:'BF-A58'});assert.equal(y.hint,null);
});

test('Android prefere WebUSB mesmo com Web Serial disponível',()=>{
 assert.equal(usbRoute({usb:{},serial:{},userAgent:'Mozilla Android'}),'direct');
 assert.equal(usbRoute({usb:{},serial:{},userAgentData:{platform:'Android'}},true),'driver');
 assert.equal(usbRoute({usb:{},serial:{},userAgent:'Windows'}),'driver');
});
test('Diagnóstico sem filtros apenas lê descritor e nunca abre USB',async()=>{
 const device={vendorId:0x1234,productId:0x5678,productName:'USB test',open(){throw Error('não abrir');},claimInterface(){throw Error('não reclamar');}};
 const api={usb:{async requestDevice(options){if(!Array.isArray(options.filters))throw new TypeError("Required member filters is undefined");assert.deepEqual(options,{filters:[]});return device;}}};
 const result=await inspectUsb(api);assert.equal(result.vid,0x1234);assert.match(result.summary,/1234:5678/);assert.equal(result.hint,null);
 await assert.rejects(inspectUsb({}));
});

test('Seleção de cabo Android não abre nem envia comandos, só UV-5R explicitamente selecionado pode ler',async()=>{
 const device={vendorId:0x0403,productId:0x6001,open(){throw Error('não abrir');},transferOut(){throw Error('não enviar');}};
 const api={userAgent:'Android',usb:{async requestDevice(options){assert.deepEqual(options,{filters:[]});return device;}},serial:{requestPort(){throw Error('não usar serial');}}};
 const cable=await selectCable(api);assert.equal(cable.route,'direct');assert.equal(cable.description.bridge,'FTDI');assert.equal(canReadSelected(cable,'auto'),false);assert.equal(canReadSelected(cable,BF_A5),false);assert.equal(canReadSelected(cable,'0'),true);
});
test('Cabo desconhecido ou CH340 sem driver direto fica identificado mas não permite leitura',async()=>{
 for(const id of [0x1234,0x1a86]){
  const api={usb:{async requestDevice(){return {vendorId:id,productId:1,open(){throw Error('não abrir');}}}}};
  const cable=await selectCable(api);assert.equal(cable.description.vid,id);assert.equal(canReadSelected(cable,'0'),false);
 }
});

import {read888,decode888,canReadSelected as canRead031} from './radio-v031.mjs';
function fake888(signature='P3107ABC',badHeader=false){
 const image=new Uint8Array(992).fill(255);
 image.set([0x00,0x00,0x35,0x43,255,255,255,255,0xff,0xff,0x00,0x10,0x04,255,255,255],16);
 const queue=[],sent=[];let stage=0,blocks=0;
 return {image,sent,get blocks(){return blocks;},async send(b){
  const a=[...b];sent.push(a);
  if(stage===0){assert.deepEqual(a,[2]);stage++;return;}
  if(stage===1){assert.equal(new TextDecoder().decode(b),'PROGRAM');queue.push(6);stage++;return;}
  if(stage===2){assert.deepEqual(a,[2]);queue.push(...new TextEncoder().encode(signature));stage++;return;}
  if(a.length===1&&a[0]===6){queue.push(6);return;}
  if(a.length===1&&a[0]===0x45)return;
  assert.equal(a.length,4);assert.equal(a[0],0x52);assert.equal(a[3],8);
  const addr=a[1]*256+a[2];blocks++;queue.push(badHeader?0x58:0x57,a[1],a[2],8,...image.slice(addr,addr+8));
 },async receive(){assert.ok(queue.length);return Uint8Array.from(queue.splice(0,3));}};
}
test('BF-A5: seleção explícita ativa leitura experimental, sem ativar modelos desconhecidos',()=>{
 assert.equal(canRead031({readable:true},BF_A5),true);
 assert.equal(canRead031({readable:true},'auto'),false);
 assert.equal(canRead031({readable:false},BF_A5),false);
});
test('BF-888: 124 blocos, fragmentação, assinatura e saída, sem escrita',async()=>{
 const t=fake888();let id;const backup=await read888(t,()=>{},x=>id=x);
 assert.equal(t.blocks,124);assert.equal(id.exact,false);assert.deepEqual(backup.image,t.image);
 assert.deepEqual(t.sent.at(-1),[0x45]);assert.ok(t.sent.every(a=>a[0]!==0x57));
 const d=decode888(backup);assert.equal(d.rows.length,1);assert.equal(d.rows[0].Location,'1');assert.equal(d.rows[0].Frequency,'433.5');assert.equal(d.rows[0].Duplex,'off');assert.equal(d.rows[0].Mode,'NFM');assert.equal(d.rows[0].rToneFreq,'100');assert.deepEqual(validateProfile(d,BF_A5),[]);
});
test('BF-888: assinatura inválida impede pedidos de leitura',async()=>{
 const t=fake888('UNKNOWN!');await assert.rejects(read888(t),/Assinatura incompatível/);assert.equal(t.blocks,0);assert.deepEqual(t.sent.at(-1),[0x45]);
});
test('BF-888: cabeçalho inválido interrompe e sai sem continuar',async()=>{
 const t=fake888('P3107ABC',true);await assert.rejects(read888(t),/Resposta inválida/);assert.equal(t.blocks,1);assert.deepEqual(t.sent.at(-1),[0x45]);
});
test('BF-888: imagem truncada ou fora de banda é recusada',()=>{
 assert.throws(()=>decode888({image:new Uint8Array(990)}));const t=fake888();t.image.set([0,0,0x55,0x14],16);assert.throws(()=>decode888(t),/fora da banda/);
});

import {UsbTransport040,cableSupport as support040,selectCable as select040,authorisedCables,plan888,apply888,BF888,canReadSelected as canRead040} from './radio-v040.mjs';
function usbFake(vid,pid,{hxn=false,fail=false}={}){
 const calls=[],alternate={alternateSetting:0,endpoints:[{type:'bulk',direction:'in',endpointNumber:3,packetSize:64},{type:'bulk',direction:'out',endpointNumber:2,packetSize:64}]};
 const config={configurationValue:1,interfaces:[{interfaceNumber:0,alternate,alternates:[alternate]}]};
 return {vendorId:vid,productId:pid,configuration:config,configurations:[config],calls,opened:false,
 async open(){this.opened=true;calls.push('open');},async close(){this.opened=false;calls.push('close');},async claimInterface(i){calls.push(['claim',i]);if(fail)throw Error('busy');},
 async controlTransferOut(p,data){calls.push(['out',p.request,p.value,p.index,data?[...data]:null]);return {status:'ok'};},
 async controlTransferIn(p,len){calls.push(['in',p.request,p.value,p.index,len]);const a=new Uint8Array(len);if(p.request===6){a[2]=hxn?0:0x10;a[3]=hxn?2:1;a[7]=64;a[12]=0;a[13]=hxn?4:3;}return {status:'ok',data:new DataView(a.buffer)};},
 async transferOut(){throw Error('Nunca enviar dados ao rádio no teste de cabo');}};
}
test('0.4: CH340/PL2303 conhecidos reconhecidos; não abre durante seleção',async()=>{
 for(const [vid,pid] of [[0x1a86,0x7523],[0x067b,0x2303]]){
  const d=usbFake(vid,pid);const api={usb:{requestDevice:async opts=>{assert.deepEqual(opts,{filters:[]});return d;}},userAgent:'Android'};
  const c=await select040(api);assert.equal(c.readable,true);assert.equal(d.calls.length,0);assert.equal(canRead040(c,BF888),true);
 }
 assert.equal(support040('direct',{vendorId:0x1a86,productId:0x9999}).readable,false);
});
test('0.4: CH340 configura 9600 8N1 sem tráfego de rádio',async()=>{
 const d=usbFake(0x1a86,0x7523),t=new UsbTransport040(d);await t.open();
 assert.ok(d.calls.some(x=>Array.isArray(x)&&x[0]==='out'&&x[1]===0x9a&&x[2]===0x1312&&x[3]===0xb282));
 assert.ok(d.calls.some(x=>Array.isArray(x)&&x[0]==='out'&&x[2]===0x0f2c&&x[3]===0x0c));await t.close();assert.equal(d.opened,false);
});
test('0.4: PL2303 clássico e HXN negociam parâmetros apropriados',async()=>{
 for(const hxn of [false,true]){
  const d=usbFake(0x067b,0x2303,{hxn}),t=new UsbTransport040(d);await t.open();
  assert.ok(d.calls.some(x=>Array.isArray(x)&&x[0]==='out'&&x[1]===0x20&&JSON.stringify(x[4])==='[128,37,0,0,0,0,8]'));
  assert.ok(d.calls.some(x=>Array.isArray(x)&&x[0]==='out'&&x[1]===(hxn?0x80:1)));
  assert.equal(d.calls.some(x=>Array.isArray(x)&&x[0]==='in'&&x[2]===0x8484),!hxn);await t.close();
 }
});
test('0.4: falha a reclamar interface liberta USB',async()=>{
 const d=usbFake(0x1a86,0x7523,{fail:true});await assert.rejects(new UsbTransport040(d).open(),/busy/);assert.equal(d.opened,false);
});
test('0.4: diagnóstico só inspeciona permissões existentes; sem sondagem',async()=>{
 const d=usbFake(0x1a86,0x7523);let r=await authorisedCables({usb:{getDevices:async()=>[d]}});assert.match(r.usb[0],/1a86:7523/);assert.equal(d.calls.length,0);
});
function writable888(original,{different=false,badVerify=false,badAck=false,otherId=false}={}){
 const image=original.slice(),q=[],sent=[];
 let phase=0,writes=0;
 if(different)image[0]^=1;
 return {image,sent,get writes(){return writes;},async send(data){
  const a=[...data];sent.push(a);
  if(phase===0){assert.deepEqual(a,[2]);phase++;return;}
  if(phase===1){assert.equal(new TextDecoder().decode(data),'PROGRAM');q.push(6);phase++;return;}
  if(phase===2){assert.deepEqual(a,[2]);q.push(...new TextEncoder().encode(otherId?'P3107XYZ':'P3107ABC'));phase++;return;}
  if(a.length===1){if(a[0]===6)q.push(6);else assert.equal(a[0],0x45);return;}
  const block=a[1]*256+a[2];assert.equal(a[3],8);
  if(a[0]===0x52){let chunk=image.slice(block,block+8);if(badVerify&&writes&&block===16)chunk[0]^=1;q.push(0x57,a[1],a[2],8,...chunk);}
  else{assert.equal(a[0],0x57);assert.ok(block>=16&&block<272);image.set(a.slice(4),block);writes++;q.push(badAck?0:6);}
 },async receive(){assert.ok(q.length);return Uint8Array.from(q.splice(0,5));}};
}
function originalAndDoc(){
 const orig=fake888().image;
 const backup={identity:new TextEncoder().encode('P3107ABC'),image:orig};
 const doc=decode888(backup);doc.rows[0].Tone='';doc.rows[0].Frequency='433.525';doc.rows[0].Name='PQ01';return {backup,doc};
}
test('0.4: plano preserva firmware, restantes canais e bits desconhecidos',()=>{
 const {backup,doc}=originalAndDoc(),original=backup.image.slice();const p=plan888(backup,doc);
 assert.deepEqual(backup.image,original);assert.ok(p.blocks.length>0&&p.blocks.every(a=>a===16||a===24));
 assert.deepEqual(p.image.slice(32),original.slice(32));assert.equal(decode888({image:p.image}).rows[0].Frequency,'433.525');assert.equal(decode888({image:p.image}).rows[0].Duplex,'off');
});
test('0.4: frequência não representável gera aviso; escrita com tom/memória vazia recusada',()=>{
 const {backup,doc}=originalAndDoc();doc.rows[0].Frequency='446.006255';assert.match(plan888(backup,doc).notes[0],/10 Hz/);
 doc.rows[0].Tone='Tone';assert.throws(()=>plan888(backup,doc),/CTCSS/);doc.rows[0].Tone='';doc.rows[0].Location='2';assert.throws(()=>plan888(backup,doc),/vazia/);
});
test('0.4: escrita simulada confirma imagem íntegra antes/depois',async()=>{
 const {backup,doc}=originalAndDoc(),t=writable888(backup.image);const p=plan888(backup,doc);
 const result=await apply888(t,backup,doc,{confirmed:true});assert.equal(result.written,p.blocks.length);assert.equal(result.verified,true);assert.deepEqual(t.image,p.image);assert.deepEqual(t.sent.at(-1),[0x45]);
});
test('0.4: sem confirmação, identificação ou imagem mudou, zero escritas',async()=>{
 const {backup,doc}=originalAndDoc();
 let t=writable888(backup.image);await assert.rejects(apply888(t,backup,doc),/Confirmação/);assert.equal(t.sent.length,0);
 for(const opts of [{different:true},{otherId:true}]){t=writable888(backup.image,opts);await assert.rejects(apply888(t,backup,doc,{confirmed:true}),/Nada escrito/);assert.equal(t.writes,0);}
});
test('0.4: verificação divergente e ACK errado não declaram sucesso',async()=>{
 const {backup,doc}=originalAndDoc();
 for(const opts of [{badVerify:true},{badAck:true}]){const t=writable888(backup.image,opts);await assert.rejects(apply888(t,backup,doc,{confirmed:true}),/estado possivelmente parcial/);}
});
