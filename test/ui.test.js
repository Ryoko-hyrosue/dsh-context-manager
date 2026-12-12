import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { plan, readContext, rowsFor } from '../lib/policy.js';
import { fixture as hostFixture } from './fixtures.js';

// Exercise the exported stores, not a simulated React tree or browser page.
const script = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const client = runInNewContext(script, {
  window: { __ModuleLoader__: { load: definition => definition } }, AbortController, setTimeout, clearTimeout,
});
const { createEditor, createLanguage, reviewFor } = client.factory();
const id = 'dsh-context-manager';
const choose = (choice, input = '') => ({ choice, input });
const json = value => JSON.parse(JSON.stringify(value));

function languageFixture(navigator, initial, blocked = false) {
  const events = new Map();
  const writes = [];
  let registered;
  const store = createLanguage({
    navigator,
    localStorage: {
      getItem: () => initial,
      setItem(key, value) {
        if (blocked) throw new Error('Storage unavailable');
        writes.push([key, value]);
      },
    },
    addEventListener: (name, fn) => events.set(name, fn),
    removeEventListener: name => events.delete(name),
  }, {
    register(namespace, dictionaries) {
      assert.equal(namespace, id);
      assert.equal(registered, undefined);
      assert.equal(dictionaries.en, dictionaries.zh);
      registered = dictionaries.en;
      return () => { registered = undefined; };
    },
  });
  return { store, events, writes, dictionary: () => registered };
}

test('browser priority, explicit preference, persistence, navigation dictionary and disposal', () => {
  assert.equal(client.id, id);
  const nav = { languages: ['fr-FR', 'zh-CN'], language: 'zh-CN' };
  const { store, events, writes, dictionary } = languageFixture(nav, 'invalid');
  assert.equal(store.getSnapshot().lang, 'en');
  const english = dictionary();
  assert.equal(english.title, 'Context manager');
  nav.languages = ['ZH-Hant-TW'];
  events.get('languagechange')();
  assert.equal(store.getSnapshot().lang, 'zh');
  assert.deepEqual(writes, []);
  const chinese = dictionary();
  assert.deepEqual(Object.keys(english).sort(), Object.keys(chinese).sort());
  for (const key of Object.keys(english)) {
    assert.notEqual(english[key], chinese[key], key);
    const fields = value => (value.match(/\{\w+\}/g) || []).sort();
    assert.deepEqual(fields(english[key]), fields(chinese[key]), key);
  }
  store.select('en');
  assert.deepEqual(writes, [[`${id}.language`, 'en']]);
  events.get('languagechange')();
  assert.equal(dictionary(), english);
  events.get('storage')({ key: `${id}.language`, newValue: 'zh' });
  assert.equal(dictionary(), chinese);
  store.dispose();
  assert.equal(events.size, 0);
  assert.equal(dictionary(), undefined);
});

test('navigator.language fallback, saved language, and unavailable storage', () => {
  const { store, writes } = languageFixture({ languages: [], language: 'zh-HK' }, 'en', true);
  assert.equal(store.getSnapshot().lang, 'en');
  store.select('browser');
  assert.equal(store.getSnapshot().lang, 'zh');
  assert.equal(store.getSnapshot().failed, true);
  assert.deepEqual(writes, []);
  store.dispose();
});

const catalog = ['alpha', 'beta', 'gpt-5.6-a', 'gpt-5.6-b', 'gpt-5.3-codex-spark', 'off'].map(name => ({
  id: name, name, group: name.startsWith('gpt-5.6-') ? 'gpt-5.6' : name,
  standard: 256000, maximum: 600000, maxRaw: 600000, percent: 95,
}));
const config = readContext({ contextMode: 'standard', customContextModels: {}, disabledModels: ['off'] });
const providerId = 'openai-codex';
const current = { revision: 'r1', mode: 'standard', writable: true, backup: null, models: rowsFor(catalog, config),
  providerId, providers: [{ id: providerId, name: 'Codex', kind: 'codex', available: true }] };
const ok = value => ({ ok: true, value });
function fixture(data = current, intercept) {
  const calls = [];
  let committed;
  const editor = createEditor({
    async call(channel, method, payload, signal) {
      const action = method.split('/')[1];
      calls.push({ channel, method, payload: json(payload) });
      const override = intercept?.(action, payload, signal);
      if (override) return override;
      if (action === 'getState') return ok(data);
      if (action === 'preview') {
        const { providerId, ...target } = payload;
        const result = plan(catalog, config, target, { contextMode: 'extended', customContextModels: {} });
        committed = { ...data, mode: result.next.contextMode, models: result.models, revision: 'r2',
          backup: payload.mode === 'restore' ? null : { conflict: false } };
        return ok({ providerId, revision: data.revision, mode: payload.mode, models: result.models, nextMode: result.next.contextMode,
          previewId: 'p1', changed: result.changed, changedGroups: Object.keys(result.next.customContextModels),
          overrideChanges: Object.entries(result.next.customContextModels).map(([group, after]) => ({ group, before: null, after })) });
      }
      return ok(committed);
    },
  });
  return { editor, calls, snapshot: editor.getSnapshot };
}

