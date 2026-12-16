import {markIds,quantities,markedPage} from './delivery.js'
import {signature,describe,similar} from './similar.js'
import {checkSymbol,differs} from './quality.js'
import * as pdf from '../pdf-5.7.js'
pdf.GlobalWorkerOptions.workerSrc='../pdf-worker-5.7.js'
const $=id=>document.getElementById(id)
const make=(tag,text,cls='')=>{
 const e=document.createElement(tag);e.className=cls
 if(text!==undefined)e.textContent=text
 return e
}
const button=(label,click,cls)=>{const b=make('button',label,cls);b.onclick=click;return b}
const canvas=$('canvas'),c=canvas.getContext('2d')
function note(s,warn=false){
 $('status').textContent=s
 $('notice').classList.toggle('warn',warn)
}
function warn(s){note(s,true)}
function sameSettings(){
 return report && report.range===$('range').value.trim() && report.z===zoom() &&
  report.threshold===$('threshold').valueAsNumber/100
}
function usable(){return sameSettings()&&!report.invalid}
function sync(){
 const valid=usable()
 $('results').hidden=!valid
 $('marked').disabled=locked||!valid||!report.pages.includes(current())
 $('marked').textContent='Marked page '+(current()||1)+' · PNG'
 $('marked').title=valid&&!report.pages.includes(current())?'Choose a scanned page':'All symbols on the displayed page'
 $('quantities').disabled=$('csv').disabled=$('print').disabled=locked||!valid
 $('restore').hidden=!report||!!usable()||locked
 $('jump').hidden=!valid
 $('one').disabled=$('all').disabled=locked||!doc
 $('cutoff').textContent=$('threshold').value+'%'
 $('create').hidden=$('auto').checked||!doc
 $('tools').hidden=!doc
 $('edit').hidden=!templates.length
 document.querySelector('aside').inert=locked
 $('scan').textContent=report?'Recheck pages':'Check pages'
 $('report').replaceChildren()
}
let doc,view,box,drag,templates=[],selected=0,report=null,pin=null,manual=false,engine,job,locked=false
const current=()=>+$('page').value
const zoom=()=>+$('zoom').value
const setLock=v=>{
 locked=v
 $('notice').classList.toggle('busy',v)
 for(const e of document.querySelectorAll('main button,main input,main select'))e.disabled=v
 if(!v){
  $('page').disabled=!doc
  $('save').disabled=!templates.length
  $('scan').disabled=!doc||!templates.length
  $('add').disabled=!box||templates.length>=10
 }
 $('stop').disabled=false;sync()
}
function discardReview(){
 return !report||!report.items.some(group=>group.some(r=>r.manual||r.confirmed||r.removed))||
  confirm('Clear manual review decisions? Export CSV first if you need them.')
}
function clear(){
 $('related').onclick=null
 report=null;pin=null;manual=false
 $('report').replaceChildren();$('hits').replaceChildren()
 $('results').hidden=true;$('manual').classList.remove('on')
}
async function action(fn){
 if(locked)return
 setLock(true)
 try{await fn()}catch(e){
  const message=e.name==='PasswordException'?'Locked PDF. Open an unprotected copy.':
   e.name==='InvalidPDFException'?'Cannot open this PDF. Choose a valid drawing.':e.message||String(e)
  warn(message)
 }
 finally{drag=null;setLock(false)}
}
async function render(file,n,z){
 const page=await file.getPage(n)
 const viewport=page.getViewport({scale:z})
 if(viewport.width*viewport.height>12000000)throw Error('Page '+n+' exceeds 12 MP. Reduce the render scale.')
 const buffer=make('canvas');buffer.width=Math.ceil(viewport.width);buffer.height=Math.ceil(viewport.height)
 try{await page.render({canvasContext:buffer.getContext('2d'),viewport}).promise}
 finally{page.cleanup()}
 return buffer
}
function display(image){
 oldPage=current();oldZoom=zoom()
 view=image;box=drag=null;canvas.width=image.width;canvas.height=image.height
 $('empty').hidden=true
 $('viewer').scrollTo(0,0);paint()
}
async function openDoc(data,name,z=zoom()){
 const next=await pdf.getDocument({data,isEvalSupported:false,useWasm:false,stopAtErrors:true}).promise
 let page
 try{
  const first=await next.getPage(1)
  const {width,height}=first.getViewport({scale:1})
  while(z>.5&&width*height*z*z>12000000)z=z>1?z-1:.5
  page=await render(next,1,z)
 }catch(e){await next.destroy();throw e}
 doc?.destroy();doc=next;clear()
 if(sampleList){templates=[];selected=0;sampleList=false}
 $('canvas').classList.remove('big');$('size').textContent='Actual size';pan(false)
 $('name').value=$('expected').value=''
 $('filename').textContent=name;$('zoom').value=z
 $('page').replaceChildren()
 for(let i=1;i<=doc.numPages;i++)$('page').add(new Option(i,i))
 follow=doc.numPages>5
 $('range').value=doc.numPages===1||follow?'1':'1-'+doc.numPages
 display(page);list()
 note((follow?'Long PDF · current page only. Edit Pages for a batch. ':'')+
  (templates.length?'List retained. Check pages to apply it.':'Drag a tight box around one symbol.'))
}
function openFile(file){
 if(locked||$('board').open||!file||!discardReview())return
 action(async()=>{
  if(report){report.invalid=true;changed()}
  if(file.size>80*1024**2)throw Error('Use a PDF under 80 MiB.')
  await openDoc(new Uint8Array(await file.arrayBuffer()),file.name)
 })
}
$('open').onclick=()=>$('pdf').click()
$('pdf').onchange=e=>{openFile(e.target.files[0]);e.target.value=''}
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{e.preventDefault();openFile(e.dataTransfer.files[0])}
let oldPage=1,oldZoom=1,follow=false,sampleList=false
async function go(n,z){
 try{
  const next=await render(doc,n,z)
  $('page').value=n;$('zoom').value=z
  display(next)
 }catch(e){$('page').value=oldPage;$('zoom').value=oldZoom;throw e}
}
for(const id of ['page','zoom'])$(id).onchange=()=>{
 if(!doc)return
 action(async()=>{
  pin=null
  await go(current(),zoom())
  if(follow&&!templates.length)$('range').value=String(current())
  if(report&&!usable())changed()
  else if(report){list();totals()}
  else note('Page '+current()+' · scan range '+$('range').value+'. Drag to select.')
 })
}
function pan(on){
 canvas.classList.toggle('pan',on)
 $('pan').setAttribute('aria-pressed',on)
 $('pan').classList.toggle('on',on)
 $('guide').textContent=on?'Scroll · 点击 Pan 返回':'Drag to select · 拖框即查'
}
$('pan').onclick=()=>pan(!canvas.classList.contains('pan'))
$('size').onclick=()=>{
 const big=canvas.classList.toggle('big')
 $('size').textContent=big?'Fit width':'Actual size'
 pan(big&&innerWidth<970)
 paint()
}
window.addEventListener('resize',paint)
$('jump').onclick=()=>$('results').scrollIntoView({block:'start'})
$('auto').onchange=()=>{box=null;paint();sync();note($('auto').checked?'Drag to count immediately.':'Drag and add templates, then check pages.')}
function paint(){
 if(!view)return
 c.drawImage(view,0,0)
 const k=canvas.width/Math.max(1,canvas.clientWidth)
 c.lineWidth=2*k
 if(usable())for(const r of report.items[selected]){
  if(r.page!==current())continue
  const x=r.x*zoom(),y=r.y*zoom(),d=r.radius*zoom()
  c.strokeStyle=pin===r?'#175bd6':r.pending?'#e88b00':r.removed?'#ba2637':r.manual?'#7644da':'#03916d'
  c.beginPath();c.arc(x,y,d,0,Math.PI*2);c.stroke()
  if(r.removed){c.beginPath();c.moveTo(x-d,y-d);c.lineTo(x+d,y+d);c.stroke()}
  if(pin===r)c.strokeRect(x-d-4*k,y-d-4*k,2*d+8*k,2*d+8*k)
 }
 if(box){c.strokeStyle='#175bd6';c.strokeRect(...box)}
}
function point(e){
 const r=canvas.getBoundingClientRect()
 return [Math.max(0,Math.min(canvas.width,Math.round((e.clientX-r.left)*canvas.width/r.width))),
 Math.max(0,Math.min(canvas.height,Math.round((e.clientY-r.top)*canvas.height/r.height)))]
}
canvas.onpointerdown=e=>{
 if(locked||!view||!e.isPrimary||e.button!==0||canvas.classList.contains('pan'))return
 const [x,y]=point(e)
 if(manual&&usable()){
  if(!report.pages.includes(current()))return note('Select a page in the scanned range.')
  const t=templates[selected]
  pin={page:current(),x:x/zoom(),y:y/zoom(),manual:true,radius:Math.max(t.w,t.h)*.68/t.z}
  if(kept(selected).some(r=>r.page===pin.page&&Math.hypot(r.x-pin.x,r.y-pin.y)<pin.radius*.35)){
   pin=null;warn('Already counted here. Click a different location or exit manual mode.');return
  }
  report.items[selected].push(pin);manual=false
  $('manual').classList.remove('on');list();paint();totals();return
 }
 canvas.setPointerCapture(e.pointerId);drag=[x,y];pin=box=null;$('add').disabled=true;paint()
}
function dragRect(e){
 if(!drag)return
 const [x,y]=point(e),[u,v]=drag
 box=[Math.min(x,u),Math.min(y,v),Math.abs(x-u),Math.abs(y-v)];paint()
}
canvas.onpointermove=dragRect
canvas.onpointerup=e=>{
 if(!drag)return
 dragRect(e);drag=null
 const [,,w,h]=box
 if(Math.min(w,h)<6||Math.max(w,h)>512){box=null;paint();return warn('Drag around a symbol 6–512 pixels wide and high. Adjust scale if needed.')}
 if(templates.length>=10)return warn('List full. Remove a template first.')
 if($('auto').checked)action(addSelection)
 else{$('add').disabled=false;note('Add your selection, then check pages.')}
}
canvas.onpointercancel=()=>{drag=box=null;paint()}
function validate(name,qty){
 if(!name||name.length>60)throw Error('Enter a name, up to 60 characters.')
 if(qty!==''&&(!Number.isInteger(qty)||qty<0||qty>999999))throw Error('Expected quantity must be a non-negative integer or blank.')
}
function createTemplate(name,qty,rect){
 validate(name,qty)
 if(templates.some(t=>t.name===name))throw Error('Use a different name for each symbol.')
 const [x,y,w,h]=rect
 const temp=make('canvas');temp.width=w;temp.height=h
 temp.getContext('2d').drawImage(view,x,y,w,h,0,0,w,h)
 checkSymbol(temp.getContext('2d').getImageData(0,0,w,h))
 const png=temp.toDataURL()
 if(templates.some(t=>t.png===png&&t.z===zoom()))throw Error('This symbol is already in the list.')
 templates.push({name,qty,w,h,z:zoom(),png})
}
async function addSelection(){
 if(!box||templates.length>=10)return
 const auto=$('auto').checked
 const previous=auto&&usable()?report:null
 if(!previous&&!discardReview()){box=null;paint();return}
 let i=templates.length+1
 while(templates.some(t=>t.name==='Symbol '+i))i++
 const name=(!auto&&$('name').value.trim())||'Symbol '+i
 const qty=auto||$('expected').value===''?'':$('expected').valueAsNumber
 try{createTemplate(name,qty,box)}
 finally{box=null;paint()}
 selected=templates.length-1
 clear()
 $('name').value=$('expected').value=''
 list();paint()
 if(!auto)return note('Added. Draw another box or check pages.')
 try{await scan(previous)}
 catch(e){
  if(previous){
   templates.pop();report=previous;select(0)
  }
  throw e
 }
}
$('add').onclick=()=>action(addSelection)
$('apply').onclick=()=>{
 const t=templates[selected],name=$('rename').value.trim()
 try{
  validate(name,t.qty)
  if(templates.some(v=>v!==t&&v.name===name))throw Error('Name already in use.')
  t.name=name;list();note('Symbol renamed.')
 }catch(e){warn(e.message)}
}
$('rename').onkeydown=e=>{if(e.key==='Enter')$('apply').click()}
function image(t){const im=new Image();im.src=t.png;im.alt=t.name;return im}
const kept=i=>report.items[i].filter(r=>!r.removed&&!r.pending)
const pending=i=>report.items[i].filter(r=>r.pending).length
function summary(i){
 const t=templates[i],n=kept(i).length
 if(!report.items[i].length&&!n)return 'No match found'
 if(pending(i))return n+(t.qty===''?'':' / '+t.qty)+' kept · '+pending(i)+' to review'
 if(t.qty==='')return n+' kept'
 return n+' / '+t.qty+' · '+(n===t.qty?'on target':n<t.qty?(t.qty-n)+' short':(n-t.qty)+' over')
}
function totals(){
 if(!usable())return
 const review=report.items.reduce((n,g,i)=>n+pending(i),0)
 const count=report.items.reduce((n,g,i)=>n+kept(i).length,0)
 note('Pages '+report.range+' · '+count+' counted · '+review+' to review. '+
   (review?'Amber items excluded until confirmed.':count?'Verify before quoting.':'No match found. Check the crop and scale.'))
}
function select(i){
 selected=i;pin=box=null;manual=false;$('add').disabled=true
 $('manual').classList.remove('on');list();paint()
}
function locate(r){
 return action(async()=>{
   if(current()!==r.page)await go(r.page,report.z)
   pin=r;box=null;paint()
   const v=$('viewer'),ratio=canvas.clientWidth/canvas.width
   v.scrollTo(r.x*zoom()*ratio-v.clientWidth/2,r.y*zoom()*ratio-v.clientHeight/2)
   if(innerWidth<970)v.scrollIntoView({block:'center'})
  })
}
const batches=new WeakMap(),examples=new WeakMap()
function list(){
 $('list').replaceChildren()
 if(!templates.length)$('list').append(make('div','No symbols yet. Add up to 10.','bar'))
 templates.forEach((t,i)=>{
  const row=make('div',undefined,'item'+(selected===i?' active':''))
  const pick=button(t.name,()=>select(i),'label')
  if(usable())pick.append(make('small',summary(i),t.qty!==''&&kept(i).length!==t.qty?'bad':''))
  const q=make('input');q.type='number';q.min=0;q.max=999999;q.placeholder='Qty';q.value=t.qty;q.title='Expected total'
  q.onchange=()=>{
   const next=q.value===''?'':q.valueAsNumber
   try{
    validate(t.name,next);t.qty=next
    const label=pick.querySelector('small')
    if(label){label.textContent=summary(i);label.className=next!==''&&kept(i).length!==next?'bad':''}
   }catch(e){q.value=t.qty;warn(e.message)}
  }
  const del=button('×',()=>{
   if(!confirm('Remove '+t.name+' and its decisions?'))return
   templates.splice(i,1)
   if(report)report.items.splice(i,1)
   if(!templates.length){clear();sampleList=false}
   select(0);setLock(false);note('List updated.')
  })
  del.title='Remove symbol'
  row.append(image(t),pick,q,del);$('list').append(row)
 })
 $('rename').value=templates[selected]?.name||''
 sync()
 if(!usable())return
 const candidates=report.items[selected]
 const example=examples.get(candidates)
 const related=example?.removed?similar(candidates,example).length:0
 $('related').hidden=!related
 $('related').textContent='Review '+related+' similar to last exclusion'
 $('related').onclick=()=>openBoard(example)
 const n=pending(selected)
 $('compare').hidden=!n
 $('compare').textContent='Compare '+n+' →'
 $('revert').hidden=!batches.get(candidates)?.length
 $('counts').textContent=templates[selected].name+' · '+kept(selected).length+' kept · '+pending(selected)+' to review · '+candidates.filter(r=>r.removed).length+' excluded'
 $('hits').replaceChildren()
 for(const r of candidates){
  const line=make('div',undefined,'hit'+(r.removed?' off':''))
  if(r.preview&&r.pending){
   const preview=make('img')
   preview.src=r.preview;preview.alt='Candidate'
   line.append(preview)
  }
  const jump=button('p. '+r.page+'　'+Math.round(r.x)+', '+Math.round(r.y)+'　'+(r.manual?'Manual':r.score.toFixed(2)),()=>locate(r),'label')
  if(r.pending){
   const accept=button('Keep',()=>{
    const top=$('hits').scrollTop
    batches.delete(candidates);r.pending=false;r.confirmed=true;pin=null;list();paint();totals();$('hits').scrollTop=top
   })
   if(r.mismatch)jump.append(make('small','Detail mismatch'))
   accept.className='reviewable'
   line.append(jump,accept)
  }else line.append(jump)
  const toggle=button(r.removed?'Restore':'×',()=>{
   const top=$('hits').scrollTop
   batches.delete(candidates)
   if(!r.removed&&r.descriptor)examples.set(candidates,r)
   r.pending=false;r.removed=!r.removed;if(!r.removed)r.confirmed=true;pin=null;list();paint();totals();$('hits').scrollTop=top
  })
  toggle.title=r.removed?'Restore':'Exclude candidate'
  line.append(toggle);$('hits').append(line)
 }
}
$('manual').onclick=()=>{
 pan(false);manual=!manual;$('manual').classList.toggle('on',manual)
 if(manual&&innerWidth<970)document.querySelector('section').scrollIntoView({block:'start'})
 note(manual?'Click the center of a missed symbol.':'Manual mode off.')
}
function download(data,name){
 const link=make('a');link.href=URL.createObjectURL(data);link.download=name;link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),3000)
}
$('save').onclick=()=>download(new Blob([JSON.stringify({version:1,templates})],{type:'application/json'}),'symbol-list.json')
$('import').onclick=()=>$('json').click()
$('json').onchange=e=>{
 const f=e.target.files[0];e.target.value=''
 if(!f)return
 action(async()=>{
  if(f.size>16*1024**2)throw Error('List is too large.')
  const data=JSON.parse(await f.text()),next=[]
  if(data.version!==1||!Array.isArray(data.templates)||!data.templates.length||data.templates.length>10)throw Error('Invalid list.')
  for(const {name,qty,png,w,h,z} of data.templates){
   if(typeof name!=='string'||!name.trim()||next.some(t=>t.name===name)||typeof png!=='string'||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(png)||
      ![.5,1,2,3,4].includes(z)||![w,h].every(v=>Number.isInteger(v)&&v>=6&&v<=512))throw Error('Invalid template.')
   validate(name,qty)
   const im=image({name,png});await im.decode()
   if(im.width!==w||im.height!==h)throw Error('Invalid template size.')
   const bitmap=make('canvas');bitmap.width=w;bitmap.height=h
   const cx=bitmap.getContext('2d');cx.drawImage(im,0,0)
   checkSymbol(cx.getImageData(0,0,w,h))
   next.push({name,qty,png,w,h,z})
  }
  if(templates.length&&!confirm('Replace this list and review?'))return
  templates=next;sampleList=false;clear();select(0);note('List loaded. Choose the pages to check.')
 })
}
function parsePages(){
 const set=new Set()
 for(const part of $('range').value.split(',')){
  const m=part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
  if(!m||+m[1]<1||+(m[2]??m[1])>doc.numPages||+(m[2]??m[1])<+m[1])throw Error('Invalid page range. Example: 1-3, 5')
  for(let n=+m[1];n<=+(m[2]??m[1]);n++){
   set.add(n);if(set.size>100)throw Error('Check up to 100 pages per scan.')
  }
 }
 return [...set].sort((a,b)=>a-b)
}
async function patch(t,z){
 const im=image(t);await im.decode()
 const buffer=make('canvas')
 buffer.width=Math.round(t.w*z/t.z);buffer.height=Math.round(t.h*z/t.z)
 if(Math.min(buffer.width,buffer.height)<5)throw Error('Increase the scale for '+t.name)
 const ctx=buffer.getContext('2d')
 ctx.drawImage(im,0,0,buffer.width,buffer.height)
 const data=ctx.getImageData(0,0,buffer.width,buffer.height)
 checkSymbol(data)
 return data
}
function match(template,target,threshold){
 return new Promise((resolve,reject)=>{
  if(job.aborted)return reject(Error('Scan cancelled.'))
  const end=()=>{job.removeEventListener('abort',cancel);engine.onmessage=engine.onerror=null}
  const cancel=()=>{engine.terminate();engine=null;reject(Error('Scan cancelled.'))}
  job.addEventListener('abort',cancel,{once:true})
  if(!engine)engine=new Worker('../match.js')
  engine.onmessage=({data})=>{
   end()
   if(data.error)return reject(Error(data.error))
   resolve(data.output[1])
  }
  engine.onerror=()=>{end();engine.terminate();engine=null;reject(Error('Engine failed. Try a smaller page and reload.'))}
  engine.postMessage({pages:[template,target],rect:[0,0,template.width,template.height],threshold})
 })
}
function thumbnail(page,x,y,size){
 const buffer=make('canvas')
 buffer.width=buffer.height=64
 buffer.getContext('2d').drawImage(page,x-size/2,y-size/2,size,size,0,0,64,64)
 return buffer.toDataURL('image/jpeg',.86)
}
async function scan(previous=null){
 if(report){report.invalid=true;manual=false;list();paint()}
 follow=false
 const pages=parsePages(),z=zoom(),threshold=$('threshold').valueAsNumber/100
 if(!$('threshold').checkValidity()||!(threshold>=.74&&threshold<=.99))throw Error('Use 74–99% similarity.')
 const first=previous?templates.length-1:0
 const items=templates.map((_,i)=>previous?.items[i]||[])
 const patches=await Promise.all(templates.slice(first).map(t=>patch(t,z)))
 for(const t of patches)t.reference=signature(t,t.width,t.height,t.width>>1,t.height>>1,0,1)
 const ctrl=new AbortController();job=ctrl.signal
 $('stop').hidden=false;$('stop').onclick=()=>ctrl.abort()
 let total=items.reduce((n,g)=>n+g.length,0)
 try{
  for(const n of pages){
   if(job.aborted)throw Error('Scan cancelled.')
   const page=n===current()?view:await render(doc,n,z)
   const ctx=page.getContext('2d')
   for(const [idx,t] of patches.entries()){
    const i=idx+first
    note('Page '+n+' ('+(pages.indexOf(n)+1)+'/'+pages.length+') · '+templates[i].name+' …')
    const source=ctx.getImageData(0,0,page.width,page.height)
    const rows=await match(t,source,Math.min(threshold,Math.max(.74,threshold-.08)))
    total+=rows.length
    if(total>5000)throw Error('Over 5,000 candidates. Reduce the range or increase similarity.')
    for(const [x,y,angle,scale,score] of rows){
     const mismatch=differs(t,source,x,y,angle,scale)
     const pending=mismatch||score<threshold
     const preview=thumbnail(page,x,y,Math.max(t.width,t.height)*scale*1.2)
     items[i].push({...describe(source,t,x,y,angle,scale),preview,mismatch,pending,page:n,x:x/z,y:y/z,score,angle,scale,radius:Math.max(t.width,t.height)*scale*.68/z})
    }
   }
  }
  clear()
  for(const group of items)group.sort((a,b)=>Number(b.pending)-Number(a.pending)||a.page-b.page||b.score-a.score)
  report={items,pages,z,threshold,range:$('range').value.trim()}
  const toCheck=items.findIndex(group=>group.some(r=>r.pending))
  select(previous?first:toCheck<0?0:toCheck)
  totals()
 }finally{$('stop').hidden=true}
}
$('scan').onclick=()=>{if(discardReview())action(()=>scan())}
function changed(){
 follow=false;pin=null;manual=false;$('manual').classList.remove('on')
 list();paint()
 if(!doc)return
 try{parsePages()}catch(e){return warn(e.message)}
 if(!$('threshold').checkValidity()||!$('threshold').value)return warn('Use a whole percentage from 74 to 99.')
 if(report&&!usable())return warn('Settings changed. Recheck pages to export, or restore the previous settings.')
 note(usable()?'Previous results restored.':'Pages '+$('range').value+' selected.')
}
$('range').oninput=$('threshold').oninput=changed
$('one').onclick=()=>{$('range').value=current();changed()}
$('all').onclick=()=>{
 if(doc.numPages>100)return warn('Select a range of up to 100 pages.')
 $('range').value=doc.numPages===1?'1':'1-'+doc.numPages;changed()
}
$('restore').onclick=()=>action(async()=>{
 if(!report)return
 if(zoom()!==report.z)await go(current(),report.z)
 $('range').value=report.range;$('threshold').value=Math.round(report.threshold*100)
 report.invalid=false;changed()
})
const csvCell=v=>{
 let s=String(v)
 if(typeof v==='string'&&/^[\s]*[=+@-]/.test(s))s="'"+s
 return '"'+s.replaceAll('"','""')+'"'
}
function saveCSV(lines,filename){
 download(new Blob(['\uFEFF'+lines.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv'}),filename)
}
$('quantities').onclick=()=>{
 if(!usable()||locked)return
 saveCSV(quantities($('filename').textContent,templates,report),'symbol-quantities.csv')
}
$('marked').onclick=()=>{
 if(!usable()||locked||!report.pages.includes(current()))return
 const page=current()
 action(async()=>{
  const sheet=markedPage(view,$('filename').textContent,templates,report,page)
  const blob=await new Promise(resolve=>sheet.toBlob(resolve,'image/png'))
  if(!blob)throw Error('PNG export failed. Reduce scale and rescan.')
  download(blob,'symbol-page-'+page+'.png')
 })
}
$('csv').onclick=()=>{
 if(!usable()||locked)return
 const lines=[['drawing','pages_scanned','threshold','symbol','expected_total','kept_total','status','page','x_pt','y_pt','similarity','rotation_ccw','scale','mark_id']]
 for(const [i,t] of templates.entries()){
  const prefix=[$('filename').textContent,report.pages.join(' '),report.threshold,t.name,t.qty,kept(i).length]
  if(!report.items[i].length)lines.push([...prefix,'no_match','','','','','','',''])
  const ids=markIds(report.items[i],i)
  for(const r of report.items[i])lines.push([...prefix,r.pending?(r.mismatch?'check_detail':'pending_review'):(r.removed?'excluded_':'kept_')+(r.manual?'manual':r.confirmed?'confirmed':'auto'),r.page,r.x.toFixed(2),r.y.toFixed(2),r.score??'',r.angle??'',r.scale??'',ids.get(r)])
 }
 saveCSV(lines,'symbol-audit.csv')
}
$('print').onclick=()=>{
 if(!usable()||locked)return
 const area=$('report'),table=make('table')
 area.replaceChildren(make('h1','Symbol review · '+$('filename').textContent),make('p','Pages '+report.pages.join(', ')+' · Similarity '+Math.round(report.threshold*100)+'% · Candidate quantities require verification.'),table)
 const heading=table.createTHead().insertRow()
 for(const name of ['Example','Symbol','Expected','Kept','Pending','Excluded','Kept by page','Check'])heading.append(make('th',name))
 const body=table.createTBody()
 for(const [i,t] of templates.entries()){
  const row=body.insertRow(),hits=kept(i)
  row.insertCell().append(image(t))
  for(const s of [t.name,t.qty,hits.length,pending(i),report.items[i].filter(r=>r.removed).length,report.pages.map(p=>'p'+p+' × '+hits.filter(r=>r.page===p).length).join(', '),summary(i)])row.insertCell().textContent=s
 }
 window.print()
}
function sample(review=false){
 if((doc||templates.length)&&!confirm('Replace the current drawing and list with the sample?'))return
 action(async()=>{
  note('Opening the sample…')
  const r=await fetch(review?'./review.pdf':'./sample.pdf')
  if(!r.ok)throw Error('Could not load sample.')
  await openDoc(new Uint8Array(await r.arrayBuffer()),review?'Sample · Service plan.pdf':'Sample · Valve schedule.pdf',1)
  templates=[];sampleList=true
  if(review){
   createTemplate('Bar with a dot',17,[136,166,48,48])
   selected=0;$('threshold').value=95;list();await scan()
   if(pending(0))openBoard()
   return
  }
  createTemplate('Actuated valve',9,[90,140,60,60])
  createTemplate('Circular marker',4,[330,140,60,60])
  createTemplate('Diamond',3,[330,290,60,60])
  selected=0;$('threshold').value=82;list();await scan()
 })
}
$('demo').onclick=$('sample').onclick=()=>sample()
$('tryGrid').onclick=()=>sample(true)
list();setLock(false)

// Keep undo history scoped to the exact result group, even across incremental scans.
const board=$('board')
$('align').onclick=()=>{
 const aligned=!board.classList.toggle('original')
 $('align').setAttribute('aria-pressed',aligned)
 $('align').classList.toggle('on',aligned)
}
function refreshReview(previous){
 pin=null;list();paint();totals()
 if(board.open)showBatch(null,previous)
}
function undoBatch(){
 if(!usable()||locked)return
 const group=report.items[selected],last=batches.get(group)?.pop()
 if(!last)return
 for(const {r,pending,confirmed,removed} of last.before)Object.assign(r,{pending,confirmed,removed})
 examples.set(group,last.example)
 refreshReview()
}
function openBoard(seed=null){
 if(!usable()||(!seed&&!pending(selected)))return
 manual=false;$('manual').classList.remove('on')
 board.showModal()
 showBatch(seed)
}
function showBatch(seed=null,previous=new Set(),offset=0){
 const group=report.items[selected]
 const queue=seed?similar(group,seed).filter(r=>!previous.has(r)):group.filter(r=>r.pending)
 if(seed&&!seed.removed)queue.unshift(seed)
 board.classList.toggle('excluding',!!seed)
 const ref=seed?make('img'):image(templates[selected])
 if(seed){ref.src=seed.preview;ref.alt='Exclusion example';ref.className='turn'+seed.angle}
 $('reference').replaceChildren(ref)
 $('boardTitle').textContent=seed?'Similar exclusions':templates[selected].name
 $('back').hidden=!seed||!pending(selected)
 $('back').onclick=()=>showBatch(null,previous)
 $('directions').textContent=seed?
  'Only red tiles will be excluded. Counted hits start unchecked. Tap a tile to change it.':
  'Select matches to keep. Applying excludes the other tiles. Use Find similar on a wrong symbol to review its repeats.'
 const limit=innerWidth<600?4:innerWidth<850||innerHeight<720?6:12
 const rows=queue.slice(offset,offset+limit)
 $('more').hidden=!seed||queue.length<=limit
 $('more').onclick=()=>showBatch(seed,previous,offset+limit>=queue.length?0:offset+limit)
 const picked=new Set(rows.filter(r=>seed?r.pending:previous.has(r)))
 const tiles=$('tiles'),apply=$('decide')
 $('batchInfo').textContent=seed?(offset+1)+'–'+(offset+rows.length)+' of '+queue.length:kept(selected).length+' kept · '+queue.length+' left to review'
 $('undoBatch').disabled=!batches.get(group)?.length
 $('directions').hidden=apply.hidden=!rows.length
 tiles.replaceChildren()
 if(!rows.length){
  tiles.append(make('p','Review complete for this symbol. Close to check the drawing or export.'))
  $('done').focus()
  return
 }
 function update(){
  apply.textContent=seed?'Exclude '+picked.size:'Keep '+picked.size+' · Exclude '+(rows.length-picked.size)
  apply.disabled=(seed&&!picked.size)||Array.from(tiles.querySelectorAll('img')).some(im=>!im.naturalWidth)
 }
 for(const r of rows){
  const tile=make('div',undefined,'tile')
  const im=make('img')
  im.alt='Candidate at '+Math.round(r.x)+', '+Math.round(r.y)
  im.className='turn'+r.angle;im.onload=update;im.src=r.preview
  const label=make('span')
  let find
  function mark(){
   if(find)find.disabled=picked.has(r)||!find.hasRepeats
   pick.setAttribute('aria-pressed',picked.has(r))
   label.textContent=seed?(picked.has(r)?'× Exclude':'Skip'):(picked.has(r)?'✓ Keep':'Select')
  }
  const pick=button('',()=>{
   if(picked.has(r))picked.delete(r)
   else picked.add(r)
   mark();update()
  },'pick')
  mark()
  pick.append(im,label)
  const link=button('p. '+r.page+' · '+Math.round(100*r.score)+'%',()=>{
   board.close();locate(r)
  },'inspect')
  link.title='Inspect on drawing. Unapplied selections will be cleared.'
  tile.append(pick,link)
  if(seed)tile.append(make('small',r===seed?'Example':r.pending?'Pending':'Counted'))
  else {
   find=button('Find similar',()=>showBatch(r,picked),'find')
   find.hasRepeats=similar(group,r).length>0
   mark()
   find.title=!find.hasRepeats?'No close repeats':'Compare before excluding'
   tile.append(find)
  }
  tiles.append(tile)
 }
 apply.onclick=e=>{
  if(e.detail>1)return
  if(!usable()||group!==report.items[selected]||rows.some(r=>r.removed||r.confirmed||(!seed&&!r.pending)))return
  if(!batches.has(group))batches.set(group,[])
  const changed=seed?[...picked]:rows
  const before=changed.map(r=>({r,pending:r.pending,confirmed:r.confirmed,removed:r.removed}))
  batches.get(group).push({before,example:examples.get(group)})
  if(seed&&picked.has(seed))examples.set(group,seed)
  for(const r of changed){
   r.pending=false;r.confirmed=!seed&&picked.has(r);r.removed=!r.confirmed
  }
  refreshReview(seed?previous:undefined)
 }
 update()
 tiles.firstChild.firstChild.focus()
 board.scrollTop=0
}
$('compare').onclick=()=>openBoard()
$('revert').onclick=$('undoBatch').onclick=undoBatch
$('done').onclick=()=>board.close()
board.onclose=()=>{
 if(board.open)return
 $('tiles').replaceChildren()
 $('reference').replaceChildren()
 $('decide').onclick=$('more').onclick=$('back').onclick=null
}
if(location.search==='?review')sample(true)
