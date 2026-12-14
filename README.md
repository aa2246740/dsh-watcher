中文 · [English](./README.en.md)

# Watcher

[![npm version](https://img.shields.io/npm/v/dsh-watcher)](https://www.npmjs.com/package/dsh-watcher)

## 安装 / 更新

### 在 DeepSeek Harness 网页版或桌面端安装

在 **添加插件** 向导的搜索框中填入 `dsh-watcher`，点击 **Install**：

![Add plugin wizard](https://raw.githubusercontent.com/aa2246740/dsh-watcher/main/docs/add-plugin-wizard.png)

### 使用 `dsh` 命令行安装

从 [DeepSeek Harness](https://www.npmjs.com/package/@deepseek-ai/dsh) 安装 [`dsh-watcher`](https://www.npmjs.com/package/dsh-watcher) 插件：

```sh
dsh plugin --profile web add dsh-watcher
```

更新 `dsh-watcher` 插件：

```sh
dsh plugin --profile web update dsh-watcher@latest
```

然后用 `dsh web` 启动 Web 界面。无需构建、无需重启。

这条官方 CLI 命令只写入 `web` profile，不能修改 Desktop App 的 profile；桌面端请使用上面的应用内“添加插件”向导。本发布已提交 `lib/`；普通使用不需要 clone、构建或安装 DSHX。

需要 DeepSeek Harness **0.3.0-rc.2**（`@deepseek-ai/dsh@0.3.0-rc.2`，`@deepseek-ai/cordis@~4.2.0`，`@deepseek-ai/schemastery@~3.20.0`），也兼容 0.2.0-rc.2 起的 0.2.0 / 0.2.1 / 0.2.2 线。`@deepseek-ai/dsh-*` 的 peer 与 `engines.dsh` 范围是 `>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.2.2-0 || >=0.2.2-rc.1 <0.2.3-0 || >=0.3.0-rc.1 <0.3.1-0`：接受 0.2.0 从 **rc.2** 起的候选版、0.2.1 和 0.2.2 从 **rc.1** 起的候选版、稳定版 **0.2.0**、**0.2.1**、**0.2.2**，以及 0.3.0 从 **rc.1** 起的候选版和稳定版 **0.3.0**；拒绝所有 alpha、**0.2.0-rc.1**、**0.2.3**、**0.3.0** 的 alpha，以及 **0.3.1** 的任何预发布或正式版。这样写是为了让 Harness 安装器（带 prerelease 比较）和 npm / pnpm 的 peer 检查（不带）得到同一个结论。本版本在 **0.3.0-rc.2** 上核对过类型、Cordis 注入和运行时导出。0.2 线仍留在范围内，因为 `register`、`snapshot`、`useSessionStatus`、`sessions.list()`、`sessions.binding()` 和 primitives 的包根导入在 0.3.0-rc.2 上还是同一条调用；原先测过的是 **0.2.0-rc.2**、**0.2.1-rc.5**、**0.2.2-rc.5**。范围内其他版本未测。稳定版 **0.3.0** 还没发布，范围检查是 semver。Watcher 自己的 Node 引擎仍是 `^22.19.0` 或 `>=24`。Harness 0.3.0-rc.2 本体要求 Node `^24.22.3` 或 `>=26.13.1`。

DeepSeek Harness Web 的只读插件。点会话标题栏里的眼睛，把 Session 收成一张能折叠的工作路径：这轮走了几步、跑了几次、花了多久；再展开某一步看并行分支、工具结果，或一条默认折着的推理记录。

它不往对话里塞消息，不编隐藏思维链，也不替代官方 Trajectory。

![从逐项切到归类：两次改 package.json 收成 ×2](docs/screenshots/switch-mode.gif)

![三轮都收着，留下阶段数、执行数和 tok/s](docs/screenshots/collapsed-turns.png)

![第三轮展开：并行步骤还在原来的 Step 里](docs/screenshots/overview.png)

![步骤 2：glob 和 grep 两项并行](docs/screenshots/parallel.png)

![归类：修改 package.json ×2，展开仍是步骤 5 和 6](docs/screenshots/grouped.png)

归类只叠能证明相同的调用。两条不同的 bash 不会被捏在一起。模型阶段只显示供应商已经写进 Session 的可见 reasoning；没有记录就写未记录。

### 高级安装方式

固定到某个 GitHub 标签：

```sh
dsh plugin --profile web add github:aa2246740/dsh-watcher#v0.8.0
```

已经 clone 过的目录也可以（开发/本地测试）：

```sh
git clone https://github.com/aa2246740/dsh-watcher.git
dsh plugin --profile web add ./dsh-watcher
```

同样需要 pnpm，然后重新打开该 Web Host 并刷新页面。

```sh
dsh plugin --profile web remove dsh-watcher
```

官方 CLI 只管理 `web` profile；Desktop App 请使用上面的应用内“添加插件”入口。

设置页和会话 HUD 的 Token 总数旁有 **估算费用**（不是「总价值」）。按模型的输入 / 输出 / 缓存桶对照 `pricing/models.yaml` 计价；缺行显示 **未知**，不会当成 $0。部分已知时主数字只显示已标价金额，未标价写在脚注。这是估算，不是账单。默认表含 DeepSeek、MiniMax、OpenAI、Anthropic、Gemini、Grok、GLM、Qwen 主流行，不联网。设置里打开的是当前生效价格表；保存只把改动过的行写入 `localStorage` 键 `dsh-watcher:pricing-override:v1`。欢迎对默认表提 PR。

交互约定在 [DESIGN.md](./DESIGN.md)。MIT。

## 本次更新（0.12.1）

- 开发依赖从 `@deepseek-ai/dsh-*@0.3.0-rc.1` 升到 `0.3.0-rc.2`。`@deepseek-ai/cordis` 仍是 `4.2.0`。`engines.dsh` 和 `@deepseek-ai/dsh-*` 的 peer 范围不变，接受 `0.3.0-rc.2` 和稳定版 `0.3.0`。
- DSH 0.3 把 `ctx.uiSession.sessionStatus` 拆成 Cordis 服务 `uiSession.sessionStatus`。没有声明 inject 就读它会抛 `cannot get property "uiSession.sessionStatus" without inject`，Better Sidebar 的 Watcher 页会停在等待画面。Cordis 4.0–4.2 把每个 inject 名字都当成必需，所以这个名字不能写进顶层 `inject`，否则 0.2 宿主上插件不会启动。侧栏在 0.3 上通过只在该服务存在时才运行的嵌套 inject 读取，读属性失败时改走 `ctx.get`。0.2 仍读 `uiSession` 上的原属性。
- 会话标题栏只在插槽真的传入 `useSessionStatus` 时才调用它。状态表没挂上时不再抛 `useSessionStatus is not a function`。
- `@deepseek-ai/dsh-client-ui-session-status` 是可选 peer，不进 `dsh.client.inject`。0.2 的 Web 组合没有这一行，写进启动边会卡住 0.2 宿主。运行时 bundle 不引用这个包。

## 本次更新（0.12.0）

- 对齐官方 DeepSeek Harness **0.3.0-rc.1**（`@deepseek-ai/dsh@0.3.0-rc.1`，`@deepseek-ai/cordis@4.2.0`，`@deepseek-ai/schemastery@~3.20.0`）。`@deepseek-ai/dsh-*` 开发依赖固定到 `0.3.0-rc.1`，cordis peer 为 `~4.0.4 || ~4.1.0 || ~4.2.0`。客户端按 React 19.3 做类型检查，构建仍把 `react` 留在宿主模块表里。
- `SessionStatusSnapshot` 和 `useSessionStatus` 改从 `@deepseek-ai/dsh-client-ui-session-status` 取类型。运行时仍是会话标题栏插槽上的 `useSessionStatus`，侧栏仍读 `ctx.uiSession.sessionStatus`。这个包没有写进 peer：0.2 宿主由 `dsh-client-ui-session` 提供同一个属性，而 0.2 的 registry 里没有 session-status 包；0.3 Web 组合会自己挂上它。
- Host 端 `sessionProjections.register()` 在 0.3.0 仍要 `await`。状态格改由宿主的 `sessionData` 持有，`snapshot(session, keys)` 转发到 `getProjections`。预热继续只算 `watcherInsights`。`sessions.list()` 和客户端 `sessions.binding(id).session` 都还在。
- primitives 的包根在 Node 里只导出空的 host `apply`。浏览器模块表仍把包根解析成 `/client` 的图标和阅读组件。四个图标名没变，`useAnchoredPosition` 仍然没有。
- 会话事件、`settings.section`、对话节点定义和插槽注册与现有调用兼容。折叠和六个界面没有功能改动。

## 0.11.0

- 统一重构全部六个界面：会话顶栏 32×32 触发按钮、右上角锚定且支持左侧/底边/左下角拖拽缩放的工作图浮窗、Better Sidebar 独立工作图页、紧凑两行 HUD 与可折叠耗时对比面板、带面包屑与单请求估算费用的执行详情与请求透视，以及三标签页设置页（概览与趋势、消耗明细、配置与价格表）。
- 检视区按浮窗实际宽度在 `< 780 px` 钻取单栏与 `>= 780 px` 双栏停靠间自动切换；在「逐项」与「归类」两种视图下点击告警的「定位现场」均直接选中并滚动到目标步骤。
- 设置页新增结构化逐行价格表编辑器，切换标签页保留未保存草稿；按日结算桶补充可选分项用量与上报计数（保持 `stateVersion: 5` 向后兼容），时间窗口与「全部」复用同一份窗口账本，历史旧桶按余量摊算并诚实标注近似或未上报。
- 洞察投影引擎以写时复制替代逐事件 `structuredClone`（#56），并在本地官方 `dsh 0.2.2-rc.5` Web Host 完成 7 项端到端实测验收。

## 0.10.0

- 对齐官方 DeepSeek Harness **0.2.2-rc.5**（`dsh-v0.2.2-rc.5`，commit `9c2670d3`）。开发依赖固定到 `0.2.2-rc.5`，`@deepseek-ai/cordis` 开发版 `4.1.0`、peer `~4.0.4 || ~4.1.0`。
- 0.2.2-rc.5 的 primitives 删掉了 `useAnchoredPosition`。旧版 Watcher 在渲染会话标题栏的眼睛按钮时就无条件调用它，所以在 0.2.2 上一显示会话就报错，不用点按钮。现在 Watcher 自带同样的定位逻辑，三条 Harness 线用同一个包。
- Host 端 `sessionProjections.register()` 在 0.2.2 改成要 `await` 的注册句柄。Watcher 的 `apply` 现在等注册完成再预热，注册失败会让插件加载失败，而不是只打一条日志。预热只计算 `watcherInsights` 一个键。
- `watcherInsights` 继续出现在会话列表摘要里（0.2.2 默认如此），统计页照旧从 `session.list()` 读数据。

## 0.9.1

- Better Sidebar 里的 Watcher 页改读插件自己的会话上下文。以前那一页拿的是侧栏宿主的 context，读不到 `uiConversation` / `uiSession`，所以会一直停在「正在等待会话记录…」。

## 0.9.0

- 对齐官方 DeepSeek Harness **0.2.1-rc.2**（`dsh-v0.2.1-rc.2`，SHA `687f282e8625c6b8d11ff58211a90524be2e4317`）。`@deepseek-ai/dsh-*` 的 peer 与 `engines.dsh` 是 `>=0.2.1-rc.1 <0.2.2`：接受 `0.2.1-rc.2` 和稳定版 `0.2.1`，拒绝 alpha，也拒绝 `0.2.0-rc.2`。
- 图标仍是 `IconChevronRightOutlineRegular`、`IconRefreshOutlineRegular`、`IconCheckOutlineRegular`、`IconCopyOutlineRegular`。这四个名字在 `0.2.1-rc.2` 的 primitives 里还在。带尺寸后缀的旧导出仍然没有。
- 终端卡片补上 `0.2.1` 必填的 `commandLine` 文案（`命令行 N`）。

## 0.8.0

- 日图按每次结算的本地日历日记 token，不再把整段会话堆到最后活跃日。旧的 version 1 缓存仍按原来的方式显示，会话重算后变成 version 2。
- 装了 dsh-better-sidebar 时，右侧栏多一个 Watcher 页，内容是工作图。没装时，会话头按钮和设置页不变。侧栏不是依赖。

## 0.7.0

- 对齐官方 DeepSeek Harness **0.2.0-rc.2**（`dsh-v0.2.0-rc.2`，SHA `639ed015397290b3745d163aafe02ffee4aa3f84`）。`@deepseek-ai/dsh-*` 的 peer 是 `>=0.2.0-rc.1 <0.2.1`：接受 `0.2.0-rc.2` 和稳定版 `0.2.0`，拒绝 alpha，也拒绝 `0.1.7-rc.2`。
- 图标仍是 `IconChevronRightOutlineRegular`、`IconRefreshOutlineRegular`、`IconCheckOutlineRegular`、`IconCopyOutlineRegular`。这四个名字在 `dsh-v0.2.0-rc.2` 的 primitives 里还在。带尺寸后缀的旧导出仍然没有。

## 0.6.1

- 在官方 DeepSeek Harness **0.1.7-rc.2** 上核对通过。`@deepseek-ai/dsh-*` 的 peer 仍是 `>=0.1.7-rc.1 <0.1.8`，安装期接受 `0.1.7-rc.1` 和 `0.1.7-rc.2`，不接受 `0.1.7-alpha.*`。
- 图标仍是 `IconChevronRightOutlineRegular`、`IconRefreshOutlineRegular`、`IconCheckOutlineRegular`、`IconCopyOutlineRegular`。rc.2 同样没有带尺寸后缀的旧导出。

## 0.6.0

- 对齐官方 DeepSeek Harness **0.1.7-rc.1**。`@deepseek-ai/dsh-*` 的 peer 改为 `>=0.1.7-rc.1 <0.1.8`，安装期接受 `0.1.7-rc.1`，不接受 `0.1.7-alpha.*`。
- 图标改为 `IconChevronRightOutlineRegular`、`IconRefreshOutlineRegular`、`IconCheckOutlineRegular`、`IconCopyOutlineRegular`。rc.1 删掉了带尺寸后缀的旧导出，没有别名。

## 0.5.0

- **面板能拖大。** 右边缘、下边缘和右下角把手都能拖；位置全程不动，最小只能缩回打开时的默认尺寸，不会小到放不下内容。
- **HUD 可折叠成一行。** 范围切换旁多了一个 `▾`，收起只留顶栏统计，选择会被记住。
- **"定位现场"真的到现场。** 现在会选中告警对应的具体失败步骤、直接打开检视器，而不是只滚到轮次标题。
- **连续失败不再刷屏。** 同一条失败链更新同一张卡片，标题带上 `第 N 轮`。

外加一串 0.4.5 的修复：检视器返回不再抢跟随、首次选范围不重复扫会话、投影状态不再存一份自身视图、计时面板文案改为"终端以外的工具"。

历史版本见 [CHANGELOG.md](./CHANGELOG.md)。

## 从源码构建

日常安装不用这一步。改 TypeScript 后用 **pnpm** 重建已提交的 `lib/`。pnpm 版本固定在 `package.json` 的 `packageManager`（pnpm 12.20.0），pnpm 10 及以上会自动切换到这个版本：

```sh
pnpm install
pnpm test
pnpm build
```

普通 `pnpm build` 使用仓库内已提交的适配文件 `tools/client-build.js` 与 `devDependencies`，不需要本机 Harness 检出。仅在 `tools/client-build.js` 缺失时设置 `DSHX_HARNESS`，或需要对接未发布的本地 Harness 检出时再运行 `node scripts/link-harness-dependencies.mjs /path/to/harness`。日常装插件不要走这条路径。

冷会话的 Chat 数据尚未到达时，Watcher 显示等待提示，数据到达后再挂载面板。
