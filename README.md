# Context manager for DeepSeek Harness

Set a context budget for one model or several models on the same provider. Preview the exact changes before saving, and restore that provider's original settings later. **Codex Subscription is optional.**

The plugin changes how DSH budgets tokens in the current profile. It does not increase a server's context window, change a subscription plan, or test what a remote endpoint can handle.

## Install

The reference environment is **DeepSeek Harness Web 0.2.2-rc.5**. For Codex subscription models, the reference adapter is **`dsh-codex-subscription` 3.2.30**. Other versions can differ in how they store model settings.

1. Use a source checkout or extract `dsh-context-manager-1.1.0.tgz` to a permanent directory. No build or separate `npm install` is required.
2. In **Plugins → Add plugin**, enter the absolute path to the directory containing `package.json` and `cordis.patch.yml`. For the archive, this is the extracted `package` directory.
3. Review the name and version, install the bundle, and restart DSH if prompted. Open **Settings → Context manager**.

DSH links a local installation to that directory. Keep it in place, and install only code you trust. To use a new provider, configure it in **Settings → Models** first. Context manager does not create routes, sign you in, or change endpoints, credentials or headers.

## Choose a provider

**Provider** lists routes registered in DSH, not every provider in an installed catalog. Route IDs can contain spaces and non-ASCII characters. A listed provider is not necessarily editable. The plugin needs a supported adapter and model settings it can safely update. It prefers an available Codex subscription and otherwise falls back to an available route. You can switch providers without changing the active chat model. If a route is unavailable, check it in **Settings → Models**, then refresh the panel.

| Provider or route | What you can edit |
| --- | --- |
| pi-ai with a configured `models` list | Model context windows and supported output caps. This includes custom OpenAI-compatible gateways and self-hosted endpoints. |
| pi-ai using its installed catalog | Per-model capacity overrides. The rest of the catalog stays in place. |
| DeepSeek API key (`deepseek-official`) | Capacity fields in an existing custom model list that differs from the built-in defaults. The plugin will not replace a live model listing with a static one. |
| Codex Subscription | Effective context budgets with the subscription adapter's model-specific percentages and limits. Output caps are not editable here. |
| DeepSeek Account, dynamic DeepSeek lists and unsupported adapters | Read-only. Manage them in the owning provider's settings. |

**Local configuration** describes what DSH is configured to use, not a measured server limit. A model's explicit `contextWindow` takes precedence. If absent, DSH uses the installed pi-ai model window when available, then the route's `defaultContextWindow`, then 1,000,000 tokens. Neither the current setting nor that fallback establishes the server's maximum. Check your endpoint or account tier before increasing a window, especially when the panel says **Provider limit unknown**.

A route stays read-only if the plugin cannot safely restore individual fields, for example when another configuration layer supplies a custom model list or overrides. DeepSeek lists that look like the bundled defaults are protected even when optional metadata differs. The plugin also refuses edits that would turn a custom list back into that protected shape.

## Preview and apply

1. Select the provider. A bulk setting applies only to that provider, never to every provider in the profile.
2. Choose **128K**, **256K**, **512K**, **768K**, **Max**, or **Custom**. Here **1K = 1,000 tokens**. For a few models only, leave the bulk selector on **Keep current** and edit their rows. Individual selections override the bulk choice.
3. Where available, enter **Max output tokens** for an individual model. Leave it blank to keep the existing cap. You can change only the output cap or combine it with a context change.
4. Select **Preview changes**. Check the provider, affected models, before and after values, and any limits or skipped rows. **Max** uses known limits only. It skips unknown limits in a mixed selection and is unavailable if no editable model has a known limit.
5. Choose **Confirm and apply** only if the preview is correct. Changes affect sessions using the current profile. In-flight requests may still use the previous settings.

For example, to try a 128K context window on one OpenAI-compatible model, select its route, leave the bulk setting on **Keep current**, and choose **128K** on that model. Check that no other model changes in the preview and that your server supports 128,000 tokens.

Native routes use the configured window directly. They have neither Codex's 95% fallback conversion nor its 128,000-token raw minimum. Where an installed catalog supplies limits, a larger context request is capped at the catalog window, while an output cap above the catalog's output limit is rejected. Without a known window limit, the plugin accepts a preset or a positive custom value subject to the budget check below.

If a model already inherits the catalog's maximum, **Max** leaves it inherited so it can follow future catalog changes. Use **Custom** to store that number explicitly instead.

If you switch providers, refresh or start a restore with an unsaved draft, choose **Keep editing** or **Discard draft**. If the current route was removed elsewhere, choose **Reload providers** to rediscover available routes instead of retrying the missing one.

**Page language** defaults to **Browser**; English and Simplified Chinese can also be selected. The language preference stays in the browser, not in the provider configuration.

### Output caps and compaction

