const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const settle = () => new Promise((resolve) => setImmediate(resolve));
function boot(api) {
  const ids = ['name-toggle', 'english-name', 'translation-status', 'swedish'];
  const els = Object.fromEntries(
    ids.map((id) => {
      const events = {};
      return [
        id,
        {
          textContent: id === 'english-name' ? 'TIGER PAW' : '',
          dataset: {},
          disabled: false,
          setAttribute(k, v) {
            this[k] = v;
          },
          querySelector() {
            return els.swedish;
          },
          addEventListener(k, fn) {
            events[k] = fn;
          },
          fire(k) {
            events[k]?.();
          },
        },
      ];
    }),
  );
  let timer = null;
  const context = {
    setTimeout(fn) {
      timer = fn;
      return 1;
    },
    clearTimeout() {
      timer = null;
    },
    window: api ? { Translator: api } : {},
    document: { getElementById: (id) => els[id] },
  };
  vm.createContext(context);
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, '../name.js'), 'utf8'),
    context,
  );
  els.advance = () => {
    const fn = timer;
    timer = null;
    fn?.();
  };
  return els;
}
test('hover/focus translate the name and clicking the title restores it without Chrome AI', () => {
  const e = boot();
  e['name-toggle'].fire('pointerenter');
  assert.equal(e['name-toggle'].dataset.translated, 'false');
  e.advance();
  assert.equal(e['name-toggle'].dataset.translated, 'true');
  e['name-toggle'].fire('pointerleave');
  assert.equal(e['name-toggle'].dataset.translated, 'false');
  e['name-toggle'].fire('focus');
  assert.equal(e['name-toggle'].dataset.translated, 'true');
  e['name-toggle'].fire('click');
  e['name-toggle'].fire('click');
  assert.equal(e['name-toggle'].dataset.translated, 'false');
  assert.match(e['translation-status'].textContent, /saved meaning/);
});
test('Chrome translation uses Swedish to English and does not change restored view', async () => {
  let calls = 0;
  const e = boot({
    availability: async () => 'available',
    create: async (options) => {
      assert.equal(options.sourceLanguage, 'sv');
      assert.equal(options.targetLanguage, 'en');
      calls++;
      return {
        translate: async (text) => {
          assert.equal(text, 'tigertass');
          return 'Tiger paw';
        },
      };
    },
  });
  await settle();
  e['name-toggle'].fire('focus');
  e['name-toggle'].fire('click');
  e['name-toggle'].fire('click');
  await settle();
  assert.equal(calls, 1);
  assert.equal(e['name-toggle'].dataset.translated, 'false');
  assert.match(e['translation-status'].textContent, /on this device/);
});
test('language pack creation waits for a click and failures retain the known meaning', async () => {
  let calls = 0;
  const e = boot({
    availability: async () => 'downloadable',
    create: async () => {
      calls++;
      throw Error('offline');
    },
  });
  await settle();
  e['name-toggle'].fire('pointerenter');
  assert.equal(calls, 0);
  e['name-toggle'].fire('click');
  await settle();
  assert.equal(calls, 1);
  assert.equal(e['english-name'].textContent, 'TIGER PAW');
  assert.match(e['translation-status'].textContent, /saved meaning/);
});

test('a passing pointer does not trigger a delayed title swap', () => {
  const e = boot();
  e['name-toggle'].fire('pointerenter');
  e['name-toggle'].fire('pointerleave');
  e.advance();
  assert.equal(e['name-toggle'].dataset.translated, 'false');
});
