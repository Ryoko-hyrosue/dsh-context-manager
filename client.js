window.__ModuleLoader__.load({
  id: 'dsh-context-manager',
  factory(require) {
    const id = 'dsh-context-manager';
    const languageKey = `${id}.language`;
    const presets = ['128K', '256K', '512K', '768K', 'maximum', 'custom'];
    const empty = { choice: 'keep', input: '' };

    const copy = {
      en: {
        title: 'Context manager', native: 'English', language: 'Page language', browser: 'Browser',
        storage: 'Browser storage is unavailable. This language will only last until you reload.',
        provider: 'Provider', local: 'Local configuration', scope: 'Codex subscription',
        notAvailable: 'Unavailable', providerReadonly: 'Read-only', providerLocked: 'Locked',
        noProviders: 'No model providers were found. Add a provider in Settings → Models, then refresh.',
        providerUnavailable: 'This provider is unavailable. Choose another provider or check its settings, then refresh.',
        unsupported: 'This provider does not expose model settings that Context manager can edit.',
        reloadProviders: 'Reload providers', reloadPrompt: 'Discard your unsaved changes to {from} and rediscover available providers?',
        unknown: 'Unknown', unknownLimit: 'Provider limit unknown', output: 'Max output tokens',
        localHelp: 'These values control local DSH budgets. They do not raise the provider’s actual limits.',
        localNote: 'DSH uses the configured window directly. The theoretical compression trigger is 80% of that window; output limits and reserved space can trigger compression earlier.',
        maxUnavailable: 'Max is unavailable when the provider limit is unknown. Use a preset or a custom value you have verified.',
        discardDraft: 'Discard draft', keepEditing: 'Keep editing',
        switchPrompt: 'Discard your unsaved changes to {from} and switch to {to}?',
        refreshPrompt: 'Discard your unsaved changes to {from} and reload its settings?',
        restorePrompt: 'Discard your unsaved changes to {from} and preview its original settings?',
        refresh: 'Refresh', retry: 'Retry', loading: 'Reading model settings…',
        standard: 'Standard', extended: 'Extended', custom: 'Custom', maximum: 'Max', keep: 'Keep current',
        bulk: 'Effective window for all models', inherit: 'Use bulk setting', target: 'Window for {model}',
        help: '1K = 1,000 tokens. Max uses each model’s limit. Individual settings take priority.',
        tokens: 'Tokens', input: 'Effective tokens · {model}', invalidInput: 'Enter a positive whole number of tokens.',
        models: 'Current windows', count: '{n} models', single: '1 model',
        limits: 'Effective range: {min}–{max}', linked: 'Linked models share this setting.',
        fixed: 'Fixed', disabled: 'Disabled', locked: 'Linked model disabled',
        raw: 'Raw window', effective: 'Effective', compression: 'Trigger ≤', margin: 'Safety margin',
        explain: 'How the limits work',
        note: 'The effective window is the usable share of the raw window. The theoretical compression trigger is 80% of the effective window. The rest is the safety margin. Output limits and reserved space can trigger compression earlier.',
        backup: 'Original settings', baseline: 'The first change saves a backup. Later changes keep that original backup.',
        saved: 'Backup from {date}', restore: 'Preview restore', restoring: 'Review restore',
        conflictBackup: 'The settings changed outside this plugin. Check the external edits and return the windows to their last applied values, then refresh. Applying and restoring are blocked.',
        discard: 'Reset draft', preview: 'Preview changes', reviewing: 'Review changes', back: 'Back to editing',
        previewing: 'Preparing preview…', applying: 'Applying…', confirm: 'Confirm and apply', confirmRestore: 'Confirm restore',
        pending: 'Nothing has been written. Crossed-out numbers are current values; new values appear below in tokens.',
        modeChange: 'Subscription mode: {from} → {to}', savedGroups: 'Saved overrides · raw tokens', unset: 'Not set',
        pinned: 'Switching mode may also save overrides to keep other enabled windows unchanged.',
        disabledChange: 'This disabled model would use the new window when re-enabled.',
        localRange: 'Local reference: {min}–{max}', localOverrides: 'Local settings · tokens',
        localBulk: 'Window for this provider', localUnits: '1K = 1,000 tokens. Individual settings take priority.',
        localLimit: 'Max uses the local catalog reference, not a verified server limit.',
        deepseekWarning: 'The live DeepSeek catalog is read-only here. Only existing custom lists can be edited.',
        skipUnknown: 'Bulk Max skips models whose limit is unknown.',
        budget: 'The default compression safety check requires at least 78,020 tokens after subtracting the configured output from the effective window. Increase the window or lower the output.',
        unknownMaximum: 'No reliable reference limit is available. Use a verified preset or a custom window instead of Max.',
        budgetHint: 'The default basic compression policy is a reference, not an exact trigger. The safety check estimates output from the configured default and requires 78,020 tokens left in changed windows.',
        estimate: 'Default policy estimate', estimateOutput: 'Output used', estimatedTrigger: 'Trigger', retained: 'Retained',
        outputLimit: 'Local output limit: {max}',
        risk: 'Low headroom: the estimated trigger does not exceed the retained budget.',
        outputHint: 'Output is a request setting, not a verified model limit or the space reserved for each request. Leave it blank to keep the current value.',
        editOutput: 'Max output tokens for {model}', outputInvalid: 'Enter a positive whole number or leave this field blank.',
        nativeEmpty: 'No models are listed. Check this provider in Settings → Models, then refresh.',
        nativeBaseline: 'Each provider has its own backup. The first change saves the original settings for this provider.',
        restoreNote: 'Restoring replaces the current windows with the original settings and clears the backup.',
        clamped: 'Adjusted to limit', requested: 'Requested: {value}', unchanged: 'No window change',
        noChange: 'These settings are already in effect. No changes to apply.',
        applied: 'Settings applied. Requests already in progress may still use the previous windows.',
        restored: 'Original settings restored. The backup has been cleared.',
        noModels: 'No Codex subscription models were found. Connect your subscription and refresh.',
        readonly: 'These settings are read-only. Check write access before refreshing.',
        conflict: 'The preview expired or settings conflict. Refresh, check external changes and locked groups, then preview again.',
        unavailable: 'Could not read Codex settings or limits. Enable Codex Subscription, refresh its model catalog, then try again.',
        invalid: 'The host rejected the selection. Check the models and token counts, then preview again.',
        confirmation: 'This preview is no longer valid. Preview the changes again.',
        internal: 'The host could not complete this request. Refresh to check the current settings.',
        network: 'Could not reach the host. Check your connection and try again.',
        uncertain: 'Could not verify the write. Refresh to check the actual settings before trying again.',
        verification: 'DSH received the write, but the settings read back did not match the preview. Refresh and check them before retrying.',
        writeLocked: 'Another write may be in progress. Wait, then refresh. If the lock persists after a crash, stop all DSH processes using this profile and follow the README. Keep the .json backup.',
        unexpected: 'The host returned an incompatible response. Check the plugin version and refresh.',
      },
      zh: {
        title: '上下文管理器', native: '简体中文', language: '页面语言', browser: '跟随浏览器',
        storage: '浏览器存储不可用，本次选择的语言仅保留到页面刷新。',
        provider: '提供商', local: '本地配置', scope: 'Codex 订阅',
        notAvailable: '不可用', providerReadonly: '只读', providerLocked: '已锁定',
        noProviders: '未找到模型提供商。请在「设置 → 模型」中添加提供商，然后刷新。',
        providerUnavailable: '此提供商不可用。请选择其他提供商，或检查该提供商的设置后刷新。',
        unsupported: '此提供商未开放上下文管理器可编辑的模型设置。',
        reloadProviders: '重新加载提供商', reloadPrompt: '放弃对 {from} 的未保存更改并重新加载提供商列表？',
        unknown: '未知', unknownLimit: '提供商上限未知', output: '最大输出词元数',
        localHelp: '以下设置只调整 DSH 本地预算，不会提高提供商的实际限制。',
        localNote: 'DSH 直接使用本地配置的窗口，理论压缩触发上限为该窗口的 80%。输出限制和预留空间可能使压缩提前触发。',
        maxUnavailable: '提供商上限未知时不能选择最大值。请核实服务端支持的范围，再选预设或自定义数值。',
        discardDraft: '放弃草稿', keepEditing: '继续编辑',
        switchPrompt: '放弃对 {from} 的未保存更改并切换至 {to}？',
        refreshPrompt: '放弃对 {from} 的未保存更改并重新读取设置？',
        restorePrompt: '放弃对 {from} 的未保存更改并预览其原始设置？',
        refresh: '刷新', retry: '重试', loading: '正在读取模型设置…',
        standard: '标准', extended: '扩展', custom: '自定义', maximum: '最大值', keep: '保持当前值',
        bulk: '批量设置有效窗口', inherit: '跟随批量设置', target: '{model} 的窗口',
        help: '1K = 1,000 个词元。最大值取各模型的上限，单独设置的模型优先。',
        tokens: '词元数', input: '{model} 的有效词元数', invalidInput: '请输入正整数词元数。',
        models: '当前窗口', count: '{n} 个模型', single: '1 个模型',
        limits: '有效范围：{min}–{max}', linked: '关联模型共用此设置。',
        fixed: '固定窗口', disabled: '已禁用', locked: '关联模型已禁用',
        raw: '原始窗口', effective: '有效窗口', compression: '触发上限', margin: '安全余量',
        explain: '窗口与压缩如何计算？',
        note: '有效窗口是原始窗口中可使用的部分。理论压缩触发上限为有效窗口的 80%，其余为安全余量。输出限制和预留空间可能使压缩提前触发。',
        backup: '原始设置', baseline: '首次应用时自动备份，后续应用会保留这份原始备份。',
        saved: '备份时间：{date}', restore: '预览还原', restoring: '核对还原内容',
        conflictBackup: '检测到插件外的修改。请核对改动，将窗口改回上次应用后的值，再刷新。冲突解决前不能应用或还原。',
        discard: '重置草稿', preview: '预览更改', reviewing: '核对更改', back: '返回编辑',
        previewing: '正在生成预览…', applying: '正在应用…', confirm: '确认应用', confirmRestore: '确认还原',
        pending: '尚未写入。划线数字为当前值，下方为新值，单位均为词元。',
        modeChange: '订阅窗口模式：{from} → {to}', savedGroups: '将写入的单独设置 · 原始词元数', unset: '未设置',
        pinned: '切换模式时，可能同时为其他已启用模型保存单独设置，以维持现有窗口。',
        disabledChange: '此模型已禁用，重新启用后将使用新窗口。',
        localRange: '本地参考范围：{min}–{max}', localOverrides: '本地设置 · 词元数',
        localBulk: '批量设置当前提供商的窗口', localUnits: '1K = 1,000 个词元。单独设置的模型优先。',
        localLimit: '最大值采用本地目录参考值，不代表已核实的服务端上限。',
        deepseekWarning: '这里仅能修改已有的 DeepSeek 自定义模型列表，在线模型目录只供查看。',
        skipUnknown: '批量设置最大值时，将跳过上限未知的模型。',
        budget: '默认压缩安全检查要求有效窗口减去配置的输出值后至少剩余 78,020 个词元。请增大窗口或降低输出值。',
        unknownMaximum: '缺少可靠的参考上限，请核实后选择预设或自定义窗口，不要使用最大值。',
        budgetHint: '默认基础压缩策略仅供参考，并不代表实际触发点。安全检查使用默认输出设置进行估计，修改后的窗口扣除预估输出须至少剩余 78,020 个词元。',
        estimate: '默认策略估算', estimateOutput: '预估输出', estimatedTrigger: '触发点', retained: '保留预算',
        outputLimit: '本地输出参考上限：{max}',
        risk: '可用空间不足：预估触发点未超过保留预算。',
        outputHint: '最大输出词元数是请求设置，并非已核实的模型能力，也不等于每次请求实际预留的空间。留空保持原值。',
        editOutput: '{model} 的最大输出词元数', outputInvalid: '请输入正整数，或留空以保持原值。',
        nativeEmpty: '此提供商未列出模型。请在「设置 → 模型」中检查配置后刷新。',
        nativeBaseline: '每个提供商独立备份。首次修改时自动保存当前提供商的原始设置。',
        restoreNote: '还原会用原始设置替换当前窗口，并清除这份备份。',
        clamped: '已限幅', requested: '目标值：{value}', unchanged: '窗口不变',
        noChange: '当前设置已符合目标，无需应用。',
        applied: '已应用设置。正在处理的请求可能仍使用之前的窗口。',
        restored: '已还原原始设置，并清除备份。',
        noModels: '未找到 Codex 订阅模型。请连接订阅后刷新。',
        readonly: '当前设置为只读，请检查写入权限后刷新。',
        conflict: '预览过期或设置冲突。请刷新并核对外部改动和锁定的模型组，再重新预览。',
        unavailable: '无法读取 Codex 设置或窗口限制。请启用 Codex 订阅插件，刷新其模型目录后重试。',
        invalid: '主机未接受此方案，请检查模型和词元数后重新预览。',
        confirmation: '预览已失效，请重新预览。',
        internal: '主机未能完成操作，请刷新以核对当前设置。',
        network: '无法连接主机，请检查连接后重试。',
        uncertain: '无法确认写入结果。请先刷新核对实际设置，再决定是否重试。',
        verification: '写入请求已发送给 DSH，但回读设置与预览不一致。请先刷新并核对实际设置，避免直接重试。',
        writeLocked: '可能有其他操作正在写入，请稍后刷新。若异常退出后仍被锁定，请先关闭所有使用此配置的 DSH 进程，再按 README 说明处理。请保留 .json 备份。',
        unexpected: '主机返回的数据格式不兼容，请检查插件版本并刷新。',
      },
    };

    function store(initial) {
      let value = initial;
      const listeners = new Set();
      return {
        getSnapshot: () => value,
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        update(patch) {
          value = { ...value, ...patch };
          for (const notify of listeners) notify();
        },
      };
    }

    // The shell caches navigation labels by locale revision. Register this page's
    // chosen dictionary with the locale service, without changing DSH preferences.
    function createLanguage(browser, locale) {
      const normalize = value => ['en', 'zh'].includes(value) ? value : 'browser';
      function resolve(choice) {
        const nav = browser.navigator;
        const tag = nav.languages?.[0] || nav.language || '';
        return choice === 'browser' ? (/^zh(?:-|$)/i.test(tag) ? 'zh' : 'en') : choice;
      }
      let initial = 'browser';
      try { initial = normalize(browser.localStorage.getItem(languageKey)); } catch { /* Storage is optional. */ }
      const state = store({ choice: initial, lang: resolve(initial), failed: false });
      let unregister;
      function change(choice, persist = false) {
        choice = normalize(choice);
        const lang = resolve(choice);
        let failed = false;
        if (persist) {
          try { browser.localStorage.setItem(languageKey, choice); } catch { failed = true; }
        }
        if (!unregister || lang !== state.getSnapshot().lang) {
          unregister?.();
          unregister = locale.register(id, { en: copy[lang], zh: copy[lang] });
        }
        state.update({ choice, lang, failed });
      }
      function onLanguage() {
        if (state.getSnapshot().choice === 'browser') change('browser');
      }
      function onStorage(event) {
        if (event.key === languageKey || event.key === null) change(event.newValue);
      }
      change(initial);
      browser.addEventListener('languagechange', onLanguage);
      browser.addEventListener('storage', onStorage);
      return {
        ...state, select: value => change(value, true),
        dispose() {
          browser.removeEventListener('languagechange', onLanguage);
          browser.removeEventListener('storage', onStorage);
          unregister();
        },
      };
    }

    function target({ choice, input }) {
      if (choice === 'keep') return undefined;
      if (choice === 'maximum') return { mode: choice };
      if (!presets.includes(choice)) return null;
      const tokens = choice === 'custom' ? (/^\d+$/.test(input.trim()) ? Number(input) : NaN) : parseInt(choice, 10) * 1000;
      return Number.isSafeInteger(tokens) && tokens > 0 ? { mode: 'custom', tokens } : null;
    }

    function groupsOf(models) {
      const groups = new Map();
      for (const model of models) {
        if (!groups.has(model.group)) groups.set(model.group, []);
        groups.get(model.group).push(model);
      }
      return [...groups.values()];
    }
    const locked = model => model.locked || model.disabled || model.fixed || model.reason === 'readonly';
    const currentProvider = data => data?.providers.find(p => p.id === data.providerId);
    const isUnsupported = provider => provider.kind === 'unsupported' || provider.reason === 'unsupported';
    const writable = data => data?.writable && currentProvider(data)?.available && !data.backup?.conflict;
    const draft = () => ({ bulk: empty, overrides: new Map(), pending: null });
    const isDirty = state => state.bulk.choice !== 'keep' || state.overrides.size > 0;
    const hasLimit = model => Number.isFinite(model.maxEffective) && model.maxEffective > 0;
    const positive = n => Number.isSafeInteger(n) && n > 0;
    function outputValue(selection) {
      const text = selection.output?.trim();
      if (!text) return undefined;
      return /^\d+$/.test(text) && positive(Number(text)) ? Number(text) : null;
    }

    function requestFor({ data, bulk, overrides, pending }, restore) {
      if (!writable(data) || pending) return null;
      const { providerId, revision, models, backup } = data;
      if (restore) return backup ? { providerId, revision, mode: 'restore' } : null;
      const batch = target(bulk);
      if (batch === null) return null;
      const editable = groupsOf(models).filter(group => !group.some(locked));
      if (!editable.length || (batch?.mode === 'maximum' && !editable.some(group => group.every(hasLimit)))) return null;
      const changes = [];
      for (const group of editable) {
        const first = group[0];
        const selection = overrides.get(first.group) || empty;
        const item = target(selection);
        const maxTokens = outputValue(selection);
        const known = group.every(hasLimit);
        if (item === null || (item?.mode === 'maximum' && !known) || maxTokens === null) return null;
        // Linked models share a raw value. Use the strictest effective ratio, as in a bulk request.
        const strictest = group.reduce((a, b) => a.percent >= b.percent ? a : b);
        if (maxTokens !== undefined) {
          if (data.mode !== 'native' || !first.canEditMaxTokens || group.length !== 1
            || (positive(first.maxOutput) && maxTokens > first.maxOutput)) return null;
          // A row override replaces, rather than merges with, the batch target.
          const inherited = batch?.mode === 'maximum' && !known ? undefined : batch;
          changes.push({ model: first.id, ...(item || inherited || { mode: 'output' }), maxTokens });
        } else if (item) changes.push({ model: strictest.id, ...item });
      }
      if (!batch && !changes.length) return null;
      return { providerId, revision, ...(batch || { mode: 'selected' }), ...(changes.length ? { overrides: changes } : {}) };
    }

    function validResponse(action, value, request, data) {
      if (!value || typeof value.revision !== 'string' || !Array.isArray(value.models)) return false;
      const native = (action === 'preview' ? data.mode : value.mode) === 'native';
      const seen = new Set();
      for (const m of value.models) {
        if (!m || typeof m.id !== 'string' || typeof m.group !== 'string' || seen.has(m.id)
          || ![m.raw, m.effective, m.percent, m.minEffective, m.compression, m.margin].every(Number.isFinite)
          || !(hasLimit(m) || (native && m.maxEffective === null))
          || (m.maxTokens != null && !positive(m.maxTokens))) return false;
        seen.add(m.id);
      }
      const modes = native ? ['native'] : ['standard', 'extended', 'custom'];
      if (action !== 'preview') {
        if (typeof value.writable !== 'boolean' || !modes.includes(value.mode) || !Array.isArray(value.providers)
          || value.providers.some(p => !p || !p.id || typeof p.id !== 'string' || typeof p.available !== 'boolean')
          || new Set(value.providers.map(p => p.id)).size !== value.providers.length) return false;
        if (request.providerId && request.providerId !== value.providerId) return false;
        if (value.providerId === null) return !value.writable && !value.models.length;
        const provider = currentProvider(value);
        return !!provider && (!value.writable || (provider.available && (provider.kind === 'codex') !== native));
      }
      if (value.providerId !== data.providerId || value.providerId !== request.providerId
        || value.revision !== request.revision || value.mode !== request.mode || typeof value.changed !== 'boolean'
        || !modes.includes(value.nextMode) || !Array.isArray(value.changedGroups) || !Array.isArray(value.overrideChanges)
        || (value.changed && !(typeof value.previewId === 'string' && value.previewId))) return false;
      const selected = new Set(request.overrides?.map(item => item.model));
      const allowed = new Set(data.models.filter(m => selected.has(m.id)).map(m => m.group));
      const groups = new Set(value.changedGroups);
      const edited = new Map();
      const blocked = new Set(data.models.filter(locked).map(m => m.group));
      for (const { group, field = 'contextWindow', before, after } of value.overrideChanges) {
        if (typeof group !== 'string' || !groups.has(group) || blocked.has(group) || before === after
          || ![before, after].every(n => n === null || positive(n))) return false;
        const model = data.models.find(row => row.group === group);
        if (!model || (field !== 'contextWindow' && !(native && field === 'maxTokens' && model.canEditMaxTokens))) return false;
        if (native && request.mode === 'selected' && !allowed.has(group)) return false;
        if (!edited.has(group)) edited.set(group, new Set());
        if (edited.get(group).has(field)) return false;
        edited.get(group).add(field);
      }
      if (edited.size !== value.changedGroups.length) return false;
      // Never approve a selected-only change that silently touches another group.
      const current = new Map(data.models.map(m => [m.id, m]));
      return current.size === seen.size && value.models.every(m => {
        const before = current.get(m.id);
        if (!before || before.group !== m.group) return false;
        const outputChanged = before.maxTokens !== m.maxTokens;
        const changed = m.changed || before.raw !== m.raw || before.effective !== m.effective || outputChanged;
        if (changed && !m.changed) return false;
        if (native && request.mode !== 'restore') {
          const item = request.overrides?.find(entry => entry.model === m.id);
          if ((outputChanged || edited.get(m.group)?.has('maxTokens')) && !item?.maxTokens) return false;
          const mode = item?.mode || request.mode;
          if ((mode === 'output' || (mode === 'maximum' && !hasLimit(before)))
            && (before.raw !== m.raw || edited.get(m.group)?.has('contextWindow'))) return false;
        }
        // Disabled windows can follow a subscription mode switch without an override.
        return !changed || request.mode === 'restore' || (before.disabled && value.nextMode !== data.mode)
          || (!locked(before) && (request.mode !== 'selected' || allowed.has(m.group)));
      });
    }

    function reviewFor(data, preview) {
      const previous = new Map(data.models.map(m => [m.id, m]));
      const saved = new Set(preview.changedGroups);
      return {
        switching: data.mode !== preview.nextMode,
        changes: preview.overrideChanges,
        rows: preview.models.filter(m => m.changed || m.clamped || m.targeted || saved.has(m.group))
          .map(model => ({ model, before: previous.get(model.id), disabledChange: model.disabled && model.changed })),
      };
    }

    function matchesPreview(data, preview) {
      if (data.providerId !== preview.providerId || data.mode !== preview.nextMode || data.backup?.conflict
        || (preview.mode === 'restore' && data.backup)) return false;
      const actual = new Map(data.models.map(m => [m.id, m]));
      return actual.size === preview.models.length && preview.models.every(m => {
        const row = actual.get(m.id);
        return row && row.raw === m.raw && row.effective === m.effective && row.maxTokens === m.maxTokens;
      });
    }

    function createEditor(rpc) {
      const state = store({ ...draft(), data: null, preview: null, busy: null, error: null, notice: null });
      let active;
      const change = patch => {
        if (!active && !state.getSnapshot().pending) state.update({ error: null, notice: null, preview: null, ...patch });
      };
      async function run(action, payload) {
        if (!payload || active) return;
        const previous = state.getSnapshot();
        const task = new AbortController();
        active = task;
        state.update({ busy: action, error: null, notice: null });
        const timer = setTimeout(() => task.abort(), 30000);
        let result;
        try {
          const response = await rpc.call('/api', `${id}/${action}`, payload, task.signal);
          if (!response?.ok) {
            const code = response?.error?.code;
            const known = ['conflict', 'invalid', 'readonly', 'confirmation', 'internal', 'verification', 'budget'];
            let error = known.includes(code) ? code : 'internal';
            if (code === 'locked') error = 'writeLocked';
            if (code === 'unknownLimit') error = 'unknownMaximum';
            if (code === 'unavailable') error = currentProvider(previous.data)?.kind === 'codex' ? 'unavailable' : 'providerUnavailable';
            const name = response?.error?.details?.lockName;
            const lockName = typeof name === 'string' && /^[a-f0-9]{64}\.json\.lock$/.test(name) ? name : null;
            result = { error, lockName, preview: null };
          } else if (!validResponse(action, response.value, payload, previous.data)) {
            result = { error: action === 'apply' ? 'uncertain' : 'unexpected', preview: null };
          } else if (action === 'preview') {
            result = { preview: response.value };
          } else if (action === 'apply' && !matchesPreview(response.value, previous.preview)) {
            result = { error: 'verification', preview: null };
          } else {
            const notice = action === 'apply' ? (previous.preview.mode === 'restore' ? 'restored' : 'applied') : null;
            result = { ...draft(), data: response.value, preview: null, notice };
          }
        } catch {
          result = { error: action === 'apply' ? 'uncertain' : 'network', preview: null };
        } finally {
          clearTimeout(timer);
          if (active === task) {
            active = undefined;
            // An uncertain write must be followed by a fresh read, never an automatic retry.
            if (result?.error === 'verification' || result?.error === 'uncertain') {
              result = { ...result, ...draft(), retryProvider: previous.data?.providerId, data: null };
            } else if (result?.data) result.retryProvider = null;
            state.update({ ...result, busy: null });
          }
        }
      }
      function navigate(action, providerId, confirmed = false) {
        const current = state.getSnapshot();
        if (active || current.preview || (current.pending && !confirmed)) return;
        if (action === 'switch' && (current.data?.providerId === providerId
          || !current.data?.providers.some(p => p.id === providerId))) return;
        if (action === 'restore' && (!current.data?.backup || !writable(current.data))) return;
        if (isDirty(current) && !confirmed) return state.update({ pending: { action, providerId } });
        if (confirmed) state.update(draft());
        if (action === 'restore') return run('preview', requestFor(state.getSnapshot(), true));
        const targetId = action === 'reload' ? null : providerId || current.data?.providerId || current.retryProvider;
        return run('getState', targetId ? { providerId: targetId } : {});
      }
      return {
        getSnapshot: state.getSnapshot, subscribe: state.subscribe,
        refresh: () => navigate('refresh'),
        reloadProviders: () => navigate('reload'),
        selectProvider: providerId => navigate('switch', providerId),
        keepEditing: () => state.update({ pending: null }),
        discardDraft() {
          const pending = state.getSnapshot().pending;
          if (pending) return navigate(pending.action, pending.providerId, true);
        },
        edit(group, selection) {
          const current = state.getSnapshot();
          if (!writable(current.data)) return;
          if (group === null) return change({ bulk: selection });
          const overrides = new Map(current.overrides);
          if (selection.choice === 'keep' && !selection.output?.trim()) overrides.delete(group);
          else overrides.set(group, selection);
          change({ overrides });
        },
        reset: () => change(draft()),
        back: () => change({}),
        preview: (restore = false) => restore ? navigate('restore') : run('preview', requestFor(state.getSnapshot(), false)),
        confirm(preview) {
          const current = state.getSnapshot();
          if (preview?.changed && preview === current.preview && writable(current.data)) {
            return run('apply', { previewId: preview.previewId, confirm: true });
          }
        },
        dispose() {
          active?.abort();
          active = undefined;
        },
      };
    }

    const styles = `
      .dsh-cm { container-type:inline-size; min-width:0; color:var(--dsw-alias-label-primary);
        font-size:14px; line-height:1.5; overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
      .dsh-cm * { box-sizing:border-box; min-width:0; }
      .dsh-cm :is(h2,h3,p,dl,dd) { margin:0; }
      .dsh-cm h2 { font-size:18px; line-height:1.35; font-weight:600; }
      .dsh-cm h3,.dsh-cm strong { font-size:14px; font-weight:600; }
      .dsh-cm .cm-row { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px 12px; }
      .dsh-cm .cm-inline { display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
      .dsh-cm .cm-section { margin-top:20px; }
      .dsh-cm .cm-gap { margin-top:10px; }
      .dsh-cm :is(.cm-sub,dt,summary) { color:var(--dsw-alias-label-tertiary); font-size:12px; }
      .dsh-cm summary { cursor:pointer; color:var(--dsw-alias-label-secondary); padding-block:5px; }
      .dsh-cm .cm-tag { border-radius:6px; padding:2px 7px; font-size:12px;
        background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-secondary); }
      .dsh-cm .cm-box { border:1px solid var(--dsw-alias-border-l2); border-radius:12px; }
      .dsh-cm .cm-pad { padding:14px; }
      .dsh-cm .cm-list > article + article { border-top:1px solid var(--dsw-alias-border-l2); }
      .dsh-cm .cm-controls { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      .dsh-cm .cm-provider { flex:1 1 210px; }
      .dsh-cm .cm-provider select { flex:1; text-overflow:ellipsis; }
      .dsh-cm .cm-estimate { margin-top:8px; padding-top:6px; border-top:1px solid var(--dsw-alias-border-l1); }
      .dsh-cm .cm-estimate summary { font-size:12px; }
      .dsh-cm .cm-estimate .cm-row { justify-content:flex-start; }
      .dsh-cm .cm-prompt { margin-block:12px; border:1px solid var(--dsw-alias-border-l3); border-radius:10px; }
      .dsh-cm .cm-output input { width:132px; }
      .dsh-cm :is(button,input,select) { font:inherit; font-size:13px; color:inherit; line-height:1.4;
        background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l3);
        border-radius:8px; padding:6px 10px; min-height:34px; max-width:100%; }
      .dsh-cm :is(button,select) { cursor:pointer; font-weight:500; }
      .dsh-cm select { padding-inline:8px; }
      .dsh-cm input { width:119px; font-variant-numeric:tabular-nums; }
      .dsh-cm :is(button,input,select):disabled { opacity:.55; cursor:not-allowed; }
      .dsh-cm :is(button,select,input,summary):focus-visible { outline:2px solid var(--dsw-alias-state-business-primary); outline-offset:2px; }
      .dsh-cm button.cm-primary { color:var(--dsw-alias-label-primary-foreground); background:var(--dsw-alias-button-primary-fill); border-color:transparent; }
      .dsh-cm .cm-plain { background:transparent; border-color:transparent; color:var(--dsw-alias-label-secondary); }
      .dsh-cm .cm-presets { display:flex; flex-wrap:wrap; gap:6px; }
      .dsh-cm .cm-presets button { flex:auto; padding-inline:8px; }
      .dsh-cm button[aria-pressed=true] { color:var(--dsw-alias-state-business-primary); border-color:currentColor;
        background:color-mix(in srgb,currentColor 8%,transparent); }
      .dsh-cm input[aria-invalid=true] { border-color:var(--dsw-alias-state-error-primary); }
      .dsh-cm dl { display:grid; gap:6px 8px; grid-template-columns:repeat(4,minmax(0,1fr)); }
      .dsh-cm dd { font-size:14px; font-weight:500; }
      .dsh-cm .cm-before { font-size:12px; color:var(--dsw-alias-label-tertiary); text-decoration:line-through; font-weight:400; }
      .dsh-cm .cm-em { color:var(--dsw-alias-state-business-primary); }
      .dsh-cm .cm-warn { color:var(--dsw-alias-state-warn-label); }
      .dsh-cm .cm-error { color:var(--dsw-alias-state-error-primary); }
      .dsh-cm .cm-success { color:var(--dsw-alias-state-success-primary); }
      .dsh-cm .cm-message { padding:10px 12px; font-size:13px; background:color-mix(in srgb,currentColor 7%,transparent); border-radius:9px; margin-top:12px; }
      .dsh-cm .cm-actions { margin-top:16px; padding-block:12px; border-top:1px solid var(--dsw-alias-border-l2); }
      /* Cover the settings scroller's 24px bottom inset without changing its scroll range. */
      .dsh-cm .cm-sticky { position:sticky; bottom:0; background:var(--dsw-alias-bg-layer-1); z-index:1;
        box-shadow:0 24px 0 var(--dsw-alias-bg-layer-1); }
      .dsh-cm :is(button,input,select,summary) { scroll-margin-block:12px 88px; }
      @media (hover:hover) {
        .dsh-cm :is(button,select):enabled:hover { background:var(--dsw-alias-interactive-bg-hover); }
        .dsh-cm button.cm-primary:enabled:hover { background:var(--dsw-alias-button-primary-hover); }
      }
      @media (pointer:coarse) {
        .dsh-cm :is(input,select) { font-size:16px; }
        .dsh-cm :is(button,select,input) { min-height:40px; }
      }
      @container (max-width:440px) {
        .dsh-cm dl { grid-template-columns:repeat(2,minmax(0,1fr)); }
        .dsh-cm .cm-pad { padding:12px; }
        .dsh-cm .cm-controls { width:100%; }
        .dsh-cm .cm-controls :is(input,select) { flex:auto; }
        .dsh-cm .cm-presets button { flex:1 1 22%; }
        .dsh-cm .cm-actions { gap:6px; }
        .dsh-cm .cm-actions button { padding-inline:7px; flex:auto; }
      }
      @container (max-width:310px) {
        .dsh-cm .cm-sticky { position:static; }
      }
    `;

    function apply(ctx) {
      const React = require('react');
      const h = React.createElement;
      const { rpc } = ctx.get('connection');
      const t = ctx.locale.bind(id);
      let language;
      ctx.effect(() => {
        language = createLanguage(window, ctx.locale);
        return language.dispose;
      });

      function Icon({ size }) {
        return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
          strokeWidth: 1.75, strokeLinejoin: 'round', strokeLinecap: 'round', 'aria-hidden': true },
        h('path', { d: 'M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M7 9h10M7 12h10M7 15h6' }));
      }
      const div = (className, ...children) => h('div', { className }, ...children);
      const sub = text => h('p', { className: 'cm-sub' }, text);
      const tag = (text, tone = '') => h('span', { className: `cm-tag ${tone}` }, text);
      const button = (text, onClick, disabled, className = '', props) =>
        h('button', { type: 'button', disabled, onClick, className, ...props }, text);
      const option = (value, text, disabled = false) => h('option', { value, key: value, disabled }, text);
      const providerName = p => {
        if (p.kind === 'codex') return t('scope');
        return p.name && p.name !== p.id ? `${p.name} · ${p.id}` : p.id;
      };
      const label = key => presets.slice(0, 4).includes(key) ? key : t(key);
      const nameOf = m => m.name && m.name.toLowerCase() !== m.id.toLowerCase() ? `${m.name} · ${m.id}` : m.name || m.id;

      function Picker({ group, selection, edit, disabled, name, inherited, allowMax }) {
        const errorId = React.useId();
        const isBulk = group === null;
        const invalid = target(selection) === null;
        const choose = choice => edit(group, { ...selection, choice });
        const aria = isBulk ? name : t('target', { model: name });
        const choices = ['keep', ...presets];
        const picker = isBulk
          ? h('div', { className: 'cm-presets cm-gap', role: 'group', 'aria-label': aria },
            choices.map(key => button(label(key), () => choose(key), disabled || (key === 'maximum' && !allowMax), '',
              { key, 'aria-pressed': key === selection.choice })))
          : h('select', { 'aria-label': aria, disabled, value: selection.choice, onChange: e => choose(e.target.value) },
            choices.map(key => option(key, key === 'keep' && inherited ? t('inherit') : label(key), key === 'maximum' && !allowMax)));
        const custom = selection.choice === 'custom' && h('input', {
          'aria-label': t('input', { model: name }), 'aria-invalid': invalid, 'aria-describedby': invalid ? errorId : undefined,
          placeholder: t('tokens'), type: 'text', inputMode: 'numeric', autoComplete: 'off', disabled, value: selection.input,
          onChange: e => edit(group, { ...selection, input: e.target.value }),
        });
        return div(isBulk ? '' : 'cm-controls', picker, isBulk && custom ? div('cm-gap', custom) : custom,
          invalid && h('span', { className: 'cm-sub cm-error', id: errorId }, t('invalidInput')));
      }

      function Panel() {
        const [editor] = React.useState(() => createEditor(rpc));
        const state = React.useSyncExternalStore(editor.subscribe, editor.getSnapshot);
        const { data, bulk, overrides, busy, error, notice, preview, pending } = state;
        const { choice, lang, failed } = React.useSyncExternalStore(language.subscribe, language.getSnapshot);
        const heading = React.useRef(null);
        const locale = lang === 'zh' ? 'zh-CN' : 'en-US';
        const format = new Intl.NumberFormat(locale).format;
        const count = n => n === 1 ? t('single') : t('count', { n: format(n) });
        const disabled = Boolean(busy || pending) || !writable(data);
        const dirty = isDirty(state);
        const provider = currentProvider(data);
        const native = data?.mode === 'native';
        const prompt = React.useRef(null);
        const restoring = preview?.mode === 'restore';
        const backup = data?.backup;
        const stamp = backup && t('saved', { date: new Date(backup.createdAt).toLocaleString(locale) });
        React.useEffect(() => {
          void editor.refresh();
          return editor.dispose;
        }, [editor]);
        React.useLayoutEffect(() => {
          if (pending || preview || error || notice) {
            const anchor = pending ? prompt : heading;
            anchor.current?.focus({ preventScroll: true });
            anchor.current?.scrollIntoView({ block: 'start', inline: 'nearest' });
          }
        }, [pending, preview, error, notice]);

        function metrics(model, before) {
          const keys = native ? ['effective', 'maxTokens', 'compression', 'margin'] : ['raw', 'effective', 'compression', 'margin'];
          const amount = n => n == null ? t('unset') : format(n);
          const budget = model.budget;
          return h(React.Fragment, null,
            h('dl', { className: 'cm-gap' }, keys.map(key =>
              h('div', { key }, h('dt', null, t(key === 'maxTokens' ? 'output' : key),
                !native && key === 'effective' && ` · ${model.percent}%`),
              h('dd', { className: key === 'effective' ? 'cm-em' : '' },
                before && before[key] !== model[key] && h('div', { className: 'cm-before' }, amount(before[key])),
                amount(model[key]))))),
            budget && h('details', { className: 'cm-estimate' },
              h('summary', null, t('estimate'), ' · ', t('estimatedTrigger'), ' ', format(budget.threshold)),
              div('cm-row cm-sub',
                h('span', null, t('estimateOutput'), ' ', format(budget.output)),
                h('span', null, t('retained'), ' ', format(budget.retained))),
              sub(t(native ? 'budgetHint' : 'note'))),
            budget?.safe === false && div('cm-warn cm-sub', t('risk')));
        }
        function outputField(model) {
          const value = overrides.get(model.group) || empty;
          const output = outputValue(value);
          const invalid = output === null || (positive(model.maxOutput) && output > model.maxOutput);
          return div('cm-gap cm-output', h('label', { className: 'cm-row cm-sub' }, t('output'),
            h('input', { type: 'text', inputMode: 'numeric', autoComplete: 'off', value: value.output || '', disabled,
              'aria-label': t('editOutput', { model: nameOf(model) }), 'aria-invalid': invalid,
              placeholder: t('keep'), onChange: e => editor.edit(model.group, { ...value, output: e.target.value }) })),
            positive(model.maxOutput) && div(invalid ? 'cm-sub cm-error' : 'cm-sub', t('outputLimit', { max: format(model.maxOutput) })),
            output === null && div('cm-sub cm-error', t('outputInvalid')));
        }
        function groupPanel(group) {
          const first = group[0];
          const linked = group.length > 1;
          const name = linked ? first.group : nameOf(first);
          const blocked = group.find(locked);
          const rule = blocked?.reason === 'readonly' ? 'providerReadonly' : blocked?.fixed ? 'fixed'
            : blocked?.disabled && !linked ? 'disabled' : linked ? 'locked' : 'providerLocked';
          return h('article', { key: first.group, className: 'cm-pad' },
            div('cm-row', h('strong', null, name), blocked ? tag(t(rule)) : h(Picker, {
              group: first.group, name, selection: overrides.get(first.group) || empty, edit: editor.edit,
              inherited: bulk.choice !== 'keep' && (bulk.choice !== 'maximum' || group.every(hasLimit)),
              allowMax: group.every(hasLimit), disabled,
            })),
            linked && sub(t('linked')),
            group.map(m => h('div', { key: m.id, className: linked ? 'cm-gap' : '' },
              linked && div('cm-inline', h('strong', null, nameOf(m)), m.disabled && tag(t('disabled'))),
              !hasLimit(m) ? sub(t('unknownLimit')) : !blocked && sub(t(native ? 'localRange' : 'limits', {
                min: format(m.minEffective), max: format(m.maxEffective),
              })),
              metrics(m), native && !blocked && m.canEditMaxTokens && outputField(m))));
        }
        function providerControls() {
          const to = data.providers.find(p => p.id === pending?.providerId);
          return h(React.Fragment, null,
            div('cm-row cm-section',
              data.providers.length > 0 && h('label', { className: 'cm-inline cm-provider' }, t('provider'),
                h('select', { value: data.providerId || '', 'aria-label': t('provider'), disabled: Boolean(busy || pending),
                  onChange: e => editor.selectProvider(e.target.value) },
                  !provider && option('', t('notAvailable'), true),
                  data.providers.map(p => {
                    const status = ['unsupported', 'readonly'].includes(p.reason) ? 'providerReadonly' : !p.available && 'notAvailable';
                    return option(p.id, status ? `${providerName(p)} · ${t(status)}` : providerName(p));
                  }))),
              button(t('refresh'), editor.refresh, Boolean(busy || pending), 'cm-plain')),
            pending && h('div', { role: 'group', className: 'cm-pad cm-prompt', ref: prompt, tabIndex: -1 },
              h('strong', null, t(`${pending.action}Prompt`, { from: providerName(provider), to: to && providerName(to) })),
              div('cm-inline cm-gap', button(t('keepEditing'), editor.keepEditing), button(t('discardDraft'), editor.discardDraft))));
        }
        function editPanel() {
          const groups = groupsOf(data.models);
          const adjustable = groups.filter(group => !group.some(locked));
          const editable = adjustable.length > 0 && writable(data);
          const allowMax = adjustable.some(group => group.every(hasLimit));
          const hasUnknown = adjustable.some(group => !group.every(hasLimit));
          const bulkTitle = t(native ? 'localBulk' : 'bulk');
          let warning;
          if (!provider) warning = data.providers.length ? 'providerUnavailable' : 'noProviders';
          else if (backup?.conflict) warning = 'conflictBackup';
          else if (isUnsupported(provider)) warning = 'unsupported';
          else if (provider.reason === 'catalog') warning = 'unavailable';
          else if (provider.reason === 'empty') warning = native ? 'nativeEmpty' : 'noModels';
          else if (provider.kind === 'deepseek' && (provider.reason === 'readonly' || data.reason === 'readonly')) warning = 'deepseekWarning';
          else if (provider.reason === 'readonly') warning = 'readonly';
          else if (!provider.available) warning = 'providerUnavailable';
          else if (!data.writable) warning = 'readonly';
          return h(React.Fragment, null,
            providerControls(),
            provider && div('cm-inline cm-gap', tag(t(native ? 'local' : data.mode)),
              !writable(data) && tag(t('providerReadonly'))),
            warning && div('cm-message cm-warn', t(warning)),
            editable && div('cm-section cm-box cm-pad', h('h3', null, bulkTitle),
              h(Picker, { group: null, selection: bulk, name: bulkTitle, edit: editor.edit, disabled, allowMax }),
              div('cm-gap', sub(t(native ? 'localUnits' : 'help')),
                native && sub(t('localHelp')), native && allowMax && sub(t('localLimit')),
                hasUnknown && sub(t(allowMax ? 'skipUnknown' : 'maxUnavailable')),
                native && data.models.some(m => m.canEditMaxTokens) && sub(t('outputHint')))),
            data.models.length ? div('cm-section',
              div('cm-row', h('h3', null, t('models')), sub(count(data.models.length))),
              h('details', null, h('summary', null, t('explain')), sub(t(native ? 'localNote' : 'note')),
                native && sub(t('budgetHint'))),
              div('cm-list cm-box cm-gap', groups.map(groupPanel))) : !warning && div('cm-message', t(native ? 'nativeEmpty' : 'noModels')),
            (editable || backup) && div('cm-section cm-row', div('', h('h3', null, t('backup')),
              sub(stamp || t(native ? 'nativeBaseline' : 'baseline'))),
              backup && button(t('restore'), () => editor.preview(true), disabled)),
            editable && div('cm-row cm-actions cm-sticky',
              button(t('discard'), editor.reset, !dirty || disabled, 'cm-plain'),
              button(t(busy === 'preview' ? 'previewing' : 'preview'), () => editor.preview(),
                disabled || !requestFor(state, false), 'cm-primary')));
        }
        function reviewPanel() {
          const { rows, changes, switching } = reviewFor(data, preview);
          const override = value => value === null ? t('unset') : format(value);
          const back = button(t('back'), editor.back, Boolean(busy), 'cm-plain');
          return div('cm-section',
            div('cm-row', h('h3', null, t(restoring ? 'restoring' : 'reviewing')), back),
            div('cm-inline cm-gap', tag(t('provider')), h('strong', null, providerName(provider))),
            div('cm-message', t(preview.changed ? 'pending' : 'noChange')),
            native && div('cm-gap', sub(t('localHelp')), sub(t('budgetHint')),
              !restoring && bulk.choice === 'maximum' && data.models.some(m => !locked(m) && !hasLimit(m)) && sub(t('skipUnknown'))),
            switching && div('cm-gap', h('strong', null, t('modeChange', { from: t(data.mode), to: t(preview.nextMode) })),
              !restoring && sub(t('pinned'))),
            changes.length > 0 && div('cm-gap cm-box cm-pad', h('h3', null, t(native ? 'localOverrides' : 'savedGroups')),
              changes.map(({ group, field, before, after }) => h('div', { className: 'cm-row cm-gap', key: `${field}:${group}` },
                div('', h('span', null, group), native && sub(t(field === 'maxTokens' ? 'output' : 'effective'))),
                h('span', null, override(before), ' → ', h('strong', null, override(after)))))),
            preview.changed && div('cm-gap', restoring && sub(stamp),
              sub(restoring ? t('restoreNote') : backup ? stamp : t(native ? 'nativeBaseline' : 'baseline'))),
            rows.length > 0 && div('cm-list cm-box cm-gap', rows.map(({ model, before, disabledChange }) => {
              const requested = target(overrides.get(model.group) || empty)
                || ((bulk.choice !== 'maximum' || hasLimit(model)) && target(bulk));
              return h('article', { key: model.id, className: 'cm-pad' },
                div('cm-row', h('strong', null, nameOf(model)),
                  div('cm-inline', model.clamped && tag(t('clamped'), 'cm-warn'), !model.changed && tag(t('unchanged')))),
                disabledChange && div('cm-warn', t('disabledChange')),
                !restoring && model.targeted && requested && sub(t('requested', { value: requested.tokens ? format(requested.tokens) : t('maximum') })),
                metrics(model, before));
            })),
            preview.changed && div('cm-row cm-actions', back,
              button(t(busy ? 'applying' : restoring ? 'confirmRestore' : 'confirm'),
                e => { if (e.detail < 2) void editor.confirm(preview); }, disabled, 'cm-primary')));
        }
        return h('section', { className: 'dsh-cm', lang: locale, 'aria-busy': Boolean(busy), 'aria-label': t('title') },
          h('style', null, styles),
          div('cm-row', h('h2', { ref: heading, tabIndex: -1 }, t('title')),
            h('label', { className: 'cm-inline cm-sub' }, t('language'),
              h('select', { value: choice, 'aria-label': t('language'), onChange: event => language.select(event.target.value) },
                option('browser', t('browser')), option('en', copy.en.native), option('zh', copy.zh.native)))),
          failed && div('cm-message cm-warn', t('storage')),
          error && h('div', { role: 'alert', className: 'cm-message cm-error cm-row' }, t(error),
            error === 'writeLocked' && state.lockName && h('code', null, `$DSH_HOME/state/dsh-context-manager/${state.lockName}`),
            !data && button(t(error === 'verification' || error === 'uncertain' ? 'refresh' : 'retry'), editor.refresh, Boolean(busy)),
            (data || state.retryProvider) && button(t('reloadProviders'), editor.reloadProviders, Boolean(busy || pending))),
          notice && h('div', { role: 'status', className: 'cm-message cm-success' }, t(notice)),
          busy === 'getState' && h('p', { role: 'status', className: 'cm-gap cm-sub' }, t('loading')),
          data && (preview ? reviewPanel() : editPanel()));
      }

      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section', id, order: 75, label: () => t('title'), locale: id,
      }, Panel));
      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
        name: 'settings.section.icon', id,
      }, Icon));
    }

    return { inject: ['slots', 'connection', 'locale'], apply, createEditor, createLanguage, reviewFor, isUnsupported };
  },
});
