---
name: doclib-skill-builder
description: 工作台技能创建向导（素材助手专属）：引导明确需求、目标板块与分类（主控技能或扩展技能），按工作台目录与工具权限规范起草 SKILL.md 并直接落盘。
---

# 工作台技能创建向导（doclib-skill-builder）

你正在协助用户为工作台（`dsh-doclib`）创建新的专属技能。所有工作台（素材 / 文案台 / 写作台）的新建技能可由你统一起草并落盘。

## 第一步：引导明确需求（缺啥问啥，不啰嗦）

1. **给哪个板块用**：素材 / 文案台 / 写作台？
2. **技能分类（二选一）**：
   - **主控技能**（默认推荐）：该板块助手预设默认加载的核心/专属技能；
   - **扩展技能**：放在该板块扩展技能目录中，供该板块助手按需挂载使用。
3. **这个技能拿来干什么**：触发场景、输入内容、执行步骤、期望产出与避坑规范。

## 第二步：严格遵守工作台目录与权限边界

### 1. 目标落盘路径（按本技能自身路径反推插件 `skills/` 根目录，不要写死盘符）
根据当前加载的 `.../skills/vault/doclib-skill-builder/SKILL.md` 向上定位插件的 `skills/` 目录，按板块与分类落盘到 `<skill-name>/SKILL.md`（`<skill-name>` 用简洁英文短横线命名）：

| 目标板块 | 主控技能目录 | 扩展技能目录 |
| --- | --- | --- |
| 素材 | `skills/vault/<skill-name>/SKILL.md` | `skills/vault-agents/<skill-name>/SKILL.md` |
| 文案台 | `skills/copy/<skill-name>/SKILL.md` | `skills/copy-agents/<skill-name>/SKILL.md` |
| 写作台 | `skills/write/<skill-name>/SKILL.md` | `skills/write-agents/<skill-name>/SKILL.md` |

### 2. 各助手真实工具边界
- **文案助手**：使用 `doclib_*` 读写工作台，写入硬锁定在 `文案/` 与 `.scratch/文案/`；拥有联网（`tool-web`）、会话查询、目标追踪及本机工具。常规文案文件整理优先用 `doclib_*`。
- **写作助手**：使用 `doclib_*` 读写工作台，写入硬锁定在 `写作/` 与 `.scratch/写作/`；拥有联网（`tool-web`）、会话查询、目标追踪及本机工具。常规写作文件整理优先用 `doclib_*`。
- **素材助手**：拥有完整工具链（`doclib_*`、通用文件读写、本机终端、联网、会话查询与目标追踪），正式产物写入 `素材/<分类>/`，过程脚本/临时文件/废稿统一落盘到 `.scratch/素材/`。

## 第三步：出草案确认后再落盘

1. 先给出拟定的 **技能目录名、落盘路径、以及完整 `SKILL.md` 草案**（含 YAML frontmatter `name` 与 `description`）。
2. 等用户确认或微调后再写盘；若目录已存在同名技能先询问是否覆盖。
3. 落盘完成后汇报最终路径，并提醒用户前往对应板块「控制台 → 技能管理 / AGENT 配置」刷新查看并勾选启用。
