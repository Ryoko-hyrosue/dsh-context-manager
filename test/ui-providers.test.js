import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { ContextManager } from '../lib/service.js';

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const { createEditor, reviewFor, isUnsupported } = runInNewContext(source, {
  window: { __ModuleLoader__: { load: entry => entry } }, AbortController, setTimeout, clearTimeout,
}).factory();
const choose = (choice, output, input = '') => ({ choice, input, output });
const json = value => JSON.parse(JSON.stringify(value));

// The real Host planner and client stores share only the public RPC data.
// Each synthetic provider has the same model ID to surface any scope leaks.
function fixture(intercept) {
  const providers = {
    relay: { models: [{ id: 'shared', contextWindow: 192000 }, { id: 'other', contextWindow: 256000 }] },
    catalog: { models: [{ id: 'shared', contextWindow: 160000 }, { id: 'unknown', contextWindow: 170000 }] },
  };
  const calls = [];
  const mutations = [];
  const backups = new Map();
  const ctx = {
    settings: {
      writable: true,
      describe() {
        const user = { providers };
        return [{ ns: 'llm-pi-ai', revision: mutations.length, user, value: user, base: {} }];
      },
      async mutate(ns, ops, revision) {
        assert.equal(ns, 'llm-pi-ai');
        assert.equal(revision, mutations.length);
        for (const { op, path, value } of ops) {
          const parent = path.slice(0, -1).reduce((node, key) => node[key], { providers });
          if (op === 'unset') delete parent[path.at(-1)];
          else parent[path.at(-1)] = value;
        }
        mutations.push(ops);
      },
    },
    llm: {
      listProviders: () => [...Object.keys(providers), 'extra'].map(id => ({ id })),
      listConfigurableProviders: () => Object.keys(providers).map(provider => ({
        provider, settingsNs: 'llm-pi-ai', settingsPath: ['providers', provider], declared: provider === 'relay',
      })),
      discoverModels: async () => [{ id: 'shared', contextWindow: 320000, maxTokens: 16000 }],
    },
  };
  const host = new ContextManager({ ctx, storeFor: route => ({
    read: async () => backups.get(route.id) || null,
    save: async value => backups.set(route.id, structuredClone(value)),
    exclusive: run => run(),
  }) });
  const editor = createEditor({ async call(channel, method, payload, signal) {
    assert.equal(channel, '/api');
    const action = method.split('/')[1];
    calls.push({ action, payload: json(payload) });
    try {
      const result = json(await host.run(action, json(payload), { signal }));
      return intercept?.(action, result) || { ok: true, value: result };
    } catch (error) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
  } });
  return { editor, calls, mutations, providers, state: editor.getSnapshot };
}

test('without Codex: local unknown caps disallow Max, and explicit output and window changes restore together', async () => {
  const { editor, state, providers, calls, mutations } = fixture();
  const baseline = structuredClone(providers);
  await editor.refresh();
  assert.equal(state().data.providerId, 'relay');
  assert.equal(state().data.models[0].maxEffective, null);
  editor.edit(null, choose('maximum'));
  await editor.preview();
  editor.reset();
  editor.edit('shared', choose('maximum'));
  await editor.preview();
  assert.equal(calls.length, 1);
  editor.edit('shared', choose('128K', '4000'));
  await editor.preview();
  const preview = state().preview;
  assert.equal(preview.providerId, 'relay');
  assert.deepEqual(preview.changedGroups, ['shared']);
  assert.deepEqual(reviewFor(state().data, preview).changes.map(change => change.field), ['contextWindow', 'maxTokens']);
  assert.equal(preview.models[0].budget.output, 4000);
  assert.equal(preview.models[0].budget.safe, true);
  assert.equal(mutations.length, 0);
  await editor.confirm(preview);
  assert.equal(state().notice, 'applied');
  assert.equal(providers.relay.models[0].maxTokens, 4000);
  assert.equal(providers.relay.models[0].contextWindow, 128000);
  assert.deepEqual(providers.catalog, baseline.catalog);
  await editor.selectProvider('catalog');
  assert.equal(state().data.backup, null);
  await editor.selectProvider('relay');
  await editor.preview(true);
  assert.equal(calls.at(-1).payload.providerId, 'relay');
  await editor.confirm(state().preview);
  assert.equal(state().notice, 'restored');
  assert.deepEqual(providers, baseline);
});

test('DeepSeek Account is unsupported rather than missing write permissions', () => {
  assert.equal(isUnsupported({ id: 'deepseek-account', kind: 'unsupported', reason: 'readonly' }), true);
});

