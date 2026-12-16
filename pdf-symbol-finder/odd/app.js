'use strict'
const $=id=>document.getElementById(id)
const picture=$('picture'), ctx=picture.getContext('2d',{willReadFrequently:true})
const marks=$('marks'), pen=marks.getContext('2d')
const params=new URLSearchParams(location.search)
let seed=(Number(params.get('seed'))>>>0)||59
let cols=+params.get('cols')===12?12:25,rows=cols===25?20:8
let area, key=[], picks=[], ranking=[], focus=0, personal=false, started=0
let grid=false,expanded=false,drag=null,busy=false,version=0,worker
const mint='#65edca', amber='#ffb75c', pink='#f588b0'
const coord=i=>'R'+(1+Math.floor(i/cols))+' · C'+(1+i%cols)
const bounds=i=>[area.x+(i%cols)*area.w/cols,area.y+Math.floor(i/cols)*area.h/rows,area.w/cols,area.h/rows]
const flagged=()=>ranking.filter(r=>r.flag)
const correct=indices=>key.filter(k=>indices.includes(k.index)).length
const msg=s=>$('status').textContent=s
function btn(text,action){
 const b=document.createElement('button')
 b.textContent=text;b.onclick=action;return b
}
function timeText(t){
 return String(Math.floor(t/60000)).padStart(2,0)+':'+(t/1000%60).toFixed(1).padStart(4,0)
}
setInterval(()=>{if(started)$('timer').textContent=timeText(performance.now()-started)},100)
function full(){return {x:0,y:0,w:picture.width,h:picture.height}}
function clearResults(){
 version++;worker?.terminate();busy=false;started=0;ranking=[];picks=[]
 $('timer').textContent='00:00.0';$('results').hidden=true
 $('spot').hidden=true
 $('rank').replaceChildren();$('run').disabled=false;msg('')
 $('run').textContent=personal?'检测阵列':'开始挑战'
 $('phase').textContent='你的挑战';$('direct').hidden=personal
 $('share').hidden=personal;$('miss').hidden=personal
 $('foot').textContent=personal?'规则阵列 · 请人工复核':'合成挑战 · 不代表真实产线表现'
 updatePicks()
}
function layout(){
 marks.width=picture.width;marks.height=picture.height
 $('port').classList.toggle('expanded',expanded||personal)
 $('surface').style.width=expanded?Math.max(picture.width,cols*78)+'px':'100%'
 $('expand').textContent=expanded?'适应窗口':'放大 ⤢'
 $('batch').textContent=(personal?'ROI':'#'+seed)+'   /   '+cols+' × '+rows
 $('grid').setAttribute('aria-pressed',grid)
 inspect(Math.min(focus,cols*rows-1))
 paint()
}
function loadGame(){
 personal=false;grid=false;expanded=false;drag=null
 $('level').value=String(cols); $('play').hidden=false;$('personal').hidden=true
 $('custom').setAttribute('aria-pressed','false');$('game').setAttribute('aria-pressed','true')
 $('title').textContent=cols*rows+' 个零件，哪 3 个不一样？'
 $('desc').textContent='点击可疑零件，比一比你和算法能否发现同一批异常。'
 $('note').textContent='悬停查看细节';picture.style.touchAction='auto'
 key=drawParts(picture,cols,rows,seed);area=full();focus=0
 $('cols').value=cols;$('rows').value=rows
 clearResults();layout()
}
function usePicture(){
 personal=true;grid=true;expanded=false;drag=null;key=[]
 $('custom').setAttribute('aria-pressed','true');$('game').setAttribute('aria-pressed','false')
 $('title').textContent='检查重复阵列中的异常'
 $('desc').textContent='选择同一类物体占多数的正视图。设置行列数，让网格对齐每个物体。'
 $('note').textContent='拖框划定阵列';picture.style.touchAction='none'
 $('play').hidden=true;$('personal').hidden=false
 area=full();focus=0;settings()
}
function settings(){
 cols=Math.max(1,Math.min(80,Math.floor(+$('cols').value)||1))
 rows=Math.max(1,Math.min(80,Math.floor(+$('rows').value)||1))
 clearResults();layout()
}
function inspect(i){
 focus=i
 const ref=ranking.length?ranking[Math.floor(ranking.length*.75)].index:(i+1)%(cols*rows)
 for(const [id,idx] of [['detail',i],['normal',ref]]){
  const c=$(id).getContext('2d')
  c.fillStyle='#0c1523';c.fillRect(0,0,144,144)
  const [x,y,w,h]=bounds(idx),s=134/Math.max(w,h)
  c.drawImage(picture,x,y,w,h,(144-w*s)/2,(144-h*s)/2,w*s,h*s)
 }
 $('ref').textContent=ranking.length?'典型格 '+coord(ref):'相邻格'
 $('coord').textContent=$('focus').textContent=coord(i)
 const result=ranking.find(a=>a.index===i)
 if(result?.hotspot&&result.score>0){
  const [x,y,size]=result.hotspot
  const c=$('detail').getContext('2d'),[,,w,h]=bounds(i),s=134/Math.max(w,h)
  const u=72+(x-.5)*w*s,v=72+(y-.5)*h*s
  const radius=Math.max(9,Math.max(w,h)*s*size)
  c.beginPath();c.arc(u,v,radius,0,Math.PI*2)
  c.strokeStyle='#18131e';c.lineWidth=4;c.stroke()
  c.strokeStyle=pink;c.lineWidth=2;c.stroke()
 }
 const label=key.find(a=>a.index===i)?.label
 $('info').textContent=result?
  (personal?'':(label||'正常样例')+' · ')+'差异分 '+result.score.toFixed(1)+(result.flag?' · 已标记':' · 未标记'):
  personal?'检查每格是否只包含一个完整物体。':'观察顶部定位键和内部触针。'
}
function paint(){
 pen.clearRect(0,0,marks.width,marks.height)
 const ratio=marks.width/(marks.clientWidth||marks.width)
 if(grid||drag){
  const a=drag?.rect||area
  pen.fillStyle='rgba(0,0,0,.5)';pen.fillRect(0,0,marks.width,marks.height)
  pen.clearRect(a.x,a.y,a.w,a.h)
  pen.strokeStyle='rgba(88,224,234,.72)';pen.lineWidth=ratio*.85;pen.beginPath()
  for(let i=0;i<=cols;i++){
   const x=a.x+i*a.w/cols;pen.moveTo(x,a.y);pen.lineTo(x,a.y+a.h)
  }
  for(let i=0;i<=rows;i++){
   const y=a.y+i*a.h/rows;pen.moveTo(a.x,y);pen.lineTo(a.x+a.w,y)
  }
  pen.stroke()
 }
 function outline(i,color,inset=0,line=2){
  const [x,y,w,h]=bounds(i),d=Math.min(w,h)*inset
  pen.strokeStyle=color;pen.lineWidth=Math.min(line*ratio,w/7,h/7)
  pen.strokeRect(x+d,y+d,w-2*d,h-2*d)
 }
 if(!drag){
  picks.forEach(i=>outline(i,mint,.11,2.5))
  flagged().forEach(r=>outline(r.index,amber,.025,2.3))
  if(ranking.length)key.filter(k=>!ranking.some(r=>r.flag&&r.index===k.index)).forEach(k=>outline(k.index,pink,.03))
  outline(focus,'rgba(255,255,255,.85)',.01,1)
 }
}
function updatePicks(){
 $('picks').replaceChildren()
 for(let j=0;j<3;j++){
  const i=picks[j]
  if(i===undefined){
   const s=document.createElement('span');s.textContent='＋';$('picks').append(s)
  }else $('picks').append(btn(coord(i),()=>ranking.length?jump(i):choose(i)))
 }
}
function start(){
 started=performance.now();$('phase').textContent='已选 '+picks.length+' / 3'
 $('run').textContent='提交并对比';$('direct').hidden=true
 msg('点击选中，再点取消。提交后揭晓结果。')
}
function choose(i){
 inspect(i)
 if(!personal&&!ranking.length&&!busy){
  if(!started)start()
  if(picks.includes(i))picks=picks.filter(n=>n!==i)
  else if(picks.length<3)picks.push(i)
  else msg('已选满 3 个。可先取消一个，再重新选择。')
  $('phase').textContent='已选 '+picks.length+' / 3'
  updatePicks()
 }
 paint()
}
function jump(i){
 inspect(i);paint()
 const [x,y,w,h]=bounds(i)
 const port=$('port')
 port.scrollTo({left:(x+w/2)*picture.clientWidth/picture.width-port.clientWidth/2,
 top:(y+h/2)*picture.clientHeight/picture.height-port.clientHeight/2,behavior:'smooth'})
 if((port.getBoundingClientRect().bottom<100||port.getBoundingClientRect().top>innerHeight)&&!personal)port.scrollIntoView({block:'center'})
}
function point(e){
 const b=picture.getBoundingClientRect()
 return [Math.max(0,Math.min(picture.width,Math.round((e.clientX-b.left)*picture.width/b.width))),
 Math.max(0,Math.min(picture.height,Math.round((e.clientY-b.top)*picture.height/b.height)))]
}
function cell(x,y){
 const u=Math.floor((x-area.x)*cols/area.w),v=Math.floor((y-area.y)*rows/area.h)
 return u<0||u>=cols||v<0||v>=rows?-1:v*cols+u
}
picture.onpointerdown=e=>{
 if(!personal||e.button!==0||!e.isPrimary)return
 const [x,y]=point(e);drag={x,y};picture.setPointerCapture(e.pointerId)
}
picture.onpointermove=e=>{
 const [x,y]=point(e)
 if(drag){
  drag.rect={x:Math.min(x,drag.x),y:Math.min(y,drag.y),w:Math.abs(x-drag.x),h:Math.abs(y-drag.y)}
  paint()
 }else if(e.pointerType!=='touch'){
  const i=cell(x,y);if(i>=0&&i!==focus){inspect(i);paint()}
 }
}
picture.onpointercancel=()=>{drag=null;paint()}
picture.onpointerup=e=>{
 if(!drag)return
 const r=drag.rect;drag=null
 if(r&&r.w>=10&&r.h>=10){area=r;grid=true;settings()}
 else{const i=cell(...point(e));if(i>=0)inspect(i);paint()}
}
picture.onclick=e=>{if(!personal){const i=cell(...point(e));if(i>=0)choose(i)}}
picture.onkeydown=e=>{
 const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols}[e.key]
 if(delta){e.preventDefault();jump(Math.min(cols*rows-1,Math.max(0,focus+delta)))}
 if(['Enter',' '].includes(e.key)){e.preventDefault();choose(focus)}
}
function finish(list,ms){
 $('spot').hidden=false
 busy=false;ranking=list;$('run').disabled=false;$('results').hidden=false
 $('run').textContent=personal?'重新检测':'下一组挑战';$('phase').textContent='本轮结果'
 const hits=flagged().map(r=>r.index)
 const user=picks.length?'你找到 '+correct(picks)+' / 3 · ':''
 $('summary').textContent=personal?'已标记 '+hits.length+' / '+ranking.length+' 格':
  user+'算法找到 '+correct(hits)+' / 3，误报 '+(hits.length-correct(hits))+' 格'
 msg('检测耗时 '+ms+' ms · '+(hits.length?'按差异排序，点击定位':'未触发标记，仍可查看高分格'))
 $('rank').replaceChildren()
 const top=ranking.slice(0,Math.max(6,Math.min(hits.length,50)))
 if(hits.length>50)msg('仅显示前 50 格，完整结果请导出 CSV。')
 for(const r of top){
  const b=btn(coord(r.index),()=>jump(r.index))
  const s=document.createElement(r.flag?'b':'small')
  s.textContent=(r.flag?'标记 ':'复核 ')+r.score.toFixed(1)
  b.append(s);$('rank').append(b)
 }
 updatePicks();jump(ranking[0].index)
}
function scan(){
 if(busy)return
 if(cols*rows<6||cols*rows>1600||Math.min(area.w/cols,area.h/rows)<12){
  msg('请使用 6 至 1,600 格的阵列，每格宽高至少 12 像素。');return
 }
 if(started)$('timer').textContent=timeText(performance.now()-started)
 started=0;busy=true;$('run').disabled=true;$('direct').hidden=true
 msg('正在逐格对齐并分析局部差异…')
 const pixels=ctx.getImageData(area.x,area.y,area.w,area.h)
 const token=++version,begin=performance.now()
 const code='const detect='+detectOdd.toString()+';onmessage=({data:d})=>postMessage(detect(d.pixels,d.cols,d.rows))'
 const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
 worker=new Worker(url);URL.revokeObjectURL(url)
 worker.onmessage=e=>{
  if(token!==version)return
  worker.terminate();finish(e.data,Math.round(performance.now()-begin))
 }
 worker.onerror=()=>{if(token===version){clearResults();msg('分析失败，请减小阵列或换用新版浏览器。')}}
 worker.postMessage({pixels,cols,rows},[pixels.data.buffer])
}
function next(){
 seed=crypto.getRandomValues(new Uint32Array(1))[0]||1
 cols=+$('level').value;rows=cols===25?20:8
 loadGame()
}
$('game').onclick=()=>{cols=+$('level').value;rows=cols===25?20:8;loadGame()}
$('custom').onclick=()=>{if(!personal){usePicture();msg('当前是练习图。可先尝试检测，或选择自己的图片。')}}
$('level').onchange=$('shuffle').onclick=next
$('run').onclick=()=>{if(personal||started)scan();else if(ranking.length)next();else start()}
$('direct').onclick=scan
$('grid').onclick=()=>{grid=!grid;layout()}
$('expand').onclick=()=>{expanded=!expanded;layout();jump(focus)}
$('full').onclick=()=>{area=full();settings()}
for(const id of ['cols','rows']){
 $(id).oninput=settings
 $(id).onchange=()=>{$(id).value=id==='cols'?cols:rows}
}
$('browse').onclick=()=>$('file').click()
$('file').onchange=e=>{openImage(e.target.files[0]);e.target.value=''}
window.addEventListener('paste',e=>{if(e.clipboardData.files[0])openImage(e.clipboardData.files[0])})
window.addEventListener('dragover',e=>e.preventDefault())
window.addEventListener('drop',e=>{e.preventDefault();openImage(e.dataTransfer.files[0])})
async function openImage(file){
 if(!file)return
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>30*1024**2){
  msg('请选择不超过 30 MB 的 PNG、JPG 或 WebP。');return
 }
 try{
  const im=await createImageBitmap(file)
  const s=Math.min(1,4096/Math.max(im.width,im.height))
  picture.width=Math.max(1,Math.round(im.width*s));picture.height=Math.max(1,Math.round(im.height*s))
  ctx.fillStyle='white';ctx.fillRect(0,0,picture.width,picture.height)
  ctx.drawImage(im,0,0,picture.width,picture.height);im.close()
  usePicture();msg('设置实际行列数并检查网格，再点击检测。')
 }catch{msg('无法读取图片，请换用 PNG 或 JPG。')}
}
function download(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
$('save').onclick=()=>{
 const lines=['row,column,x,y,width,height,score,flag,selected,ground_truth']
 for(const {index:i,score,flag} of ranking)lines.push([1+Math.floor(i/cols),i%cols+1,...bounds(i).map(Math.round),
 score.toFixed(3),+flag,personal?'':+picks.includes(i),personal?'':+key.some(k=>k.index===i)].join(','))
 download(new Blob([lines.join('\n')],{type:'text/csv'}),'inspection.csv')
}
$('png').onclick=()=>{
 const out=document.createElement('canvas');out.width=picture.width;out.height=picture.height
 const c=out.getContext('2d');c.drawImage(picture,0,0);c.drawImage(marks,0,0)
 out.toBlob(b=>download(b,'inspection.png'))
}
$('share').onclick=async()=>{
 const link='https://naxgotomakeit.github.io/pdf-symbol-finder/odd/?seed='+seed+'&cols='+cols
 try{await navigator.clipboard.writeText(link);msg('同题链接已复制，不含你的答案。')}
 catch{window.prompt('复制同题链接',link)}
}
window.addEventListener('resize',paint)
loadGame()
