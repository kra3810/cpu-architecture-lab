'use strict';
const {CPU,MACHINES,presets,hex,signed,R,X}=Lab;
const $=id=>document.getElementById(id);
let cpu=null,dirty=false,running=false,activeToken=0,pipelineStart=1,activeDraft=null,previousRegisters=null,registerChanges=new Set(),previousDone=-1,previousCycles=-1;const drafts=new Map();
function el(tag,text,cls){let e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
function config(){let m=MACHINES[$('machine').value],bus=+$('bus').value,lat=+$('lat').value,mhz=+$('mhz').value;if(![8,16,32].includes(bus)||!Number.isInteger(lat)||lat<1||lat>100||!Number.isFinite(mhz)||mhz<0.01||mhz>200)throw Error('Invalid clock or bus configuration');return {...m,bus,lat,mhz,pref:!m.pipe&&m.isa==='x86'&&$('pref').checked}}
function status(t,err=false){$('status').textContent=t;$('status').className=err?'error':t.startsWith('Halted')?'complete':dirty?'pending':''}
function reset(){activeToken++;running=false;pipelineStart=1;previousRegisters=null;registerChanges=new Set();previousDone=-1;previousCycles=-1;$('memError').textContent='';$('log').scrollTop=0;try{cpu=new CPU($('source').value,config());dirty=false;status('Ready — select Run program or a step button.');render()}catch(e){cpu=null;dirty=true;status(e.message,true);render()}}
function saveDraft(){if(activeDraft!==null)drafts.set(activeDraft,$('source').value)}
function loadPreset(restore=false){if(!restore)saveDraft();let m=MACHINES[$('machine').value],n=$('program').selectedIndex;activeDraft=m.isa+':'+n;$('source').value=!restore&&drafts.has(activeDraft)?drafts.get(activeDraft):presets[m.isa][n];drafts.set(activeDraft,$('source').value);reset()}
function selectMachine(){memBase=128;$('memAddress').value='0x80';let m=MACHINES[$('machine').value];$('bus').value=m.bus;$('lat').value=m.lat;$('mhz').value=m.mhz;$('pref').checked=m.pref;$('pref').disabled=m.isa!=='x86';$('phase').textContent=m.pipe?'Step clock':'Step phase';loadPreset()}
function markDirty(){$('runSettings').textContent='Previous run · edited settings/source not yet loaded';if(running){activeToken++;running=false;}dirty=true;status('Changes not loaded. Run or Load / Reset to apply them.');syncControls();}
function render(){let res=$('results');res.replaceChildren();if(!cpu){$('logCount').textContent='';$('chartNav').hidden=true;$('chartWindow').textContent='No valid program loaded';$('runSettings').textContent='No valid run';syncControls();for(let id of ['regs','memory','log','pipeline','listing','control','breakdown'])$(id).textContent='';return}
 let r=cpu.results();if(previousDone!==cpu.done||previousCycles!==cpu.cycles){registerChanges=new Set(previousRegisters?Array.from(cpu.reg).flatMap((v,i)=>v!==previousRegisters[i]?[i]:[]):[]);previousRegisters=Array.from(cpu.reg);previousDone=cpu.done;previousCycles=cpu.cycles}for(let [name,val] of [['Clock cycles',r.cycles],['Instructions done',r.instructions],['Code size',r.size+' B'],['Time',r.time.toFixed(4)+' µs'],['CPI',r.cpi.toFixed(3)],['Demand bus transfers',r.transfers]]){let box=el('div',undefined,'metric');box.append(el('span',name),el('b',val));res.append(box)}
 renderInspect();
 let i=cpu.pending?.i||cpu.pipe?.ID?.i||cpu.pipe?.EX?.i||cpu.pipe?.IF?.i||cpu.asm.code[cpu.pc]||cpu.asm.code.at(-1);let info=i?i.text+'\n'+i.bytes.map(b=>hex(b,2)).join(' '):'';if(cpu.rv&&i){let w=i.bytes.reduce((a,b,k)=>a+(b*2**(8*k)),0)>>>0,bin=(v,n)=>v.toString(2).padStart(n,'0');if(i.op==='lw')info+='\nI-type | imm '+bin(w>>>20,12)+' | rs1 '+bin((w>>>15)&31,5)+' | funct3 '+bin((w>>>12)&7,3)+' | rd '+bin((w>>>7)&31,5)+' | opcode '+bin(w&127,7);else info+='\n32-bit encoding: '+bin(w,32)}
 if(cpu.pending)info+='\nNext phase: '+cpu.pending.phases[cpu.pending.pos]?.name;if(cpu.pipe)info+='\n'+Object.entries(cpu.pipe).map(([k,e])=>k+': '+(e?.i.text||'—')).join('\n');$('control').textContent=info;
 renderLog();
 $('runSettings').textContent=(dirty?'Previous run · edits not loaded · ':'')+(cpu.rv?'RV32':'16-bit x86')+' · '+cpu.cfg.bus+'-bit bus · '+cpu.cfg.lat+' memory clock(s) · '+cpu.cfg.mhz+' MHz'+(!cpu.rv?' · queue '+(cpu.cfg.pref?'on':'off'):'');$('breakdown').textContent=cpu.cfg.pipe&&!cpu.halted?'Pipeline running or paused · '+r.stall+' load-use stall(s) · '+r.flush+' squashed slot(s)':cpu.cfg.pipe?'Retired '+r.instructions+' + fill '+r.fill+' + load-use '+r.stall+' + branch flush '+r.flush+' + other timing / overlap residual '+r.memory+' = '+r.cycles+' clocks':'Sequential phase-based timing';
 syncControls();
 let p=$('pipeline');p.replaceChildren();$('chartNav').hidden=!cpu.cfg.pipe||r.cycles<=120;
 if(!cpu.cfg.pipe)return;
 if(!cpu.trace.length){$('chartWindow').textContent='No clocks yet';p.textContent='Run or step to display pipeline activity.';return}
 pipelineStart=Math.min(pipelineStart,Math.max(1,1+120*Math.floor((r.cycles-1)/120)));
 $('chartWindow').textContent='Clocks '+pipelineStart+'–'+Math.min(r.cycles,pipelineStart+119)+' of '+r.cycles;
 $('chartPrev').disabled=pipelineStart===1;$('chartNext').disabled=pipelineStart+119>=r.cycles;
 let min=Math.max(1,Math.min(pipelineStart,Math.max(1,1+120*Math.floor((r.cycles-1)/120)))),max=Math.min(r.cycles,min+119),rows=cpu.trace.filter(row=>Object.keys(row.stages).some(c=>+c>=min&&+c<=max)),table=el('table'),head=el('tr');head.append(el('th','Instruction'));for(let c=min;c<=max;c++)head.append(el('th',c));table.append(head);
 for(let row of rows){let tr=el('tr');tr.append(el('th',row.instruction+(row.squashed?' [squashed]':'')));for(let c=min;c<=max;c++){let s=row.stages[c]||'';tr.append(el('td',s,s==='STALL'?'stall':s==='FLUSH'?'flush':s.includes('wait')||s.includes('hold')?'wait':s?'stage':''))}table.append(tr)}p.append(table)
}
function step(phase){if(running)return;if(dirty||!cpu){reset();if(!cpu)return}try{if(phase)cpu.stepPhase();else cpu.step();status(cpu.halted?'Halted · execution complete':'Paused — '+cpu.done+' instructions completed');render()}catch(e){status(e.message,true);render()}}
async function run(){if(running)return;if(dirty||!cpu||cpu.halted||cpu.fault){reset();if(!cpu)return}let token=++activeToken;running=true;status('Running…');syncControls();try{while(!cpu.halted&&cpu.done<10000){for(let k=0;k<100&&!cpu.halted&&cpu.done<10000;k++)cpu.step();if(token!==activeToken)return;render();await new Promise(r=>setTimeout(r,0))}if(token!==activeToken)return;if(!cpu.halted)throw Error('Instruction limit reached');status('Halted · execution complete');}catch(e){status(e.message,true)}finally{if(token===activeToken){running=false;render()}}}
function exportRun(){
 if(!cpu||dirty||running||!cpu.halted||cpu.fault){status('Complete a clean run before exporting',true);return}
 const report={model:'Independent educational CPU model',machine:$('machine').value,configuration:cpu.cfg,source:$('source').value,results:cpu.results(),registers:Array.from(cpu.reg),flags:cpu.rv?null:cpu.flags,memory:[...cpu.written].sort((a,b)=>a-b).map(address=>({address,value:cpu.load(address)})),phaseLog:cpu.log,pipeline:cpu.trace};
 const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),a=el('a');a.href=url;a.download='cpu-lab-run.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
$('export').onclick=exportRun;
$('machine').addEventListener('change',selectMachine);$('program').addEventListener('change',()=>loadPreset());$('restore').onclick=()=>loadPreset(true);for(let id of ['bus','lat','mhz','pref','source'])$(id).addEventListener('input',markDirty);$('reset').onclick=reset;$('phase').onclick=()=>step(true);$('step').onclick=()=>step(false);$('run').onclick=()=>{if(cpu&&!dirty&&(cpu.halted||cpu.fault))reset();run()};
let memBase=128;
function tableInto(id,heads,rows){let t=el('table'),h=el('thead'),hr=el('tr');heads.forEach(x=>hr.append(el('th',x)));h.append(hr);t.append(h);let b=el('tbody');for(let row of rows){let tr=el('tr');if(row.current)tr.className='current';row.forEach(x=>tr.append(el('td',x)));b.append(tr)}t.append(b);$(id).replaceChildren(t)}
function renderInspect(){
 const names=cpu.rv?R:X;
 $('regs').replaceChildren();for(let [i,n] of names.entries()){let label=cpu.rv?n.toUpperCase()+'/x'+i:n.toUpperCase(),row=el('div',label.padEnd(cpu.rv?8:4)+hex(cpu.reg[i],cpu.rv?8:4)+'  '+signed(cpu.reg[i],cpu.rv?32:16),registerChanges.has(i)?'changed':'');$('regs').append(row)}
 if(!cpu.rv){$('regs').append(el('div',undefined,'flag-spacer'));let flags=el('div',undefined,'flag-row');for(let [k,v] of Object.entries(cpu.flags))flags.append(el('span',k+'='+String(v??'undefined'),v===1?'flag-set':''));$('regs').append(flags,el('div','IP = '+hex(cpu.asm.code[cpu.pc]?.addr??cpu.asm.size)),el('div','Queue = '+cpu.queue+' B'))}

 if(cpu.rv)memBase-=memBase%4;
 let addresses=new Set();for(let a=memBase;a<=Math.min(65536-cpu.word,memBase+32);a+=cpu.word)addresses.add(a);
 if(memBase===128){for(let d of cpu.asm.data)d.values.forEach((_,i)=>addresses.add(d.addr+i*cpu.word));for(let a of cpu.written||[])addresses.add(a)}
 $('memory').replaceChildren();for(let a of [...addresses].sort((a,b)=>a-b).slice(0,256)){let v=cpu.load(a),written=cpu.runtimeWritten.has(a);let row=el('div','0x'+hex(a)+'  '+hex(v,cpu.rv?8:4)+'  '+signed(v,cpu.rv?32:16),written?'written':'');if(written)row.title='Address written during execution';$('memory').append(row)}

 let codePane=$('listing'),codeScroll=codePane.scrollTop;$('listing').replaceChildren();for(let [k,i] of cpu.asm.code.entries())$('listing').append(el('div',hex(i.addr)+'  '+i.bytes.map(b=>hex(b,2)).join(' ').padEnd(16)+' '+i.text,(cpu.cfg.pipe?i===(cpu.pipe?.ID?.i||cpu.pipe?.EX?.i||cpu.asm.code[cpu.pc]):k===cpu.pc)&&!cpu.halted?'current':''));codePane.scrollTop=codeScroll;let current=codePane.querySelector('.current');if(current&&(current.offsetTop-codePane.offsetTop<codePane.scrollTop||current.offsetTop-codePane.offsetTop+current.offsetHeight>codePane.scrollTop+codePane.clientHeight)){codePane.scrollTop=current.offsetTop-codePane.offsetTop-12}
}
function renderLog(){if(!cpu){$('logCount').textContent='';return;}let pane=$('log'),atBottom=pane.scrollHeight-pane.scrollTop-pane.clientHeight<45;let q=$('logFilter').value.trim().toLowerCase(),rows=cpu.log.filter(l=>l.instruction.toLowerCase().includes(q));$('logClear').hidden=!q;$('logCount').textContent=rows.length+' entries'+(rows.length>2000?' · showing latest 2,000':'');pane.textContent=rows.slice(-2000).map(l=>String(l.cycle).padStart(6)+'  '+l.instruction.padEnd(26)+'  '+l.phase+'  +'+l.clocks).join('\n');if(!rows.length)pane.textContent=q?'No matching instructions. Clear the filter to see all entries.':'Run or step to view the execution trace.';if(atBottom&&!q)pane.scrollTop=pane.scrollHeight}
function syncControls(){
 let m=MACHINES[$('machine').value];$('prefLabel').hidden=m.isa!=='x86';$('pipePanel').hidden=!m.pipe;
 $('stepHelp').textContent=m.pipe?'Step clock: advance one pipeline clock. Step instruction: retire one instruction.':'Step phase: observe one phase. Step instruction: execute one complete instruction.';$('phase').title=m.pipe?'Advance one pipeline clock':'Advance one execution phase';$('pause').hidden=!running;$('run').disabled=running;for(let id of ['step','phase'])$(id).disabled=running||!!(cpu&&!dirty&&(cpu.halted||cpu.fault));
 $('run').textContent=cpu&&!dirty&&cpu.halted?'Run again':'Run program';$('memGo').disabled=!cpu;$('memHome').hidden=memBase===128;$('memHome').disabled=!cpu;$('logLatest').disabled=!cpu||!cpu.log.length;$('export').disabled=!cpu||dirty||running||!cpu.halted||!!cpu.fault;
}
$('chartPrev').onclick=()=>{pipelineStart=Math.max(1,pipelineStart-120);render();$('pipeline').scrollLeft=0};
$('chartNext').onclick=()=>{pipelineStart+=120;render();$('pipeline').scrollLeft=0};
$('pause').onclick=()=>{activeToken++;running=false;status('Paused');render()};
function goMem(a){if(!cpu)return;if(!Number.isInteger(a)||a<0||a+cpu.word>65536||(cpu.rv&&a%4)){ $('memError').textContent=cpu.rv?'Enter a valid address divisible by 4 (for example 0x90).':'Enter a valid word address from 0 to 65534.';return }memBase=a;$('memAddress').value='0x'+hex(a);$('memError').textContent='';renderInspect();syncControls()}
$('memGo').onclick=()=>{let v=$('memAddress').value.trim();goMem(/^[0-9a-f]+h$/i.test(v)?parseInt(v,16):v?Number(v):NaN)};
$('memAddress').onkeydown=e=>{if(e.key==='Enter')$('memGo').click()};
$('memHome').onclick=()=>goMem(128);$('logClear').onclick=()=>{$('logFilter').value='';renderLog()};$('logFilter').oninput=()=>{$('log').scrollTop=0;renderLog()};$('logLatest').onclick=()=>{$('log').scrollTop=$('log').scrollHeight};
$('source').onkeydown=e=>{if(e.key==='Tab'){e.preventDefault();let t=e.target;t.setRangeText('    ',t.selectionStart,t.selectionEnd,'end');markDirty()}};
selectMachine();
