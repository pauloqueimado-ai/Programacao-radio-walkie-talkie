import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCSV,csv,validate,cloneRead,decode,diff,emptyDoc,addRow,ByteQueue,describeUsb,usbRoute,usbFilters} from './radio-v021.mjs';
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
