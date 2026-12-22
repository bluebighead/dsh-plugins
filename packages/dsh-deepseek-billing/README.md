# DeepSeek 余额与单会话费用

一个 DeepSeek Harness（DSH）插件，版本 0.2.0。它在**输入框正下方**的状态条里新增两枚常显读数：

- **充值余额**：读取当前已登录 DeepSeek 账户的钱包，显示充值余额（normal wallet）；赠送余额（bonus wallet）放在悬停提示里。点击可刷新，有新用量时和每 30 秒也会自动刷新。
- **本会话估算**：按当前会话日志里模型上报的 token 用量，以及 DeepSeek 官方公开的人民币峰谷价目，估算这一个会话的模型调用费用。新会话从 `¥0.0000` 起显示，随着每步结算自动更新。
- **本次回复估算**：每条已完成的助手回复末尾，在官方「用量 X tok」读数旁显示本轮（turn）的估算。官方 DeepSeek 路由显示 `本次回复估算 ≈ ¥…`，只统计该轮模型调用（含工具调用、重试与推理输出），历史回复各显示各的金额；还没有可用用量的进行中或空回复不显示。第三方渠道在整轮没有官方计价调用时显示 `本次回复积分`：读取 `dsh-free-model` 渠道目录模型名称的末段倍率（如 `· x2.5`、`· x3→x1`、`· 免费`），按 `倍率 × Token ÷ 1,000,000` 估算。部分模型倍率未知显示 `≥`（下界），全部未知则显示本轮 Token 数，不猜测积分或套用人民币费率。整轮中混合官方与第三方调用时保持官方人民币估算，并提示有未计价的调用。

## 它如何工作

- Host 半（`index.js`、`projection.js`、`pricing.js`）向 DSH 的 `sessionProjections` 注册 `deepseekBilling` 投影。投影只是对已落盘会话事件的纯同步折叠：不扫描文件、不调用模型、不联网、不保存额外密钥。
- 投影只记原始事实：每次计入的模型上报用量、模型路由、以及根据 `step/start` 时刻判定的高峰/空闲桶；同时按 `turn` 分组保存同样的原始桶，并记录 `assistant/message.id → turn` 的映射。`view()` 再按当前价目折算成全会话金额以及每个 turn 的金额。
- Client 半（`client.js`）在 `conversation.composer.dock` 插槽注册 `deepseek-billing` 条目（order 2），并在 `conversation.chat.assistant-actions` 注册 `deepseek-reply-cost` 条目（order 20）供每条完成的助手回复使用。它只通过 `useProjection('deepseekBilling')` 读取费用策划结果，并通过 DSH 自己的 `remote.account.getBalance` 读取钱包。官方计价为人民币；第三方回复的倍率估算通过同源 `POST api/channel-pack` JSON-RPC（`model.list`）读取渠道模型目录，仅在该轮没有官方计价调用时启用。是否显示积分取决于渠道返回的模型名称，不能识别时退回 Token 数。
- 关闭或卸载插件后，Host 投影与 Client 读数一并释放；不修改 DSH 安装目录，也不改 profile 的补丁文件。

## 口径与限制（请先看）

**余额**是 DeepSeek 账户钱包接口返回的充值余额，不是 API Key 余额；未登录账户或仅使用 API Key 时会显示「未登录 / 暂不可用」。它不会把读取失败显示成 `¥0.00`。赠送余额不叠加进充值余额。该接口需要已登录的 DeepSeek 账户。

**官方路由的会话费用、回复费用是估算，不是官方账单；第三方渠道回复积分也是估算，不是官方或渠道发票**。二者不能混为一谈：

1. 只统计会话日志里已结算的模型调用：`assistant/message` 的 `usage`，以及带 usage 的 `assistant/attempt`（重试计费尝试）。同一 `(turn, step)` 的样本按 `token-meter` 的替换槽规则去重；`llm/retry-started` 会开启新的计费槽。
   会话总额为所有轮次之和；回复末尾的金额按 `turn` 汇总该轮所有步骤（含工具调用步骤、重试和推理 tokens），与官方轮次用量同口径，不是单次模型请求的费用。
