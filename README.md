# DeepSeek Harness 插件集

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的自用小插件，由 [bluebighead](https://github.com/bluebighead) 制作。当前版本 1.0.1，共三个可独立安装的 bundle，采用 MIT 许可。

| 插件 | 版本 | 作用 | 额外依赖 |
| --- | --- | --- | --- |
| [模型用量](./packages/dsh-model-usage) | 1.0.1 | 在左侧边栏打开用量面板：按北京时间统计 Token、请求数、缓存、速度与延迟，查看趋势图、模型/渠道/账号分布及最近请求。 | [`dsh-free-model`](https://www.npmjs.com/package/dsh-free-model) 3.x |
| [模型选择渠道与积分](./packages/dsh-model-selection-balances) | 1.0.0 | 在模型选择菜单与输入框工具栏显示渠道名称、剩余积分/额度及分组装饰；只读，不改模型选择。 | [`dsh-free-model`](https://www.npmjs.com/package/dsh-free-model) |
| [DeepSeek 余额与费用估算](./packages/dsh-deepseek-billing) | 0.2.0 | 在输入框下方显示已登录 DeepSeek 账户的充值余额和当前会话的费用估算；在已完成的助手回复末尾显示本轮估算。第三方渠道在可读取倍率时显示积分估算，读不到时退回 Token 数。 | 官方账户计费不依赖其他插件；第三方回复积分估算需要 [`dsh-free-model`](https://www.npmjs.com/package/dsh-free-model) 提供渠道目录 |

> [!IMPORTANT]
> 本项目**只发布到 GitHub Releases，没有发布到 npm**。公共 npm 上同名或近似的包并非本仓库发行版；`dsh-model-usage` 在 npm 上已有其他项目。安装时请认准下表中带版本号的 Release 链接，不要通过 npm 包名安装本项目。

## 环境要求

- 已安装 DeepSeek Harness Desktop，`engines.dsh` 为 `^0.3.0-rc.4`；本次发行以 `0.3.0-rc.4` 为目标。
- 运行插件无需编译、安装第三方 npm 依赖或执行原生模块；三个包均为手写 ESM Host + Web Client bundle，复用宿主自带的 React 与客户端服务。
- 只有自行运行测试、打包时才需要 Node.js 22.16+（开发环境使用 Node 24 与 npm 11）。

## 安装

### 从 GitHub Release 安装（推荐）

打开 **插件（Plugins）→ 添加插件（Add plugin）**，在“包名或地址”中填入下表中的 `.tgz` 直链，确认安装并确保对应条目已启用。直链不需要下载压缩包再手动解压：

| 插件包 | v1.0.1 安装地址 |
| --- | --- |
| 模型用量 | `https://github.com/bluebighead/dsh-plugins/releases/download/v1.0.1/dsh-model-usage-1.0.1.tgz` |
| 渠道与积分 | `https://github.com/bluebighead/dsh-plugins/releases/download/v1.0.1/dsh-model-selection-balances-1.0.0.tgz` |
| 余额与费用估算 | `https://github.com/bluebighead/dsh-plugins/releases/download/v1.0.1/dsh-deepseek-billing-0.2.0.tgz` |

也可以在 [v1.0.1 发行页](https://github.com/bluebighead/dsh-plugins/releases/tag/v1.0.1) 下载三个 `.tgz` 与 `SHA256SUMS.txt`。解压 `.tgz` 后把其中的 `package` 目录放在任意本地位置，再在“添加插件”中选择该目录即可从本地安装。GitHub 直链或本地安装不经过 DSH 的 npm 安装源；若网络无法访问 GitHub，请使用已解压的本地目录。

两个依赖 `dsh-free-model` 的插件请先安装并启用该渠道包，再安装本仓库的对应插件。余额与费用估算插件的官方 DeepSeek 计费部分可单独使用；只有需要第三方渠道积分估算时才依赖渠道包的 `model.list`。

### 从源码安装

```powershell
git clone https://github.com/bluebighead/dsh-plugins.git
```

将 `dsh-plugins\packages\<插件目录>` 的**绝对路径**填入“添加插件”，或选择该目录。需要更新时，从插件管理器卸载旧目录链接后重新添加；本地目录方式不会自动更新。

## 使用与隐私

### 模型用量：`dsh-model-usage`

安装并启用后，左侧全局导航中会出现“模型用量”。面板支持今日、近 7 天、近 30 天和全部保留历史（最多 90 天），按北京时间自然日汇总；打开时每 15 秒刷新，页面隐藏时暂停，也可手动刷新。

- Host 只新增同源只读 `GET /api/model-usage/overview`，沿用 DSH 默认登录鉴权，无额外联网请求。
- 汇总只读 `dsh-free-model` 已有 Token 账本（`DSH_CHANNEL_PACK_STATE_DIR` → `DSH_HOME` → `~/.dsh`），不读取凭据、不写账本、不估算费用、不发起模型请求。
- “最近请求”读取渠道包本次运行的实时账本；应用重启后实时列表为空或暂不可用时，界面会说明，已保存的历史仍在。失败原因来自渠道包记录，可能含上游的简短错误文本。
- 仅适配 `dsh-free-model` 3.x 的 `dsh-codearts-auth/token-ledger/v1` 格式，不包含 DeepSeek 官方账号或其他供应商的用量。

详细口径、UI 位置与验证范围见 [模型用量说明](./packages/dsh-model-usage/README.md)。

### 模型选择渠道与积分：`dsh-model-selection-balances`

安装并启用后，模型选择菜单按供应商分组显示名称、模型数与剩余额度，输入框工具栏显示当前供应商徽标。点击工具栏徽标可强制重试查询；默认按渠道缓存 90 秒。

- 仅通过宿主同源 RPC 查询 `dsh-free-model` 的渠道池（优先 `usage.badge`，回退 `credits.balances`）；没有余额查询的渠道显示 `—` 或不显示金额，未登录/不支持时不伪造 `0`。
- 只读展示，不修改模型选择，不读写凭据、不写文件、不发起模型请求。上游余额可能延迟，以渠道包设置页和渠道实际账单为准。
- 菜单分组装饰依赖宿主模型菜单的 DOM 结构；宿主升级后若结构变化，装饰可能失效，但原有模型选择不受影响。工具栏当前供应商由菜单或输入框标记推断，部分会话状态下可能暂不显示。

更多渠道名称、限制与验证范围见 [模型选择渠道与积分说明](./packages/dsh-model-selection-balances/README.md)。

### DeepSeek 余额与费用估算：`dsh-deepseek-billing`

安装并启用后，输入框下方出现“充值余额”和“本会话估算”；已完成的助手回复末尾出现本轮读数。

- **充值余额**通过 DSH 账户 Remote 读取已登录 DeepSeek 账户的钱包，显示充值余额；赠送余额仅在悬停提示中显示，不混入充值余额。有新用量或每 30 秒自动刷新，点击按钮可重试。未登录、仅使用 API Key 或读取失败不会显示为 `¥0.00`。
- **官方路由费用**只统计会话日志内已结算的官方 DeepSeek 调用，按 DeepSeek 公布的峰谷价目和请求开始时间估算；包括工具调用、同轮重试和推理输出，不统计标题/搜索等辅助调用，不把未知模型或第三方供应商套用官方价格。`≥` 表示有已结算但未上报用量的步骤被排除，`未计价` 表示金额缺失。
- **第三方渠道回复积分**仅在整轮没有官方计价路由时启用：按 `dsh-free-model` 返回的模型显示名称中最后一组倍率（`x数字`、折扣 `x原→x现`、`免费`）乘该轮 Token，再除以一百万估算。部分模型倍率未知时以 `≥` 提示下界；完全读不到倍率时只显示 Token 数，不编造积分或套用官方人民币费率。整轮混合官方与第三方调用时仍显示官方人民币估算并提示未计价部分。
- **估算不是账单**：实际扣款、优惠券、赠送余额抵扣、渠道汇率与积分最终口径以官方或渠道账单为准。内置法定节假日表目前为 2026 年；2027 年起未收录的节假日按普通工作日峰谷时段计算，需等待更新。官方改价时需更新插件内置费率。
- 插件不修改 DSH 安装目录或 profile，不自行读取账户 Token、不写凭据；费用折叠在本地执行，第三方倍率通过同源渠道 RPC 获取。

计费口径、当前费率和详细验证范围见 [DeepSeek 余额与费用估算说明](./packages/dsh-deepseek-billing/README.md)。

## 仓库结构

```text
dsh-plugins/
├─ packages/
│  ├─ dsh-model-usage/                # 模型用量
│  ├─ dsh-model-selection-balances/   # 模型选择渠道与积分
│  └─ dsh-deepseek-billing/           # DeepSeek 余额、费用与渠道积分估算
├─ scripts/
│  ├─ test-all.mjs                    # 逐个运行插件离线测试
│  ├─ build-packages.mjs              # npm pack 并生成 SHA256SUMS.txt
│  └─ check-packages.mjs              # 清单、导出、元数据、包文件与校验和检查
├─ dist/                              # 构建产物，不提交到 Git；作为 Release 资产发布
├─ .github/workflows/ci.yml           # Node 22/24 测试、清单检查与打包
├─ package.json
└─ LICENSE
```

v1.0.1 修订了模型用量插件的时区回归测试并重新打包该包（1.0.1），同时更新各插件 README 的发行链接；其余两包内容与 v1.0.0 一致，版本仍分别为 1.0.0 与 0.2.0。每个插件目录都是一份独立 npm bundle：`package.json` 声明 `dsh.bundle.patch`、`dsh.client`、`exports`、`files`、`engines.dsh` 与 `repository`。`private: true` 用来防止误发布到 npm；GitHub Release 的 `.tgz` 是使用 npm 打包格式的本地 bundle 归档，不是 npm registry 发布。

## 开发、验证与打包

仓库本身无第三方开发依赖，不需要 `npm install`。

```powershell
npm test             # 三个插件各自的离线测试，共 46 项
npm run build        # 在 dist/ 生成三个 .tgz、打印实际文件列表与 SHA-256
npm run check        # 校验清单/图标/本地化元数据；存在 dist/ 时复核归档与校验和
git status --short   # dist/ 已被忽略
```

主要回归范围：

- 模型用量 22 项：UTC+8 日界、7/30/90 天窗口、加权速度、输入/输出/缓存口径、脱敏畸形账本、缺失/损坏文件、只读路由及释放、趋势柱键盘语义、最近请求空态/不可用态与实际失败文本。
- 渠道与积分 8 项：中英字典、供应商名、积分单位与格式化、纯主题变量样式、RPC 缓存与失败回退、选择状态订阅、注册与释放。
- 余额与费用估算 16 项：峰谷边界与节假日、价目公式与未知路由、同轮重试/重复样本替换、部分用量与未计价标记、投影视图、客户端回复匹配与部分费用提示。客户端测试的 React 替身补齐了 `useState/useRef/useCallback/Fragment`，与新增 Hook 及 `Fragment` 用法一致。

**验证边界**：本次发布在 UTC 与北京时间（`Asia/Shanghai`）下分别重新运行上述 46 项离线测试，并校验三个已下载归档的 SHA-256 与包入口加载。用量插件的时间格式化回归测试已改为按运行时区的实际本地读数断言，不再把本机北京时间写死为跨时区预期。实机安装、主题、窄屏、语言切换与第三方扣费口径不等同于离线测试。各包的 README 分别列出作者此前实机观察过的范围和明确未验证的场景；本次文档没有把离线测试冒充为桌面截图或实际账单验证。第三方渠道积分估算属于较新的路径，尤其需要用自己的渠道与账单核对。

## 许可

[MIT](./LICENSE) © 2026 bluebighead。
