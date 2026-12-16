(function(root){
'use strict';
const MACHINES={
 'Intel 8086':{isa:'x86',bus:16,lat:4,mhz:5,pref:true},
 'Intel 8088':{isa:'x86',bus:8,lat:4,mhz:4.77,pref:true},
 'Simple RISC':{isa:'rv',bus:32,lat:1,mhz:50,pref:false},
 'Pipelined RISC-V':{isa:'rv',bus:32,lat:1,mhz:160,pref:false,pipe:true},
 'Tiny RISC-V':{isa:'rv',bus:32,lat:1,mhz:24,pref:false,noM:true}
};
const X=['ax','cx','dx','bx','sp','bp','si','di'], R=['zero','ra','sp','gp','tp','t0','t1','t2','s0','s1','a0','a1','a2','a3','a4','a5','a6','a7','s2','s3','s4','s5','s6','s7','s8','s9','s10','s11','t3','t4','t5','t6'];
function fail(m){throw Error(m)}
function num(s){s=String(s).trim().toLowerCase();if(/^-?[0-9a-f]+h$/.test(s))return parseInt(s.slice(0,-1),16);if(/^-?(?:0x[0-9a-f]+|\d+)$/.test(s))return s.startsWith('-0x')?-parseInt(s.slice(3),16):Number(s);fail('Invalid number: '+s)}
const hex=(n,w=4)=>(n>>>0).toString(16).toUpperCase().padStart(w,'0');
const signed=(n,b)=>b===16?(n<<16)>>16:n|0;
const bytes=(n,len)=>Array.from({length:len},(_,i)=>(n>>>(8*i))&255);
const rr=s=>{s=s.toLowerCase();let i=s==='fp'?8:/^x\d+$/.test(s)?Number(s.slice(1)):R.indexOf(s);if(i<0||i>31)fail('Invalid register: '+s);return i};
const xr=s=>{let i=X.indexOf(s.toLowerCase());if(i<0)fail('Invalid 8086 register: '+s);return i};
const isreg=s=>X.includes(s.toLowerCase()), ismem=s=>/^\[.+\]$/.test(s);
function range(n,lo,hi){if(!Number.isSafeInteger(n)||n<lo||n>hi)fail('Immediate out of range: '+n);return n}
function xmem(s){
 if(typeof s!=='string'||!ismem(s))fail('Expected a bracketed memory operand: '+s);
 const v=s.slice(1,-1).trim().toLowerCase().replace(/\s/g,'');
 const forms={'bx+si':0,'bx+di':1,'bp+si':2,'bp+di':3,si:4,di:5,bp:6,bx:7};
 if(/^(?:0x[0-9a-f]+|[0-9a-f]+h|\d+)$/.test(v)){let d=range(num(v),0,65535);return {rm:6,mod:0,extra:bytes(d,2),regs:[],disp:d}}
 let m=v.match(/^(bx\+si|bx\+di|bp\+si|bp\+di|si\+bx|di\+bx|si\+bp|di\+bp|bx|bp|si|di)(?:([+-])(.+))?$/);
 if(!m)fail('Unsupported 8086 effective address: '+s);
 let regs=m[1].split('+'),key=regs.length===2&&['si','di'].includes(regs[0])?regs.slice().reverse().join('+'):m[1];
 let d=m[2]?num(m[3])*(m[2]==='-'?-1:1):0;
 range(d,-32768,65535);let canonical=(d<<16)>>16;
 let mod=canonical===0&&key!=='bp'?0:canonical>=-128&&canonical<=127?1:2;
 return {rm:forms[key],mod,extra:mod?bytes(canonical,mod===1?1:2):[],regs,disp:canonical}
}
function modrm(s,r){if(isreg(s))return [0xc0|(r<<3)|xr(s)];let m=xmem(s);return [(m.mod<<6)|(r<<3)|m.rm,...m.extra]}
function xencode(i,labels){let [a,b]=i.args,o=i.op;
 if(o==='hlt'||o==='nop')return [o==='hlt'?0xf4:0x90];
 if(['loop','jmp','jge','jnc','jc','jz','jnz','jl','jg','jle','ja','jb','jae','jbe','je','jne'].includes(o)){let k={loop:0xe2,jmp:0xeb,jge:0x7d,jnc:0x73,jc:0x72,jz:0x74,jnz:0x75,jl:0x7c,jg:0x7f,jle:0x7e,ja:0x77,jb:0x72,jae:0x73,jbe:0x76,je:0x74,jne:0x75}[o];let d=labels?range((labels[a]?.addr??fail('Unknown label: '+a))-i.addr-2,-128,127):0;return [k,d&255]}
 if(o==='mul')return [0xf7,...modrm(a,4)];
 if(o==='inc'||o==='dec')return [ (o==='inc'?0x40:0x48)+xr(a)];
 if(o==='mov'){
 if(isreg(a)&&!isreg(b)&&!ismem(b))return [0xb8+xr(a),...bytes(range(num(b),-32768,65535),2)];
 if(a==='ax'&&ismem(b)&&xmem(b).regs.length===0)return [0xa1,...xmem(b).extra];
 if(b==='ax'&&ismem(a)&&xmem(a).regs.length===0)return [0xa3,...xmem(a).extra];
 if(isreg(a))return [0x8b,...modrm(b,xr(a))];if(isreg(b))return [0x89,...modrm(a,xr(b))];return [0xc7,...modrm(a,0),...bytes(range(num(b),-32768,65535),2)]}
 if(['add','sub','cmp','xor','and','or'].includes(o)){let base={add:0,sub:0x28,cmp:0x38,xor:0x30,and:0x20,or:8}[o];if(!isreg(b)&&!ismem(b)){let n=range(num(b),-32768,65535),ext={add:0,or:1,and:4,sub:5,xor:6,cmp:7}[o];if(n>=-128&&n<=127)return [0x83,...modrm(a,ext),n&255];if(a==='ax')return [base+5,...bytes(n,2)];return [0x81,...modrm(a,ext),...bytes(n,2)]}if(isreg(a))return [base+3,...modrm(b,xr(a))];return [base+1,...modrm(a,xr(b))]}
 fail('Unsupported 8086 instruction: '+o)}
function rvMem(s){let m=s.match(/^(.+?)\(([^)]+)\)$/);if(!m)fail('Expected offset(register): '+s);return [range(num(m[1]),-2048,2047),rr(m[2])]}
function rencode(i,labels){let [a,b,c]=i.args,o=i.op;const I=(imm,s,f,d,op)=>((imm&4095)<<20)|(s<<15)|(f<<12)|(d<<7)|op;
 if(o==='halt'||o==='hlt'||o==='ebreak')return 0x00100073;
 if(o==='nop')return 0x13;
 if(o==='lui')return (range(num(b),-524288,1048575)<<12)|(rr(a)<<7)|0x37;
 if(o==='lw'){let [v,s]=rvMem(b);return I(v,s,2,rr(a),3)}
 if(o==='sw'){let [v,s]=rvMem(b);return ((v&0xfe0)<<20)|(rr(a)<<20)|(s<<15)|(2<<12)|((v&31)<<7)|0x23}
 let rf={add:[0,0],sub:[32,0],sll:[0,1],slt:[0,2],sltu:[0,3],xor:[0,4],srl:[0,5],sra:[32,5],or:[0,6],and:[0,7],mul:[1,0]};
 if(o in rf){let [f3,f]=[rf[o][1],rf[o][0]];return (f<<25)|(rr(c)<<20)|(rr(b)<<15)|(f3<<12)|(rr(a)<<7)|0x33}
 let im={addi:0,slti:2,sltiu:3,xori:4,ori:6,andi:7,slli:1,srli:5,srai:5};if(o in im){let n=['slli','srli','srai'].includes(o)?range(num(c),0,31):range(num(c),-2048,2047);if(o==='srai')n|=0x400;return I(n,rr(b),im[o],rr(a),0x13)}
 const target=l=>labels?((labels[l]?.addr??fail('Unknown label: '+l))-i.addr):0;
 let bf={beq:0,bne:1,blt:4,bge:5,bltu:6,bgeu:7};if(o in bf){let v=range(target(c),-4096,4094);return ((v&4096)<<19)|((v&0x7e0)<<20)|(rr(b)<<20)|(rr(a)<<15)|(bf[o]<<12)|((v&30)<<7)|((v&2048)>>4)|0x63}
 if(o==='jal'){let v=range(target(b),-1048576,1048574);return ((v&0x100000)<<11)|((v&0x7fe)<<20)|((v&0x800)<<9)|(v&0xff000)|(rr(a)<<7)|0x6f}
 fail('Unsupported RISC-V instruction: '+o)}
function validate(i,isa){
 const o=i.op,a=i.args;
 const counts=isa==='x86'?{hlt:0,nop:0,mov:2,add:2,sub:2,cmp:2,xor:2,and:2,or:2,mul:1,inc:1,dec:1,loop:1,jmp:1,jge:1,jnc:1,jc:1,jz:1,jnz:1,jl:1,jg:1,jle:1,ja:1,jb:1,jae:1,jbe:1,je:1,jne:1}:{halt:0,hlt:0,ebreak:0,nop:0,lui:2,lw:2,sw:2,jal:2,add:3,sub:3,sll:3,slt:3,sltu:3,xor:3,srl:3,sra:3,or:3,and:3,mul:3,addi:3,slti:3,sltiu:3,xori:3,ori:3,andi:3,slli:3,srli:3,srai:3,beq:3,bne:3,blt:3,bge:3,bltu:3,bgeu:3};
 if(!Object.hasOwn(counts,o))fail('Unsupported instruction: '+o);
 if(a.length!==counts[o])fail(o.toUpperCase()+' expects '+counts[o]+' operand(s)');
 if(isa==='x86'&&a.length===2){
  if(!isreg(a[0])&&!ismem(a[0]))fail('Destination must be register or memory');
  if(ismem(a[0])&&ismem(a[1]))fail('Two memory operands are not supported');
 }
}
function assemble(src,isa){let code=[],labels=Object.create(null),data=[],addr=0;let emit=(op,args,line)=>{let i={op,args,line,addr,text:op+' '+args.join(', ')};validate(i,isa);i.size=isa==='x86'?xencode(i,null).length:4;code.push(i);addr+=i.size};
 for(let [l,raw] of src.split(/\r?\n/).entries()){try{let line=raw.replace(/;.*/,'').replace(/#.*/,'').trim().toLowerCase();if(!line)continue;let d=line.match(/^\.data\s+([^:]+):\s*(.*)$/);if(d){data.push({addr:num(d[1]),values:d[2].split(',').map(v=>range(num(v),isa==='x86'?-32768:-2147483648,isa==='x86'?65535:4294967295))});continue}
 let lab=line.match(/^([a-z_][\w]*):\s*(.*)$/);if(lab){if(labels[lab[1]])fail('Duplicate label');labels[lab[1]]={index:code.length,addr};line=lab[2];if(!line)continue}
 let [op,...rest]=line.split(/\s+/),operandText=rest.join(' ').trim(),args=operandText?operandText.split(',').map(x=>x.trim()):[];if(args.some(x=>!x))fail('Empty operand');
 if(isa==='rv'){if(op==='li'){if(args.length!==2)fail('LI expects 2 operands');let n=range(num(args[1]),-2147483648,4294967295)|0;if(n>=-2048&&n<=2047)emit('addi',[args[0],'zero',String(n)],l+1);else{let hi=(n+2048)>>12;emit('lui',[args[0],String(hi)],l+1);if((n<<20)>>20)emit('addi',[args[0],args[0],String((n<<20)>>20)],l+1)}continue}if(op==='mv'){if(args.length!==2)fail('MV expects 2 operands');op='addi';args=[...args,'0']}if(op==='j'){if(args.length!==1)fail('J expects 1 operand');op='jal';args=['zero',args[0]]}if(op==='bnez'||op==='beqz'){if(args.length!==2)fail('Branch expects 2 operands');op=op==='bnez'?'bne':'beq';args=[args[0],'zero',args[1]]}}
 emit(op,args,l+1);
 }catch(e){fail('Line '+(l+1)+': '+e.message)}}
 for(let i of code){try{i.bytes=isa==='x86'?xencode(i,labels):bytes(rencode(i,labels),4)}catch(e){fail('Line '+i.line+': '+e.message)}}return {code,labels,data,size:addr}}
const presets={
 x86:[
 '.data 80h: 12, 23, 34, 45\nmov si, 80h\nmov cx, 4\nmov ax, 0\nagain:\nadd ax, [si]\nadd si, 2\nloop again\nmov [90h], ax\nhlt',
 'mov ax, 7fffh\nadd ax, 1\nhlt',
 '.data 80h: 12, 50\nmov ax, [80h]\ncmp ax, [82h]\njge done\nmov ax, [82h]\ndone:\nmov [84h], ax\nhlt',
 'mov ax, 0\nmov bx, 12\nmov cx, 10\nagain:\nadd ax, bx\nloop again\nmov [90h], ax\nhlt',
 'mov ax, 12\nmov bx, 10\nmul bx\nmov [90h], ax\nhlt'
 ],
 rv:[
 '.data 0x80: 12, 23, 34, 45\nli a0, 0x80\nli t0, 0\nli t1, 4\nagain:\nlw t2, 0(a0)\nadd t0, t0, t2\naddi a0, a0, 4\naddi t1, t1, -1\nbne t1, zero, again\nsw t0, 0x90(zero)\nhalt',
 'li t0, 2147483647\naddi t0, t0, 1\nslt t1, t0, zero\nhalt',
 '.data 0x80: 12, 50\nlw t0, 0x80(zero)\nlw t1, 0x84(zero)\nbge t0, t1, done\nmv t0, t1\ndone:\nsw t0, 0x88(zero)\nhalt',
 'li t0, 0\nli t1, 12\nli t2, 10\nagain:\nadd t0, t0, t1\naddi t2, t2, -1\nbne t2, zero, again\nsw t0, 0x90(zero)\nhalt',
 'li t0, 12\nli t1, 10\nmul t0, t0, t1\nsw t0, 0x90(zero)\nhalt'
 ]};
class CPU{
 constructor(src,config){if(!config||!['x86','rv'].includes(config.isa)||(config.pipe&&config.isa!=='rv')||![8,16,32].includes(config.bus)||!Number.isInteger(config.lat)||config.lat<1||config.lat>100||!Number.isFinite(config.mhz)||config.mhz<0.01||config.mhz>200)fail('Invalid machine configuration');this.cfg={...config};this.rv=config.isa==='rv';this.word=this.rv?4:2;this.asm=assemble(src,config.isa);this.mem=new Uint8Array(65536);this.reg=new Uint32Array(this.rv?32:8);this.flags={CF:0,ZF:0,SF:0,OF:0};this.pc=0;this.cycles=0;this.done=0;this.halted=false;this.log=[];this.trace=[];this.queue=0;this.pending=null;this.transfers=0;this.written=new Set();this.runtimeWritten=new Set();this.loadingData=true;this.stats={fill:0,stall:0,flush:0,memory:0};for(let d of this.asm.data)d.values.forEach((v,k)=>this.store(d.addr+k*this.word,v));this.loadingData=false}
 check(a){if(!Number.isInteger(a)||a<0||a+this.word>this.mem.length)fail('Memory access out of range at 0x'+hex(a));if(this.rv&&a%4)fail('Misaligned word access at 0x'+hex(a))}
 load(a){this.check(a);let n=0;for(let j=0;j<this.word;j++)n|=this.mem[a+j]<<(8*j);return n>>>0}
 store(a,v){this.check(a);this.written.add(a);if(!this.loadingData)this.runtimeWritten.add(a);for(let j=0;j<this.word;j++)this.mem[a+j]=(v>>>(8*j))&255}
 get(s){return this.reg[this.rv?rr(s):xr(s)]}
 set(s,v){let k=this.rv?rr(s):xr(s);if(this.rv&&k===0)return;this.reg[k]=this.rv?v>>>0:v&65535}
 address(s){if(this.rv){let [off,r]=rvMem(s);return (this.reg[r]+off)>>>0}let m=xmem(s);return (m.regs.reduce((a,r)=>a+this.get(r),m.disp))&65535}
 read(s){return ismem(s)?this.load(this.address(s)):isreg(s)?this.get(s):num(s)}
 write(s,v){ismem(s)?this.store(this.address(s),v):this.set(s,v)}
 alu(a,b,sub=false,logical=false){let res=(sub?a-b:a+b)&65535;this.flags={CF:logical?0:sub?+(a<b):+(a+b>65535),ZF:+(res===0),SF:+!!(res&32768),OF:logical?0:+!!((sub?(a^b):( ~(a^b)))&(a^res)&32768)};return res}
 execute(i){let [a,b,c]=i.args,o=i.op,next=this.pc+1,taken=false;const jump=l=>{next=this.asm.labels[l].index;taken=true};
 if(this.rv){let g=x=>this.get(x),w=(x,v)=>this.set(x,v),s=x=>g(x)|0;
 if(['halt','hlt','ebreak'].includes(o))this.halted=true;
 else if(o==='nop'){}
 else if(o==='lui')w(a,num(b)<<12);
 else if(o==='lw')w(a,this.load(this.address(b)));
 else if(o==='sw')this.store(this.address(b),g(a));
 else if(o==='jal'){w(a,i.addr+4);jump(b)}
 else if(['beq','bne','blt','bge','bltu','bgeu'].includes(o)){if({beq:g(a)===g(b),bne:g(a)!==g(b),blt:s(a)<s(b),bge:s(a)>=s(b),bltu:g(a)<g(b),bgeu:g(a)>=g(b)}[o])jump(c)}
 else if(o==='mul'){if(this.cfg.noM)fail('Illegal instruction: MUL requires the RISC-V M extension');w(a,Math.imul(g(b),g(c)))}
 else {let imm=['addi','slti','sltiu','xori','ori','andi','slli','srli','srai'].includes(o),u=g(b),v=imm?num(c):g(c);let value={add:()=>u+v,addi:()=>u+v,sub:()=>u-v,slt:()=>+((u|0)<(v|0)),slti:()=>+((u|0)<(v|0)),sltu:()=>+(u<(v>>>0)),sltiu:()=>+(u<(v>>>0)),xor:()=>u^v,xori:()=>u^v,and:()=>u&v,andi:()=>u&v,or:()=>u|v,ori:()=>u|v,sll:()=>u<<(v&31),slli:()=>u<<(v&31),srl:()=>u>>>(v&31),srli:()=>u>>>(v&31),sra:()=>u>>(v&31),srai:()=>u>>(v&31)}[o];if(!value)fail('Unsupported instruction '+o);w(a,value())}
 }else{let r=x=>this.read(x)&65535,w=(x,v)=>this.write(x,v),f=this.flags;
 if(o==='hlt')this.halted=true;else if(o==='nop'){}else if(o==='mov')w(a,this.read(b));
 else if(['add','sub','cmp'].includes(o)){let z=this.alu(r(a),r(b),o!=='add');if(o!=='cmp')w(a,z)}
 else if(['xor','and','or'].includes(o)){let z=o==='xor'?r(a)^r(b):o==='and'?r(a)&r(b):r(a)|r(b);w(a,this.alu(z,0,false,true))}
 else if(o==='inc'||o==='dec'){let cf=f.CF;w(a,this.alu(r(a),1,o==='dec'));this.flags.CF=cf}
 else if(o==='mul'){let v=this.get('ax')*r(a);this.set('ax',v);this.set('dx',Math.floor(v/65536));this.flags.CF=this.flags.OF=+(this.get('dx')!==0);this.flags.ZF=this.flags.SF=null}
 else if(o==='loop'){this.set('cx',this.get('cx')-1);if(this.get('cx'))jump(a)}
 else {let cond={jmp:true,jge:f.SF===f.OF,jl:f.SF!==f.OF,jnc:!f.CF,jae:!f.CF,jc:f.CF,jb:f.CF,jz:f.ZF,je:f.ZF,jnz:!f.ZF,jne:!f.ZF,jg:!f.ZF&&f.SF===f.OF,jle:f.ZF||f.SF!==f.OF,ja:!f.CF&&!f.ZF,jbe:f.CF||f.ZF}[o];if(cond===undefined)fail('Unknown branch '+o);if(cond)jump(a)}
 }this.pc=next;return taken}
 transfer(n,a=0){let width=this.cfg.bus/8;return n?Math.ceil((a%width+n)/width):0}
 begin(){if(this.halted)return false;let i=this.asm.code[this.pc];if(!i){fail('Program ended without halt')}let {lat,pref,pipe}=this.cfg;let phases=[],push=(name,c,t=0)=>phases.push({name,c,t});
 if(!pipe){let need=i.size;if(pref&&!this.rv){let used=Math.min(this.queue,need);need-=used;this.queue-=used}let fetch=this.transfer(need);push('Fetch',fetch*lat,fetch);if(pref&&!this.rv)this.queue=Math.min(this.cfg.bus===8?4:6,this.queue+fetch*this.cfg.bus/8-need);push('Decode',1);
 let mem=this.rv?['lw','sw'].includes(i.op):i.args.some(ismem),write=this.rv?i.op==='sw':ismem(i.args[0]||'')&&!['cmp','mul'].includes(i.op);
 if(mem){push('Address',1);if(!write||i.op!=='mov'&&i.op!=='sw'){let n=this.transfer(this.word,this.address(this.rv?i.args[1]:i.args.find(ismem)));push('Memory read',n*lat,n)}}
 push('Execute',!this.rv&&i.op==='mul'?128:1);if(write){let n=this.transfer(this.word,this.address(this.rv?i.args[1]:i.args[0]));push('Memory write',n*lat,n)}else push('Write back',1);
 }else push('Pipeline retire',0);
 this.pending={i,phases,pos:0};return true}
 _advance(){if(this.cfg.pipe)return this.tickPipe();if(!this.pending&&!this.begin())return false;let p=this.pending,phase=p.phases[p.pos++],i=p.i;this.cycles+=phase.c;this.transfers+=phase.t;if(!this.cfg.pipe)this.log.push({instruction:i.text,phase:phase.name,clocks:phase.c,cycle:this.cycles});if(this.cfg.pref&&!this.rv&&!phase.t&&phase.name!=='Fetch'){let cap=this.cfg.bus===8?4:6;this.prefBudget=(this.prefBudget||0)+phase.c;while(this.prefBudget>=this.cfg.lat){this.prefBudget-=this.cfg.lat;if(this.queue<cap)this.queue=Math.min(cap,this.queue+this.cfg.bus/8)}}
 if(p.pos===p.phases.length){let taken=this.execute(i);this.done++;if(taken&&!this.rv&&this.cfg.pref){this.queue=0;this.prefBudget=0}this.pending=null}return true}

 stepPhase(){if(this.fault)fail(this.fault);try{return this._advance()}catch(e){this.fault=e.message;throw e}}
 step(){if(this.halted)return;let n=this.done,guard=0;do{this.stepPhase();if(++guard>10000)fail('Clock step limit reached')}while(!this.halted&&(this.cfg.pipe?this.done===n:this.pending))}
 run(limit=10000){while(!this.halted&&this.done<limit)this.step();if(!this.halted)fail('Instruction limit reached; possible infinite loop');return this}
 results(){return {cycles:this.cycles,instructions:this.done,size:this.asm.size,time:this.cycles/this.cfg.mhz,cpi:this.done?this.cycles/this.done:0,transfers:this.transfers,...this.stats}}
}

// Clock-driven, in-order five-stage RV32 pipeline. Separate instruction/data ports;
// no branch prediction beyond sequential fetch. ALU/MEM forwarding to EX.
function rvSources(i){
 const [a,b,c]=i.args,o=i.op;
 if(o==='lw')return [rvMem(b)[1]];
 if(o==='sw')return [rr(a),rvMem(b)[1]];
 if(['beq','bne','blt','bge','bltu','bgeu'].includes(o))return [rr(a),rr(b)];
 if(['halt','hlt','ebreak','nop','lui','jal'].includes(o))return [];
 return ['addi','slti','sltiu','xori','ori','andi','slli','srli','srai'].includes(o)?[rr(b)]:[rr(b),rr(c)]
}
CPU.prototype.fetchPipe=function(){
 if(this.pipe.IF||this.fetchStopped||this.fetchPC>=this.asm.code.length)return;
 const i=this.asm.code[this.fetchPC++],row={instruction:i.text,op:i.op,start:this.cycles+1,stages:{},squashed:false};
 const f={i,row,remaining:this.transfer(4)*this.cfg.lat,rd:0,value:0,mem:0,addr:0};
 this.pipe.IF=f;this.trace.push(row)
};
CPU.prototype.evalPipe=function(e,forward){
 const [a,b,c]=e.i.args,o=e.i.op,g=s=>forward(rr(s)),s=x=>g(x)|0;
 const w=(x,v)=>{e.rd=rr(x);e.value=v>>>0};const addr=x=>{let [off,r]=rvMem(x);return (forward(r)+off)>>>0};
 if(['halt','hlt','ebreak'].includes(o)){e.stop=true;return}
 if(o==='nop')return;
 if(o==='lui'){w(a,num(b)<<12);return}
 if(o==='lw'){e.rd=rr(a);e.addr=addr(b);e.mem=this.transfer(4,e.addr)*this.cfg.lat;return}
 if(o==='sw'){e.addr=addr(b);e.value=g(a);e.mem=this.transfer(4,e.addr)*this.cfg.lat;return}
 if(o==='jal'){w(a,e.i.addr+4);e.target=this.asm.labels[b].index;return}
 if(['beq','bne','blt','bge','bltu','bgeu'].includes(o)){
 if({beq:g(a)===g(b),bne:g(a)!==g(b),blt:s(a)<s(b),bge:s(a)>=s(b),bltu:g(a)<g(b),bgeu:g(a)>=g(b)}[o])e.target=this.asm.labels[c].index;return}
 const imm=['addi','slti','sltiu','xori','ori','andi','slli','srli','srai'].includes(o),u=g(b),v=imm?num(c):g(c);
 const f={add:()=>u+v,addi:()=>u+v,sub:()=>u-v,mul:()=>Math.imul(u,v),slt:()=>+((u|0)<(v|0)),slti:()=>+((u|0)<(v|0)),sltu:()=>+(u<(v>>>0)),sltiu:()=>+(u<(v>>>0)),xor:()=>u^v,xori:()=>u^v,and:()=>u&v,andi:()=>u&v,or:()=>u|v,ori:()=>u|v,sll:()=>u<<(v&31),slli:()=>u<<(v&31),srl:()=>u>>>(v&31),srli:()=>u>>>(v&31),sra:()=>u>>(v&31),srai:()=>u>>(v&31)}[o];
 if(!f)fail('Unsupported instruction '+o);if(o==='mul'&&this.cfg.noM)fail('Illegal instruction: MUL requires the RISC-V M extension');w(a,f())
};
CPU.prototype.tickPipe=function(){
 if(this.halted)return false;
 if(!this.pipe){this.pipe={IF:null,ID:null,EX:null,MEM:null,WB:null};this.fetchPC=0;this.fetchStopped=false;this.stats.fill=4}
 const p=this.pipe;
 this.fetchPipe();
 if(Object.values(p).every(x=>!x))fail('Program ended without halt');
 const clock=++this.cycles,old={...p};
 for(const [stage,e] of Object.entries(old))if(e)e.row.stages[clock]=stage;
 const note=(e,phase)=>this.log.push({instruction:e.i.text,phase,clocks:1,cycle:clock});
 if(old.WB){
 const e=old.WB;if(e.rd)this.reg[e.rd]=e.value>>>0;this.done++;this.pc=e.target??(this.asm.code.indexOf(e.i)+1);note(e,'WB / retire');p.WB=null;
 if(e.stop){this.halted=true;this.stats.memory=this.cycles-this.done-4-this.stats.stall-this.stats.flush;return true}
 }
 if(old.MEM){let e=old.MEM;if(e.mem>0)e.mem--;
 if(e.mem===0){if(e.i.op==='lw'){e.value=this.load(e.addr);this.transfers+=this.transfer(4,e.addr)}else if(e.i.op==='sw'){this.store(e.addr,e.value);this.transfers+=this.transfer(4,e.addr)}p.WB=e;p.MEM=null}
 else{e.row.stages[clock]='MEM wait';note(e,'Memory wait')}
 }
 let redirected=false;
 if(old.EX&&!p.MEM){let e=old.EX;
 const forward=r=>r===0?0:old.MEM&&old.MEM.rd===r&&old.MEM.mem===0?old.MEM.value:this.reg[r];
 this.evalPipe(e,forward);p.MEM=e;p.EX=null;
 if(e.target!==undefined||e.stop){
  redirected=true;for(const k of ['ID','IF'])if(old[k]){old[k].row.stages[clock]='FLUSH';old[k].row.squashed=true}
  p.ID=p.IF=null;if(e.stop)this.fetchStopped=true;else{this.fetchPC=e.target;this.stats.flush+=Number(!!old.ID)+Number(!!old.IF);note(e,'Taken branch / redirect')}
 }
 }else if(old.EX){old.EX.row.stages[clock]='EX wait'}
 if(!redirected){
  if(old.ID&&!p.EX){let e=old.ID,load=old.EX?.i.op==='lw'&&rr(old.EX.i.args[0])!==0&&rvSources(e.i).includes(rr(old.EX.i.args[0]));
   if(load){e.row.stages[clock]='STALL';this.stats.stall++;note(e,'Load-use hazard: ID held')}
   else {p.EX=e;p.ID=null}
  }else if(old.ID){old.ID.row.stages[clock]='ID wait'}
  if(old.IF){let e=old.IF;if(e.remaining>0){e.remaining--;if(e.remaining===0)this.transfers+=this.transfer(4)}
   if(e.remaining===0&&!p.ID){p.ID=e;p.IF=null}else if(e.remaining>0)e.row.stages[clock]='IF wait';else e.row.stages[clock]='IF hold'
  }
 }
 this.fetchPipe();
 this.stats.memory=Math.max(0,this.cycles-this.done-4-this.stats.stall-this.stats.flush);
 return true
};

const api={CPU,MACHINES,presets,assemble,hex,signed,R,X};if(typeof module!=='undefined')module.exports=api;else root.Lab=api;
})(globalThis);