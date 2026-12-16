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
const note=s=>$('status').textContent=s
let doc,view,box,drag,templates=[],selected=0,report=null,pin=null,manual=false,engine,job,locked=false
const current=()=>+$('page').value
const zoom=()=>+$('zoom').value
const setLock=v=>{
 locked=v
 for(const e of document.querySelectorAll('main button,main input,main select'))e.disabled=v
 if(!v){
  $('page').disabled=!doc
  $('save').disabled=!templates.length
  $('scan').disabled=!doc||!templates.length
  $('add').disabled=!box||templates.length>=10
 }
 $('stop').disabled=false
}
function discardReview(){
 return !report||!report.items.some(group=>group.some(r=>r.manual||r.confirmed||r.removed))||
  confirm('Clear manual review decisions? Export CSV first if you need them.')
}
function clear(){
 report=null;pin=null;manual=false
 $('report').replaceChildren();$('hits').replaceChildren()
 $('results').hidden=true;$('manual').classList.remove('on')
}
async function action(fn){
 if(locked)return
 setLock(true)
 try{await fn()}catch(e){note(e.message||String(e))}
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
 $('empty').hidden=true;paint()
}
async function openDoc(data,name,z=zoom()){
 const next=await pdf.getDocument({data,isEvalSupported:false,useWasm:false,stopAtErrors:true}).promise
 let page
 try{page=await render(next,1,z)}catch(e){await next.destroy();throw e}
 doc?.destroy();doc=next;clear()
 $('filename').textContent=name;$('zoom').value=z
 $('page').replaceChildren()
 for(let i=1;i<=doc.numPages;i++)$('page').add(new Option(i,i))
 $('range').value=doc.numPages===1?'1':'1-'+Math.min(doc.numPages,100)
 display(page);list()
 note('Draw a box around a symbol or import a saved list. Check the page range before scanning.')
}
function openFile(file){
 if(!file||!discardReview())return
 action(async()=>{
  if(file.size>80*1024**2)throw Error('Use a PDF under 80 MiB.')
  await openDoc(new Uint8Array(await file.arrayBuffer()),file.name)
 })
}
$('open').onclick=()=>$('pdf').click()
$('pdf').onchange=e=>{openFile(e.target.files[0]);e.target.value=''}
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{e.preventDefault();openFile(e.dataTransfer.files[0])}
let oldPage=1,oldZoom=2
async function go(n,z){
 try{
  const next=await render(doc,n,z)
  $('page').value=n;$('zoom').value=z
  display(next)
 }catch(e){$('page').value=oldPage;$('zoom').value=oldZoom;throw e}
}
for(const id of ['page','zoom'])$(id).onchange=()=>{
 if(!doc)return
 action(async()=>{pin=null;await go(current(),zoom())})
}
$('size').onclick=()=>canvas.classList.toggle('big')
function paint(){
 if(!view)return
 c.drawImage(view,0,0)
 const k=canvas.width/Math.max(1,canvas.clientWidth)
 c.lineWidth=2*k
 if(report)for(const r of report.items[selected]){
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
 if(locked||!view||!e.isPrimary||e.button!==0)return
 const [x,y]=point(e)
 if(manual){
  if(!report.pages.includes(current()))return note('Select a page in the scanned range.')
  const t=templates[selected]
  pin={page:current(),x:x/zoom(),y:y/zoom(),manual:true,radius:Math.max(t.w,t.h)*.68/t.z}
  report.items[selected].push(pin);manual=false
  $('manual').classList.remove('on');note('Manual point added.');list();paint();return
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
 if(Math.min(w,h)<6||Math.max(w,h)>512){box=null;paint();return note('Choose a symbol between 6 and 512 rendered pixels per side.')}
 $('add').disabled=templates.length>=10
 note('Enter a name, optionally an expected total, then add the selection.')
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
 const pixels=temp.getContext('2d').getImageData(0,0,w,h).data
 let low=255,high=0
 for(let i=0;i<pixels.length;i+=4){
  const v=Math.min(pixels[i],pixels[i+1],pixels[i+2]);low=Math.min(low,v);high=Math.max(high,v)
 }
 if(high-low<4)throw Error('Please select a visible symbol.')
 templates.push({name,qty,w,h,z:zoom(),png:temp.toDataURL()})
}
$('add').onclick=()=>action(async()=>{
 if(!box||templates.length>=10||!discardReview())return
 createTemplate($('name').value.trim(),$('expected').value===''?'':$('expected').valueAsNumber,box)
 clear();selected=templates.length-1;box=null
 $('name').value=$('expected').value='';list();paint();note('Added. Draw another box or check the selected pages.')
})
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
function select(i){
 selected=i;pin=box=null;manual=false;$('add').disabled=true
 $('manual').classList.remove('on');list();paint()
}
function list(){
 $('list').replaceChildren()
 if(!templates.length)$('list').append(make('div','No symbols yet. Add up to 10.','bar'))
 templates.forEach((t,i)=>{
  const row=make('div',undefined,'item'+(selected===i?' active':''))
  const pick=button(t.name,()=>select(i),'label')
  if(report)pick.append(make('small',summary(i),t.qty!==''&&kept(i).length!==t.qty?'bad':''))
  const q=make('input');q.type='number';q.min=0;q.max=999999;q.placeholder='Qty';q.value=t.qty;q.title='Expected total'
  q.onchange=()=>{
   const next=q.value===''?'':q.valueAsNumber
   try{validate(t.name,next);t.qty=next;list()}catch(e){q.value=t.qty;note(e.message)}
  }
  const del=button('×',()=>{
   if(report&&!confirm('Remove this template and clear the review?'))return
   templates.splice(i,1);clear();select(0);setLock(false);note('List updated.')
  })
  del.title='Remove symbol'
  row.append(image(t),pick,q,del);$('list').append(row)
 })
 $('results').hidden=!report
 if(!report)return
 const candidates=report.items[selected]
 $('counts').textContent=templates[selected].name+' · '+kept(selected).length+' kept · '+pending(selected)+' to review · '+candidates.filter(r=>r.removed).length+' excluded'
 $('hits').replaceChildren()
 for(const r of candidates){
  const line=make('div',undefined,'hit'+(r.removed?' off':''))
  const jump=button('p. '+r.page+'　'+Math.round(r.x)+', '+Math.round(r.y)+'　'+(r.manual?'Manual':r.score.toFixed(2)),()=>action(async()=>{
   if(current()!==r.page)await go(r.page,report.z)
   pin=r;box=null;paint()
   const v=$('viewer'),ratio=canvas.clientWidth/canvas.width
   v.scrollTo(r.x*zoom()*ratio-v.clientWidth/2,r.y*zoom()*ratio-v.clientHeight/2)
   if(innerWidth<970)v.scrollIntoView({block:'center'})
  }),'label')
  if(r.pending){
   const accept=button('Keep',()=>{
    const top=$('hits').scrollTop
    r.pending=false;r.confirmed=true;pin=null;list();paint();$('hits').scrollTop=top
   })
   accept.className='reviewable'
   line.append(jump,accept)
  }else line.append(jump)
  const toggle=button(r.removed?'Restore':'×',()=>{
   const top=$('hits').scrollTop
   r.pending=false;r.removed=!r.removed;if(!r.removed)r.confirmed=true;pin=null;list();paint();$('hits').scrollTop=top
  })
  toggle.title=r.removed?'Restore':'Exclude candidate'
  line.append(toggle);$('hits').append(line)
 }
}
$('manual').onclick=()=>{
 manual=!manual;$('manual').classList.toggle('on',manual)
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
      ![1,2,3,4].includes(z)||![w,h].every(v=>Number.isInteger(v)&&v>=6&&v<=512))throw Error('Invalid template.')
   validate(name,qty)
   const im=image({name,png});await im.decode()
   if(im.width!==w||im.height!==h)throw Error('Invalid template size.')
   next.push({name,qty,png,w,h,z})
  }
  if(templates.length&&!confirm('Replace this list and review?'))return
  templates=next;clear();select(0);note('List loaded. Choose the pages to check.')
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
 return ctx.getImageData(0,0,buffer.width,buffer.height)
}
function match(template,target,threshold){
 return new Promise((resolve,reject)=>{
  if(job.aborted)return reject(Error('Scan cancelled.'))
  const end=()=>job.removeEventListener('abort',cancel)
  const cancel=()=>{engine.terminate();engine=null;reject(Error('Scan cancelled.'))}
  job.addEventListener('abort',cancel,{once:true})
  if(!engine)engine=new Worker('../match.js')
  engine.onmessage=({data})=>{
   end()
   if(data.error)return reject(Error(data.error))
   resolve(data.output[1])
  }
  engine.onerror=()=>{end();engine.terminate();engine=null;reject(Error('Engine failed. Try a smaller page and reload.'))}
  engine.postMessage({pages:[template,target],rect:[0,0,template.width,template.height],threshold},[target.data.buffer])
 })
}
async function scan(){
 const pages=parsePages(),z=zoom(),threshold=$('threshold').valueAsNumber/100
 if(!(threshold>=.55&&threshold<=.99))throw Error('Use 55–99% similarity.')
 const items=templates.map(()=>[]),patches=await Promise.all(templates.map(t=>patch(t,z)))
 const ctrl=new AbortController();job=ctrl.signal
 $('stop').hidden=false;$('stop').onclick=()=>ctrl.abort()
 let total=0
 try{
  for(const n of pages){
   if(job.aborted)throw Error('Scan cancelled.')
   const page=n===current()?view:await render(doc,n,z)
   const ctx=page.getContext('2d')
   for(const [i,t] of patches.entries()){
    note('Checking page '+n+' · '+templates[i].name+' …')
    const rows=await match(t,ctx.getImageData(0,0,page.width,page.height),Math.min(threshold,Math.max(.74,threshold-.08)))
    total+=rows.length
    if(total>5000)throw Error('Over 5,000 candidates. Reduce the range or increase similarity.')
    for(const [x,y,angle,scale,score] of rows){
     items[i].push({pending:score<threshold,page:n,x:x/z,y:y/z,score,angle,scale,radius:Math.max(t.width,t.height)*scale*.68/z})
    }
   }
  }
  clear()
  for(const group of items)group.sort((a,b)=>Number(b.pending)-Number(a.pending)||a.page-b.page||b.score-a.score)
  report={items,pages,z,threshold}
  const toCheck=items.findIndex(group=>group.some(r=>r.pending))
  select(toCheck<0?0:toCheck)
  note('Checked '+pages.length+' pages · '+total+' candidates. Green counts toward totals. Amber needs review. Click a row to locate it.')
 }finally{$('stop').hidden=true}
}
$('scan').onclick=()=>{if(discardReview())action(scan)}
$('range').onchange=$('threshold').onchange=()=>{if(report)note('Settings changed. Shown results are from the previous scan.')}
const csvCell=v=>{
 let s=String(v)
 if(/^[\s]*[=+@-]/.test(s))s="'"+s
 return '"'+s.replaceAll('"','""')+'"'
}
$('csv').onclick=()=>{
 const lines=[['drawing','pages_scanned','threshold','symbol','expected_total','kept_total','status','page','x_pt','y_pt','similarity','rotation_ccw','scale']]
 for(const [i,t] of templates.entries()){
  const prefix=[$('filename').textContent,report.pages.join(' '),report.threshold,t.name,t.qty,kept(i).length]
  if(!report.items[i].length)lines.push([...prefix,'no_match','','','','','',''])
  for(const r of report.items[i])lines.push([...prefix,r.pending?'pending_review':(r.removed?'excluded_':'kept_')+(r.manual?'manual':r.confirmed?'confirmed':'auto'),r.page,r.x.toFixed(2),r.y.toFixed(2),r.score??'',r.angle??'',r.scale??''])
 }
 download(new Blob(['\uFEFF'+lines.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv'}),'symbol-audit.csv')
}
$('print').onclick=()=>{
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
function sample(){
 if((doc||templates.length)&&!confirm('Replace the current drawing and list with the sample?'))return
 action(async()=>{
  note('Opening the sample…')
  const r=await fetch('./sample.pdf')
  if(!r.ok)throw Error('Could not load sample.')
  await openDoc(new Uint8Array(await r.arrayBuffer()),'Sample · Valve schedule.pdf',1)
  templates=[]
  createTemplate('Actuated valve',9,[90,140,60,60])
  createTemplate('Circular marker',4,[330,140,60,60])
  createTemplate('Diamond',3,[330,290,60,60])
  selected=0;$('threshold').value=82;list();await scan()
 })
}
$('demo').onclick=$('sample').onclick=sample
list();setLock(false)
