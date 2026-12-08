const COL={ctl:'#FFAB19',var:'#FF8C1A',look:'#9966FF',op:'#59C059',fn:'#FF6680',ev:'#FFBF00',sense:'#5CB1D6',gray:'#8a8f98'};
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const pill=(t,c)=>`<span class="rep" style="--c:${c}">${esc(t)}</span>`;

/* ---------- low-level scanning helpers ---------- */
function scan(s,cb){let d=0,q=null;for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='\\'){i++;continue}if(c===q)q=null;continue}
  if(c==='"'||c==="'"){q=c;continue}
  if('([{'.includes(c)){d++;continue}
  if(')]}'.includes(c)){d--;continue}
  if(d===0){const r=cb(i,c);if(r)i+=r-1}}}
function matchEnd(s,o){let d=0,q=null;for(let i=o;i<s.length;i++){const c=s[i];if(q){if(c==='\\')i++;else if(c===q)q=null;continue}
  if(c==='"'||c==="'")q=c;else if('([{'.includes(c))d++;else if(')]}'.includes(c)){d--;if(d===0)return i}}return -1}
function bdepth(s){let d=0,q=null;for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='\\')i++;else if(c===q)q=null;continue}
  if(c==='"'||c==="'")q=c;else if('([{'.includes(c))d++;else if(')]}'.includes(c))d--}return d}
function stripComment(s){let q=null;for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='\\')i++;else if(c===q)q=null;continue}
  if(c==='"'||c==="'")q=c;else if(c==='#')return s.slice(0,i)}return s}
function splitArgs(s){if(!s.trim())return[];const idx=[];scan(s,(i,c)=>{if(c===',')idx.push(i);return 0});
  const out=[];let p=0;for(const i of idx){out.push(s.slice(p,i));p=i+1}out.push(s.slice(p));return out.map(x=>x.trim()).filter(Boolean)}
