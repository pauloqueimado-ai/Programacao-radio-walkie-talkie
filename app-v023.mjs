import {HEAD,families,parseCSV,csv,emptyDoc,addRow,validateProfile,BF_A5,a5Candidates,a5RxList,readZip,cloneRead,decode,diff,UsbTransport,SerialTransport,USB_IDS,describeUsb,usbRoute,inspectUsb} from './radio-v023.mjs';
const $=id=>document.getElementById(id);
let documents=[{name:'Nova lista',doc:emptyDoc()}],index=0,transport=null,radioBackup=null,radioDoc=null,busy=false,edit=null,activeHint=null;
function log(s){let t=new Date().toLocaleTimeString('pt-PT');$('log').textContent+= '\n'+t+'  '+s;$('log').scrollTop=$('log').scrollHeight;}
const doc=()=>documents[index].doc;
function status(s,on=false){$('connected').classList.toggle('on',on);$('connected').replaceChildren(document.createElement('span'),document.createTextNode(' '+s));}
function msg(s,err=false){$('validation').hidden=false;$('validation').className=err?'error':'';$('validation').textContent=s;}
function saveLocal(){try{localStorage.setItem('radios-usb-v1',JSON.stringify({documents,index}));}catch(e){log('Não foi possível guardar automaticamente: '+e.message);}}
try{let stored=JSON.parse(localStorage.getItem('radios-usb-v1')||'null');if(stored?.documents?.length&&stored.documents.every(x=>Array.isArray(x.doc?.rows)&&Array.isArray(x.doc?.header))){documents=stored.documents;index=Math.max(0,Math.min(Number(stored.index)||0,documents.length-1));}}catch{}
function option(select,text,value){let o=document.createElement('option');o.textContent=text;o.value=value;select.append(o);}
option($('family'),'Deteção automática','auto');families.forEach((s,i)=>option($('family'),s,s.startsWith('BF-A5')?BF_A5:i));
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
 $('api').textContent=avail?'Disponível':'Indisponível';
 $('connect').disabled=busy||!!transport||!avail;
 $('alternate').hidden=!(navigator.usb&&navigator.serial);$('alternate').disabled=busy||!!transport;
 $('connect').textContent=usbRoute(navigator)==='direct'?'Ligar USB direto':'Ligar / detetar USB';
 $('usbDiagnostic').disabled=busy||!!transport||!navigator.usb;
 $('disconnect').disabled=busy||!transport;
 $('read').disabled=busy||!transport||!['auto','0'].includes($('family').value);
 $('backup').disabled=!radioBackup||busy;
 $('driver').textContent=$('family').value==='auto'?'Identificação a partir do USB e, após confirmação de compatibilidade, do firmware.':$('family').value==='0'?'Leitura experimental · firmware UV-5R legado':'Gestão CSV · driver de rádio ainda pendente';
 if(selectedProfile()===BF_A5)$('driver').textContent='BF-A5 · UHF 400–470 MHz · 16 canais · FM/NFM. Editor CSV disponível; protocolo USB do rádio por validar.';
 $('extractA5').hidden=selectedProfile()!==BF_A5;
 $('family').disabled=busy;
 if(!avail&&!transport)$('cablestatus').textContent='USB indisponível neste navegador. Abre a página HTTPS no Chrome Android ou Chrome/Edge no computador.';
}
$('family').onchange=()=>{try{localStorage.setItem('radios-usb-profile',selectedProfile()===BF_A5?BF_A5:'');}catch{}$('validation').hidden=true;capabilities();};
async function scanUsb(){
 if(busy||transport)return;
 let devices=[];
 try{if(navigator.usb)devices.push(...await navigator.usb.getDevices());}catch{}
 try{if(navigator.serial)devices.push(...(await navigator.serial.getPorts()).filter(p=>USB_IDS[p.getInfo().usbVendorId]));}catch{}
 if(busy||transport)return;
 const known=[...new Set(devices.map(x=>describeUsb(x).summary))];
 if(known.length){$('cablestatus').textContent='USB detetado (acesso já autorizado): '+known.join(' | ')+'. Carrega em Ligar / detetar USB para identificar o rádio.';}
 else if(navigator.usb||navigator.serial)$('cablestatus').textContent='Liga o cabo USB e carrega em Ligar / detetar USB. O navegador pode pedir autorização.';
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
$('compare').onclick=()=>{if(!radioDoc){msg('Lê primeiro um rádio UV-5R compatível.',true);return;}let changes=diff(radioDoc,doc());let changed=changes.filter(x=>x.status!=='Igual');msg(changed.length+' memórias novas ou alteradas. Nenhuma alteração enviada ao rádio.\n'+changed.slice(0,30).map(x=>x.location+' '+x.name+' '+x.frequency+' MHz • '+x.status+' ('+x.changes.join(', ')+')').join('\n'));};
async function connectUsb(alternate=false){
 if(busy||transport)return;busy=true;capabilities();activeHint=null;if($('family').value==='0')$('family').value='auto';identity('Por identificar','A aguardar informação do dispositivo USB.');
 let canProbe=false;
 try{
  const route=usbRoute(navigator,alternate);if(!route)throw Error('USB indisponível');
  const t=await(route==='direct'?UsbTransport.choose():SerialTransport.choose());
  const desc=describeUsb(t.dev||t.port);activeHint=desc.hint;
  $('cablestatus').textContent='USB selecionado: '+desc.summary;
  log('USB: '+desc.summary);
  if(activeHint?.model==='BF-A5'&&selectedProfile()==='auto'){$('family').value=BF_A5;try{localStorage.setItem('radios-usb-profile',BF_A5);}catch{}}
  if(activeHint)identity(activeHint.brand+' '+activeHint.model,'Nome anunciado pelo dispositivo USB; não é uma confirmação do modelo do rádio.');
  else if(selectedProfile()===BF_A5)identity('Baofeng BF-A5 · perfil selecionado','Modelo indicado pelo utilizador, não confirmado por USB; protocolo de leitura pendente.');
  else identity('Modelo por identificar','O USB identifica o cabo/conversor, não o rádio. É necessária uma resposta do rádio.');
  await t.open();transport=t;status('USB ligado',true);
  log('USB ligado. Nenhuma escrita de memória.');
  canProbe=['auto','0'].includes($('family').value)&&(!activeHint||activeHint.model==='UV-5R');
 }catch(e){$('cablestatus').textContent=e.message;log('Ligação USB: '+e.message);status('Desligado');}
 finally{busy=false;capabilities();}
 if(canProbe)await readRadio();
}
$('connect').onclick=()=>connectUsb(false);
$('alternate').onclick=()=>connectUsb(true);
$('usbDiagnostic').onclick=async()=>{if(busy||transport)return;busy=true;capabilities();$('usbReport').textContent='Seleciona apenas o cabo de programação na janela USB. Nenhum comando será enviado.';try{const d=await inspectUsb(navigator);$('usbReport').textContent='Dispositivo encontrado: '+d.summary+' · '+(USB_IDS[d.vid]?'Fabricante USB conhecido.':'Fabricante USB não listado.');log('Diagnóstico USB (descritor apenas): '+d.summary);identity('Cabo identificado','Ainda não foi confirmada a identidade do rádio.');}catch(e){let message=e.name==='NotFoundError'?'Nenhum dispositivo selecionado. Se a janela estava vazia, verifica OTG, cabo de dados e eventual ocupação do USB por outra aplicação.':'Diagnóstico USB: '+e.message;$('usbReport').textContent=message;log(message);}finally{busy=false;capabilities();}};
$('disconnect').onclick=async()=>{busy=true;capabilities();try{await transport?.close();}finally{transport=null;busy=false;status('Desligado');identity('Por identificar','Sessão USB encerrada.');$('cablestatus').textContent='Cabo desligado.';capabilities();log('Ligação encerrada.');}};
async function readRadio(){
 if(!transport||!['auto','0'].includes($('family').value)||busy)return;
 if(!confirm('A identificação automática disponível é experimental para Baofeng UV-5R legado. Confirmas que o rádio pertence a esta família? Não será enviada qualquer escrita de memória. Se for outro modelo, cancela.')){identity(activeHint?activeHint.brand+' '+activeHint.model:'Modelo por identificar','Sem confirmação do protocolo; não foram enviados comandos de clonagem.');return;}
 busy=true;capabilities();$('progress').hidden=false;$('progress').value=0;
 const t=transport;let recognized=false,success=false;
 try{
  const b=await cloneRead(t,(n,total)=>{$('progress').value=n;$('progress').max=total;},info=>{recognized=true;identity(info.brand+' · '+info.model,'Firmware '+info.firmware+' · família detetada; variante/modelo exato não confirmado.');$('family').value='0';log('Identificação por firmware: '+info.firmware);});
  let raw=new Uint8Array(b.identity.length+b.image.length);raw.set(b.identity);raw.set(b.image,b.identity.length);radioBackup=raw;
  radioDoc=decode(b);documents.push({name:'Leitura UV-5R '+b.firmware,doc:structuredClone(radioDoc)});index=documents.length-1;refreshZones();
  log('Leitura concluída • '+radioDoc.rows.length+' canais • '+b.firmware);success=true;
 }catch(e){if(!recognized)identity('Rádio não confirmado','A identificação falhou. Não foi atribuído um modelo por aproximação.');log('Leitura interrompida: '+e.message);msg(e.message,true);}
 finally{await t.close();if(transport===t)transport=null;busy=false;$('progress').hidden=true;status('Sessão encerrada');$('cablestatus').textContent=success?'Leitura concluída. Descarrega o CSV ou guarda a captura BIN. Reinicia o rádio antes de nova sessão.':'Sessão interrompida. Reinicia o rádio antes de nova tentativa.';capabilities();}
}
$('read').onclick=readRadio;
$('backup').onclick=()=>{if(radioBackup)download('radio-backup.bin',radioBackup,'application/octet-stream');};
$('clearlog').onclick=()=>$('log').textContent='Diagnóstico limpo.';
async function onDisconnect(e){
 const active=transport;
 if(active&&(active.dev===e.device||active.port===e.target||active.port===e.port)){await active.close();if(transport===active)transport=null;status('Desligado');identity('Por identificar','Dispositivo USB removido.');capabilities();log('Cabo USB removido.');}
 await scanUsb();
}
navigator.usb?.addEventListener('connect',scanUsb);
navigator.usb?.addEventListener('disconnect',onDisconnect);
navigator.serial?.addEventListener('connect',scanUsb);
navigator.serial?.addEventListener('disconnect',onDisconnect);
refreshZones();capabilities();scanUsb();
