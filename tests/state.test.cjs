// Dependency-free checks of real controller/renderer code. Browser painting and
// hit testing still require Chrome; this intentionally does not pretend otherwise.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');

function boot({ native = true, saved = null, blockedStorage = false, width = 720, height = 450 } = {}) {
  const ids = [...fs.readFileSync(path.join(root, 'table.html'), 'utf8').matchAll(/id="([^"]+)"/g)].map(m => m[1]);
  let drawCalls = 0, lastMatrix = null;
  const painted = [], geometry = [];
  function element(id) {
    const listeners = {};
    return { id, checked: false, disabled: false, hidden: false, value: '', style: {}, dataset: {}, children: [],
      addEventListener(name, callback) { (listeners[name] ||= []).push(callback); },
      dispatch(name) { for (const callback of listeners[name] || []) callback({ target: this }); },
      setAttribute(name, value) { this[name] = value; }, removeAttribute(name) { delete this[name]; },
      getBoundingClientRect() { return { width, height }; },
      scrollIntoView() {}, parentElement: { append() {} }
    };
  }
  const elements = Object.fromEntries(ids.map(id => [id, element(id)]));
  const steps = Array.from({ length: 4 }, (_, i) => Object.assign(element(`step-${i}`), { dataset: { step: String(i) } }));
  const joints = Array.from({length:4},(_,i)=>Object.assign(element(`joint-${i}`),{dataset:{joint:String(i)}}));
  const panel=element('inventory-panel');
  const ctx = new Proxy({}, { get(target, name) {
    if (name === 'moveTo' || name === 'lineTo') return (x, y) => geometry.push([x, y]);
    if (name === 'ellipse') return (x, y, rx, ry) => geometry.push([x - rx, y - ry], [x + rx, y + ry]);
    if (name === 'transform') return (...matrix) => { lastMatrix = matrix; };
    if (name === 'drawElementImage') return native ? (...args) => { drawCalls++; painted.push({ id: args[0].id, args: args.slice(1), matrix: lastMatrix }); } : undefined;
    return target[name] || (() => {});
  } });
  elements.assembly.getContext = () => ctx;
  if (native) elements.assembly.requestPaint = () => elements.assembly.dispatch('paint');
  let stored = saved;
  const context = { console, structuredClone, performance, window: null,
    document: { getElementById: id => elements[id], querySelectorAll: selector => selector === '[data-joint]' ? joints : steps, querySelector: () => panel, documentElement: {}, addEventListener() {} },
    getComputedStyle: () => ({ getPropertyValue: () => 'oklch(50% .01 90)' }),
    ResizeObserver: class { observe() {} }, devicePixelRatio: 2,
    localStorage: { getItem() { if (blockedStorage) throw Error('blocked'); return stored; }, setItem(key, value) { if (blockedStorage) throw Error('blocked'); stored = value; } },
    matchMedia: () => ({ matches: true, addEventListener() {} }), requestAnimationFrame: () => 1, cancelAnimationFrame() {}
  };
  context.window = context;
  vm.createContext(context);
  for (const file of ['scene.js', 'table.js']) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
  function click(id) { assert.equal(elements[id].disabled, false); elements[id].dispatch('click'); }
  function check(id, value = true) { assert.equal(elements[id].disabled, false); elements[id].checked = value; elements[id].dispatch('change'); }
  function inventory() { ['part-top', ...[1, 2, 3, 4].map(i => `part-stud-${i}`), ...[1, 2, 3, 4].map(i => `part-leg-${i}`), ...[1, 2, 3, 4].map(i => `part-cam-${i}`)].forEach(id => check(id)); }
  return { elements, steps, click, check, inventory, stored: () => stored, draws: () => drawCalls, context, painted, geometry, joints, panel };
}

const partIds = ['part-top', ...['stud','leg','cam'].flatMap(name=>[1,2,3,4].map(i=>`part-${name}-${i}`))];

