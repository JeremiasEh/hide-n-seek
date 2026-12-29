// Runs the real client/main.js and client/onboarding.js against a small fake browser, built from client/index.html.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { HEARTBEAT } from '../shared/constants.js';

const root = new URL('..', import.meta.url);
const html = readFileSync(new URL('client/index.html', root), 'utf8');
// The browser gets /shared/… from the server; here it is a folder of the repository.
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => next(s.startsWith('/shared/') ? new URL('.' + s, ${JSON.stringify(root.href)}).href : s, c);`,
));

// Canvas context that accepts every call and fails on numbers a real one would choke on.
function fakeContext(calls) {
  return new Proxy({}, {
    get: (o, k) => (k in o ? o[k] : (...args) => {
      for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), `${String(k)}(${args})`);
      calls.push(k);
      return { addColorStop() {} };
    }),
  });
}

let page = 0;
// Opens "/" + search in a browser with this localStorage content (null: storage is blocked).
async function open({ storage = {}, search = '', reducedMotion = false, validToken = null } = {}) {
  const b = { storage, sockets: [], joins: [], errors: [], frames: new Map(), canvasCalls: [], url: '/' + search, keys: new Set() };
  const element = (tag, attrs = '') => {
    const classes = new Set((/class="([^"]*)"/.exec(attrs)?.[1] || '').split(' ').filter(Boolean));
    return {
      tag, dataset: {}, style: {}, disabled: false, inert: false, textContent: '', innerHTML: '', value: '', width: 320, height: 180,
      id: /id="([^"]*)"/.exec(attrs)?.[1],
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c)),
      },
      focus() { if (!this.disabled) document.activeElement = this; },
      click() { if (!this.disabled) this.onclick?.({ target: this }); },
      querySelectorAll: () => [], append() {}, prepend() {}, after() {}, remove() {},
      getContext: () => fakeContext(b.canvasCalls),
      toDataURL: () => 'data:,',
    };
  };
  const all = [...html.matchAll(/<(\w+)\s([^>]*)>/g)].map(([, tag, attrs]) => element(tag, attrs));
  const byId = new Map(all.filter((e) => e.id).map((e) => [e.id, e]));
  const keyHandlers = b.keys;
  const document = {
    activeElement: null,
    getElementById: (id) => byId.get(id) ?? null,
    querySelectorAll: (sel) => (sel === '.screen' ? all.filter((e) => e.classList.contains('screen')) : []),
    createElement: (tag) => element(tag),
    addEventListener: (type, fn) => type === 'keydown' && keyHandlers.add(fn),
    removeEventListener: (type, fn) => keyHandlers.delete(fn),
  };
  const blocked = () => { throw new Error('storage is blocked'); };
  const user = { id: 'u1', name: 'Ann', rating: 1000, level: 1, color: '#ff6b6b', face: 'happy' };
  class WebSocket {
    readyState = 0;
    constructor() {
      b.sockets.push(this);
      setTimeout(() => { this.readyState = 1; this.onopen(); }, 2);
    }
    send(data) {
      const m = JSON.parse(data);
      if (m.t === 'hello') setTimeout(() => { this.welcomed = true; this.onmessage({ data: JSON.stringify({ t: 'welcome', user }) }); }, 2);
      if (m.t === 'lobby:join' && this.welcomed) b.joins.push(m.code); // like server/hub.js: nothing counts before the welcome
    }
    close() { this.readyState = 3; }
  }
  const fetch = async (path, opts = {}) => {
    const token = opts.headers?.authorization?.slice(7);
    const answers = {
      '/api/health': {}, '/api/login': { token: 'new-token', user }, '/api/logout': { ok: true }, '/api/leaderboard': { players: [] },
      '/api/saved-games': { games: [] }, '/api/online': { list: [] },
    };
    if (path === '/api/me') {
      const ok = token === 'new-token' || (token && token === validToken);
      return { ok, json: async () => (ok ? { user } : { error: 'not logged in' }) };
    }
    return { ok: true, json: async () => answers[path] };
  };
  let frameId = 0;
  const globals = {
    document, WebSocket, fetch, window: { devicePixelRatio: 1 },
    localStorage: storage
      ? { getItem: (k) => storage[k] ?? null, setItem: (k, v) => { storage[k] = String(v); }, removeItem: (k) => { delete storage[k]; } }
      : { getItem: blocked, setItem: blocked, removeItem: blocked },
    location: { search, host: 'hush.test', protocol: 'http:', origin: 'http://hush.test' },
    history: { replaceState: (s, t, url) => { b.url = url; } },
    matchMedia: () => ({ matches: reducedMotion, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: (fn) => (b.frames.set(++frameId, fn), frameId),
    cancelAnimationFrame: (id) => b.frames.delete(id),
    setInterval: () => 0, // the page's polling would keep the test running
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });

  b.$ = (id) => byId.get(id);
  b.shown = () => !b.$('onboarding').classList.contains('hidden');
  b.screen = () => all.find((e) => e.classList.contains('active') && e.classList.contains('screen'))?.id;
  b.press = (key) => { for (const fn of [...keyHandlers]) fn({ key, target: document.activeElement ?? {} }); };
  b.frame = (now) => { const due = [...b.frames.values()]; b.frames.clear(); for (const fn of due) fn(now); };
  b.settle = () => new Promise((r) => { setTimeout(r, 25); });
  b.login = async () => { await b.$('auth-form').onsubmit({ preventDefault() {} }); await b.settle(); };
  await import(`../client/main.js?page=${++page}`); // a new page load runs the module again
  await b.settle();
  return b;
}

test('onboarding: a first visit shows it over the login screen, with focus inside', async () => {
  const b = await open();
  assert.ok(b.shown());
  assert.equal(b.screen(), 'screen-auth');
  assert.equal(b.$('screen-auth').inert, true);
  assert.equal(document.activeElement, b.$('onboarding-next'));
  assert.match(html, /id="onboarding"[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="onboarding-title"/);
  assert.deepEqual(b.storage, {}, 'nothing is stored before it is closed');
});

test('onboarding: five short steps, Next and Back move one at a time', async () => {
  const b = await open();
  const wanted = [/invisible in the dark.*flashlight/, /ripples.*WASD.*Shift.*Space/, new RegExp(`${HEARTBEAT.stillAfter} s .*heartbeat`), /glowing pads.*E.*doorways.*Q/, /become seekers.*everyone is caught.*timer/];
  const titles = new Set();
  for (const [i, re] of wanted.entries()) {
    const text = b.$('onboarding-text').innerHTML.replace(/<[^>]+>/g, '');
    assert.match(text, re);
    assert.ok(text.split(/\s+/).length <= 25, text);
    assert.equal(b.$('onboarding-pos').textContent, `${i + 1} / 5`);
    assert.equal(b.$('onboarding-back').disabled, i === 0);
    assert.equal(b.$('onboarding-next').textContent, i === 4 ? "Let's play" : 'Next');
    titles.add(b.$('onboarding-name').textContent);
    if (i < 4) b.$('onboarding-next').click();
  }
  assert.equal(titles.size, 5);
  for (const pos of ['4 / 5', '3 / 5', '2 / 5', '1 / 5']) {
    b.$('onboarding-back').focus();
    b.$('onboarding-back').click();
    assert.equal(b.$('onboarding-pos').textContent, pos);
  }
  assert.equal(document.activeElement, b.$('onboarding-next'), 'focus moves off the disabled Back button');
});

test('onboarding: every step animates by itself, loops, and stops when it closes', async () => {
  const b = await open();
  for (let i = 0; i < 5; i++) {
    for (let now = 0; now <= 12000; now += 100) {
      b.canvasCalls.length = 0;
      b.frame(now);
      assert.ok(b.canvasCalls.length > 10);
      assert.equal(b.frames.size, 1);
    }
    if (i < 4) b.$('onboarding-next').click();
  }
  b.$('onboarding-next').click();
  assert.equal(b.frames.size, 0);
});

test('onboarding: with reduced motion every step is one still picture', async () => {
  const b = await open({ reducedMotion: true });
  for (let i = 0; i < 5; i++) {
    assert.ok(b.canvasCalls.length > 10, `step ${i + 1} is drawn`);
    assert.equal(b.frames.size, 0);
    b.canvasCalls.length = 0;
    b.$('onboarding-next').click();
  }
});

test('onboarding: Skip, Esc and "Let\'s play" close it for good, a click outside does not', async () => {
  const leave = {
    skip: (b) => { b.$('onboarding-next').click(); b.$('onboarding-skip').click(); },
    esc: (b) => b.press('Escape'),
    play: (b) => { for (let i = 0; i < 5; i++) b.$('onboarding-next').click(); },
  };
  for (const [how, close] of Object.entries(leave)) {
    const b = await open();
    b.$('onboarding').click();
    assert.ok(b.shown());
    const listeners = b.keys.size;
    close(b);
    assert.ok(!b.shown(), how);
    assert.equal(b.$('screen-auth').inert, false);
    assert.equal(document.activeElement, b.$('auth-name'));
    assert.equal(b.keys.size, listeners - 1);
    assert.equal(b.storage.hush_onboarding_done, '1');

    const again = await open({ storage: b.storage });
    assert.ok(!again.shown(), 'not after a reload');
    await again.login();
    assert.equal(again.screen(), 'screen-home');
    await again.$('logout').onclick();
    assert.equal(again.screen(), 'screen-auth');
    assert.ok(!again.shown(), 'not after logging in and out');
  }
});

test('onboarding: reloading before closing it starts again at step 1', async () => {
  const b = await open();
  b.$('onboarding-next').click();
  const again = await open({ storage: b.storage });
  assert.ok(again.shown());
  assert.equal(again.$('onboarding-pos').textContent, '1 / 5');
});

test('onboarding: a stored session counts as seen, even an expired one', async () => {
  for (const [validToken, screen] of [['t', 'screen-home'], [null, 'screen-auth']]) {
    const b = await open({ storage: { hush_token: 't' }, validToken });
    assert.ok(!b.shown());
    assert.equal(b.screen(), screen);
    assert.equal(b.$('screen-auth').inert, false);
    assert.equal(b.storage.hush_onboarding_done, '1');
  }
});

test('onboarding: with blocked storage it shows on every load, and login works', async () => {
  for (let load = 0; load < 2; load++) {
    const b = await open({ storage: null });
    assert.ok(b.shown());
    b.$('onboarding-skip').click();
    assert.ok(!b.shown());
    await b.login();
    assert.equal(b.screen(), 'screen-home');
  }
});

test('invite link: joins the lobby once the server has welcomed the player', async () => {
  const first = await open({ search: '?join=ABCD' });
  assert.ok(first.shown());
  first.$('onboarding-skip').click();
  assert.deepEqual(first.joins, []);
  await first.login();
  assert.deepEqual(first.joins, ['ABCD']);
  assert.equal(first.url, '/');

  const loggedIn = await open({ search: '?join=ABCD', storage: { hush_token: 't' }, validToken: 't' });
  assert.deepEqual(loggedIn.joins, ['ABCD']);
  loggedIn.sockets[0].onmessage({ data: JSON.stringify({ t: 'welcome', user: { id: 'u1' } }) });
  assert.equal(loggedIn.joins.length, 1, 'a reconnect does not join again');
});
