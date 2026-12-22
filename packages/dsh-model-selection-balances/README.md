# dsh-model-selection-balances

在 DeepSeek Harness 的模型选择菜单和输入框工具栏中，显示当前接入渠道的名称与剩余积分。版本 1.0.0，搭配 `dsh-free-model` 使用；只读展示，不改模型选择、不读写凭据。

## 功能

- **模型选择菜单**：每个供应商分组有低饱和度的区块背景高亮，标题旁显示供应商名称、剩余积分和已开启的模型数。信息是静态文本，不占用键盘焦点，不影响原有模型选择。
- **输入框工具栏**：在现行模型选择按钮的左侧新增一个紧凑标识，显示当前选中的供应商名称与积分，例如 `WorkBuddy 国际版 · 积分 1.2K`。
- **来源与口径**：只查询 `dsh-free-model` 的本地账号渠道池（优先使用其带宿主缓存的 `usage.badge` RPC，回退到 `credits.balances`）。每个渠道在插件侧缓存 90 秒；余额可能是上游延迟数据，以「模型接入」设置页的数值为准。查询不到时显示 `—` 而不是一直转圈；点击工具栏标识可强制重试。未接入积分查询的渠道（如 DeepSeek 账号）不显示余额。
- **隐私**：不接触凭据、不写文件、不发起模型请求。所有读取都通过宿主已有的同源通道 RPC。

## 渠道显示名称

| ID | 名称 |
|---|---|
| `codearts` | CodeArts |
| `buddy` | WorkBuddy 国内版 |
| `workbuddy` | WorkBuddy 国际版 |
| `lobsterai` | LobsterAI |
| `qoder` / `qodercn` | Qoder / Qoder CN |
| `trae` | TRAE |
| `cline` | Cline |
| `loomy` / `raccoon` | Loomy / Raccoon |
| `minimax` | MiniMax Code |
| `zcode` | ZCode |
| `gemini` | Gemini |
| `officeace` | OfficeAce |
| `accio` | Accio Work |
| `doubao` | 豆包 |

## 安装与测试

本目录是一份独立本地 bundle，无需构建、无第三方 npm 依赖。先为目标 profile 安装并启用 `dsh-free-model`，再打开 **插件（Plugins）→ 添加插件（Add plugin）**，安装以下任一来源：

- **v1.0.1 GitHub Release 直链**：`https://github.com/bluebighead/dsh-plugins/releases/download/v1.0.1/dsh-model-selection-balances-1.0.0.tgz`。
- **本地目录**：克隆 [dsh-plugins](https://github.com/bluebighead/dsh-plugins)，选择本目录 `packages/dsh-model-selection-balances`；或下载并解压同名 `.tgz`，选择其中的 `package` 目录。

本项目未发布到 npm，请使用 GitHub Release 或源码目录。要求 DSH `0.3.0-rc.4`（`engines.dsh: ^0.3.0-rc.4`）；其他版本未验证。

## 测试

在本目录运行 `node --test tests/*.test.mjs`，或在仓库根目录运行 `npm test`。8 项离线测试覆盖清单、双语字典、渠道名称/积分单位、主题变量、余额读取与缓存、失败状态、选择订阅以及注册释放；需要 Node.js 22.16+。

## 已知限制

- 菜单分组装饰依赖宿主菜单的 DOM（`[data-model-menu]` / `[data-menu-group]`），宿主升级后若结构变化，装饰可能失效，但模型选择功能本身不受影响。
- 工具栏的当前供应商从打开的菜单或输入框按钮中的模型标记推断；某些会话状态下可能暂时不显示，直到下次打开菜单。
- 制作阶段曾在桌面端观察：工具栏标识随模型切换（WorkBuddy 国内版 → Qoder CN）更新，模型列表的渠道分组出现低饱和背景与“N 个模型”标记；当时账号余额查询失败时显示 `—`，与 dsh-free-model 设置页一致。实机观察不等同于上游接口在所有账号和网络环境下都可用。
- 尚未逐一实机验证亮色主题、英文界面和窄窗口的实际渲染；样式仅使用宿主主题变量与局部样式，不保证任意 DSH 版本的 DOM 结构。

[MIT License](../../LICENSE)
