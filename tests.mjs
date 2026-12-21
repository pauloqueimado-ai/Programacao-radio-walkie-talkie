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