2. 仅当 provider 是 `deepseek-account` 或 `deepseek-official`，且模型是 DeepSeek 当前公开模型或其文档明确列出的别名时才计价。未知模型/其他供应商显式标为「未计价」并显示 `≥` 或 `—`，不会当作免费或套用错价。
3. 依**请求开始时刻**（`step/start`，缺失时退回事件时刻）判峰谷。寒暑假、优惠券、赠送余额抵扣、实际扣款先后等不在估算范围内。
4. 不含标题生成、会话摘要、搜索/抓取、文件解析、语音等**辅助调用**，也不含平台一侧的其他费用。因此即使没有「未计价模型」提示，也只能把它理解为“主要模型调用的公开价估算”。
5. 价目和活动会变。当前费率与高峰时段来自 [DeepSeek 官方「模型 & 价格」](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)（核对日期 2026-12-22）：

   | 模型 | 输入（缓存未命中） | 输入（缓存命中） | 输出 |
   | --- | ---: | ---: | ---: |
   | deepseek-flash · 高峰 | ¥2.00 / 百万 | ¥0.04 / 百万 | ¥8.00 / 百万 |
   | deepseek-flash · 空闲 | ¥1.00 / 百万 | ¥0.02 / 百万 | ¥4.00 / 百万 |
   | deepseek-v4-pro · 高峰 | ¥9.00 / 百万 | ¥0.30 / 百万 | ¥27.00 / 百万 |
   | deepseek-v4-pro · 空闲 | ¥4.50 / 百万 | ¥0.15 / 百万 | ¥13.50 / 百万 |

   单位：人民币元 / 每百万 tokens。空闲价为高峰价的一半。高峰时段为北京时间周一至周五（不含法定节假日）09:00–12:00、14:00–18:00；其余时间为空闲。`deepseek-v4-flash` 与 `deepseek-v4-flash-vision-exp` 按官方说明套用 Flash 价。官方模型升级但目前没有改价时无需改代码。

   `cacheWriteTokens`（若有上报）按缓存未命中输入计；DeepSeek 当前不单独收缓存写费。推理 tokens 已包含在提供方的 output tokens 中，不再另加一次。

6. 内置法定节假日表目前是 2026 年。2027 年及以后的安排公布后，在 `pricing.js` 的 `CN_STATUTORY_HOLIDAYS` 追加即可；未列入的年份只按“周一至周五 + 时段”判定，法定节假日工作日会误判为高峰。官方改价时同样更新 `pricing.js` 的费率表并重载插件；投影状态存的是 tokens，不会保留旧价格。

**第三方渠道积分估算的限制**：

- 倍率只从渠道目录返回的模型显示名称中解析。`·` 后的末段必须含 `x数字` 或 `免费`，且仅识别数字倍率；渠道改掉命名格式、隐藏倍率或目录暂不可用时，会显示未知/Token 而不是猜测数值。
- 各渠道积分单位、倍率口径、促销与平台实际扣费可能不同；**不能把估算当作实际渠道扣款**。尤其免费通道（倍率 0）可显示约 0 积分，但不代表其他渠道费用或 DeepSeek 钱包免费。
- 混合路由的一轮，只要含官方计价步骤，就仍按官方人民币估算并标注还有未计价调用，不再另行加总第三方积分。缺失用量的步骤不会被当作零费用；仅当该轮至少有一条可用用量时才显示本轮读数。
- 第三方积分估算只依赖本地渠道同源 `model.list`，不发送会话内容到渠道；实际计费、余额和倍率以渠道为准。该路径的数值格式与注册有离线测试，**未在本次发布时对真实渠道逐项对账**。

## 安装

本项目未发布到 npm，可使用：

