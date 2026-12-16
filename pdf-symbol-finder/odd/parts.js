// All artwork is procedural. The challenge key is returned separately from the bitmap.
globalThis.drawParts = function drawParts(canvas, cols, rows, seed, count = 3) {
  const n = cols * rows;
  if (![cols, rows, count].every(Number.isInteger) || cols < 1 || rows < 1 ||
      count < 0 || count > n) throw new RangeError('Invalid tray dimensions or count');
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const types = ['顺时针旋转 90°', '缺少触针', '缺少定位键', '旋转 180°'];
  const order = Array.from({length:n}, (_, i) => i);
  const truth = [], defects = new Map();
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(random() * (n - i));
    [order[i], order[j]] = [order[j], order[i]];
    const type = i % types.length;
    truth.push({index:order[i], label:types[type]});
    defects.set(order[i], type);
  }
  canvas.width = cols * 64;
  canvas.height = rows * 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0c1523';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  function sprite(type) {
    const stamp = document.createElement('canvas');
    stamp.width = stamp.height = 64;
    const c = stamp.getContext('2d');
    c.translate(32,32);
    function metal(span, colors, reverse = false) {
      const d = reverse ? -span : span;
      const g = c.createLinearGradient(-d * .72, -d, d * .72, d);
      colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
      return g;
    }
    function fill(color) {
      c.fillStyle = color;
      c.fill();
    }
    function disk(x,y,r,color) {
      c.beginPath();
      c.arc(x,y,r,0,Math.PI*2);
      fill(color);
    }
    function box(x,y,w,h,r,color) {
      c.beginPath();
      c.roundRect(x,y,w,h,r);
      fill(color);
    }
    const edge = ['#f5fbff','#acc2d1','#516e88','#263d58'];
    const rim = ['#bcd0de','#edf6fa','#7d9ab4','#bccfdf','#59718a'];
    const dark = ['#07111d','#263b4d','#5b7489'];
    // Floating collar above the tray, stepped bright lathed edges.
    disk(0,2,27,'#050b14');
    disk(0,0,26,metal(22,edge));
    disk(0,0,24.7,metal(22,dark));
    disk(0,0,23.3,metal(21,rim));
    disk(0,0,21.8,metal(18,edge));
    disk(0,0,20.5,metal(17,dark));
    disk(0,0,19.5,metal(15,rim,true));
    disk(0,0,17.9,metal(15,dark));
    disk(0,.6,15.8,metal(14,['#040910','#0e1b2c','#193046']));
    // Keep incident light fixed even for rotated connectors.
    const angle = type === 0 ? Math.PI/2 : type === 3 ? Math.PI : 0;
    const point = (x,y) => [x*Math.cos(angle)-y*Math.sin(angle), x*Math.sin(angle)+y*Math.cos(angle)];
    for (const [i,pair] of [[0,-6.6],[-6.3,4.8],[6.3,4.8]].entries()) {
      const [x,y] = point(...pair);
      c.save();
      c.translate(x,y);
      disk(0,0,5.1,metal(4,dark));
      disk(0,0,4.3,'#010916');
      if (!(i === 2 && type === 1)) {
        disk(0,0,3.7,metal(3.2,['#fff5ce','#f6d389','#ac7233']));
        disk(-.4,-.6,2.4,metal(2,['#ffffee','#ffda85','#d69846']));
      }
      c.restore();
    }
    c.rotate(angle);
    box(-6.5,-26,13,12,2,'#152331');
    if (type !== 2) {
      box(-5.5,-25.5,11,10.5,1.7,'#b7610a');
      box(-5.5,-25.5,11,8.5,1.7,'#ffae17');
      box(-4.5,-25,9,1.6,.8,'#ffe6a0');
    }
    box(-3.5,18.4,7,3.8,1.1,'#314860');
    return stamp;
  }
  const sprites = [-1,0,1,2,3].map(sprite);
  for (let i = 0; i < n; ++i) {
    const jitter = () => Math.floor(3*random()) - 1;
    const x = (i%cols) * 64 + jitter();
    const y = Math.floor(i/cols) * 64 + jitter();
    ctx.globalAlpha = .945 + .055 * random();
    ctx.drawImage(sprites[(defects.get(i) ?? -1)+1],x,y);
  }
  ctx.globalAlpha = 1;
  return truth;
};
