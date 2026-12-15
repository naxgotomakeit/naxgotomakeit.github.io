importScripts('./opencv-5.js')
// The worker owns all OpenCV allocations. Only pixel data crosses the boundary.
self.onmessage=async ({data:{pages,rect,threshold}})=>{
 try{
  const cv=await self.cv
  const [x,y,w,h]=rect
  const owned=[]
  const own=m=>{owned.push(m);return m}
  try{
   const inputs=pages.map(({width,height,data})=>{
    const mat=own(new cv.Mat(height,width,cv.CV_8UC1)), dst=mat.data
    for(let i=0,j=0;i<dst.length;i++,j+=4)dst[i]=255-Math.min(data[j],data[j+1],data[j+2])
    return mat
   })
   const roi=own(inputs[0].roi(new cv.Rect(x,y,w,h)))
   const t=own(roi.clone()), temp=own(new cv.Mat()), rot=own(new cv.Mat()), scores=own(new cv.Mat())
   const range=cv.minMaxLoc(t)
   if(range.maxVal-range.minVal<4)throw Error('Select a visible symbol.')
   const output=inputs.map(src=>{
    const candidates=[]
    for(const scale of [1,.9,1.1]){
     cv.resize(t,temp,new cv.Size(Math.round(w*scale),Math.round(h*scale)),0,0,cv.INTER_AREA)
     for(let i=0;i<4;i++){
      if(i)cv.rotate(temp,rot,[0,cv.ROTATE_90_COUNTERCLOCKWISE,cv.ROTATE_180,cv.ROTATE_90_CLOCKWISE][i])
      const patch=i?rot:temp
      if(patch.rows>src.rows||patch.cols>src.cols)continue
      cv.matchTemplate(src,patch,scores,cv.TM_CCOEFF_NORMED)
      const values=scores.data32F,n=scores.cols
      for(let j=0;j<values.length;j++){
       const score=values[j]
       if(!(score>=threshold))continue
       const u=j%n,v=Math.floor(j/n)
       if((u&&values[j-1]>score)||(v&&values[j-n]>score)||
        (u<n-1&&values[j+1]>score)||(v<scores.rows-1&&values[j+n]>score))continue
       if(candidates.length>=30000)throw Error('Too many matches. Raise similarity or select a more distinctive symbol.')
       candidates.push([u+(patch.cols>>1),v+(patch.rows>>1),90*i,scale,+score.toFixed(5)])
      }
     }
    }
    const hits=[]
    for(const row of candidates.sort((a,b)=>b[4]-a[4])){
     if(hits.every(([u,v])=>Math.hypot(u-row[0],v-row[1])>Math.min(w,h)*row[3]*.6))hits.push(row)
     if(hits.length>1500)throw Error('Over 1500 hits. Raise similarity or select a larger symbol.')
    }
    return hits
   })
   self.postMessage({output})
  }finally{for(const mat of owned.reverse())mat.delete()}
 }catch(e){self.postMessage({error:String(e)})}
}
