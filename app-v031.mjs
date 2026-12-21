import {HEAD,families,parseCSV,csv,emptyDoc,addRow,validateProfile,BF_A5,a5Candidates,a5RxList,readZip,cloneRead,decode,diff,UsbTransport,SerialTransport,USB_IDS,describeUsb,usbRoute,selectCable,canReadSelected,read888,decode888} from './radio-v031.mjs';
const $=id=>document.getElementById(id);
let documents=[{name:'Nova lista',doc:emptyDoc()}],index=0,transport=null,selectedCable=null,radioBackup=null,radioDoc=null,busy=false,edit=null,activeHint=null;
function log(s){let t=new Date().toLocaleTimeString('pt-PT');$('log').textContent+= '\n'+t+'  '+s;$('log').scrollTop=$('log').scrollHeight;}
const doc=()=>documents[index].doc;
function status(s,on=false){$('connected').classList.toggle('on',on);$('connected').replaceChildren(document.createElement('span'),document.createTextNode(' '+s));}
function msg(s,err=false){$('validation').hidden=false;$('validation').className=err?'error':'';$('validation').textContent=s;}
function saveLocal(){try{localStorage.setItem('radios-usb-v1',JSON.stringify({documents,index}));}catch(e){log('Não foi possível guardar automaticamente: '+e.message);}}
try{let stored=JSON.parse(localStorage.getItem('radios-usb-v1')||'null');if(stored?.documents?.length&&stored.documents.every(x=>Array.isArray(x.doc?.rows)&&Array.isArray(x.doc?.header))){documents=stored.documents;index=Math.max(0,Math.min(Number(stored.index)||0,documents.length-1));}}catch{}
function option(select,text,value){let o=document.createElement('option');o.textContent=text;o.value=value;select.append(o);}
option($('family'),'Selecionar modelo…','auto');option($('family'),'BF-A5 · protocolo BF-888 experimental',BF_A5);families.forEach((s,i)=>{if(!s.startsWith('BF-A5'))option($('family'),s,i);});
try{if(localStorage.getItem('radios-usb-profile')===BF_A5)$('family').value=BF_A5;}catch{}
const selectedProfile=()=>$('family').value;
function refreshZones(){ $('zone').replaceChildren();documents.forEach((d,i)=>option($('zone'),d.name,i));$('zone').value=index;render();}
function render(){
 let q=$('search').value.toLowerCase(),rows=doc().rows,shown=rows.filter(r=>[r.Location,r.Name,r.Frequency,r.Comment].join(' ').toLowerCase().includes(q));
 $('rows').replaceChildren();for(const r of shown){let tr=document.createElement('tr');for(const [v,c] of [[r.Location,''],[r.Name||'—','name'],[r.Frequency,''],[r.Duplex==='off'?'Só RX':r.Duplex||'Simplex',''],[r.Mode||'—','']]){let td=document.createElement('td');td.textContent=v??'';td.className=c;tr.append(td);}let td=document.createElement('td'),btn=document.createElement('button');btn.textContent='Editar';btn.addEventListener('click',()=>editRow(r,false));td.append(btn);tr.append(td);$('rows').append(tr);}
 $('empty').hidden=rows.length>0;$('count').textContent=shown.length+' de '+rows.length+' canais';$('total').textContent=rows.length;$('rx').textContent=rows.filter(r=>r.Duplex==='off').length;$('tx').textContent=rows.filter(r=>r.Duplex!=='off').length;saveLocal();
}
function identity(title,detail){$('radioIdentity').textContent=title;$('identityDetail').textContent=detail;}
function capabilities(){
 const avail=!!(navigator.usb||navigator.serial);
 $('api').textContent=avail?'USB disponível':'USB indisponível';
 $('connect').disabled=busy||!!selectedCable||!avail;
 $('alternate').hidden=!(navigator.usb&&navigator.serial);$('alternate').disabled=busy||!!selectedCable;
 $('connect').textContent=selectedCable?'Cabo selecionado':'Selecionar cabo USB';
 $('disconnect').disabled=busy||!selectedCable;
 $('read').disabled=busy||!canReadSelected(selectedCable,selectedProfile());
 $('backup').disabled=!radioBackup||busy;
 $('write').disabled=true;
 $('driver').textContent=selectedProfile()==='auto'?'Escolhe a marca/modelo do rádio. Não há deteção automática garantida.':selectedProfile()==='0'?'Leitura experimental UV-5R legado. O modelo deve ser confirmado.':'Perfil CSV · protocolo de leitura/escrita ainda pendente.';
 if(selectedProfile()===BF_A5)$('driver').textContent='BF-A5 · 16 canais · 400–470 MHz. Leitura experimental com protocolo BF-888; modelo exato por validar.';
 $('readReason').textContent=!['0',BF_A5].includes(selectedProfile())?'Leitura e escrita indisponíveis para este perfil; usa o editor CSV.':!selectedCable?'Seleciona primeiro o cabo USB.':!selectedCable.readable?selectedCable.reason:'Confirma o modelo e carrega em Ler rádio. A ligação só será aberta nessa altura.';
 $('extractA5').hidden=selectedProfile()!==BF_A5;
 $('family').disabled=busy;
 if(!avail&&!transport)$('cablestatus').textContent='USB indisponível. Abre a página HTTPS diretamente no Chrome Android ou Chrome/Edge no computador.';
}
$('family').onchange=()=>{try{localStorage.setItem('radios-usb-profile',selectedProfile()===BF_A5?BF_A5:'');}catch{}$('validation').hidden=true;capabilities();};
async function scanUsb(){
 if(busy||transport)return;
 let devices=[];
 try{if(navigator.usb)devices.push(...await navigator.usb.getDevices());}catch{}
 try{if(navigator.serial)devices.push(...(await navigator.serial.getPorts()).filter(p=>USB_IDS[p.getInfo().usbVendorId]));}catch{}
 if(busy||transport)return;
 const known=[...new Set(devices.map(x=>describeUsb(x).summary))];
 if(known.length){$('cablestatus').textContent='Dispositivo USB já autorizado: '+known.join(' | ')+'. Seleciona o cabo para continuar.';}
 else if(navigator.usb||navigator.serial)$('cablestatus').textContent='Liga o cabo de programação através de OTG e seleciona-o. O navegador pede autorização.';
}
$('zone').onchange=()=>{index=Number($('zone').value);$('validation').hidden=true;render();};$('search').oninput=render;
$('import').onclick=()=>$('files').click();
$('files').onchange=async()=>{try{let pending=[];for(let f of $('files').files){if(f.size>5e6)throw Error('Ficheiro excede limite de 5 MB');if(/\.zip$/i.test(f.name)){let entries=await readZip(await f.arrayBuffer());pending.push(...entries);}else{pending.push({name:f.name,doc:parseCSV(await f.text())});}}if(pending.length){documents.push(...pending);index=documents.length-1;log(pending.length+' ficheiro(s) importado(s)');refreshZones();}}catch(e){msg('Importação interrompida: '+e.message,true);log(e.message);}finally{$('files').value='';}};
$('newdoc').onclick=()=>{let name=prompt('Nome da nova lista','Nova lista');if(name?.trim()){documents.push({name:name.trim(),doc:emptyDoc()});index=documents.length-1;refreshZones();}};
$('demo').onclick=()=>{let list=emptyDoc();list.rows=[{Location:'0',Name:'VHF CALL',Frequency:'145.50000',Duplex:'off',Offset:'0',Mode:'NFM',Comment:'Exemplo RX'},{Location:'1',Name:'UHF CALL',Frequency:'433.50000',Duplex:'off',Offset:'0',Mode:'NFM',Comment:'Exemplo RX'}];if(selectedProfile()===BF_A5)list=a5RxList(list);documents.push({name:selectedProfile()===BF_A5?'BF-A5 · exemplo RX':'Exemplo de escuta',doc:list});index=documents.length-1;refreshZones();};
function download(name,data,type){let url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('extractA5').onclick=()=>{const n=a5Candidates(doc()).length;if(!n){msg('Não há canais FM/NFM de 400 a 470 MHz nesta lista.',true);return;}const total=doc().rows.length;const source=documents[index].name;if(!confirm('Criar uma cópia com '+Math.min(16,n)+' de '+n+' canais UHF analógicos compatíveis, em ordem original e exclusivamente RX? '+(n>16?'Os restantes '+(n-16)+' canais UHF ficarão na lista original. ':'')+(total>n?(total-n)+' canais não compatíveis não entram na cópia. ':'')+'A lista original não será alterada.'))return;documents.push({name:'BF-A5 · '+source,doc:a5RxList(doc())});index=documents.length-1;refreshZones();msg('Lista BF-A5 criada em modo exclusivamente RX; original preservado.');};
$('export').onclick=()=>{if(selectedProfile()===BF_A5){let issues=validateProfile(doc(),BF_A5);if(issues.length){msg('CSV BF-A5 não exportado:\n'+issues.join('\n'),true);return;}}download(documents[index].name.replace(/\.csv$/i,'')+'.csv',csv(doc()),'text/csv;charset=utf-8');log('CSV exportado');};
$('add').onclick=()=>{try{editRow(addRow(doc(),selectedProfile()),true);}catch(e){msg(e.message,true);}};
function editRow(r,isNew){edit={r,isNew};$('editError').textContent='';$('editTitle').textContent=isNew?'Novo canal':'Editar memória '+r.Location;$('fields').replaceChildren();const order=[...new Set([...HEAD,...doc().header])];for(const h of order){let wrap=document.createElement('div'),lab=document.createElement('label'),input;if(h==='Duplex'||h==='Mode'){input=document.createElement('select');let opts=h==='Duplex'?[['','Simplex (TX)'],['off','Só RX'],['+','+ offset'],['-','- offset'],['split','TX separado']]:(selectedProfile()===BF_A5?[['FM','FM'],['NFM','NFM']]:[['FM','FM'],['NFM','NFM'],['AM','AM'],['DMR','DMR']]);if(r[h]!==undefined&&!opts.some(x=>x[0]===r[h]))opts.push([r[h],r[h]]);opts.forEach(o=>option(input,o[1],o[0]));}else{input=document.createElement('input');if(['Frequency','Offset','Location'].includes(h))input.inputMode='decimal';}input.name=h;input.id='edit-'+h;input.value=r[h]??'';lab.textContent=({Location:'Memória',Name:'Nome',Frequency:'Frequência (MHz)',Duplex:'Duplex / TX',Offset:'Offset / TX (MHz)',Mode:'Modo',Comment:'Comentário'})[h]||h;lab.htmlFor=input.id;wrap.append(lab,input);if(h==='Comment')wrap.className='full';$('fields').append(wrap);}$('remove').hidden=isNew;$('editdialog').showModal();}
$('closeEdit').onclick=$('cancel').onclick=()=>$('editdialog').close();
$('remove').onclick=()=>{if(edit&&!edit.isNew&&confirm('Eliminar este canal da lista local?')){doc().rows=doc().rows.filter(x=>x!==edit.r);$('editdialog').close();render();}};
$('editform').onsubmit=e=>{e.preventDefault();let data=Object.fromEntries(new FormData(e.target).entries());if(selectedProfile()===BF_A5){const tentative={header:doc().header,rows:edit.isNew?[...doc().rows,data]:doc().rows.map(r=>r===edit.r?data:r)};const issues=validateProfile(tentative,BF_A5);if(issues.length){$('editError').textContent=issues.join('\n');return;}}for(const h of Object.keys(data))if(!doc().header.includes(h))doc().header.push(h);if(edit.isNew)doc().rows.push(data);else Object.assign(edit.r,data);$('editdialog').close();render();};
$('validate').onclick=()=>{let issues=validateProfile(doc(),selectedProfile());msg(issues.length?issues.join('\n'):'Validação estrutural concluída. A conformidade de emissão requer verificação independente.',!!issues.length);log(issues.length+' problema(s) na lista.');};
$('compare').onclick=()=>{if(!radioDoc){msg('Ainda não há uma leitura de rádio compatível para comparar.',true);return;}let changes=diff(radioDoc,doc());let changed=changes.filter(x=>x.status!=='Igual');msg(changed.length+' memórias novas ou alteradas. Nenhuma alteração enviada ao rádio.\n'+changed.slice(0,30).map(x=>x.location+' '+x.name+' '+x.frequency+' MHz • '+x.status+' ('+x.changes.join(', ')+')').join('\n'));};
async function connectUsb(alternate=false){
 if(busy||selectedCable)return;
 busy=true;capabilities();activeHint=null;
 try{
  selectedCable=await selectCable(navigator,alternate);transport=selectedCable.transport;
  const desc=selectedCable.description;activeHint=desc.hint;
  $('cablestatus').textContent=desc.summary+' · '+selectedCable.reason;
  $('usbReport').textContent=desc.summary+' · '+selectedCable.reason;
  identity('Cabo selecionado','O dispositivo USB foi identificado; o rádio ainda não foi lido.');
  status('Cabo selecionado',true);
  log('Cabo selecionado (sem abrir): '+desc.summary+' · '+selectedCable.reason);
 }catch(e){const message=e.name==='NotFoundError'?'Não foi selecionado nenhum cabo. Se a janela estava vazia, confirma a ligação OTG e que o PocketCHIRP está fechado.':e.message;$('cablestatus').textContent=message;$('usbReport').textContent=message;log(message);status('Desligado');}
 finally{busy=false;capabilities();}
}
$('connect').onclick=()=>connectUsb(false);
$('alternate').onclick=()=>connectUsb(true);
$('disconnect').onclick=async()=>{busy=true;capabilities();try{await transport?.close();}finally{transport=null;selectedCable=null;busy=false;status('Desligado');identity('Por identificar','Cabo libertado.');$('cablestatus').textContent='Seleciona o cabo USB.';capabilities();log('Seleção do cabo encerrada.');}};
async function readRadio(){
 if(!transport||!canReadSelected(selectedCable,selectedProfile())||busy)return;
 const a5=selectedProfile()===BF_A5;
 if(!confirm(a5?'Confirmas que estás a utilizar o BF-A5 e queres testar a leitura pelo protocolo BF-888? Só serão enviados comandos de negociação e leitura.':'Confirmas que o rádio é um Baofeng UV-5R legado? Não será enviada qualquer escrita de memória.'))return;
 busy=true;radioBackup=null;radioDoc=null;capabilities();$('progress').hidden=false;$('progress').value=0;
 const t=transport;let recognized=false,success=false;
 try{
  await t.open();status('A ler rádio',true);
  const progress=(n,total)=>{$('progress').max=total;$('progress').value=n;};
  const b=a5?await read888(t,progress,info=>{recognized=true;identity('Família BF-888 / H777','Assinatura '+info.signature+' · BF-A5 exato ainda por confirmar.');log('Assinatura BF-888: '+info.signature);}):await cloneRead(t,progress,info=>{recognized=true;identity(info.brand+' · '+info.model,'Firmware '+info.firmware+' · família detetada; variante/modelo exato não confirmado.');log('Identificação por firmware: '+info.firmware);});
  let raw=new Uint8Array(b.identity.length+b.image.length);raw.set(b.identity);raw.set(b.image,b.identity.length);radioBackup=raw;
  radioDoc=a5?decode888(b):decode(b);documents.push({name:a5?'Leitura BF-A5 (BF-888 experimental)':'Leitura UV-5R '+b.firmware,doc:structuredClone(radioDoc)});index=documents.length-1;refreshZones();
  log('Leitura concluída • '+radioDoc.rows.length+' canais • '+b.firmware);success=true;
 }catch(e){if(!recognized)identity('Rádio não confirmado','A identificação falhou. Não foi atribuído um modelo por aproximação.');log('Leitura interrompida: '+e.message);msg(e.message,true);}
 finally{await t.close();if(transport===t){transport=null;selectedCable=null;}busy=false;$('progress').hidden=true;status('Sessão encerrada');$('cablestatus').textContent=success?'Leitura concluída. Descarrega o CSV ou guarda a captura BIN. Reinicia o rádio antes de nova sessão.':(radioBackup?'Captura guardável em BIN; interpretação falhou. Reinicia o rádio.':'Sessão interrompida. Reinicia o rádio antes de nova tentativa.');capabilities();}
}
$('read').onclick=readRadio;
$('backup').onclick=()=>{if(radioBackup)download('radio-backup.bin',radioBackup,'application/octet-stream');};
$('clearlog').onclick=()=>$('log').textContent='Diagnóstico limpo.';
async function onDisconnect(e){
 const active=transport;
 if(active&&(active.dev===e.device||active.port===e.target||active.port===e.port)){await active.close();if(transport===active){transport=null;selectedCable=null;}status('Desligado');identity('Por identificar','Dispositivo USB removido.');capabilities();log('Cabo USB removido.');}
 await scanUsb();
}
navigator.usb?.addEventListener('connect',scanUsb);
navigator.usb?.addEventListener('disconnect',onDisconnect);
navigator.serial?.addEventListener('connect',scanUsb);
navigator.serial?.addEventListener('disconnect',onDisconnect);
refreshZones();capabilities();scanUsb();
