# 英语六级词包

- `cet6.json`：KyleBing/english-vocabulary 六级正序数据转成 EnLS JSON 导入格式。源文件共 5,651 条，按词形和释义去除完全相同的 33 条记录后得到 **5,618 张卡片、3,992 个不同词形**。包含英语六级备考时可能需要的基础词及同形异义项；这代表该仓库词表的全部词形，**并非官方 CET-6 大纲的逐词认证版本**。
- `cet6-reading-sample.json`：此前原创的 32 张阅读例卡，单独保留供试用，**不属于**完整版。
- `LICENSE-KyleBing.txt`：上游 BSD 3-Clause 许可证及署名，随派生词包分发。

## 来源及转换

上游：[KyleBing/english-vocabulary](https://github.com/KyleBing/english-vocabulary)，`full_line_jsonl/sentence/正序/六级.jsonl`。上游 README 记载其从 [kajweb/dict](https://github.com/kajweb/dict) 派生。该文件的条目、中文释义、音标及双语例句用于转换；同一个英文词的不同释义保留为独立卡片。词表不是 EnLS 自行核对的考试官方文件，个别释义、音标和例句可能有误或未对应当前义项。

导入规则：`word` → `term`，同一来源记录中的词性与释义 → `enPos` 和 `meaning`，美式音标（无则英式）→ `enIpa`，来源的第一条双语例句（优先包含该词）→ `exampleSentence` 和 `exampleTranslation`。**133 张卡片没有可用的双语例句**，对应字段为空；不要把它们误当成已经配齐例句的卡片。未导入上游的短语列表，也没有把短语算作独立词形。

## 使用

在 App 中切换到英语 → 词库 → 新建牌组（如“六级词汇”）→ 选中该牌组 → 导入 → 选择 `cet6.json`。请勿导入“设置 → 从 JSON 备份导入恢复”，该入口用于整库备份。导入不会按原词自动去重；重复导入会产生重复卡片。App 当前也不会根据 JSON 顶层的 `name` 自动创建牌组，所以应先选中目标牌组。
