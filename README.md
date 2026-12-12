# Context manager for DeepSeek Harness

Choose how many **effective tokens** a Codex subscription model can use. Set a common budget, give individual models different limits, or use each model's maximum. Preview the resulting windows before saving anything.

This plugin changes local model settings for the current DSH profile. It cannot increase a provider's limits, change a subscription plan, or force compaction at a particular token count.

## Install

The reference environment is **DeepSeek Harness Web 0.2.2-rc.5** with **`dsh-codex-subscription` 3.2.30** installed and enabled. The subscription plugin is a separate prerequisite. Other versions may expose different model metadata or settings.

1. Download `dsh-context-manager-1.0.0.tgz` from the [v1.0.0 release](https://github.com/Ryoko-hyrosue/dsh-context-manager/releases/tag/v1.0.0). Extract it to a permanent location. Alternatively, use a checkout of the `v1.0.0` tag.
2. In DSH, open **Plugins → Add plugin**. Enter the absolute path to the directory containing `package.json` and `cordis.patch.yml` (the `package` directory inside the extracted archive, or the root of the checkout).
3. Review the package name and version, then install it. Restart DSH if prompted. Open **Settings → Context manager**.

A local installation links to the directory, so keep it in place. No build or separate `npm install` is needed. As with other DSH host plugins, install only code you trust.

## Choose a budget

1. Choose **128K**, **256K**, **512K**, **768K**, **Max**, or **Custom**. Here **1K = 1,000 tokens**. Custom budgets are positive whole numbers of tokens.
2. To edit only some models, leave the bulk selector on **Keep current**. To set exceptions to a common budget, choose a bulk value first and override individual models in the same preview.
3. Select **Preview changes**. Check the affected models, raw windows and effective budgets. A model's cap can make the result smaller than the target.
4. Select **Confirm and apply** only if the preview matches your intent. If the settings change after preview, refresh and preview again.

**Page language** defaults to **Browser**. You can choose English or Simplified Chinese instead. The language choice is local to this browser; the model settings affect the whole DSH profile. Requests already in progress may still use the previous windows.

### Using the agent tool

The `dsh_context_manager` tool exposes the same operations. Ask the agent to inspect the current windows or preview a target without applying it. For example: “Preview a 256K effective budget for the enabled Codex models and show which ones would be capped. Do not apply it.”

A preview does not write settings. A changed preview is single-use, expires after five minutes, and must still match the current state. Agent writes, including restores, require a separate one-time DSH approval. If approvals are unavailable, use the settings panel to review and confirm the change yourself.

### Why the raw window differs

A provider can reserve part of a model's raw context window. For example, at 95% a raw window of 128,000 leaves only 121,600 effective tokens. To request **128,000 effective tokens**, the plugin asks for a raw window of **134,737**, provided the model allows it.

```text
requested raw = ceil(target effective × 100 / model percentage)
allowed raw   = clamp(requested raw, min(128000, model maximum), model maximum)
effective     = floor(allowed raw × model percentage / 100)
```

The percentage comes from model metadata, with 95% as the fallback. **Max** and requests at or above the effective ceiling use the full allowed raw window. A request below the minimum can produce a larger budget than requested. For example, with a 95% share and a 128,000-token raw minimum, a 100,000-token request yields 121,600 effective tokens.

The panel shows 80% of the effective window as a **read-only upper-bound estimate**, not a trigger. DSH can compact earlier to reserve space for output and other overhead. The plugin does not change that policy or automatically apply a past selection to future models.

### Linked, disabled and fixed models

- GPT-5.6 variants share one raw window, capped at the lowest limit in the group. A bulk budget uses the highest percentage in the group, so members with a lower percentage can receive fewer effective tokens. Disabling any member locks the whole group. GPT-5.3 Codex Spark has a fixed window.
- Applying a budget switches the subscription plugin's global context mode to custom. Even a single-model edit may add overrides to preserve other enabled models' current windows. The plugin refuses a change if it cannot preserve them or would exceed 64 stored overrides.
- The plugin does not enable disabled models or remove existing overrides for disabled or unlisted models. Changing the global mode can still affect the windows they use when they become available again.

### When the catalog is unavailable

Context manager checks the active model list and group limits against the subscription plugin's local catalog. It accepts version 1 cache files up to 4 MiB and no more than 24 hours old. If no suitable cache matches or matching catalogs disagree, the plugin stops rather than guessing. Refresh the catalog in Codex Subscription, then select **Refresh** in Context manager. The panel only rereads local state; it does not download the catalog.

## Restore the original settings

Before the first change, the plugin saves the profile's original `contextMode` and `customContextModels` under `$DSH_HOME/state/dsh-context-manager/`. It does not back up the entire profile. Later changes made through this plugin keep that baseline.

Select **Preview restore** and then **Confirm restore**. This returns to the original settings, not the previous edit. A successful restore clears the baseline; the next change creates a new one.

If either saved field no longer matches the last applied state, the plugin blocks further changes and restore. Review the external edits before deciding whether to return to the last applied values. Restore also requires a matching catalog and every group whose override would change to be available and unlocked.

**Disabling or removing Context manager does not undo saved settings.** Restore first if you want the original values back.

### Recover from an interrupted write

If DSH cannot verify a write, do not assume it failed or succeeded. Refresh the panel and compare the saved windows and backup status with the preview before deciding whether to try again.

A lock can mean another write is still running. Wait for it to finish, then refresh and check the current settings before retrying. **Never delete a lock based on its age.**

If the lock persists after an interrupted write:

1. Note the exact lock filename reported for the affected profile. Stop every DSH instance and any other process that could be writing to that profile. Closing a browser tab alone does not stop the host.
2. In `$DSH_HOME/state/dsh-context-manager/`, verify that the named `<digest>.json.lock` belongs to that profile and that no writer is active. If either check is uncertain, leave it in place.
3. Remove only that confirmed stale `.json.lock` file. **Keep the corresponding `.json` backup** and leave other profiles' files untouched.
4. Restart DSH, refresh Context manager, and check the actual settings and backup status. Review a fresh preview before making any further changes.

## Development

Use Node.js 24.9 or later. The package uses ES modules and has no third-party runtime dependencies. From a source checkout:

```sh
npm test
npm pack --ignore-scripts
```

The package archive includes the host and browser entry points, runtime modules, Cordis patch, display resources and documentation. Tests stay in the source repository.

See the [changelog](CHANGELOG.md) for release notes.