1. **GitHub Release 直链（v1.0.1 资产）**：打开 **插件（Plugins）→ 添加插件（Add plugin）**，输入 `https://github.com/bluebighead/dsh-plugins/releases/download/v1.0.1/dsh-deepseek-billing-0.2.0.tgz`。
2. **本地目录**：克隆 [dsh-plugins](https://github.com/bluebighead/dsh-plugins)，填入 `packages/dsh-deepseek-billing` 的绝对路径；或下载并解压 `.tgz`，选择其中的 `package` 目录。无需构建、无第三方 npm 依赖。
3. 确保「DeepSeek 余额与单会话费用」条目已启用，回到会话即可查看读数。

要求 DSH `0.3.0-rc.4`（`engines.dsh: ^0.3.0-rc.4`，与制作时环境一致；其他版本未验证）。余额与费用估算不需要额外插件；第三方回复积分估算需要 `dsh-free-model` 提供 `model.list`，读不到目录时按设计退回 Token/未知，不影响官方 DeepSeek 余额或费用估算。插件只在本机向内嵌 Web 客户端提供读数，不修改 DSH 安装目录或 profile 的补丁。

## 测试与诊断

在本目录运行 `node --test tests/billing.test.mjs`，或在仓库根目录运行 `npm test`。测试需要 Node.js 22.16+，无需第三方依赖。

`inspect-session.mjs` 是可选的离线诊断工具，会把指定的 DSH v4 会话日志用本插件投影重放并与内置 `token-meter` 的替换槽 token 合计对账。只在需要检查某个本地会话日志时使用，须显式提供日志路径，不会自动扫描会话目录；诊断输出可能包含会话元数据，请勿直接公开张贴：

```powershell
# DSH Desktop 的 Electron Node 用于解码多帧 .zstd；不要对 GUI 正在运行的实例执行此命令
$env:ELECTRON_RUN_AS_NODE = '1'
& "$env:DSH_NODE_EXECUTABLE" tests/inspect-session.mjs "<本地会话日志>.v4.jsonl.zstd"
```

单元测试覆盖峰谷边界、节假日、重试/重复样本、未知模型、畸形 usage、官方费率与积分入口的注册/渲染逻辑。本次发布重新运行了全部 16 项离线测试并通过；客户端 React 替身补充了组件已使用的 `useState`、`useRef`、`useCallback` 与 `Fragment`。

### 验证范围：制作时记录与本次离线复查

- **作者此前在桌面端观察过（v0.1 状态条）**：当时本地 bundle 安装返回 `application: applied`，客户端 `conversation.composer.dock` 的 `deepseek-billing` 条目为 active；暗色窗口曾显示「充值余额」「本会话估算」，并观察到读数随使用更新。一次回放的 token 合计与内置 `token-meter` 的替换槽口径一致。这些是作者此前环境的历史观察，不是本次 GitHub 发布动作重新完成的实机验收。
- **v0.2 回复结尾读数的验证记录**：`conversation.chat.assistant-actions` 的 `deepseek-reply-cost` 条目曾在运行中的客户端为 active。作者此前把实际会话日志离线重放为有费用的轮次，核对了逐轮 token 与整会话合计；离线测试确认了消息→轮次匹配、官方逐轮取价、仅部分用量时的 `≥` 提示与隐藏条件。**未在最终界面逐一实机截图验证**：回复尾部行动行的位置、间距、窄屏换行、亮色/暗色对比、英文界面、悬停提示与点击刷新。
- **第三方渠道积分估算**：客户端已包含从模型显示名解析 `x数字` / 折扣 / `免费` 合理返回倍率（否则 `undefined`）、模型目录短缓存、以 `channel-pack` 的 `model.list` 读取倍率、部分已知时显示 `≥`、全部未知时退回 Token 数的逻辑；本次发布未取得每个路径的真实桌面截图或对真实渠道账单逐项对账。不应把离线通过、此前能显示读数或估算值视为官方扣款/渠道账单已被证实。实际金额只以 DeepSeek 平台或各渠道账单为准；插件不会上传金额或会话到作者服务器。

## 文件

| 文件 | 作用 |
| --- | --- |
| `index.js` | Host 入口：等待 `sessionProjections` 并注册投影 |
| `projection.js` | 纯事件折叠、`deepseekBilling` 视图与 schema |
| `pricing.js` | 官方价目、别名、法定节假日、峰谷判定 |
| `client.js` | 输入框下方状态条和回复末尾费用/积分估算的浏览器模块与本地化文案 |
| `cordis.patch.yml` | 插入 `deepseek-billing` Host 行 |
| `package.json` | DSH bundle / client / 图标与展示元数据导出 |
| `locale/en.json`、`locale/zh.json` | 插件管理器的中英文标题、能力与限制说明 |
| `icon.svg` | 原创钱包图标 |
| `tests/` | 16 项离线测试与只读会话诊断脚本 |
| `LICENSE` | MIT 许可 |

## 隐私

- 余额读取走 DSH 自己的账户 Remote（`ctx.remote.account.getBalance`），由 DSH Host 用已有登录凭据访问 DeepSeek 平台；插件本身不读取 token、不写凭据、不发起额外账号请求。
- 费用计算完全在本地 Host 和浏览器内完成，不上传会话内容或金额。第三方渠道的模型目录通过本机同源 RPC 读取，不绕过宿主鉴权、不直接访问外网。

## 许可

[MIT](../../LICENSE)