test('initialization is read-only; validation and draft changes do not call the host', async () => {
  const { editor, calls } = fixture();
  await editor.refresh();
  await editor.preview();
  await editor.preview(true);
  for (const text of ['', '0', '-7', '1e5', '12.5', '1,000', '9007199254740992']) {
    editor.edit(null, choose('custom', text));
    await editor.preview();
  }
  editor.edit(null, choose('128K'));
  editor.edit('beta', choose('custom', ''));
  await editor.preview();
  editor.reset();
  await editor.confirm({ changed: true });
  assert.deepEqual(calls, [{ channel: '/api', method: `${id}/getState`, payload: {} }]);
});

test('all presets and per-group overrides share one preview, never a write', async () => {
  const { editor, calls, snapshot } = fixture();
  await editor.refresh();
  for (const size of [128, 256, 512, 768]) {
    editor.edit(null, choose(`${size}K`));
    editor.edit('beta', choose('maximum'));
    editor.edit('gpt-5.6', choose('custom', '300001'));
    await editor.preview();
    assert.deepEqual(calls.at(-1), {
      channel: '/api', method: `${id}/preview`, payload: { providerId, revision: 'r1', mode: 'custom', tokens: size * 1000,
        overrides: [{ model: 'beta', mode: 'maximum' }, { model: 'gpt-5.6-a', mode: 'custom', tokens: 300001 }] },
    });
    const { preview } = snapshot();
    assert.equal(preview.models[0].clamped, size === 768);
    assert.equal(preview.models[1].effective, 570000);
    assert.equal(preview.models[2].effective, 300001);
    assert.equal(preview.models[3].effective, 300001);
    assert.equal(preview.models[4].targeted, false);
    assert.equal(preview.models[5].targeted, false);
    editor.back();
    await editor.confirm(preview);
  }
  assert.equal(calls.length, 5);
});

test('selected-only changes preserve all other groups and require an exact live preview', async () => {
  const { editor, calls, snapshot } = fixture();
  await editor.refresh();
  editor.edit('beta', choose('128K'));
  await editor.preview();
  const { preview } = snapshot();
  assert.deepEqual(calls.at(-1).payload, { providerId, revision: 'r1', mode: 'selected', overrides: [{ model: 'beta', mode: 'custom', tokens: 128000 }] });
  assert.deepEqual(preview.models.filter(m => m.changed).map(m => m.id), ['beta']);
  await editor.confirm({ ...preview });
  assert.equal(calls.length, 2);
  await Promise.all([editor.confirm(preview), editor.confirm(preview)]);
  assert.deepEqual(calls[2], { channel: '/api', method: `${id}/apply`, payload: { previewId: 'p1', confirm: true } });
  assert.equal(calls.length, 3);
  assert.equal(snapshot().preview, null);
  assert.equal(snapshot().notice, 'applied');
  assert.equal(snapshot().data.revision, 'r2');
});

test('backup restore is isolated from the draft and requires a separate confirmation', async () => {
  const { editor, calls, snapshot } = fixture({ ...current, backup: { conflict: false } });
  await editor.refresh();
  editor.edit(null, choose('custom', 'broken'));
  await editor.preview(true);
  assert.equal(snapshot().pending.action, 'restore');
  assert.equal(calls.length, 1);
  await editor.discardDraft();
  assert.deepEqual(calls[1].payload, { providerId, revision: 'r1', mode: 'restore' });
  assert.equal(calls.length, 2);
  await editor.confirm(snapshot().preview);
  assert.equal(snapshot().notice, 'restored');
});

test('read-only, backup conflict, locked-only and unchanged selections cannot be applied', async () => {
  for (const fields of [{ writable: false }, { backup: { conflict: true } }]) {
    const { editor, calls } = fixture({ ...current, ...fields });
    await editor.refresh();
    editor.edit(null, choose('maximum'));
    await editor.preview();
    await editor.preview(true);
    assert.equal(calls.length, 1);
  }
  const { editor, calls, snapshot } = fixture(current, action => action === 'preview' && ok({
    providerId, revision: 'r1', mode: 'maximum', changed: false, models: current.models, nextMode: 'custom', changedGroups: [], overrideChanges: [],
  }));
  await editor.refresh();
  editor.edit('off', choose('maximum'));
  await editor.preview();
  assert.equal(calls.length, 1);
  editor.edit(null, choose('maximum'));
  await editor.preview();
  await editor.confirm(snapshot().preview);
  assert.equal(calls.length, 2);
});

