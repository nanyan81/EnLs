# 1:1 Entry-to-ReviewState Model

每个 **Entry** 只维护一份 FSRS **Review State**，而不像 Anki 那样将一个 Note 自动裂变为多张独立排期的卡片。这是因为本应用定位为个人碎片化轻量学习工具，拆分成多卡会导致每日复习量成倍膨胀、增加坚持成本；不同考察维度（翻转自评、德语冠词速选、拼写默写）改为通过切换 **Practice Mode** 在同一词条上完成。

## Considered Options
- **1:N Note-to-Cards（类 Anki 模型）**：可对“外→中 / 中→外 / 词性”分别精确排期，但数据模型复杂且每日复习负担重，不适合个人自用首版。

## Consequences
- 未来若确实需要按方向独立排期，需对本地数据库做一次表结构迁移，将 `review_state` 从 `entries` 拆分为一对多表。
