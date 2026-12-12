# Changelog

## 1.1.0

### Multi-provider support

- Select a registered provider in Settings and preview a bulk budget or individual model changes without installing Codex Subscription.
- Edit pi-ai catalog routes, custom routes including OpenAI-compatible endpoints, and existing custom model lists on the DeepSeek API-key route. Dynamic DeepSeek listings and unsupported providers remain read-only.
- Set output-token caps on editable native models independently of the context window. Bulk **Max** skips unknown limits and avoids pinning windows that already inherit the catalog maximum.
- Estimate the stock Basic compaction budget and check edited native models for sufficient headroom without changing the compaction policy.
- Keep a separate restore point for each provider. Switching providers or refreshing with unsaved changes prompts you to keep or discard the draft.
- Preserve Codex Subscription's effective-token conversion, linked model groups and fixed-window rules.

## 1.0.0

Initial release for Codex subscription models in DeepSeek Harness Web.

- Set a common effective context budget or choose model-specific budgets. Select 128K, 256K, 512K, 768K, a model's maximum, or a custom token count.
- Preview raw windows and effective budgets using each model's percentage and limits before confirming a change.
- Review a read-only estimate of the compaction ceiling without changing DSH's compaction policy.
- Keep the original context settings for restore and reject stale previews or conflicting restores.
- Follow the browser language by default, with manual English and Simplified Chinese options.
