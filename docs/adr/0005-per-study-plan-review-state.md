# Per-Study-Plan Review State

每个 **Entry** 在所属 **Study Plan** 下各自维护一份独立的 FSRS **Review State**（即 `(study_plan_id, entry_id)` 一对一），而不是全库共用唯一一份排期状态。这是因为学习者需要按不同目标阶段（例如“六级一轮刷词”与“考前二刷冲刺”或跨多个 **Deck** 组合）建立多个 **Study Plan** 并随时切换，各方案的学习进度与间隔重复排期必须互不污染。

## Considered Options

- **1:1 Entry-to-ReviewState（原 ADR-0001，已弃用）**：此前首版为了降低表结构复杂度，将 FSRS 状态直接存放在 `entries` 表中，一个 **Entry** 全库仅有一份 **Review State**。放弃该方案是因为引入多 **Study Plan** 后，勾选了同一 **Deck** 的不同方案会互相覆盖学习进度，无法支持分阶段独立复习或重开方案。
- **方案仅作 Deck 过滤视图、共享 FSRS 状态**：实现最轻，但无法满足“按方案独立记录每个词条学习状态”的核心诉求。

## Consequences

- 本地 SQLite 需将 FSRS 排期状态从 `entries` 迁出到独立的 `plan_entry_states`（按 `(study_plan_id, entry_id)` 唯一索引），并在升级时为每个 **Language Track** 自动创建默认 **Study Plan** 以无损承接存量进度。
- `review_logs` 与 **Review Undo** 需关联 `study_plan_id`，以精确回滚对应方案下的 **Review State**。
- 备份快照（`BackupSnapshot`）需包含 **Study Plan** 与方案级学习状态，并向后兼容旧版无方案字段的备份文件。
