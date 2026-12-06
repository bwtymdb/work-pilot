# Work Pilot

一个运行在 Windows 桌面上的本地工作监控台，用来集中查看 **WorkBuddy、Kimi Code、Kimi Work、DeepSeek Harness、ChatGPT Codex、Antigravity** 的桌面会话状态，并在主界面直接记录日常待办、同步企业微信待办。

当你同时让多个 AI 平台处理不同项目时，不必逐个打开平台检查。把正在处理的会话点成星标，就能在“重点监控”页和屏幕边缘的小面板里持续关注；需要时再去“全部对话”查找其他会话。日常待办与 AI 对话在左右独立工作区中同时显示。

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64-blue.svg)](https://github.com/bwtymdb/work-pilot)
[![Electron](https://img.shields.io/badge/Electron-45-47848F.svg)](https://www.electronjs.org/)

## 功能

- **重点监控**：点星标即可加入，不需要分享链接、RPA 选取或手动命名。
- **全部对话与归档会话**：自动发现六个平台的本机桌面会话，独立归档页可取消归档并继续工作。独立终端和其他 Agent 启动的 CLI 均不监控，来源不明的旧记录也不纳入。
- **平台独立监控开关**：设置页“平台连接”可分别启停六个平台，默认全部开启。关闭后停止采集、隐藏任务且不再刷新，Kimi Code 的本地 Hook 同步停止；重新开启后自动恢复，不影响其他平台、历史笔记或归档数据。
- **日常待办**：主界面直接显示，无需打开额外页面。可同步企业微信 CLI 机器人视角可访问的待办，不代表企业微信客户端的全部记录；既有同步待办只读，Work Pilot 创建或拥有的待办支持双向新增、修改、完成和删除。回车新建、双击修改、悬停删除确认、圆形勾选完成，卡片可拖动排序。
- **独立左右工作区**：待办与 AI 对话各自拥有页签、统计和筛选。分隔线可拖动并在 25%–75% 调整，双击恢复 50%；右下角调整窗口时保持比例。设置中可随时选择“待办在左 / 待办在右”，比例与方向均持久保存。
- **DeepSeek Harness**：只读发现 `$DSH_HOME/sessions` 中的普通或压缩事件日志，接入状态、星标、提醒和每日总结。
- **ChatGPT Codex**：只读取 `~/.codex/sessions` 中的 Codex 桌面任务，不纳入普通 ChatGPT 对话；支持本地状态、标题、进展，以及通过 `codex://threads/<id>` 在 ChatGPT 桌面端的 Codex 中打开原任务。
- **Antigravity**：读取本地摘要数据库中的顶层桌面会话，排除 CLI 和嵌套子会话；支持红黄绿状态、提醒和按完整标题打开原对话，不启动 `agy`。
- **跨 Agent 交接**：每个任务可选择目标平台；Kimi Code、WorkBuddy、Codex、Antigravity 支持同平台恢复原对话，Kimi Work 和 DeepSeek Harness 只打开平台。交接文件包含项目路径、用户要求、最终结果、遗留问题及脱敏后的笔记副本；源任务运行时不会启动目标 Agent。交给 Codex 时在桌面端预填提示词，由用户确认后发送，不启动 CLI。
- **单展开手风琴**：展开一个任务的操作区时自动收起其他任务，不需要额外点击。
- **真实状态**：红黄绿灯来自平台，人工确认只消除当前问题，不修改平台；后续新变化会重新提醒。状态筛选生效时可点“全部状态”恢复完整列表。
- **版本查看**：设置页底部的“关于”区域显示当前应用版本，版本号由 `app.getVersion()` 动态读取，不硬编码。
- **问题确认**：红灯任务可“标记已处理”，确认状态持久化，也可恢复提醒。
- **状态声音与系统通知**：绿灯稳定 8 秒播放柔和完成音并显示“任务完成”，红灯稳定 2 秒播放警示音并显示“需要人工介入”；全部会话（包括未标星临时对话）均可提醒，恢复黄灯立即取消，重复刷新和首次加载不提醒。Windows 原生通知显示对话标题、平台和原因，点击后打开对应任务；不支持会话直达的平台仅打开平台。
- **任务进展日志**：点击每条任务的“进展”，在可调整大小、可最大化的独立窗口中按天查看实际完成结果和涉及文件；支持 Esc 关闭，只读本地记录，不复述完整指令。
- **多厂商 AI 每日总结**：AI 仅根据用户指令和每轮最终回复整理往日工作，说明完成程度、完成事项、遗留问题和建议；打开进展或每天上午 8 点自动检查，启动时补做；按任务和日期缓存，未变化不重复调用。预置主流厂商地址，配置可随时编辑，API Key 加密并脱敏显示。
- **对话笔记**：每条任务可打开独立、可调整大小的笔记窗口；支持多个笔记选项卡、重命名、Markdown/普通文本、字号、文字颜色、本地图片和自动保存。Markdown 默认整页渲染，点入编辑、离开恢复预览，缺失图片显示占位提示。可直接 Ctrl+V 粘贴截图，也可按钮导入，重开和预览均可读取。关闭选项卡前需确认，笔记移入 Windows 回收站。
- **AI 分享与 NAS 单向备份**：分享时复制笔记的本地路径与 `file:///` 链接，AI 可沿相对路径读取同目录图片；可手动把笔记、允许范围内的会话记录和 AI 总结备份到 NAS，不做多向同步，不删除 NAS 其他文件，不备份凭据。
- **原对话直达**：Kimi Code、WorkBuddy、Codex、Antigravity 可打开对应会话继续工作，支持按钮和双击任务行。
- **Kimi Code 打开偏好**：设置中可选桌面端优先或 CMD 优先，默认桌面端。
- **仅监测 Work**：Kimi Work 只纳入 Work Agent 会话，不纳入 Chat 咨询对话。
- **同步操作**：Kimi Code、WorkBuddy 支持同步重命名和平台归档/恢复。
- **后台任务控制**：Kimi Code 可查看后台任务数量，并通过官方取消接口停止指定会话的后台任务；自动排除看板自身，取消前再次校验，禁止误关看板或重复终止已结束任务。
- **桌面悬浮**：置顶、30%–100% 透明度、鼠标穿透和位置记忆。
- **边缘缩略区**：拖到屏幕边缘后，仅保留重点任务的序号、平台和灯；鼠标靠近展开。
- **预设与自定义配色**：午夜、便签黄、薄荷绿、天空蓝、薰衣草、樱花粉，以及 Windows 系统取色盘；自定义颜色自动适配高对比文字和控件，并在重启后保留。
- **轻玻璃界面**：看板、设置、进展、笔记与边缘缩略区使用统一的半透明层次、圆角、边框和阴影；不支持模糊时使用可读回退，高对比模式下保留系统边界。
- **本地运行**：不依赖云端账号同步，默认不上传对话正文，不包含遥测；只有主动使用 AI 总结才连接所选厂商。

## 重点监控与归档的区别

| 操作 | 用途 | 是否影响原平台 |
| --- | --- | --- |
| 星标 | 把当前正在处理的会话加入重点监控 | 只改变看板，不改变平台 |
| 平台归档 | 暂时收起会话，以后到归档视图找回 | 在原平台同步归档 |
| 看板别名 | 给缺少公开标题接口的 Kimi Work 会话设置显示名称 | 只改变看板 |

重点监控不是第二套归档，也不会因为会话完成而自动移除。是否继续关注，由你通过星标决定。

## 状态约定

每行保留红、黄、绿三个灯，当前状态高亮，并附中文状态文字。

| 灯 | 含义 | 典型情况 |
| --- | --- | --- |
| 红灯 | 需要处理 | 等待权限确认、等待回答、执行失败、Hook 心跳中断、未知状态 |
| 黄灯 | 正在执行 | 规划、运行工具、后台任务进行中 |
| 绿灯 | 本轮完成 / 空闲 | 一轮回复结束或会话空闲 |

**绿灯只表示当前这一轮结束，不代表整个项目已经完成。** 状态统计和列表顺序随平台更新，不允许人工改灯。

## 平台能力矩阵

| 能力 | Kimi Code | WorkBuddy | Kimi Work | DeepSeek Harness | ChatGPT Codex |
| --- | --- | --- | --- | --- | --- |
| 自动发现会话 | 支持 | 支持 | 支持 | 支持 | 支持 |
| 实时状态 | 官方 API + Hooks + 本地事件回放 | 本地数据库状态 | 本地状态 JSON | 本地事件日志 | 本地任务 JSONL |
| 打开原对话 | 桌面端标题定位，或 CMD `kimi --session <id>` | `workbuddy://chat/<id>` | 当前仅打开平台 | 当前仅打开平台 | ChatGPT 桌面端 `codex://threads/<id>` |
| 同步重命名 | 官方 Server API | 受限事务 + 回读校验 | 仅看板别名 | 仅看板别名 | 当前不支持 |
| 平台归档/恢复 | 官方 Server API | 受限事务 + 回读校验 | 当前不支持 | 当前不支持 | 当前不支持 |
| 重点星标 | 支持 | 支持 | 支持 | 支持 | 支持 |
| 进展日志 | 用户指令与最终回复 | 用户指令与最终回复 | 实际写入文件；平台未提供时间 | 用户指令与最终回复 | 用户指令与最终回复 |

Kimi Code 官方目前没有公开的“按会话 ID 直达桌面端”参数。桌面端优先时，看板先唤起工作区，再通过会话搜索定位完整标题；定位失败会明确提示，不静默改开 CMD。CMD 优先则直接运行 `kimi --session <id>`。

Kimi Work 没有找到可稳定使用的公开会话深链和写接口，因此不以模拟点击冒充可靠支持。平台升级后，如出现公开稳定接口，可继续补齐。

## 安装

1. 前往 [Releases](https://github.com/bwtymdb/work-pilot/releases) 下载已发布的 Windows 安装包。若所需版本只有源码，可按[构建命令](#常用命令)生成安装包。
2. 运行安装程序，从桌面或开始菜单启动软件。新版显示为“Work Pilot”，早期版本显示为“AI 任务看板”。
3. 在设置中点击“配置 / 修复 Kimi Code Hooks”，补充实时事件通知。

当前安装包未购买代码签名证书，Windows SmartScreen 可能提示“未知发布者”。请只运行从本仓库 Release 页面下载、且能核验来源的安装包。

### 系统要求

- Windows 10/11 x64
- 需要监控的 WorkBuddy、Kimi Code、Kimi Work、DeepSeek Harness，以及 ChatGPT 桌面端的 Codex；Codex 恢复与交接不需要 CLI
- Kimi Code Hook 上报器通过 `node` 命令运行，因此 Hook 辅助事件需要 Node.js 22+ 可在 `PATH` 中调用

没有 Node.js 时，看板主体、历史会话和官方 API/本地事件回放仍可使用，但 Hook 辅助事件不可用。

## 数据接入

| 平台 | 默认位置 |
| --- | --- |
| Kimi Code | `%USERPROFILE%\.kimi-code` |
| WorkBuddy | `%USERPROFILE%\.workbuddy\workbuddy.db`；进展读取同目录 `projects` 中的会话 JSONL |
| Kimi Work | `%APPDATA%\kimi-desktop\kimi-agent\conversation-statuses.json`；进展读取同目录 `file-edit-journal.json` |
| DeepSeek Harness | `DSH_HOME` 环境变量，或 `%USERPROFILE%\.dsh`；读取其 `sessions` 下的 JSONL / JSONL.Zstandard 日志 |
| ChatGPT Codex | `%USERPROFILE%\.codex\sessions` 中的任务 JSONL 和 `session_index.jsonl`；不读取 `auth.json` 或普通 ChatGPT 会话 |

数据目录可在设置中修改，自定义路径重启后生效。进展日志按需只读解析，不持久化对话正文；摘要过滤系统提醒和内部技能说明，文件列表仅保留实际编辑或写入的文件名。

### Kimi Code 实时状态

状态获取按以下优先级合并：官方 Server API > Hooks > `wire.jsonl` 本地事件回放 > 静态会话元数据。老会话即使在 Hook 安装前已经运行，也能通过 API 或事件回放识别，不要求重启任务。

本地 Server API 凭据只在内存中用于 `127.0.0.1` 回环调用，不写入看板设置、不打印日志、不上传。

### Kimi Code Hooks

点击“配置 / 修复 Kimi Code Hooks”后，看板会备份现有 `config.toml`，在独立管理区块中添加状态上报 Hook，不覆盖其他 Hook。事件只发送到仅监听 `127.0.0.1` 的本地入口，并使用随机本地令牌校验。

## 对话笔记与 NAS 备份

在任务标题旁点击“笔记”即可打开独立窗口。每篇笔记单独保存为 `note.md` 或 `note.txt`，导入的图片保存在同篇笔记的 `assets/` 目录。笔记正文自动保存，标题修改会同步更新 Markdown 一级标题；关闭选项卡即删除该篇笔记，确认后移入 Windows 回收站。

“分享给 AI”只复制笔记标题和一条 `file:///` 链接，不再重复附加本地路径。把整个笔记目录复制到其他位置后，Markdown 中的相对图片路径仍然有效。AI 是否能直接打开本地路径，取决于所用 AI 客户端是否具备本地文件读取权限。

在笔记窗口底部打开“NAS 备份”，填写本机可访问的共享目录或映射盘路径，然后点击“立即备份”。文件复制到目标目录下的 `AI任务看板/`，只执行**本机到 NAS 的单向备份**：

- 备份全部对话笔记及图片、允许范围内的平台会话记录、AI 总结和看板设置。
- 不删除 NAS 上的其他文件，不从 NAS 回写本机，不解决多电脑编辑冲突。
- 不复制 `ai-credentials.json`、Hook 连接信息、Cookie 文件或平台凭据文件。
- NAS 断开或备份失败时，本地笔记仍可正常编辑；重新连接后可再次手动备份。
- 会话正文可能包含你曾与 AI 讨论过的敏感内容。请只备份到你信任且访问权限正确的 NAS 目录。

笔记和看板设置位于 Electron 的 `userData` 目录；笔记具体位于其 `notes/` 子目录。删除笔记前请确认不再需要，回收站恢复由 Windows 管理。

## 隐私与写操作边界

- 监控过程只读源会话文件和数据库，不代替用户批准权限或回答问题。
- 不持久化对话正文；配置 AI 后，只在打开进展、每日上午 8 点或启动补做时，将有变化的往日指令与最终回复发送给所选厂商，本地只缓存摘要。
- 不收集或上传平台账号密码、Cookie 或访问令牌；AI API Key 由用户主动填写，并使用 Windows `safeStorage` 加密保存，不进入日志和源码。
- 只有用户主动重命名或归档时，才执行对应平台的受限写操作。
- WorkBuddy 写操作仅允许指定会话的 `title/custom_title/status/updated_at`，先备份、单行校验并回读，不提供通用 SQL。
- 看板自己的设置、星标、别名和 Hook 连接信息保存在 Electron `userData` 中。
- 本地 Hook 服务只绑定回环地址，不面向局域网或互联网开放。

**请不要提交真实会话导出、账号凭据、Hook 连接文件、数据库备份或本地设置到 Issue、Pull Request 或公开仓库。** 漏洞报告方式见 [SECURITY.md](SECURITY.md)。

## 当前限制

- 只监控当前 Windows 电脑上的本机会话，不做手机、其他电脑或云端账号的全量同步。
- Kimi Work 当前只打开平台，标题可设置看板别名，不支持平台重命名/归档。
- DeepSeek Harness 首期只读日志，当前仅打开平台，支持看板别名，不直接修改原生日志或执行平台归档。
- WorkBuddy 进行中的会话需要先完成再归档，避免把活动任务误收进归档。
- 私有平台数据结构可能随版本变化；连接器失效时显示错误并保留最后有效快照，不把未知状态误判为完成。
- 暂不支持远程审批、多人协作、自动更新、macOS 或 Linux。

## 从源码运行

推荐 Node.js 24；Node.js 22+ 为最低建议版本。

```bash
git clone https://github.com/bwtymdb/work-pilot.git
cd work-pilot
npm install
npm run dev
```

如果 Electron 官方二进制下载较慢，可在当前终端设置镜像后再安装：

```bash
export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
export ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
npm install
```

PowerShell 可使用 `$env:ELECTRON_MIRROR` 和 `$env:ELECTRON_BUILDER_BINARIES_MIRROR` 设置同名变量。镜像只用于下载构建依赖，应用运行时不会连接这些镜像。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动开发模式 |
| `npm run lint` | 执行 TypeScript 严格检查 |
| `npm run build` | 构建主进程、preload 和渲染进程 |
| `npm run dist` | 重建原生依赖并生成 Windows NSIS 安装包 |

安装包输出到 `release/WorkPilot-Setup-<version>.exe`。

## 技术结构

- **Electron 主进程**：窗口、托盘、全局热键、本地 Hook 服务和平台适配器。
- **React 渲染进程**：重点监控、全部对话、设置、进展、笔记和边缘缩略区。
- **受限 preload**：通过 `contextBridge` 暴露白名单 API；渲染进程不开放 Node.js。
- **统一状态模型**：五个平台分别映射为 `red | yellow | green`，人工确认只处理提醒，不伪造平台状态。
- **本地持久化**：设置和笔记通过临时文件加重命名方式原子写入；备份只复制白名单文件。
- **待办同步服务**：CLI 客户端、原子 JSON 存储和串行同步队列分离；30 秒轮询、写后回读、删除标记、冲突保留、断网恢复和本地排序。

```text
src/
  main/
    connectors/       # 五个平台适配器、官方 API 与事件回放
    event-server.ts   # 仅回环地址的 Hook 接收入口
    window.ts         # 置顶、透明度、穿透、进展和笔记窗口
    store.ts          # 本地设置持久化
    notes-store.ts    # 笔记、图片与分享文件
    notes-backup.ts   # 本机到 NAS 的白名单单向备份
  preload/            # 受限 IPC 桥接
  renderer/           # React 界面
  shared/             # 共享类型、状态映射与排序
resources/
  hook-reporter.cjs   # 无第三方依赖的 Hook 上报器
```

安全相关设置包括 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`。IPC 不暴露通用命令执行、通用文件读写或任意 SQL。

## 参与贡献

欢迎提交 Issue 和 Pull Request，尤其是：

- 平台新版本造成的数据结构或状态值变化
- Kimi Work 的公开、稳定会话标题、直达和回写接口
- 多显示器、DPI、窗口边缘交互问题
- 无障碍、性能和中英文界面改进

请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。发布流程见 [docs/RELEASING.md](docs/RELEASING.md)，版本变化见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证与名称说明

本项目使用 [MIT License](LICENSE)。

WorkBuddy、Kimi Code、Kimi Work 分别是其各自所有者的产品名称。本项目是独立的本地状态聚合工具，不隶属于、不代表，也不获得这些产品运营方的官方背书。使用时请遵守各平台的服务条款，不要通过本工具绕过权限、配额或安全控制。