function findOp(s,ops){const so=[...ops].sort((a,b)=>b.length-a.length);let f=null;
  scan(s,i=>{for(const op of so){if(s.startsWith(op,i)){
    const l=s.slice(0,i).trim(),r=s.slice(i+op.length).trim();
    if(!l||!r)continue;
    if((op==='+'||op==='-')&&/[+\-*\/%<>=(,]$/.test(l))return 0;
    f={l,op,r};return op.length}}return 0});return f}
function findAssign(s){let f=-1;scan(s,(i,c)=>{if(f<0&&c==='='){if(s[i+1]==='=')return 2;if(!'=!<>+-*/%'.includes(s[i-1]||' '))f=i}return 0});return f}
function callParts(s){const m=s.match(/^([A-Za-z_][\w.]*)\s*\(/);if(!m)return null;const o=m[0].length-1;
  if(matchEnd(s,o)!==s.length-1)return null;return{name:m[1],args:splitArgs(s.slice(o+1,-1))}}

/* ---------- expressions → reporter pills ---------- */
const MATH=new Set(['len','int','str','float','abs','round','min','max','sum','range','sorted','bool','list']);
function expr(s){s=s.trim();if(!s)return'';
  while(s[0]==='('&&matchEnd(s,0)===s.length-1)s=s.slice(1,-1).trim();
  let m;
  if((m=findOp(s,[' or '])))return bool(m);
  if((m=findOp(s,[' and '])))return bool(m);
  if(/^not\s+/.test(s))return `<span class="rep bool" style="--c:${COL.op}">not ${expr(s.slice(4))}</span>`;
  if((m=findOp(s,['==','!=','<=','>=','<','>',' in ',' not in ',' is not ',' is '])))return bool(m);
  if((m=findOp(s,['+','-'])))return arith(m);
  if((m=findOp(s,['**','*','//','/','%'])))return arith(m);
  const c=callParts(s);
  if(c){const col=c.name==='input'?COL.sense:MATH.has(c.name)?COL.op:COL.fn;
    return `<span class="rep" style="--c:${col}"><b>${esc(c.name)}</b>${c.args.map(expr).join('')}</span>`}
  if(/^[fbrFBR]?(['"]).*\1$/s.test(s))return `<span class="lit str">${esc(s.replace(/^[fbrFBR]?['"]|['"]$/g,''))}</span>`;
  if(/^-?[\d.]+(e-?\d+)?$/.test(s)||/^(True|False|None)$/.test(s))return `<span class="lit">${esc(s)}</span>`;
  if(/^[\[{]/.test(s))return `<span class="rep" style="--c:${COL.sense}">${esc(s)}</span>`;
  return pill(s,COL.var)}
const bool=m=>`<span class="rep bool" style="--c:${COL.op}">${expr(m.l)}<b>${esc(m.op.trim())}</b>${expr(m.r)}</span>`;
const arith=m=>`<span class="rep" style="--c:${COL.op}">${expr(m.l)}<b>${esc(m.op)}</b>${expr(m.r)}</span>`;

/* ---------- statements → blocks ---------- */
const S=(c,h)=>`<div class="block" style="--c:${c}">${h}</div>`;
const C=(c,head,kids,hat)=>`<div class="c" style="--c:${c}"><div class="head${hat?' hat':''}">${head}</div><div class="inner">${kids}</div><div class="foot"></div></div>`;
const stack=ns=>`<div class="stack">${ns.map(render).join('')}</div>`;

function render(n){const t=n.text,k=()=>stack(n.kids);let m;let block;
  if((m=t.match(/^(?:async\s+)?def\s+(\w+)\s*\((.*)\)\s*(?:->.*)?:$/)))
    block=C(COL.fn,`define <b>${esc(m[1])}</b> ${splitArgs(m[2]).map(a=>pill(a,'#e0486a')).join('')}`,k(),1);
  else if((m=t.match(/^class\s+(\w+).*:$/)))block=C(COL.fn,`class <b>${esc(m[1])}</b>`,k(),1);
  else if((m=t.match(/^if\s+(.*):$/)))block=C(COL.ctl,`if ${expr(m[1])} then`,k());
  else if((m=t.match(/^elif\s+(.*):$/)))block=C(COL.ctl,`else if ${expr(m[1])} then`,k());
  else if(/^else\s*:$/.test(t))block=C(COL.ctl,'else',k());
  else if((m=t.match(/^for\s+(\w+)\s+in\s+range\((.*)\)\s*:$/))){const a=splitArgs(m[2]);
    const h=a.length===1?`repeat ${expr(a[0])} times · counter ${pill(m[1],COL.var)}`
      :`for ${pill(m[1],COL.var)} from ${expr(a[0])} to ${expr(a[1]||'')}${a[2]?' step '+expr(a[2]):''}`;
    block=C(COL.ctl,h,k())}
  else if((m=t.match(/^for\s+(.+?)\s+in\s+(.*):$/)))block=C(COL.ctl,`for each ${pill(m[1],COL.var)} in ${expr(m[2])}`,k());
  else if((m=t.match(/^while\s+(.*):$/)))block=C(COL.ctl,`repeat while ${expr(m[1])}`,k());
  else if((m=t.match(/^with\s+(.*):$/)))block=C(COL.ctl,`with ${expr(m[1])}`,k());
  else if((m=t.match(/^except\b\s*(.*):$/)))block=C(COL.ctl,`on error ${esc(m[1])}`,k());
  else if(/^(try|finally)\s*:$/.test(t))block=C(COL.ctl,t.slice(0,-1)==='try'?'try':'finally',k());
  else if((m=t.match(/^return\b\s*(.*)$/)))block=S(COL.fn,`return ${expr(m[1])}`);
  else if(/^(break|continue|pass)$/.test(t))block=S(COL.ctl,esc(t==='pass'?'do nothing':t==='break'?'stop loop':'next iteration'));
  else if(/^(import|from)\s/.test(t))block=S(COL.ev,`${esc(t)}`);
  else if((m=t.match(/^([\w.\[\]'"]+)\s*(\+|-|\*\*|\*|\/\/|\/|%)=\s*(.+)$/)))
    block=m[2]==='+'?S(COL.var,`change ${pill(m[1],'#e07a00')} by ${expr(m[3])}`)
      :S(COL.var,`set ${pill(m[1],'#e07a00')} to ${expr(m[1]+' '+m[2]+' ('+m[3]+')')}`);
  else {const eq=findAssign(t);
    if(eq>0)block=S(COL.var,`set ${pill(t.slice(0,eq).trim(),'#e07a00')} to ${expr(t.slice(eq+1))}`);
    else {const c=callParts(t);
      if(c)block=c.name==='print'?S(COL.look,`say ${c.args.map(expr).join('')||'(nothing)'}`)
        :S(COL.fn,`<b>${esc(c.name)}</b> ${c.args.map(expr).join('')}`);
      else block=S(COL.gray,esc(t))}}
  return `<div class="mapped-block" data-source-lines="${n.lines.join(',')}">${block}</div>`}

/* ---------- parsing ---------- */
function prep(src){const out=[];let buf='',ind=0,sourceLines=[];
  src.replace(/\t/g,'    ').split('\n').forEach((raw,index)=>{const line=stripComment(raw);
    if(!buf){if(!line.trim())return;ind=line.match(/^ */)[0].length}
    buf+=(buf?' ':'')+line.trim();sourceLines.push(index);
    if(bdepth(buf)<=0){out.push({indent:ind,text:buf,lines:sourceLines});buf='';sourceLines=[]}});
  if(buf)out.push({indent:ind,text:buf,lines:sourceLines});return out}
function parse(lines){let p=0;
  function block(ind){const out=[];while(p<lines.length&&lines[p].indent>=ind){const L=lines[p++];const n={text:L.text,kids:[],lines:L.lines};
    if(p<lines.length&&lines[p].indent>L.indent)n.kids=block(lines[p].indent);out.push(n)}return out}
  return block(lines.length?lines[0].indent:0)}

function draw(){const ws=document.getElementById('ws');const src=document.getElementById('src').value;
  try{const tree=parse(prep(src));
    if(!tree.length){ws.innerHTML='<div class="err">Blocks will appear here.</div>';buildLineMap();return}
    const defs=tree.filter(n=>/^(async\s+)?(def|class)\s/.test(n.text)),main=tree.filter(n=>!defs.includes(n));
    let h=defs.map(d=>`<div class="script">${render(d)}</div>`).join('');
    if(main.length)h=`<div class="script"><div class="block hat" style="--c:${COL.ev}">▶ when program starts</div>${stack(main)}</div>`+h;
    ws.innerHTML=h;buildLineMap()}
  catch(e){ws.innerHTML=`<div class="err">Couldn’t read this code: ${esc(e.message)}</div>`;buildLineMap()}}

const SAMPLE=`import random

def greet(name):
    print("Hello, " + name)

def is_even(n):
    return n % 2 == 0

score = 0
secret = random.randint(1, 10)

for i in range(5):
    guess = int(input("Guess: "))
    if guess == secret and not is_even(guess):
        score += 10
        print("Correct!")
        break
    elif guess > secret:
        print("Too high")
    else:
        print("Too low")

while score < 20:
    score = score + 5

greet("Scratcher")
`;
const src=document.getElementById('src');
const ws=document.getElementById('ws');
let blocksByLine=new Map();
let activeBlock=null;
let activeSourceLine=0;
function buildLineMap(){blocksByLine=new Map();
  ws.querySelectorAll('.mapped-block').forEach(block=>block.dataset.sourceLines.split(',').forEach(line=>{
    const lineNumber=Number(line);if(!blocksByLine.has(lineNumber))blocksByLine.set(lineNumber,[]);
    blocksByLine.get(lineNumber).push(block)}))}
function lineAtPointer(event){const style=getComputedStyle(src);const lineHeight=parseFloat(style.lineHeight);
  const paddingTop=parseFloat(style.paddingTop);const y=event.clientY-src.getBoundingClientRect().top+src.scrollTop-paddingTop;
  return Math.max(0,Math.floor(y/lineHeight))}
function relatedBlocks(line){return blocksByLine.get(line)||[]}
function setActive(blocks,line){ws.querySelectorAll('.mapped-block.is-related').forEach(block=>block.classList.remove('is-related'));
  activeBlock=blocks[0]||null;
  blocks.forEach(block=>block.classList.add('is-related'));
  if(!activeBlock){src.style.backgroundImage='none';return}
  activeSourceLine=line;
  const style=getComputedStyle(src);const height=parseFloat(style.lineHeight);
  const top=parseFloat(style.paddingTop)+line*height-src.scrollTop;
  src.style.backgroundImage='linear-gradient(var(--hover), var(--hover))';
  src.style.backgroundSize=`100% ${height}px`;
  src.style.backgroundPosition=`0 ${top}px`;
  src.style.backgroundRepeat='no-repeat'}
src.addEventListener('input',draw);
src.addEventListener('mousemove',event=>{const line=lineAtPointer(event);setActive(relatedBlocks(line),line)});
src.addEventListener('scroll',()=>{if(activeBlock)setActive([activeBlock],activeSourceLine)});
src.addEventListener('mouseleave',()=>setActive([],0));
ws.addEventListener('mouseover',event=>{const block=event.target.closest('.mapped-block');if(!block)return;
  const lines=block.dataset.sourceLines.split(',').map(Number);setActive([block],lines[0])});
ws.addEventListener('mouseout',event=>{const block=event.target.closest('.mapped-block');if(!block||block.contains(event.relatedTarget))return;
  setActive([],0)});
document.getElementById('sample').onclick=()=>{src.value=SAMPLE;draw()};
document.getElementById('file').onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{src.value=r.result;draw()};r.readAsText(f)};
src.value=SAMPLE;draw();
