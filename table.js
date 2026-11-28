(() => {
  const $ = id => document.getElementById(id);
  const key = 'flatpack-lab:table:v5';
  const fresh = () => ({ step: 0, parts: Array(14).fill(false), completed: [false, false, false, false], camTurns: [0, 0, 0, 0], manual: false, selectedJoint: 0 });
  let state = fresh(), resumeState = null, undoState = null, frame = null, jointFrame = null, preview = 0, tourStart=null;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Number.isInteger(saved.step) && saved.step >= 0 && saved.step < 4 && Array.isArray(saved.parts) && [13, 14].includes(saved.parts.length) && saved.parts.every(v => typeof v === 'boolean') && Array.isArray(saved.completed) && saved.completed.length === 4 && saved.completed.every(v => typeof v === 'boolean')) resumeState = { ...fresh(), ...saved, parts: saved.parts.length === 13 ? [...saved.parts, false] : saved.parts };
  } catch { /* A blocked or malformed storage entry should not break the demo. */ }
  const initialState=state; state=resumeState || state;
  if (!Array.isArray(state.camTurns) || state.camTurns.length !== 4 || state.camTurns.some(v => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1)) state.camTurns = [0, 0, 0, 0];
  state.selectedJoint = Number.isInteger(state.selectedJoint) && state.selectedJoint >= 0 && state.selectedJoint < 4 ? state.selectedJoint : 0;
  state.manual = state.manual === true;
  // Restore only a coherent sequence, including after manual storage edits.
  if (!state.parts.every(Boolean)) state.completed.fill(false);
  const firstIncomplete = state.completed.indexOf(false);
  if (firstIncomplete !== -1) state.completed.fill(false, firstIncomplete);
  if(resumeState)resumeState=state; state=initialState;
  const steps = [
    { title: 'Check your parts.', description: 'Lay everything out on a soft surface. Find the tabletop, four connector bolts, four legs, four round cam locks, and the included flat-head screwdriver.', tip: 'Check the pieces yourself, or choose Assemble table to check them automatically as they are fitted. Enable Magnifier for a closer look anywhere in the drawing.', needs: '1 tabletop · 4 bolts · 4 legs · 4 cams · 1 screwdriver', view: 0, caption: 'The parts, laid out' },
    { title: 'Fit the connector bolts.', description: 'Turn the tabletop face down on a soft surface. Place each bolt tip in its socket, then use a flat-head screwdriver to thread it in, leaving its head exposed.', tip: 'The screwdriver engages each seated bolt before turning it. The exposed head stays visible until the leg slides down over it.', needs: 'Tabletop · 4 threaded studs · flat-head screwdriver', view: 42, caption: 'Tabletop face down · bolts fitted' },
    { title: 'Attach the legs.', description: 'Fit a cylindrical cam lock into each loose leg, with its side opening facing the bolt hole. Slide the legs onto the connector bolts, then turn each slotted cam to capture its bolt head.', tip: 'Seat the cams before fitting the legs. Once the legs are in place, turn only the cams with a flat-head screwdriver to lock the joints.', needs: '4 legs · 4 cam locks · flat-head screwdriver', view: 80, caption: 'Still upside down · tighten the four cams' },
    { title: 'Check your table.', description: 'Turn the table upright and set it on a level floor. Check that all four feet touch the ground and each joint feels secure.', tip: 'If a joint feels loose, turn the table back over and check the fit before using it.', needs: 'Your assembled table', view: 100, caption: 'Ready for its little corner' }
  ];
  const parts = [$('part-top'), ...[1, 2, 3, 4].map(i => $(`part-stud-${i}`)), ...[1, 2, 3, 4].map(i => $(`part-leg-${i}`)), ...[1, 2, 3, 4].map(i => $(`part-cam-${i}`)), $('part-screwdriver')];
  const scene = new TableScene($('assembly'), { labels: [$('label-top'), ...[1, 2, 3, 4].map(i => $(`label-stud-${i}`)), ...[1, 2, 3, 4].map(i => $(`label-leg-${i}`)), ...[1, 2, 3, 4].map(i => $(`label-cam-${i}`)), $('label-screwdriver')], camButtons: [1, 2, 3, 4].map(i => $(`tighten-cam-${i}`)), groupLegends: {all:$('all-parts-legend'),bolt:$('studs-legend'),leg:$('legs-legend'),cam:$('cams-legend')} });
  function save() { try { localStorage.setItem(key, JSON.stringify(state)); } catch { $('saved-note').textContent = 'Progress is available for this visit only.'; } }
  function announce(text) { $('announcement').textContent = text; }
  function stop() { if (frame !== null) cancelAnimationFrame(frame); frame = null; tourStart=null; if (jointFrame !== null) cancelAnimationFrame(jointFrame); jointFrame = null; updatePlay(); }
  function updatePlay() { const html = frame !== null ? '<span aria-hidden="true">Ⅱ</span> Pause' : preview >= 99.9 ? '<span aria-hidden="true">↶</span> Explode' : '<span aria-hidden="true">▶</span> Assemble'; if($('play').innerHTML!==html)$('play').innerHTML=html; }
  const clamp = n => Math.max(0, Math.min(1, n));
  const smooth=n=>{const t=clamp(n);return t*t*(3-2*t);};
  const camViewAngle=5;
  const tourAngle=value=>camViewAngle*smooth((value-65)/5)+180*smooth((value-86)/4)-(camViewAngle+90)*smooth((value-96)/4);
  // Give each screwdriver pass time to seat, turn, and lift away.
  const timeline=[[0,0],[18,2800],[42,17600],[56,21600],[80,33600],[83,35100],[86,36600],[90,38400],[93,39900],[96,41400],[100,43900]];
  const camStarts=[80,83,90,93];
  const camDrive=progress=>smooth((progress-.15)/.70);
  function mapTimeline(value,inverse=false){
    const x=inverse?1:0,y=1-x;
    for(let i=1;i<timeline.length;i++)if(value<=timeline[i][x]){const a=timeline[i-1],b=timeline[i];return a[y]+(b[y]-a[y])*clamp((value-a[x])/(b[x]-a[x]));}
    return timeline.at(-1)[y];
  }
  function renderManual() {
    $('manual-controls').hidden = !state.manual;
    const locked = state.camTurns.filter(v => v >= .999).length;
    $('joint-status').textContent = `${locked} of 4 cam locks tightened`;
    $('turn-upright').disabled=locked!==4;
    $('tighten-selected').textContent = state.camTurns[state.selectedJoint] >= .999 ? `Cam ${state.selectedJoint + 1} locked` : `Turn cam ${state.selectedJoint + 1}`;
    $('tighten-selected').disabled = !state.parts.every(Boolean) || preview < 80 || state.camTurns[state.selectedJoint] >= .999 || jointFrame !== null;
    document.querySelectorAll('[data-joint]').forEach((el,i) => el.setAttribute('aria-pressed',String(i === state.selectedJoint)));
    for (let i=0;i<4;i++) {
      const button = $(`tighten-cam-${i+1}`);
      button.disabled = !state.parts.every(Boolean) || preview < 80 || state.camTurns[i] >= .999 || jointFrame !== null;
      if(button.textContent!=='')button.textContent = '';
      button.setAttribute('aria-label', `Cam ${i+1}: ${state.camTurns[i] >= .999 ? 'locked' : 'turn clockwise a quarter turn'}`);
    }
  }
  function renderAssemblyLegend() {
    const locked = state.camTurns.filter(v => v >= .999).length;
    const milestones = {top:18, studs:42, legs:80, cams:96};
    for (const name of Object.keys(milestones)) {
      const connected = name === 'cams' ? locked === 4 : preview >= milestones[name];
      $(`inventory-${name}`).dataset.assembly = connected ? 'connected' : preview > 0 ? 'active' : 'waiting';
    }
    $('studs-assembly').textContent = preview >= 42 ? '4 of 4 bolts fitted' : preview > 18 ? 'Fitting bolts…' : 'On the floor';
    $('legs-assembly').textContent = preview >= 80 ? '4 of 4 positioned' : preview > 56 ? 'Positioning legs…' : 'On the floor';
    $('top-assembly').textContent = preview >= 100 ? 'Upright and ready' : preview >= 18 ? 'Face down on the floor' : preview > 0 ? 'Turning face down…' : 'On the floor';
    $('cams-assembly').textContent = preview < 42 ? 'On the floor' : preview < 56 ? 'Fitting into loose legs…' : preview < 80 ? 'Seated in legs · unlocked' : `${locked} of 4 tightened`;
    $('screwdriver-assembly').textContent = preview>=18&&preview<42||scene.camTool?'In use':preview>=42?'Ready for next use':'Included tool';
    $('inventory-screwdriver').dataset.assembly = preview>=18&&preview<42||scene.camTool?'active':'waiting';
    renderManual();
  }
  function setPreview(value) {
    preview = value;
    // Fitting a part confirms it automatically; reversing the preview keeps it found.
    const milestones=[18,24,30,36,42,62,68,74,80,52.4,53.6,54.8,56,18];
    let inventoryChanged=false;
    milestones.forEach((milestone,index)=>{
      if(value>=milestone-1e-8&&!state.parts[index]){state.parts[index]=true;inventoryChanged=true;}
    });
    if(inventoryChanged){render();save();}
    let camTool=null;
    if (!state.manual) {
      state.camTurns = camStarts.map(start=>camDrive((value-start)/3));
      const index=camStarts.findIndex(start=>value>=start&&value<start+3);
      if(index!==-1)camTool={index,progress:(value-camStarts[index])/3};
    }
    if(value>=99.999&&(!state.parts.every(Boolean)||!state.completed.every(Boolean))){state.parts.fill(true);state.completed.fill(true);state.step=3;render();save();announce('Table assembled. All parts and steps are complete.');}
    $('assembly-range').value = String(value); $('preview-value').value = `${Math.round(value)}%`;
    let camera=null;
    if(tourStart){
      if(state.manual){const delta=((90-tourStart.angle+540)%360)-180;camera=tourStart.angle+delta*smooth((value-96)/4);}
      else{const settle=smooth(Math.abs(value-tourStart.value)/8);camera=tourAngle(value)+tourStart.offset*(1-settle);}
      setRotation(camera,false);
    }else if(value>=99.999){camera=90;setRotation(camera,false);}
    scene.setFrame(value / 100, state.camTurns,camera,camTool); renderAssemblyLegend(); updatePlay();
    $('view-caption').textContent=value<1?'The parts, laid out':value<18?'Turn the tabletop face down':value<42?'Thread the bolts into the underside':value<56?'Fit the cam locks into the loose legs':value<80?'Lower the legs with their cams onto the bolts':value<86?'Tighten the two front cams':value<90?'Rotate to the other side':value<96?'Tighten the other two cams':value<100?'Turn the finished table upright':'Ready for its little corner';
  }
  function setRotation(degrees,draw=true) {
    degrees = ((degrees + 180) % 360 + 360) % 360 - 180;
    $('rotation-range').value = String(degrees); $('rotation-value').value = `${Math.round(degrees)}°`; if(draw)scene.setRotation(degrees);
  }
  function selectJoint(index) {
    state.selectedJoint = index;
    setRotation(index<2?camViewAngle:camViewAngle+180); renderManual();
  }
  function turnCam(index) {
    if (preview < 80 || !state.parts.every(Boolean) || state.camTurns[index] >= .999 || jointFrame !== null) return;
    stop(); state.manual = true; state.selectedJoint = index;
    const from=state.camTurns[index], target=Math.min(1,from+.5), started=performance.now();
    function update(value,progress=null) { state.camTurns[index]=value; scene.setCamTurns(state.camTurns,progress!==null&&progress<1?{index,progress}:null); renderAssemblyLegend(); }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { update(target); save(); return; }
    function tick(now) { const t=Math.min(1,(now-started)/900); update(from+(target-from)*camDrive(t),t); if(t<1) jointFrame=requestAnimationFrame(tick); else {jointFrame=null;renderManual();save();} }
    jointFrame=requestAnimationFrame(tick); renderManual();
  }
  function animateTo(target) {
    stop();
    tourStart={angle:Number($('rotation-range').value),value:preview,offset:Number($('rotation-range').value)-tourAngle(preview)};
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setPreview(target); tourStart=null;return; }
    const fromTime=mapTimeline(preview),toTime=mapTimeline(target),started=performance.now(),duration=Math.max(300,Math.abs(toTime-fromTime));
    function tick(now) { const t=Math.min(1,(now-started)/duration);setPreview(mapTimeline(fromTime+(toTime-fromTime)*t,true));if(t<1)frame=requestAnimationFrame(tick);else{frame=null;tourStart=null;updatePlay();} }
    frame = requestAnimationFrame(tick); updatePlay();
  }
  function render() {
    const step = steps[state.step], count = state.completed.filter(Boolean).length;
    parts.forEach((part, i) => { part.checked = state.parts[i]; });
    const found = state.parts.filter(Boolean).length;
    for (const [name, values, expected] of [['top', state.parts.slice(0, 1), 1], ['studs', state.parts.slice(1, 5), 4], ['legs', state.parts.slice(5, 9), 4], ['cams', state.parts.slice(9, 13), 4], ['screwdriver', state.parts.slice(13), 1]]) {
      const count = values.filter(Boolean).length;
      $(`${name}-count`).textContent = `${count} of ${expected}`;
      $(`inventory-${name}`).dataset.complete = String(count === expected);
      const group=name==='top'||name==='screwdriver'?$(`label-${name}`):$(`${name}-group`);group.dataset.complete=String(count===expected);
      if(name!=='top'&&name!=='screwdriver')$(`${name}-legend`).textContent=`${name==='studs'?'Bolts':name==='cams'?'Cams':'Legs'} · ${count} / ${expected} found`;
    }
    $('inventory-summary').textContent = `${found} of ${parts.length} pieces found`;
    $('assemble-legs').disabled = false;
    $('manual-assembly').disabled = false;
    document.querySelector('.inventory-panel').dataset.ready = String(found === parts.length);
    $('inventory-status').textContent = found === parts.length ? 'Everything is here. Ready to assemble!' : `${parts.length - found} ${found === parts.length - 1 ? 'piece' : 'pieces'} unchecked. Assembly checks them for you.`;
    $('step-counter').textContent = `STEP ${state.step + 1} OF 4`;
    $('step-title').textContent = step.title; $('step-description').textContent = step.description;
    $('step-tip').textContent = step.tip; $('step-needs').textContent = step.needs; $('view-caption').textContent = step.caption;
    $('progress-text').textContent = `${count} of 4 steps complete`; $('progress').value = count;
    $('progress').textContent = `${count} of 4 steps complete`;
    $('step-complete').checked = state.completed[state.step];
    const ready = state.step === 0 ? state.parts.every(Boolean) : state.completed.slice(0, state.step).every(Boolean);
    $('step-complete').disabled = !ready;
    $('completion-hint').textContent = !ready ? state.step === 0 ? 'Check the pieces, or assemble to check them automatically.' : 'Complete the earlier steps to check this one off.' : state.completed[state.step] ? 'Done. You can revisit this step any time.' : 'Check this when you’ve finished the real-world step.';
    $('previous').disabled = state.step === 0; $('next').disabled = state.step === 3;
    $('next').textContent = state.step === 3 ? 'Last step' : 'Next step';
    $('finished').hidden = count !== 4;
    document.querySelectorAll('[data-step]').forEach((button, i) => { if (i === state.step) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current'); button.dataset.done = String(state.completed[i]); button.textContent = state.completed[i] ? '✓' : String(i + 1); });
    $('scene-description').textContent = state.step === 0 ? 'Click a piece or focus its label and press Space. A green outline marks it found.' : 'Drag the slider to see the controls travel with their pieces.';
    scene.setFound({parts:state.parts,all:found===parts.length,tabletop:state.parts[0],bolt:state.parts.slice(1,5).every(Boolean),leg:state.parts.slice(5,9).every(Boolean),cam:state.parts.slice(9,13).every(Boolean),screwdriver:state.parts[13]});
  }
  function go(step) { state.step = step; render(); save(); animateTo(steps[step].view); announce(`Step ${step + 1}: ${steps[step].title}`); }
  parts.forEach((part, i) => part.addEventListener('change', () => { state.parts[i] = part.checked; if (!part.checked) state.completed.fill(false); render(); save(); }));
  $('step-complete').addEventListener('change', event => { state.completed[state.step] = event.target.checked; if (!event.target.checked) state.completed.fill(false, state.step); render(); save(); announce(state.completed.every(Boolean) ? 'All four steps complete. Your table is ready.' : `Step ${state.step + 1} ${event.target.checked ? 'complete' : 'marked incomplete'}.`); });
  document.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => go(Number(button.dataset.step))));
  $('previous').addEventListener('click', () => go(Math.max(0, state.step - 1)));
  $('next').addEventListener('click', () => go(Math.min(3, state.step + 1)));
  $('assemble-legs').addEventListener('click', () => { stop(); state.manual=false; setPreview(0); state.step=2;render();animateTo(100); });
  $('manual-assembly').addEventListener('click', () => { stop(); state.manual=true; state.camTurns=[0,0,0,0]; state.step=2;render();animateTo(80);selectJoint(0); });
  const canvas=$('assembly');let drag=null;
  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    // Text inside a label remains selectable; dragging the drawing rotates it.
    if(event.target!==canvas&&!event.target.matches?.('input, button'))return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,angle:Number($('rotation-range').value),moved:false};
  });
  canvas.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.id)return;
    if(!drag.moved&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<6)return;
    if(!drag.moved){stop();document.getSelection?.()?.removeAllRanges();}
    drag.moved=true;canvas.dataset.manipulating='true';event.preventDefault?.();canvas.setPointerCapture(event.pointerId);
    setRotation(drag.angle+(event.clientX-drag.x)*.45);canvas.style.cursor='grabbing';
  });
  function endDrag(event){if(!drag||event.pointerId!==drag.id)return;if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);drag=null;canvas.dataset.manipulating='false';canvas.style.cursor='grab';}
  canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',endDrag);canvas.addEventListener('lostpointercapture',endDrag);
  canvas.addEventListener('selectstart',event=>{if(drag?.moved)event.preventDefault();});
  canvas.addEventListener('keydown',event=>{
    if(event.target!==canvas)return;
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();setRotation(Number($('rotation-range').value)+(event.key==='ArrowLeft'?-1:1)*(event.shiftKey?15:5));}
    else if(event.key==='Home'){event.preventDefault();setRotation(0);}
  });
  $('rotation-range').addEventListener('input', e => {stop();setRotation(Number(e.target.value));});
  $('rotate-left').addEventListener('click', () => setRotation(Number($('rotation-range').value)-45));
  $('rotate-right').addEventListener('click', () => setRotation(Number($('rotation-range').value)+45));
  $('zoom-view').addEventListener('click',()=>{
    scene.zoom=scene.zoom===1.5?1:1.5;
    $('zoom-view').textContent=scene.zoom===1.5?'1.5×':'1×';
    $('zoom-view').setAttribute('aria-label',scene.zoom===1.5?'Fit all pieces in view':'Enlarge pieces to 1.5 times');
    scene.requestDraw();
  });
  document.querySelectorAll('[data-joint]').forEach((button,i) => button.addEventListener('click', () => selectJoint(i)));
  [1,2,3,4].forEach(i => $(`tighten-cam-${i}`).addEventListener('click', () => turnCam(i-1)));
  $('tighten-selected').addEventListener('click', () => turnCam(state.selectedJoint));
  $('turn-upright').addEventListener('click',()=>{if(state.camTurns.every(v=>v>=.999))animateTo(100);});
  $('loosen-cams').addEventListener('click', () => { if(jointFrame!==null)cancelAnimationFrame(jointFrame);jointFrame=null;state.camTurns=[0,0,0,0];scene.setCamTurns(state.camTurns);renderAssemblyLegend();save(); });
  $('play').addEventListener('click', () => { if(frame!==null){stop();return;} state.manual=false; animateTo(preview >= 99.9 ? 0 : 100); });
  $('assembly-range').addEventListener('input', event => { stop(); state.manual=false; setPreview(Number(event.target.value)); });
  $('show-labels').addEventListener('change', event => { scene.showLabels = event.target.checked; scene.requestDraw(); });
  $('magnify-view').addEventListener('change', event => scene.setMagnifier(event.target.checked));
  $('finished-view').addEventListener('click', () => { animateTo(100); $('assembly').scrollIntoView({ behavior: 'auto', block: 'center' }); });
  $('reset').addEventListener('click', () => { undoState = structuredClone(state); state = fresh(); stop(); if(jointFrame!==null)cancelAnimationFrame(jointFrame);jointFrame=null;setRotation(0);setPreview(0); render(); save(); $('undo-reset').hidden = false; announce('Progress reset. Undo is available.'); });
  $('undo-reset').addEventListener('click', () => { if (!undoState) return; state = undoState; undoState = null; render(); save(); animateTo(steps[state.step].view); $('undo-reset').hidden = true; announce('Progress restored.'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => stop());
  $('resume-progress').disabled=!resumeState;
  $('resume-progress').addEventListener('click',()=>{if(!resumeState)return;state=resumeState;resumeState=null;$('resume-progress').disabled=true;render();setPreview(state.manual?80:steps[state.step].view);announce('Saved progress restored.');});
  render(); setRotation(0); setPreview(state.manual ? 80 : steps[state.step].view);
})();
