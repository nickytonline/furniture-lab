/* Chrome Translator API enhancement; the authored English meaning is the fallback. */
(() => {
  const toggle = document.getElementById('name-toggle');
  if (!toggle) return;
  const english = document.getElementById('english-name');
  const status = document.getElementById('translation-status');
  const options = { sourceLanguage: 'sv', targetLanguage: 'en' };
  let hoverTimer = null;
  let pinned = false,
    hovering = false,
    focused = false,
    suppressed = false,
    availability = 'unavailable',
    pending = null,
    translator = null;
  function display() {
    const translated = !suppressed && (pinned || hovering || focused);
    toggle.dataset.translated = String(translated);
    toggle.setAttribute('aria-pressed', String(translated));
    const swedishName =
      toggle.querySelector('.name-swedish')?.textContent || 'TIGERTASS';
    toggle.setAttribute(
      'aria-label',
      translated
        ? `${english.textContent}. Click to restore Swedish.`
        : `${swedishName}. Click to keep the English translation.`,
    );
    toggle
      .querySelector('.name-swedish')
      .setAttribute('aria-hidden', String(translated));
    english.setAttribute('aria-hidden', String(!translated));
  }
  async function useChrome(activated = false) {
    if (pending) return pending;
    if (!('Translator' in window) || availability === 'unavailable') return;
    if (availability !== 'available' && !activated) {
      status.textContent =
        'Click the title to download the translation language pack.';
      return;
    }
    status.textContent = 'Translating in Chrome…';
    pending = (async () => {
      try {
        // create() runs directly in the click activation when a download is needed.
        translator ||= await window.Translator.create({
          ...options,
          monitor(m) {
            m.addEventListener('downloadprogress', (e) => {
              status.textContent = `Downloading Swedish translation: ${Math.round(e.loaded * 100)}%`;
            });
          },
        });
        const word =
          window.Flatpack?.activeTranslateWord || 'tigertass';
        const result = (await translator.translate(word)).trim();
        if (result) english.textContent = result.toLocaleUpperCase('en');
        availability = 'available';
        status.textContent = 'Translated on this device with Chrome.';
      } catch {
        status.textContent = 'Chrome is unavailable. Using the saved meaning.';
      } finally {
        pending = null;
        display();
      }
    })();
    return pending;
  }
  toggle.addEventListener('pointerenter', () => {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hovering = true;
      suppressed = false;
      display();
      void useChrome();
    }, 220);
  });
  toggle.addEventListener('pointerleave', () => {
    clearTimeout(hoverTimer);
    hovering = false;
    display();
  });
  toggle.addEventListener('focus', () => {
    focused = true;
    suppressed = false;
    display();
    void useChrome();
  });
  toggle.addEventListener('blur', () => {
    focused = false;
    display();
  });
  toggle.addEventListener('click', () => {
    if (pinned) {
      pinned = false;
      suppressed = true;
    } else {
      pinned = true;
      suppressed = false;
      void useChrome(true);
    }
    display();
  });
  if ('Translator' in window) {
    window.Translator.availability(options)
      .then((value) => {
        availability = value;
        if (value === 'unavailable')
          status.textContent =
            'Hover or focus to translate. Using the saved meaning.';
      })
      .catch(() => {
        status.textContent = 'Hover or focus for the saved English meaning.';
      });
  } else
    status.textContent =
      'Hover or focus to translate. Using the saved meaning.';
  display();
})();
