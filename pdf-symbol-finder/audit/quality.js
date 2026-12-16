// Check the same ink channel as the matcher. No minimum ink percentage:
// one-pixel strokes may be meaningful, even in a mostly white crop.
export function checkSymbol({width:w, height:h, data}) {
  const n = w*h
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 2 || h < 2 ||
      data?.length !== 4*n) throw Error('Select a larger symbol.')
  const blank = () => { throw Error('Select a clearer symbol with more contrast.') }
  const line = () => { throw Error('Include a corner or junction in the selection.') }
  const noise = () => { throw Error('Select a cleaner symbol or increase the render scale.') }
  const values = new Uint8Array(n)
  const histogram = new Uint32Array(256)
  let sum = 0
  for (let i=0; i<n; i++) {
    const p = 4*i
    const ink = 255-Math.min(data[p], data[p+1], data[p+2])
    values[i] = Math.round(ink * data[p+3]/255)
    histogram[values[i]]++
    sum += values[i]
  }

  // Otsu split works for light-on-dark and dark-on-light symbols.
  let size=0, mass=0, best=0, split=0, dark=0, contrast=0
  for (let t=0; t<255; t++) {
    size += histogram[t]
    mass += t*histogram[t]
    if (!size || size===n) continue
    const delta = (sum-mass)/(n-size)-mass/size
    const separation = size*(n-size)*delta*delta
    if (separation>best) {
      best=separation
      split=t
      dark=n-size
      contrast=delta
    }
  }
  const minority = Math.min(dark,n-dark)
  if (contrast<16 || minority<4) blank()
  for (let i=0; i<n; i++) values[i] = (values[i]>split)===(dark<=n/2) ? 1 : 0

  // Test the spatial distribution of boundary midpoints. A single
  // diagonal edge has many horizontal and vertical transitions but all
  // of them lie within a narrow band around one line.
  let count=0, sx=0, sy=0, xx=0, xy=0, yy=0, vertical=0
  function boundary(x,y) {
    count++
    sx+=x; sy+=y
    xx+=x*x; xy+=x*y; yy+=y*y
  }
  for (let y=0; y<h; y++) {
    for (let x=0; x<w; x++) {
      const i=y*w+x
      if (x && values[i]!==values[i-1]) boundary(x-.5,y)
      if (y && values[i]!==values[i-w]) {
        boundary(x,y-.5)
        vertical++
      }
    }
  }
  if (!vertical || vertical===count) line()
  const a=xx/count-(sx/count)**2
  const b=xy/count-sx*sy/(count*count)
  const c=yy/count-(sy/count)**2
  if ((a+c-Math.hypot(a-c,2*b))/2 < .15) line()
  if (count > .38*(2*n-w-h)) noise()

  // Sparse salt-and-pepper noise passes a simple edge-density check.
  // Count support in connected strokes, allowing diagonals.
  let supported=0
  const queue = new Uint32Array(minority)
  for (let start=0; start<n; start++) {
    if (!values[start]) continue
    queue[0]=start
    values[start]=0
    let end=1
    for (let k=0; k<end; k++) {
      const i=queue[k], x=i%w, y=(i-x)/w
      for (let v=Math.max(0,y-1); v<=Math.min(h-1,y+1); v++) {
        for (let u=Math.max(0,x-1); u<=Math.min(w-1,x+1); u++) {
          const j=v*w+u
          if (values[j]) { values[j]=0; queue[end++]=j }
        }
      }
    }
    if (end>=4) supported+=end
    if (supported>=minority*.55) return
  }
  noise()
}

// A high global correlation can hide a missing dot or a different junction.
// Compare local stroke occupancy after undoing the matched quarter-turn. Allow
// small edge displacement, but route coherent unexplained patches to review.
export function differs(t, page, x, y, angle, scale) {
  const w=t.width,h=t.height,sw=Math.round(w*scale),sh=Math.round(h*scale)
  const turn=angle/90, W=turn%2?sh:sw, H=turn%2?sw:sh
  const left=x-(W>>1),top=y-(H>>1)
  const nx=Math.min(64,w),ny=Math.min(64,h)
  const a=new Uint8Array(nx*ny),b=new Uint8Array(nx*ny)
  const ink=(img,i)=>255-Math.min(img.data[i],img.data[i+1],img.data[i+2])
  let lo=255,hi=0
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const u=(i+.5)/nx,v=(j+.5)/ny
    const px=Math.floor(u*sw),py=Math.floor(v*sh)
    const col=turn===0?px:turn===1?py:turn===2?sw-1-px:sh-1-py
    const row=turn===0?py:turn===1?sw-1-px:turn===2?sh-1-py:px
    const k=j*nx+i
    a[k]=ink(t,4*(Math.floor(v*h)*w+Math.floor(u*w)))
    b[k]=ink(page,4*((top+row)*page.width+left+col))
    lo=Math.min(lo,a[k]);hi=Math.max(hi,a[k])
  }
  const cut=(lo+hi)*.5
  const pitch=nx+1, integral=new Uint16Array(pitch*(ny+1))
  const side=Math.max(3,Math.round(Math.min(nx,ny)*.12))
  for(let j=1;j<ny-1;j++){
    let sum=0
    for(let i=1;i<nx-1;i++){
      const k=j*nx+i
      if((a[k]>cut)!==(b[k]>cut)){
        const m=a[k]>cut?b:a
        const fg=a[k]>cut?a:b
        if(Math.max(m[k-1],m[k+1],m[k-nx],m[k+nx])<cut &&
          Math.min(fg[k-1],fg[k+1],fg[k-nx],fg[k+nx])>cut)sum++
      }
      const pos=(j+1)*pitch+i+1
      integral[pos]=sum+integral[pos-pitch]
      if(i>=side&&j>=side){
        const base=pos-pitch*side
        const local=integral[pos]-integral[base]-integral[pos-side]+integral[base-side]
        if(local>=Math.ceil(side*side*.24))return true
      }
    }
  }
  return false
}