A context window is not a compaction threshold. With the stock DSH Basic policy, the automatic threshold is `floor(min(0.8 × W, W − O − 65,536))`. `W` is the effective context window and `O` is the output reservation for the actual request. The retained tail, `floor(0.16 × (W − O))`, must fit below that threshold. An invalid budget can block a model switch even in a short conversation.

For edited native models, the plugin checks that at least **78,020 tokens** remain after subtracting the estimated output reservation. It does not apply that check to unchanged models or to restoring a baseline.

- **pi-ai:** The estimate uses an explicit model `maxTokens`, or zero if omitted. The installed catalog's output capacity and the route's `defaultMaxTokens` are not request defaults.
- **DeepSeek API key:** The estimate uses the model's `maxTokens`, then the route's `maxTokens`, then 256,000 tokens. If a smaller window would fail this check, preview a lower output cap in the same edit.

For example, a 128,000-token window with a 32,000-token output cap leaves 96,000 tokens. A 64,000-token cap leaves only 64,000; reduce the cap or use a larger supported window. Request overrides and custom presets can change the actual threshold. The plugin does not edit compaction policy.

### Codex Subscription details

- The adapter reserves part of each raw window. The plugin uses the model's effective percentage, falling back to 95%. For a target below the ceiling it requests `ceil(target × 100 / percentage)`, bounded by the model's raw limit and a raw minimum of 128,000 where supported. The effective budget is `floor(raw × percentage / 100)`. At 95%, 128,000 effective tokens require 134,737 raw tokens.
- GPT-5.6 variants share one custom raw window, capped at the lowest group limit. A bulk budget uses the highest percentage in the group, so other members can receive fewer effective tokens. Disabling a member locks the group. GPT-5.3 Codex Spark has a fixed window.
- Applying a budget switches the subscription's context mode to custom. The preview can include extra overrides to preserve other enabled models' windows. The plugin refuses the change if that is impossible or would exceed 64 saved overrides. It retains disabled and unlisted models' overrides, but a global mode change can affect those models when they become available again.
- The active subscription model list and group limits must match a local version 1 catalog cache no larger than 4 MiB and no older than 24 hours. If a match is missing or ambiguous, refresh the catalog in Codex Subscription, then select **Refresh** in Context manager. The panel does not fetch a replacement catalog.

## Restore a provider

Select the same provider and choose **Preview restore → Confirm restore**. The first change saves a local baseline for that provider and profile. Later edits keep the baseline, so restore means **return to the original settings**, not undo the latest edit. A successful restore clears the baseline. The next change creates a new one.

Native routes restore the managed capacity fields, including removing an override that was previously absent. Codex restores `contextMode` and `customContextModels`; existing v1.0.0 Codex backups use the same location. Backups are stored under `$DSH_HOME/state/dsh-context-manager/`, not in the checkout.

If a conflict is reported, refresh and review the provider's current settings before proceeding. The plugin will not silently overwrite conflicting external edits. Adding, removing, renaming or reordering models can prevent a native restore. For Codex, the affected model groups must be available and unlocked, and inherited settings must still match the saved baseline.

**Disabling or uninstalling the plugin does not undo saved settings.** Restore each affected provider first if you want its original values back.

### Recover from an interrupted write

If DSH cannot verify a write, do not assume it succeeded or failed. Refresh and compare the actual windows and backup status with the preview before retrying. A lock may mean another write is still running. **Never delete a lock based on its age.**

1. Note the exact lock filename reported for the affected profile. Stop every DSH instance and any other process that could be writing to it. Closing a browser tab alone does not stop the host.
2. Under `$DSH_HOME/state/dsh-context-manager/`, verify that the named `<digest>.json.lock` belongs to the affected profile and that no writer is active. If either check is uncertain, leave it in place.
3. Remove only that confirmed stale `.json.lock` file. **Keep the corresponding `.json` backup** and leave other files untouched.
4. Restart DSH, refresh Context manager, and check the actual settings and backup. Review a fresh preview before making further changes.

## Using the agent tool

The `dsh_context_manager` tool can inspect and preview the same settings. For example: “List my providers, then preview a 256K context budget on my OpenAI-compatible route. Show skipped models and do not apply anything.”

Use `getState` to discover providers and `getState` with a `providerId` to inspect a particular route. Pass that provider ID and the returned revision to `preview`. On a native route, `mode: "output"` with a model ID and `maxTokens` previews an output-only change. A preview without a provider ID targets Codex for v1.0 compatibility; it never falls back to another route.

A changed preview is single-use, expires after five minutes and must still match the current state. Agent writes, including restores, require one-time DSH approval. If approvals are unavailable, review and confirm the change yourself in the panel.

## Development

Use Node.js 24.9 or later. The bundle uses ES modules and has no third-party runtime dependencies. From a source checkout:

```sh
npm test
npm pack --ignore-scripts
```

The package includes both entry points, runtime modules, the Cordis patch, display resources and documentation. Tests remain in the source repository. See the [changelog](CHANGELOG.md) for version history.