test('all thirteen loose parts have independently drawn controls at startup',()=>{
  const app=boot(); const ids=new Set(app.painted.map(p=>p.id));
  assert.equal(ids.size,13);
  for(const id of partIds)assert.equal(app.elements[id].checked,false);
  assert.equal(app.elements['inventory-summary'].textContent,'0 of 13 pieces found');
  assert.equal(app.elements['assemble-legs'].disabled,true);
});

test('floor controls do not overlap each other',()=>{
  const app=boot(); const latest=new Map(app.painted.map(p=>[p.id,p]));
  const rects=[...latest.values()].map(({id,matrix:[a,b,c,d,e,f],args:[,,w,h]})=>{
    const points=[[0,0],[w,0],[w,h],[0,h]].map(([x,y])=>[a*x+c*y+e,b*x+d*y+f]);
    return {id,left:Math.min(...points.map(p=>p[0])),right:Math.max(...points.map(p=>p[0])),top:Math.min(...points.map(p=>p[1])),bottom:Math.max(...points.map(p=>p[1]))};
  });
  for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){
    const a=rects[i],b=rects[j];assert.ok(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top,`${a.id} does not cover ${b.id}`);
  }
});

test('partial inventory updates exact counts and persists',()=>{
  const app=boot();app.check('part-leg-4');app.check('part-stud-4');app.check('part-cam-2');
  assert.equal(app.elements['legs-count'].textContent,'1 of 4');assert.equal(app.elements['studs-count'].textContent,'1 of 4');assert.equal(app.elements['cams-count'].textContent,'1 of 4');
  const restored=boot({saved:app.stored()});assert.equal(restored.elements['part-leg-4'].checked,true);assert.equal(restored.elements['part-leg-1'].checked,false);
});

test('completion enables existing buttons in place and marks the fixed status ready',()=>{
  const app=boot();app.inventory();
  assert.equal(app.elements['assemble-legs'].disabled,false);assert.equal(app.elements['manual-assembly'].disabled,false);
  assert.equal(app.panel.dataset.ready,'true');assert.match(app.elements['inventory-status'].textContent,/Everything is here/);
  assert.equal(app.elements['assemble-legs'].hidden,false);
  app.check('part-cam-4',false);assert.equal(app.elements['assemble-legs'].disabled,true);assert.equal(app.panel.dataset.ready,'false');
  const css=fs.readFileSync(path.join(root,'styles.css'),'utf8');assert.doesNotMatch(css,/line-through|output::after/);assert.match(css,/table-layout: fixed/);
});

test('automatic assembly positions all parts and tightens all four cams',()=>{
  const app=boot();app.inventory();app.click('assemble-legs');
  assert.equal(app.elements['assembly-range'].value,'100');assert.equal(app.elements['cams-assembly'].textContent,'4 of 4 tightened');
  assert.equal(app.elements.progress.value,0,'preview does not claim real-world completion');
});

test('manual assembly requires two quarter-turns on each separate cam',()=>{
  const app=boot();app.inventory();app.click('manual-assembly');
  assert.equal(app.elements['assembly-range'].value,'80');assert.equal(app.elements['joint-status'].textContent,'0 of 4 cam locks tightened');
  for(let i=0;i<4;i++){
    app.joints[i].dispatch('click');app.click('tighten-selected');
    assert.equal(app.elements[`tighten-cam-${i+1}`].disabled,false);
    app.click(`tighten-cam-${i+1}`);assert.equal(app.elements[`tighten-cam-${i+1}`].disabled,true);
  }
  assert.equal(app.elements['joint-status'].textContent,'4 of 4 cam locks tightened');
  app.click('loosen-cams');assert.equal(app.elements['joint-status'].textContent,'0 of 4 cam locks tightened');
});

test('orbit controls rotate both directions and normalize wraparound',()=>{
  const app=boot();app.click('rotate-right');assert.equal(app.elements['rotation-range'].value,'45');
  app.click('rotate-left');assert.equal(app.elements['rotation-range'].value,'0');
  for(let i=0;i<8;i++)app.click('rotate-right');assert.equal(app.elements['rotation-range'].value,'0');
});

