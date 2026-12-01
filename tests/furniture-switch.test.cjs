const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { readMarkup, root } = require('./helpers/harness.cjs');

test('index exposes a furniture picker with TIGERTASS and HYLLBJÖRN', () => {
  const html = readMarkup();
  assert.match(html, /id="furniture-picker"/);
  assert.match(html, /value="tigertass"/);
  assert.match(html, /value="hyllbjorn"/);
  assert.match(html, /id="furniture-tigertass"/);
  assert.match(html, /id="furniture-hyllbjorn"/);
  assert.match(html, /HYLLBJÖRN/);
  assert.match(html, /SHELF BEAR|bookcase/i);
});

test('furniture picker swaps panels and isolates bookcase storage key', () => {
  const ids = [
    'furniture-picker',
    'furniture-tigertass',
    'furniture-hyllbjorn',
    'furniture-subtitle',
    'english-name',
    'progress',
    'progress-text',
    'book-progress',
    'book-progress-text',
  ];
  const els = Object.fromEntries(
    ids.map((id) => {
      const listeners = {};
      return [
        id,
        {
          id,
          value: id === 'furniture-picker' ? 'tigertass' : '',
          textContent: id === 'english-name' ? 'TIGER PAW' : '',
          hidden: id === 'furniture-hyllbjorn' || id.startsWith('book-'),
          addEventListener(name, fn) {
            (listeners[name] ||= []).push(fn);
          },
          dispatch(name) {
            for (const fn of listeners[name] || []) fn({ target: this });
          },
        },
      ];
    }),
  );
  els.swedish = { textContent: 'TIGERTASS' };
  const store = {};
  const context = {
    location: { search: '', href: 'http://localhost/' },
    history: {
      state: null,
      replaceState(state, title, url) {
        this.state = state;
        this.url = String(url);
      },
    },
    URL,
    URLSearchParams,
    document: {
      readyState: 'complete',
      title: '',
      documentElement: { dataset: {} },
      getElementById: (id) => els[id],
      querySelector: (sel) => {
        if (sel === '.name-swedish') return els.swedish;
        if (sel === 'footer.step-footer')
          return { hidden: false, classList: { contains: () => false } };
        return null;
      },
      querySelectorAll: () => [],
      addEventListener() {},
    },
    window: null,
    localStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => {
        store[k] = String(v);
      },
    },
    Flatpack: {
      bookcaseApp: {
        activated: false,
        activate() {
          this.activated = true;
        },
        deactivate() {
          this.activated = false;
        },
      },
    },
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(
    fs.readFileSync(path.join(root, 'furniture.js'), 'utf8'),
    context,
  );
  assert.equal(els['furniture-tigertass'].hidden, false);
  assert.equal(els['furniture-hyllbjorn'].hidden, true);
  assert.equal(context.Flatpack.activeFurniture, 'tigertass');

  els['furniture-picker'].value = 'hyllbjorn';
  els['furniture-picker'].dispatch('change');
  assert.equal(els['furniture-tigertass'].hidden, true);
  assert.equal(els['furniture-hyllbjorn'].hidden, false);
  assert.equal(els.swedish.textContent, 'HYLLBJÖRN');
  assert.equal(els['english-name'].textContent, 'SHELF BEAR');
  assert.equal(context.Flatpack.activeFurniture, 'hyllbjorn');
  assert.equal(context.Flatpack.activeTranslateWord, 'hyllbjörn');
  assert.equal(context.Flatpack.bookcaseApp.activated, true);
  assert.match(context.document.title, /HYLLBJÖRN/);
});
