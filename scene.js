/* HTML-in-canvas furniture: rigid parts, orbit camera, and slotted cam locks. */
(() => {
  const clamp = n => Math.max(0, Math.min(1, n));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const mul = (a, n) => a.map(v => v * n);
  const corners = [[-96, -53], [96, -53], [-96, 53], [96, 53]];
  const floorPoint = (x, y, h) => [(x / .86 + y / .72) / 2, (y / .72 - x / .86) / 2, h];
  function transform(center, yaw = 0, pitch = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return p => {
      const x = p[0] * cp + p[2] * sp, h = -p[0] * sp + p[2] * cp;
      return [center[0] + x * c - p[1] * s, center[1] + x * s + p[1] * c, center[2] + h];
    };
  }
  class TableScene {
    constructor(canvas, { labels = [], camButtons = [], amount = 0 } = {}) {
      Object.assign(this, { canvas, labels, camButtons, amount, yaw: 0, camTurns: [0, 0, 0, 0], showLabels: true });
      this.ctx = canvas.getContext('2d');
      this.native = typeof this.ctx.drawElementImage === 'function' && typeof canvas.requestPaint === 'function';
      const style = getComputedStyle(document.documentElement);
      this.colors = Object.fromEntries(['ink','rule','wood','wood-side','wood-dark','grain','metal','metal-light','metal-dark','hole','accent','shadow'].map(k => [k, style.getPropertyValue(`--color-${k}`).trim()]));
      if (this.native && labels.length) canvas.addEventListener('paint', () => this.draw());
      else if (labels.length) {
        document.getElementById('support-note').hidden = false;
        for (const child of Array.from(canvas.children)) canvas.parentElement.append(child);
      }
      for (const el of [...labels, ...camButtons]) for (const name of ['change', 'focusin', 'focusout']) el.addEventListener(name, () => this.requestDraw());
      this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(canvas); this.resize();
    }
    resize() {
      const r = this.canvas.getBoundingClientRect(); this.width = r.width; this.height = r.height;
      this.dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.round(r.width * this.dpr); this.canvas.height = Math.round(r.height * this.dpr); this.requestDraw();
    }
    setAmount(a) { this.amount = clamp(a); this.requestDraw(); }
    setRotation(degrees) { this.yaw = degrees * Math.PI / 180; this.requestDraw(); }
    setCamTurns(turns) { this.camTurns = turns.map(clamp); this.requestDraw(); }
    requestDraw() { if (this.native && this.labels.length) this.canvas.requestPaint(); else this.draw(); }
    raw(p) {
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw), x = p[0] * c - p[1] * s, z = p[0] * s + p[1] * c;
      return [(x - z) * .86, (x + z) * this.elevation - p[2], x + z + 2 * this.elevation * p[2]];
    }
    project(p) { const q = this.raw(p); return [this.ox + q[0] * this.scale, this.oy + q[1] * this.scale]; }
    face(points, color, line = true, normal = null) { this.faces.push({ points, color, line, normal, kind:this.partKind }); }
    cube(t, w, d, h) {
      const x=w/2,z=d/2,y=h/2,bevel=Math.min(3,h/5);
      const ring=[[-x+bevel,-z],[x-bevel,-z],[x,-z+bevel],[x,z-bevel],[x-bevel,z],[-x+bevel,z],[-x,z-bevel],[-x,-z+bevel]];
      const zero=t([0,0,0]); const normal=n=>t(n).map((v,i)=>v-zero[i]);
      this.face(ring.map(([a,b])=>t([a,b,y])),'wood',true,normal([0,0,1]));
      this.face(ring.map(([a,b])=>t([a,b,-y])),'wood-dark',true,normal([0,0,-1]));
      ring.forEach((a,i)=>{
        const b=ring[(i+1)%ring.length], n=normal([b[1]-a[1],a[0]-b[0],0]);
        const tone=i%2 ? 'wood' : i===0||i===4 ? 'wood-side':'wood-dark';
        this.face([t([...a,-y]),t([...b,-y]),t([...b,y]),t([...a,y])],tone,true,n);
      });
      // Sparse grain on the broad faces gives each solid part a wood surface.
      for(let zline=-z+12;zline<z-8;zline+=16) {
        const points=[];for(let px=-x+7;px<x-6;px+=8)points.push(t([px,zline+Math.sin(px/33+zline)*.6,y+.1]));
        this.faces.push({points,color:'grain',stroke:true,weight:.5,normal:normal([0,0,1]),kind:this.partKind});
      }
      if(this.amount<.2){
        const footprint=ring.map(([a,b])=>t([a,b,-y]));
        this.shadows.push(footprint.map(p=>[p[0]+6,p[1]+6,0]));
      }
    }
    cylinder(t, radius, length, slot = null, threaded = false) {
      const ring = (h,r=radius) => Array.from({length:32},(_,i)=>t([Math.cos(i*Math.PI/16)*r,Math.sin(i*Math.PI/16)*r,h]));
      const bottom=ring(-length/2), top=ring(length/2);
      for(let i=0;i<32;i++) this.face([bottom[i],bottom[(i+1)%32],top[(i+1)%32],top[i]], i<8?'metal-light':i<20?'metal':'metal-dark',false);
      this.face(top,'metal-light'); this.face(bottom,'metal-dark');
      if(threaded) for(let h=-length/2+3;h<length/2-3;h+=6) {
        const points=ring(h);for(let j=0;j<32;j++)this.faces.push({points:[points[j],points[(j+1)%32]],color:'metal-dark',stroke:true,weight:.7,kind:this.partKind});
      }
      if(slot!==null) {
        const a=[Math.cos(slot)*radius*.7,Math.sin(slot)*radius*.7,length/2+.15];
        const b=[-a[0],-a[1],a[2]]; this.faces.push({points:[t(a),t(b)],color:'ink',stroke:true,weight:3});
      }
    }
    disk(t,r,color) { this.face(Array.from({length:32},(_,i)=>t([Math.cos(i*Math.PI/16)*r,Math.sin(i*Math.PI/16)*r,0])),color,false); }
    control(el,t,origin,u,v,width,height,enabled=true,sortCenter=null) {
      if(!el) return;
      const o=t(origin), p=t(add(origin,u)), q=t(add(origin,v));
      const du=p.map((n,i)=>n-o[i]), dv=q.map((n,i)=>n-o[i]);
      const normal=[du[1]*dv[2]-du[2]*dv[1],du[2]*dv[0]-du[0]*dv[2],du[0]*dv[1]-du[1]*dv[0]];
      const n=this.raw(normal)[2];
      el.hidden=!enabled || n<=.015;
      if(el.hidden) return;
      const points=[o,add(o,mul(du,width)),add(add(o,mul(du,width)),mul(dv,height)),add(o,mul(dv,height))];
      this.faces.push({points,el,width,height,o,p,q,kind:this.partKind,sortPoint:sortCenter?t(sortCenter):null});
    }
    build() {
      this.faces=[]; this.shadows=[]; this.partKind="tabletop";
      const a=this.amount, lift=clamp(a/.2), bolts=clamp((a-.2)/.2), legs=clamp((a-.4)/.32), cams=clamp((a-.72)/.08);
      this.elevation=.72-(.72-.42)*lift;
      const tt=transform(mix(floorPoint(-180,-80,10),[0,0,230],lift),-Math.PI/5*(1-lift));
      this.cube(tt,284,196,20);
      this.control(this.labels[0],tt,[-118,-50,10.2],[1,0,0],[0,1,0],236,100,this.showLabels);
      for(let i=0;i<4;i++) {
        const [cx,cz]=corners[i], sign=cz<0?-1:1;
        const lt=transform(mix(floorPoint(180,-230+i*150,27),[cx,cz,110],legs),-Math.PI/5*(1-legs),Math.PI/2*(1-legs));
        this.partKind="leg"; this.cube(lt,54,54,220);
        // All legs stay fixed about their long axis; only the round cam rotates.
        if(legs<.999) this.disk(p=>lt([p[0],p[1],110.1]),13,'hole');
        this.control(this.labels[5+i],lt,[-23,27.2,-80],[0,0,1],[1,0,0],124,46,this.showLabels,[0,27.2,0]);
        // The connector bolt starts flat on the floor and enters the tabletop.
        const boltCenter=mix(floorPoint(-280+i*85,110,31),[cx,cz,198],bolts);
        const bt=transform(boltCenter);
        this.partKind="bolt";
        if (legs < .999) {
          if (bolts >= .999) {
            // Only the shaft below the tabletop underside is exposed.
            const visibleBottom=boltCenter[2]-31;
            const exposed=220-visibleBottom;
            this.cylinder(transform([cx,cz,visibleBottom+exposed/2]),18,exposed,null,true);
          } else this.cylinder(bt,18,62,null,true);
        }
        this.control(this.labels[1+i],bt,[-10,-15,31.2],[1,0,0],[0,1,0],20,30,this.showLabels && bolts<.95,[0,0,31.2]);
        // Separate cam locks move from the floor into the transverse leg bore.
        const target=[cx,cz+sign*24,185];
        const cc=mix(floorPoint(-280+i*85,210,3),target,cams);
        const angle=sign*Math.PI/2*cams;
        const ct=p=>[cc[0]+p[0],cc[1]+p[1]*Math.cos(angle)+p[2]*Math.sin(angle),cc[2]-p[1]*Math.sin(angle)+p[2]*Math.cos(angle)];
        this.partKind="cam";
        if(cams>=.999) {
          // The barrel sits inside the bore; only its flush slotted face shows.
          const faceTransform=p=>ct([p[0],p[1],3.15+(p[2]||0)]);
          const n=[0,sign,0];
          this.face(Array.from({length:32},(_,j)=>faceTransform([Math.cos(j*Math.PI/16)*18,Math.sin(j*Math.PI/16)*18,0])),'metal-light',true,n);
          const angle=this.camTurns[i]*Math.PI;
          this.faces.push({points:[faceTransform([Math.cos(angle)*12,Math.sin(angle)*12,.2]),faceTransform([-Math.cos(angle)*12,-Math.sin(angle)*12,.2])],color:'ink',stroke:true,weight:2.2,normal:n,kind:'cam'});
        } else this.cylinder(ct,18,6,this.camTurns[i]*Math.PI);
        this.control(this.labels[9+i],ct,[-10,-15,3.2],[1,0,0],[0,1,0],20,30,this.showLabels && cams<.8);
        // Installed cams expose an actual HTML button on the slotted face.
        const u=[sign,0,0], v=[0,0,-1], id=p=>p;
        this.control(this.camButtons[i],id,[cx-sign*21,cz+sign*27.3,206],u,v,42,42,a>=.8);
      }
    }
    draw() {
      if(!this.width || !this.height) return;
      this.build();
      this.faces=this.faces.filter(f=>!f.normal || this.raw(f.normal)[2]>.001);
      const all=this.faces.flatMap(f=>f.points.map(p=>this.raw(p)));
      const minX=Math.min(...all.map(p=>p[0])),maxX=Math.max(...all.map(p=>p[0])),minY=Math.min(...all.map(p=>p[1])),maxY=Math.max(...all.map(p=>p[1]));
      const padding=24;
      this.scale=Math.min((this.width-2*padding)/(maxX-minX),(this.height-2*padding)/(maxY-minY));
      this.ox=(this.width-(minX+maxX)*this.scale)/2; this.oy=(this.height-(minY+maxY)*this.scale)/2;
      const ctx=this.ctx;ctx.setTransform(this.dpr,0,0,this.dpr,0,0);ctx.clearRect(0,0,this.width,this.height);
      for(const shadow of this.shadows){ctx.beginPath();shadow.forEach((p,i)=>{const q=this.project(p);i?ctx.lineTo(...q):ctx.moveTo(...q);});ctx.closePath();ctx.fillStyle=this.colors.shadow;ctx.fill();}
      const depth=f=>(f.sortPoint?this.raw(f.sortPoint)[2]:f.points.reduce((sum,p)=>sum+this.raw(p)[2],0)/f.points.length)+(f.stroke?.02:0);
      this.faces.sort((a,b)=>{
        // Once raised, the solid tabletop is above every other part. Painting
        // it last prevents large-face centroid sorting exposing hidden joints.
        if(this.amount>=.2 && (a.kind==='tabletop')!==(b.kind==='tabletop'))return a.kind==='tabletop'?1:-1;
        return depth(a)-depth(b);
      });
      for(const face of this.faces) {
        if(face.el) {
          const o=this.project(face.o),p=this.project(face.p),q=this.project(face.q);
          const matrix=[p[0]-o[0],p[1]-o[1],q[0]-o[0],q[1]-o[1],...o];
          if(this.native) {ctx.save();ctx.transform(...matrix);const m=ctx.drawElementImage(face.el,0,0,face.width,face.height);if(m)face.el.style.transform=m.toString();ctx.restore();}
          else face.el.style.transform=`matrix(${matrix.join(',')})`;
          continue;
        }
        ctx.beginPath();face.points.forEach((p,i)=>{const q=this.project(p);i?ctx.lineTo(...q):ctx.moveTo(...q);});
        if(!face.stroke||face.closed)ctx.closePath();
        if(!face.stroke){ctx.fillStyle=this.colors[face.color];ctx.fill();}
        if(face.stroke||face.line){ctx.strokeStyle=this.colors[face.stroke?face.color:'ink'];ctx.lineWidth=face.weight||.8;ctx.stroke();}
      }
    }
  }
  window.TableScene=TableScene;
  const teaser=document.getElementById('teaser');if(teaser)new TableScene(teaser,{amount:.65});
})();