test('cam tightening changes the cam slot without spinning the leg',()=>{
  const app=boot();const scene=new app.context.TableScene(app.elements.assembly,{amount:.8});
  scene.setCamTurns([0,0,0,0]);const before=scene.faces.filter(f=>['wood','wood-side','wood-dark'].includes(f.color)).map(f=>f.points);
  scene.setCamTurns([1,0,0,0]);const after=scene.faces.filter(f=>['wood','wood-side','wood-dark'].includes(f.color)).map(f=>f.points);
  assert.equal(JSON.stringify(before),JSON.stringify(after));
});

test('all shapes stay inside the canvas during assembly and a full camera orbit',()=>{
  for(const [width,height] of [[286,350],[366,390],[686,460],[720,520]]){
    const app=boot({width,height});const scene=new app.context.TableScene(app.elements.assembly);
    for(const amount of [0,.1,.2,.3,.4,.5,.6,.7,.8,.9,1])for(const angle of [0,45,90,135,180,225,270,315]){
      scene.setRotation(angle);scene.setAmount(amount);
      for(const f of scene.faces)for(const point of f.points){const [x,y]=scene.project(point);assert.ok(x>=23&&x<=width-23);assert.ok(y>=23&&y<=height-23);}
    }
  }
});

test('reset/undo restores inventory and manual cam progress',()=>{
  const app=boot();app.inventory();app.click('manual-assembly');app.click('tighten-selected');app.click('tighten-selected');
  app.click('reset');assert.equal(app.elements['inventory-summary'].textContent,'0 of 13 pieces found');
  app.click('undo-reset');assert.equal(app.elements['inventory-summary'].textContent,'13 of 13 pieces found');assert.equal(app.elements['joint-status'].textContent,'1 of 4 cam locks tightened');
});

test('storage errors and unsupported canvas API keep checklist usable',()=>{
  assert.equal(boot({saved:'{oops'}).elements.progress.value,0);
  const app=boot({native:false,blockedStorage:true});app.inventory();assert.equal(app.elements['support-note'].hidden,false);assert.match(app.elements['saved-note'].textContent,/this visit only/);
});

test('three hardware groups contain native legends and four independent checkboxes',()=>{
  const html=fs.readFileSync(path.join(root,'table.html'),'utf8');
  for(const name of ['legs','studs','cams']){
    const group=html.match(new RegExp(`<fieldset[^>]+id="${name}-group"[\\s\\S]*?</fieldset>`))[0];
    assert.match(group,/<legend[^>]*>[^<]+4 required/);assert.equal([...group.matchAll(new RegExp(`name="${name}"`,'g'))].length,4);
  }
});

test('visible HTML control centers are not painted over by furniture faces',()=>{
  const app=boot();
  const labels=['label-top',...['stud','leg','cam'].flatMap(k=>[1,2,3,4].map(i=>`label-${k}-${i}`))].map(id=>app.elements[id]);
  const scene=new app.context.TableScene(app.elements.assembly,{labels});
  function inside(p,polygon){let result=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const a=polygon[i],b=polygon[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])result=!result;}return result;}
  for(const amount of [0,1]){
    scene.setAmount(amount);
    const controls=scene.faces.filter(f=>f.el);
    if(amount===0)assert.equal(controls.length,13);
    else assert.equal(controls.filter(f=>f.el.id.startsWith('label-leg-')).length,4);
    for(const control of controls){
      const center=scene.project(control.points[0].map((n,i)=>(n+control.points[2][i])/2));
      const later=scene.faces.slice(scene.faces.indexOf(control)+1).filter(f=>!f.el&&!f.stroke);
      assert.ok(!later.some(f=>inside(center,f.points.map(p=>scene.project(p)))),`${control.el.id} stays visually clickable at ${amount}`);
    }
  }
});

test('assembled joints stay below the solid tabletop and cams are recessed',()=>{
  const app=boot();const scene=new app.context.TableScene(app.elements.assembly,{amount:1});
  assert.equal(scene.faces.filter(f=>f.kind==='bolt').length,0);
  const firstTop=scene.faces.findIndex(f=>f.kind==='tabletop');
  assert.ok(scene.faces.slice(firstTop).every(f=>f.kind==='tabletop'));
});
