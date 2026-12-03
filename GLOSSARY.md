# EnLS

一款个人自用的离线优先 Android 应用，用于通过间隔重复（FSRS）学习英语与德语。

## Language

**Language Track（语言空间）**:
单一目标语言（英语或德语）的独立学习域，各自维护独立的 **Deck**、**Entry** 集合与 **Review Queue**，避免双语复习互相干扰。
_Avoid_: Course, workspace, profile, 课程

**Deck（牌组）**:
归属于某个 **Language Track** 的主题分组，用于按来源或学习目标组织 **Entry**（如内置核心词、导入词表、日常随手记）。
_Avoid_: Folder, category, book, 词书

**Tag（标签）**:
可跨 **Deck** 附加在 **Entry** 上的自由标记（如词性、场景、易错点），用于横向筛选。
_Avoid_: Label, badge

**Study Plan（学习方案）**:
归属于某个 **Language Track** 的学习计划，由学习者勾选一个或多个 **Deck** 组成；同一 **Entry** 在不同的 **Study Plan** 中各自维护独立的 **Review State**，便于按备考阶段或目标切换而不互相干扰。
_Avoid_: Plan tag, 词书计划, 学习集

**Entry（词条）**:
一条具体的语言学习内容（单词、短语或句子），在每个包含它的 **Study Plan** 中各自维护一份独立的 **Review State**，包含通用核心信息（词头、中文释义、例句及译文、笔记、可选英德对照）以及所属 **Language Track** 的专属结构化语法信息（如德语冠词/复数/动词三态、英语音标/词性）。
_Avoid_: Word, card, note, item, 单词

**Review State（复习状态）**:
单个 **Entry** 在特定 **Study Plan** 下对应的 FSRS 间隔重复排期状态（阶段、稳定性、难度、下次复习时间等），决定其何时进入该方案的 **Review Queue**。
_Avoid_: Progress, schedule, card state

**Review Rating（自评档位）**:
学习者在复习一个 **Entry** 时给出的 4 级回忆评价——重来（Again）、困难（Hard）、良好（Good）、简单（Easy），用于驱动 FSRS 更新 **Review State**。
_Avoid_: Score, grade, result

**Review Queue（复习队列）**:
某个 **Language Track** 当前激活的 **Study Plan** 内，当日待学新词与到期复习 **Entry** 的有序队列，按对应的 **Review State** 动态调度。
_Avoid_: Playlist, task list, 今日列表

**Practice Mode（练习模式）**:
在复习过程中对 **Entry** 进行作答的交互方式，默认为单手速刷（非德语名词翻转自评，德语名词隐藏冠词进行 `der/die/das` 三色速选），可选切换为拼写/默写模式。
_Avoid_: Quiz type, game mode, 刷题模式

**Voice Profile（语音配置）**:
归属于某个 **Language Track** 的朗读偏好与音源选择（系统离线音色、语速，以及可选的自定义 TTS 接口或外部音频源），未命中或离线时自动回退系统离线朗读。
_Avoid_: Audio config, speaker setting

**Review Undo（复习撤回）**:
在当次复习会话中撤销上一步 **Review Rating** 的操作，将对应 **Entry** 退回当前 **Review Queue** 队首，并完整回滚其 **Review State** 与当日学习记录。
_Avoid_: Back, revert, rollback