test('draft protection handles switching, refreshing, locked providers and stale previews', async () => {
  const { editor, state, calls, mutations } = fixture();
  await editor.refresh();
  editor.edit('shared', choose('256K'));
  await editor.selectProvider('catalog');
  await editor.preview();
  assert.equal(calls.length, 1);
  assert.equal(state().pending.providerId, 'catalog');
  editor.keepEditing();
  assert.equal(state().overrides.get('shared').choice, '256K');
  await editor.refresh();
  assert.equal(state().pending.action, 'refresh');
  editor.keepEditing();
  await editor.preview();
  const old = state().preview;
  editor.back();
  await editor.selectProvider('catalog');
  await editor.discardDraft();
  assert.equal(state().data.providerId, 'catalog');
  assert.equal(state().overrides.size, 0);
  await editor.confirm(old);
  await editor.selectProvider('extra');
  assert.equal(state().data.writable, false);
  assert.equal(state().data.reason, 'unsupported');
  editor.edit(null, choose('512K'));
  await editor.preview();
  assert.equal(calls.at(-1).action, 'getState');
  assert.equal(mutations.length, 0);
});

test('mixed catalogs skip unknown limits on bulk Max, and blank outputs never write maxTokens', async () => {
  const { editor, state, calls } = fixture();
  await editor.refresh();
  await editor.selectProvider('catalog');
  editor.edit(null, choose('maximum'));
  await editor.preview();
  assert.equal(state().preview.models[0].effective, 320000);
  assert.equal(state().preview.models[1].effective, 170000);
  assert.deepEqual(state().preview.overrideChanges.map(change => change.field), ['contextWindow']);
  editor.back();
  editor.edit('unknown', choose('keep', '6000'));
  await editor.preview();
  assert.deepEqual(calls.at(-1).payload.overrides, [{ model: 'unknown', mode: 'output', maxTokens: 6000 }]);
  assert.equal(state().preview.models[1].effective, 170000);
  assert.equal(state().preview.models[1].maxTokens, 6000);
  editor.back();
  editor.edit(null, choose('256K'));
  await editor.preview();
  assert.deepEqual(calls.at(-1).payload.overrides, [{ model: 'unknown', mode: 'custom', tokens: 256000, maxTokens: 6000 }]);
  assert.equal(state().preview.models[1].effective, 256000);
});

test('output-only edits keep context untouched, reject invalid defaults and report compression risk', async () => {
  const { editor, state, calls } = fixture();
  await editor.refresh();
  await editor.selectProvider('catalog');
  for (const text of ['0', '1e3', '90000', '-20', '3.5']) {
    editor.edit('shared', choose('keep', text));
    await editor.preview();
  }
  assert.equal(calls.length, 2);
  editor.edit('shared', choose('keep', '4000'));
  await editor.preview();
  assert.equal(state().preview.models[0].effective, 160000);
  assert.deepEqual(state().preview.overrideChanges.map(change => change.field), ['maxTokens']);
  editor.back();
  editor.edit('shared', choose('custom', '4000', '80000'));
  await editor.preview();
  assert.equal(state().error, 'budget');
  assert.equal(state().preview, null);
});

test('mismatched provider and unsolicited output changes are rejected, even with identical model IDs', async () => {
  for (const change of [value => { value.providerId = 'catalog'; }, value => { value.models[0].maxTokens = 12; }]) {
    const { editor, state, mutations } = fixture((action, value) => {
      if (action === 'preview') change(value);
    });
    await editor.refresh();
    editor.edit('shared', choose('128K'));
    await editor.preview();
    assert.equal(state().error, 'unexpected');
    assert.equal(state().preview, null);
    assert.equal(mutations.length, 0);
  }
});

test('explicit rediscovery recovers after removal during refresh or after uncertain writes, without replaying writes', async () => {
  for (const uncertain of [false, true]) {
    const { editor, providers, state, calls } = fixture((action, value) => {
      if (action === 'apply') value.providerId = 'catalog';
    });
    await editor.refresh();
    if (uncertain) {
      editor.edit('shared', choose('128K'));
      await editor.preview();
      await editor.confirm(state().preview);
      assert.equal(state().error, 'verification');
      assert.equal(state().data, null);
    }
    delete providers.relay;
    await editor.refresh();
    assert.equal(state().error, 'providerUnavailable');
    await editor.reloadProviders();
    assert.deepEqual(calls.at(-1), { action: 'getState', payload: {} });
    assert.equal(state().data.providerId, 'catalog');
    assert.equal(calls.filter(call => call.action === 'apply').length, uncertain ? 1 : 0);
  }
});
