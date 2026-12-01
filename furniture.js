// Furniture picker: full product swap between TIGERTASS and HYLLBJÖRN.
(() => {
  const $ = (id) => document.getElementById(id);
  const PRODUCTS = {
    tigertass: {
      id: 'tigertass',
      panel: 'furniture-tigertass',
      swedish: 'TIGERTASS',
      english: 'TIGER PAW',
      subtitle: 'Side table · Assembly instructions',
      translateWord: 'tigertass',
    },
    hyllbjorn: {
      id: 'hyllbjorn',
      panel: 'furniture-hyllbjorn',
      swedish: 'HYLLBJÖRN',
      english: 'SHELF BEAR',
      subtitle: 'Bookcase · Assembly instructions',
      translateWord: 'hyllbjörn',
    },
  };

  function currentId() {
    const param = new URLSearchParams(location.search).get('furniture');
    return param === 'hyllbjorn' ? 'hyllbjorn' : 'tigertass';
  }

  function applyChrome(product) {
    const swedish = document.querySelector('.name-swedish');
    const english = $('english-name');
    const subtitle = $('furniture-subtitle');
    const picker = $('furniture-picker');
    if (swedish) swedish.textContent = product.swedish;
    if (english) english.textContent = product.english;
    if (subtitle) subtitle.textContent = product.subtitle;
    if (picker) picker.value = product.id;
    document.title =
      product.id === 'hyllbjorn'
        ? 'HYLLBJÖRN bookcase'
        : 'TIGERTASS side table';
    document.documentElement.dataset.furniture = product.id;
    window.Flatpack.activeFurniture = product.id;
    window.Flatpack.activeTranslateWord = product.translateWord;
  }

  function show(id, { pushUrl = true } = {}) {
    const product = PRODUCTS[id] || PRODUCTS.tigertass;
    for (const item of Object.values(PRODUCTS)) {
      const panel = $(item.panel);
      if (panel) panel.hidden = item.id !== product.id;
    }
    // Shared page progress chrome mirrors the active demo.
    const tableProgress = $('progress');
    const bookProgress = $('book-progress');
    const tableText = $('progress-text');
    const bookText = $('book-progress-text');
    const pageFooter = document.querySelector('footer.step-footer');
    if (product.id === 'hyllbjorn') {
      if (tableProgress) tableProgress.hidden = true;
      if (tableText) tableText.hidden = true;
      if (bookProgress) bookProgress.hidden = false;
      if (bookText) bookText.hidden = false;
      if (pageFooter) pageFooter.hidden = true;
      window.Flatpack.bookcaseApp?.activate();
    } else {
      if (bookProgress) bookProgress.hidden = true;
      if (bookText) bookText.hidden = true;
      if (tableProgress) tableProgress.hidden = false;
      if (tableText) tableText.hidden = false;
      if (pageFooter) pageFooter.hidden = false;
      window.Flatpack.bookcaseApp?.deactivate();
    }
    applyChrome(product);
    if (pushUrl) {
      const url = new URL(location.href);
      if (product.id === 'tigertass') url.searchParams.delete('furniture');
      else url.searchParams.set('furniture', 'hyllbjorn');
      // Preserve sequence param for the table demo.
      history.replaceState(history.state, '', url);
    }
  }

  function bind() {
    const picker = $('furniture-picker');
    if (!picker) return;
    picker.addEventListener('change', () => show(picker.value));
    show(currentId(), { pushUrl: false });
  }

  window.Flatpack.furniture = { show, currentId, PRODUCTS };
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
