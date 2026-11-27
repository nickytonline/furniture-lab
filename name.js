/* Chrome Translator API enhancement; the authored English meaning is the fallback. */
(() => {
  const toggle=document.getElementById('name-toggle'); if(!toggle)return;
  const english=document.getElementById('english-name'), restore=document.getElementById('restore-name');
  const nativeButton=document.getElementById('use-translator'), status=document.getElementById('translation-status');
  const options={sourceLanguage:'sv',targetLanguage:'en'};
  let pinned=false, hovering=false, focused=false, suppressed=false, availability='unavailable', pending=null, translator=null;
  function display() {
    const translated=!suppressed && (pinned||hovering||focused);
    toggle.dataset.translated=String(translated);toggle.setAttribute('aria-pressed',String(translated));
    toggle.setAttribute('aria-label',translated ? `${english.textContent}. Click to restore Swedish.` : 'TIGERTASS. Click to keep the English translation.');
    toggle.querySelector('.name-swedish').setAttribute('aria-hidden',String(translated));
    english.setAttribute('aria-hidden',String(!translated));
  }
  async function useChrome(activated=false) {
    if(pending)return pending;
    if(!('Translator' in window)||availability==='unavailable')return;
    if(availability!=='available'&&!activated){status.textContent='English: Tiger paw. Click “Use Chrome translation” to download the language pack.';return;}
    nativeButton.disabled=true;
    status.textContent='Translating in Chrome…';
    pending=(async()=>{
      try {
        // create() runs directly in the click activation when a download is needed.
        translator ||= await window.Translator.create({...options,monitor(m){m.addEventListener('downloadprogress',e=>{status.textContent=`Downloading Swedish translation: ${Math.round(e.loaded*100)}%`;});}});
        const result=(await translator.translate('tigertass')).trim();
        if(result)english.textContent=result.toLocaleUpperCase('en');
        availability='available';status.textContent='Translated on this device with Chrome. Show Swedish to switch back.';
      } catch {status.textContent='Chrome translation is unavailable right now. Showing the saved meaning: Tiger paw.';}
      finally {pending=null;nativeButton.disabled=false;display();}
    })();
    return pending;
  }
  toggle.addEventListener('pointerenter',()=>{hovering=true;suppressed=false;display();void useChrome();});
  toggle.addEventListener('pointerleave',()=>{hovering=false;display();});
  toggle.addEventListener('focus',()=>{focused=true;suppressed=false;display();void useChrome();});
  toggle.addEventListener('blur',()=>{focused=false;display();});
  toggle.addEventListener('click',()=>{if(pinned){pinned=false;suppressed=true;}else{pinned=true;suppressed=false;void useChrome(true);}display();});
  restore.addEventListener('click',()=>{pinned=false;suppressed=true;display();});
  nativeButton.addEventListener('click',()=>{pinned=true;suppressed=false;display();void useChrome(true);});
  if('Translator' in window) {
    window.Translator.availability(options).then(value=>{availability=value;nativeButton.disabled=value==='unavailable';if(value==='unavailable')status.textContent='Hover or focus for the saved English meaning. Chrome translation is unavailable.';}).catch(()=>{status.textContent='Hover or focus for the saved English meaning.';});
  } else status.textContent='Hover or focus to translate. Showing the saved meaning; Chrome translation is unavailable.';
  display();
})();