test('unexpected selected-only changes are blocked and write errors invalidate the preview', async () => {
  const mismatch = fixture(current, action => action === 'preview' && ok({
    providerId, revision: 'r1', mode: 'selected', previewId: 'p', changed: true, nextMode: 'custom', changedGroups: [], overrideChanges: [],
    models: current.models.map(m => ({ ...m, changed: true })),
  }));
  await mismatch.editor.refresh();
  mismatch.editor.edit('alpha', choose('256K'));
  await mismatch.editor.preview();
  assert.equal(mismatch.snapshot().error, 'unexpected');
  assert.equal(mismatch.snapshot().preview, null);
  for (const failure of ['conflict', 'uncertain']) {
    const { editor, calls, snapshot } = fixture(current, action => {
      if (action !== 'apply') return;
      if (failure === 'uncertain') throw new Error('Disconnected');
      return { ok: false, error: { code: failure } };
    });
    await editor.refresh();
    editor.edit(null, choose('maximum'));
    await editor.preview();
    const { preview } = snapshot();
    await editor.confirm(preview);
    await editor.confirm(preview);
    assert.equal(calls.length, 3);
    assert.equal(snapshot().preview, null);
    assert.equal(snapshot().error, failure);
  }
});

test('write locks show a distinct recovery message and accept only the expected backup lock name', async () => {
  const name = `${'b'.repeat(64)}.json.lock`;
  for (const lockName of [name, '../other.json.lock', 'other.json']) {
    const { editor, snapshot } = fixture(current, action => action === 'apply' && {
      ok: false, error: { code: 'locked', details: { lockName } },
    });
    await editor.refresh();
    editor.edit(null, choose('maximum'));
    await editor.preview();
    await editor.confirm(snapshot().preview);
    assert.equal(snapshot().error, 'writeLocked');
    assert.equal(snapshot().lockName, lockName === name ? name : null);
    assert.equal(snapshot().notice, null);
  }
});

test('failed verification or an inconsistent success response never shows success or retries the write', async () => {
  const expected = plan(catalog, config, { mode: 'maximum' }).models;
  const saved = { ...current, mode: 'custom', models: expected };
  for (const response of [
    { ok: false, error: { code: 'verification' } },
    ok({ ...saved, mode: 'extended' }),
    ok({ ...saved, backup: { conflict: true } }),
    ok({ ...saved, models: expected.map(m => ({ ...m, effective: m.effective + 1 })) }),
    ok({ ...saved, models: expected.map(m => ({ ...m, raw: m.raw - 1 })) }),
  ]) {
    const { editor, snapshot, calls } = fixture(current, action => action === 'apply' && response);
    await editor.refresh();
    editor.edit(null, choose('maximum'));
    await editor.preview();
    await editor.confirm(snapshot().preview);
    assert.equal(snapshot().error, 'verification');
    assert.equal(snapshot().preview, null);
    assert.equal(snapshot().notice, null);
    assert.equal(snapshot().data, null);
    await editor.preview();
    assert.equal(calls.length, 3);
    await editor.refresh();
    assert.equal(calls.at(-1).method, `${id}/getState`);
  }
});

async function previewThroughHost(t, contextMode, group, selection) {
  const host = await hostFixture(t, { contextMode, customContextModels: { 'gpt-5.5': 130000 } });
  const editor = createEditor({
    async call(channel, method, payload) {
      assert.equal(channel, '/api');
      return host.rpc(method.split('/')[1], payload);
    },
  });
  await editor.refresh();
  editor.edit(group, selection);
  await editor.preview();
  const { data, preview, error } = editor.getSnapshot();
  assert.equal(error, null);
  assert.equal(host.mutations.length, 0);
  assert.equal(preview.changed, true);
  assert.equal(preview.nextMode, 'custom');
  const review = reviewFor(data, preview);
  assert.equal(review.switching, true);
  return review;
}

test('extended to custom previews disabled windows without writing disabled overrides', async t => {
  const review = await previewThroughHost(t, 'extended', 'gpt-5.6', choose('256K'));
  const row = review.rows.find(item => item.model.id === 'disabled-model');
  assert.equal(row.disabledChange, true);
  assert.equal(row.before.raw, 512000);
  assert.equal(row.model.raw, 256000);
  assert.equal(review.changes.some(item => item.group === 'disabled-model'), false);
});

test('mode-only window transitions expose the old and new persisted values for unselected groups', async t => {
  const review = await previewThroughHost(t, 'standard', 'gpt-6.3-astra', choose('custom', '250240'));
  assert.equal(review.rows.some(row => row.model.changed), false);
  assert.deepEqual(review.changes.find(change => change.group === 'gpt-5.5'), {
    group: 'gpt-5.5', before: 130000, after: 272000,
  });
  const pinned = review.rows.find(row => row.model.id === 'gpt-5.5');
  assert.equal(pinned.model.targeted, false);
  assert.equal(pinned.before.effective, pinned.model.effective);
});

test('disposing an outstanding read cancels the request and ignores late delivery', async () => {
  let resolve;
  let captured;
  const { editor, snapshot } = fixture(current, (_, __, signal) => {
    captured = signal;
    return new Promise(done => { resolve = done; });
  });
  const read = editor.refresh();
  editor.dispose();
  assert.equal(captured.aborted, true);
  resolve(ok(current));
  await read;
  assert.equal(snapshot().data, null);
});
