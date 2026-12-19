
# 陶仙居 · AI 餐饮经营助手（SAIG 2026 · #18 店主语音记账和备料建议 / #21 老顾客复购助手）

> 一句话语音记账、自动出日报周报和备料依据；同时是店主的老顾客复购助手（会员、券包、核销、复购率）。

## 一、评委速览

| 检查项 | 状态 | 说明 |
| --- | --- | --- |
| 📱 手机适配 | ⚠️ 未专项验证 | 以桌面浏览器演示为主（`18-语音记账.html` / `模型联调版.html`） |
| 🌗 白色 / 深色双主题 | ✅ 达标 | `18-语音记账.html` 内置主题脚本与深色覆盖，顶栏「深色/浅色」按钮，localStorage 记忆，跟随系统 |
| 🐙 提交到 GitHub | ✅ 达标 | 即本仓库（公开） |
| 🧾 代码管理 | ✅ 达标 | Git 历史（本轮建仓并推送），`asr/` 内有 14 个测试脚本 |
| 🤖 AI 模型声明 | ✅ 已写明 | 本地 **SenseVoice-Small** 离线语音转写（带标点）+ 本店词表纠错 + 本地规则解析；规则认不出时用 **DeepSeek**（`deepseek-*`，见 `模型接入与实测.md`） |
| 🖥️ 前后端分离 | ✅ 达标 | 前端 `18-语音记账.html` / `交互提案.html`；后端 `ledger_server.mjs` + `backend/`（Node） |
| 🗄️ 数据库 | ✅ 达标 | SQLite：`data/ledger.db`（账本，含 -wal/-shm） |
| 🎬 演示视频 | ⚠️ 无视频 | `18号-演示台本.md` 台本 + `18号-一页说明.md` + `18-截图/` 6 张关键截图 |

## 二、项目亮点

- **语音记账**：录音 → SenseVoice-Small 本地转写 → 词表纠错 → 规则解析出日期、收支、品项、数量、金额；规则认不出才走 DeepSeek，仍保留人工确认。
- **日报周报 + 备料建议**：`prep/forecast.py` 给出备料计算依据；10 句首测与真人首测记录在 `验收素材/`。
- **老顾客复购（#21）**：入会/退订一步完成、退订后零投递；积分与券核销、复购率统计、店主端会员复购明细与核销台。
- `evidence/` 留有实测（`live.json`、`text-first.json`、`text-retest.json`）；`四单满分验收方案.md` 对齐四条验收标准。

## 三、文件清单与说明

| 文件 / 目录 | 说明 |
| --- | --- |
| `README.md` | 本文件 + 原说明 |
| `18-语音记账.html` / `模型联调版.html` / `交互提案.html` | 语音记账主界面 / 接入模型联调版 / 交互提案原型 |
| `18号-一页说明.md` / `18号-演示台本.md` / `四单满分验收方案.md` / `模型接入与实测.md` | 一页说明 / 演示台本 / 四单验收方案 / 模型实测 |
| `ledger_server.mjs` / `backend/` | 后端：`server.mjs`、`biz.mjs`、`live.mjs`、`ui.js`、`tests.mjs`、`verify.mjs`、`text-benchmark.mjs`、`configure.ps1`、`credentials.mjs` |
| `asr/` | 本地语音转写：`transcribe_local.py`、`parse_local.py`、`normalize_text.py`、`hotwords.json`、`deepseek_extract.mjs` 与 14 个测试脚本、`_test_audio/` 测试音频 |
| `prep/forecast.py` | 备料预测（给出计算依据） |
| `data/ledger.db` | SQLite 账本（含 -wal / -shm） |
| `evidence/` | 实测证据：`live.json`、`text-first.json`、`text-retest.json`、`model.patch`、`rollback-copy.html` |
| `验收素材/` | `30天账本.csv`、`会员订单.csv`、`会员边界.csv`、`语音题.csv`、`语音答案.csv`、`复算.py`、`用例说明.md` |
| `18-截图/` | 6 张关键截图：`18-01-录音与原话.png`、`18-02-补差额与采购.png`、`18-03-十句首测.png`、`18-04-日报周报.png`、`18-05-备料计算依据.png`、`18-06-真人首测.png` |
| `启动18号.cmd` / `启动联调.cmd` / `ROLLBACK.sh` / `VERIFICATION.txt` | 启动、回滚与验证记录 |

---

<!-- ===== 以下为原 README 正文 ===== -->

# 陶仙居 · AI 餐饮经营助手

**产品与前端交互提案 01**　｜　SAIG · T03 小店与本地生活　｜　#17、#18、#19、#21，共 240 基础分

[打开可点击提案](./交互提案.html)　·　[看 GitHub 界面参考](#github)　·　[看四单验收](#tests)　·　[打开已有的完整回评台](../评价回复助手/index.html)

**建议先做“顾客点单，后厨收票”，再做店主经营。** 午高峰，顾客关心点什么、多少钱、什么时候好；师傅关心先做哪单、几碗、要不要葱；老板收摊才需要看账。三个人不该打开同一个仪表盘。

## 先花两分钟试一遍

下载或在原目录用 Chrome / Edge 打开同目录的 **交互提案.html**。主体验离线可用。右上角「设计参考」会随场景变化，右下角「本单怎么验收」对照相应订单。点顶部重置图标可恢复样例。

| 你来试 | 应看到什么 | 为什么这样做 |
|---|---|---|
| ① 点「20 元内怎么搭？」→ 加入购物车 → 店主改菜单，把鱼籽面调到 19 元、卤蛋设为售罄 → 核对下单 | 明细显示 18 → 19 元、卤蛋缺货。原合计 20 元，更新后 19 元。更新购物车**不会**提交，仍需顾客确认。 | 老板临时改价，不能让顾客糊里糊涂按新价成交。 |
| ② 确认下单，在后厨找红框 A027，依次点「开始做」「出餐」「确认取餐」 | 顾客页用同一取餐号显示进度。切换「按菜品」看总份数，回「按订单」看桌号和每碗口味。 | 师傅能一锅煮几份，但打包与忌口要逐单核对。 |
| ③ 进「记账备料」，把总销量改成 82，再切晴天 | 原有 76 碗，只补 6 碗。天气从小雨改晴，库存 3.5 kg 时，建议采购从 10 kg 变成 11.5 kg。 | 让店主看到数字依据，先核对再入账。 |
| ④ 在「评价回复」改写漏蛋的回复，试着不勾选就发送；在「老客复购」入会、订阅、退订并核销一次 | 审核前按钮锁定；入会后提醒仍关闭；退订后显示跳过；核销后同券按钮禁用。 | 回复、营销授权、扣券是三个不同决定。 |

**这份文件是交互样稿，不是参赛成品。** 点餐与后厨共用本页内存；语音转写、天气、评论和会员为独立示例，刷新清空。没有真实扫码、跨设备通信、模型推理、平台发送、支付或后台记账。GitHub 链接需联网；「完整回评台」依赖工作区同级的「评价回复助手」文件夹。未修改该项目。

<a id="github"></a>
## GitHub 调研：从哪些页面学什么

优先选能看见实际画面或找到交互实现的项目。以下核对了公开截图、README、部分组件与测试源码，未部署这些系统。样稿独立绘制图形、编写交互，未复制第三方代码、品牌素材或截图。许可证列为仓库所示信息，不代表所有素材均可直接复用。

### 如果只看三个参考

| 先看这里 | 有用的细节 | 陶仙居怎么改 |
|---|---|---|
| **1 · [TavoloFlow](https://github.com/lorenzoyang/TavoloFlow)**　[中文双端图](https://github.com/lorenzoyang/TavoloFlow/blob/main/docs/images/hero-zh.webp) · [菜单、辣度、购物车](https://github.com/lorenzoyang/TavoloFlow/blob/main/docs/images/guest-zh.webp) · [中文说明](https://github.com/lorenzoyang/TavoloFlow/blob/main/README.zh-CN.md) | 演示店恰好是拉面店。手机显示桌号和菜单，厨房可按菜品或订单看；规格页明确必选项和合计。 | **主参考**。扫码直达本桌，不把开桌、入桌码、传菜、结账四套动作搬给两三人面馆。风险桌码可由店主暂停。AGPL-3.0。 |
| **2 · [FloCafe](https://github.com/FreeOpenSourcePOS/FloCafe)**　[厨房分栏实图](https://github.com/FreeOpenSourcePOS/FloCafe/blob/main/docs/assets/showcase/kds-kanban.poster.jpg) | 四个状态分栏，单号在上方，堂食或外带有文字标记，备注单独突出。 | 留待制作、制作中、待取餐三栏；已取餐收进历史。短号、大字、每票一个主按钮，禁止截断口味。不引入整套桌面收银。MIT。 |
| **3 · [BiteFlow](https://github.com/initysl/biteflow)**　[后厨动作](https://github.com/initysl/biteflow/blob/main/src/features/staff/KitchenPage.tsx) · [店主售罄](https://github.com/initysl/biteflow/blob/main/src/features/staff/MenuAdminPage.tsx) · [双端测试](https://github.com/initysl/biteflow/blob/main/e2e/service.spec.ts) | 有排队计时、状态推进、反向操作和售罄开关。测试分别打开店员与顾客浏览器环境。 | **开发验收参考**。售罄失败还原开关；调价后旧购物车二次确认；双端验收用独立会话。仓库未识别到独立许可证，仅参考交互。 |

### 专项页面，比整套系统更值得借鉴

| 订单 | 可直接看的项目与页面 | 取舍 |
|---|---|---|
| #17 规格选择 | [Mixue Campus · H5 截图索引](https://github.com/Xie-Fantasy/mixue-campus-uniapp/blob/main/docs/screenshots/README.md) · [规格页](https://github.com/Xie-Fantasy/mixue-campus-uniapp/blob/main/docs/screenshots/product.png) · [购物车](https://github.com/Xie-Fantasy/mixue-campus-uniapp/blob/main/docs/screenshots/cart.png) | 温度、糖度、加料换成辣度、葱花、加蛋，常规碗直接点＋。前端演示不等于微信真机；[MIT 不含第三方品牌与照片](https://github.com/Xie-Fantasy/mixue-campus-uniapp/blob/main/THIRD_PARTY_NOTICES.md)。 |
| #18 语音 | [Cent · 录音组件](https://github.com/glink25/Cent/blob/af029efd906e69f9c891f0d277033c38fa79cf9b/apps/cent/src/components/add-button/voice-form.tsx#L28-L105) | 借“正在听 → 解析 → 回显文字”。餐馆再加销售和进货分行、重复提示。[CC BY-NC-SA 4.0](https://github.com/glink25/Cent/blob/main/LICENSE)，仅看交互。 |
| #18 备料 | [WasteLess · 手机图](https://github.com/ArdaVAROL/restaurant-waste-forecast/blob/main/docs/screenshots/dashboard-mobile.png) · [人工调整逻辑](https://github.com/ArdaVAROL/restaurant-waste-forecast/blob/main/apps/web/components/dashboard-shell.tsx#L107-L127)（MIT）；[Ladle · 备料](https://github.com/rohitguta2432/ladle/blob/main/web/src/components/PrepTable.tsx) / [补货表](https://github.com/rohitguta2432/ladle/blob/main/web/src/components/OrderTable.tsx)（Apache-2.0） | 前者可调整预测并给理由，后者把备量和采购分开。小店首屏只放“备几碗、还缺几斤”，详细计算点开再看。 |
| #19 审核 | [Jolly Roger · 餐厅评价审核流程](https://github.com/Phoenix-Victra/jolly-roger-review-bot#readme) | 学它把需人工处理的评价单列，并区分草稿、批准、发布结果。它对接 Google，不代表能发国内外卖回复。未识别独立许可，沿用[本地回评台](../评价回复助手/README.md)。 |
| #21 卡券 | DineNova [顾客券包](https://github.com/jiangshang-dev/dinenova-uniapp/blob/89de5fa62a38d8ed907e0098bd2c5a95f3d13baf/pages/my-coupon/index.vue) · [积分明细](https://github.com/jiangshang-dev/dinenova-uniapp/blob/89de5fa62a38d8ed907e0098bd2c5a95f3d13baf/pages/points/detail.vue)（Apache-2.0）· [商家核销页](https://github.com/jiangshang-dev/dinenova-admin-uniapp/blob/0351735eb9563ba3624ce5876c1d57f091780352/pages/coupon/confirm.vue#L1-L66)（MIT） | 顾客区分可用、已用、过期；店主扫码或手输，先查再核销。另做自愿入会、单独订阅、退订拦截及可复算复购率。 |

## 正式版前端：一个品牌，三个入口

**同屏只用于讲解。** 真正交付时，扫桌码的顾客只看菜单和本单进度，厨房平板只看餐票；店主登录后才能改价格、看账或回评。三端沿用已有回评台的红色陶印、深青、米白和面碗插画。点单页有食欲，厨房页去掉装饰，店主页先处理待办。

### A · 顾客手机｜进来就能点

- 桌码带出桌号，顶端可切堂食或打包。首屏是招牌面、价格和加号，没有选店、会员弹窗和强制聊天。常规碗 **加一份 → 核对下单 → 确认**。长菜单再加吸顶分类。
- 选口味从底部展开；两碗相同面、不同忌口必须分行。底栏始终显示份数、金额和下一步。大字版隐藏非必要图片，主要触点至少 44 × 44 px，并请长者独立试点。
- “20 元内怎么搭？”只从在售菜单挑。模型可以理解预算和口味，程序核价；无法确认配料就请问店员。问答失败仍能手动点。提交中锁按钮；断线显示“正在确认是否收到”，用原请求号查单，不重新发一份。
- 下单后先显示取餐号和进度，入会入口在下方；未入会也能取餐。厨房屏实际回执到达前，不显示“后厨已收到”。

### B · 后厨平板｜这一锅煮几碗，下一份给谁

- 默认早单在前。每张票依次看 **取餐号 → 桌号/打包 → 数量与菜名 → 忌口 → 开始做/出餐**。新票响一次，可静音；超时显示已等分钟和文字，不能只靠颜色。
- 厨房按菜品合计煮面量，按订单核对每碗要求后出餐。错点可撤回到上一状态并记录原因。断网显示最后同步时间，恢复后按订单号补漏、去重。
- 店主菜单页区分即时售罄和显式保存价格。已提交订单保留成交价；购物车按最新菜单重算并让顾客确认。服务端最后校验，前端只展示。

### C · 店主手机｜忙时处理异常，收摊看账

| 时间 | 默认呈现 | 关键规则 |
|---|---|---|
| 午高峰 | 售罄快捷入口、待做单数、紧急差评 | 点待办直达对应动作，不让店主逐层找菜单。 |
| 午后 | 差评优先；左侧原文，右侧草稿，手机上下排列 | 复用原回评台。先脱敏再拟稿；禁止生成顾客假评价。店主改字后旧批准作废，提交成功依赖平台回执；样稿只模拟。 |
| 收摊 | 录音、原话、销售和采购草稿、日周报 | “一共卖 80”核对已记 76 后只补 4；“另外卖 4”是增量。日期、单价或单位有歧义就追问。已结单按当时单价记，退款单独冲销。账本只归店主账户。 |
| 备料 | 推荐份数、扣库存后采购量、调整原因 | 近四个同星期日均 100 碗 × 示例小雨系数 0.9 = 90 碗。每碗 150 g，减现存 3.5 kg，需买 10 kg。系数不是实测；没天气时不修正，库存够则采购为零。 |
| 老客再来 | 会员积分流水、生日券、提醒授权、复购率 | 入会不默认订阅；按渠道单独同意，退订一步完成，发送前再查授权。示例规则：每实付满 1 元积 1 分，全退冲回；同笔订单不重复积分，同券不得二次核销。 |

复购率建议按**近 30 天至少两笔有效消费的会员人数 ÷ 同期至少一笔有效消费的会员人数**计算。取消、全退不计；分母为零显示“暂无消费会员”。点指标可看去重明细，示例为 7 ÷ 20 = 35%，不是 7 ÷ 27 笔。

<a id="tests"></a>
## 开发次序与验收证据

**先核对已有 #19，开发主线从 #17 开始。** 一个轻量 Web 服务配手机 H5、平板页、店主页即可。订单金额按分存储；菜单变更及餐票由服务端推送，断线补查。共用订单号与菜品编号，厨房不读账本，顾客不读其他订单。支付、连锁门店、打印机接入、营销群发不进首版。

| 顺序 | 交付切片 | 现场验证与留证 |
|---|---|---|
| 并行 · #19 / 40 分 | 原回评台独立保留，先确认模拟发送口径 | 50 条模拟评价至少 45 条正确；加入新差评有提醒，核对针对性、隐私拦截、取消和确认。内置集与新题分开计。 |
| 1 · #17 / 80 分 | 真机扫码 → 点单 → 独立厨房屏 → 取餐号；补店主菜单 | 从扫码开始计时，到厨房实际出现该单 ≤ 60 秒。查同菜不同口味、改价、售罄、重复点击、掉线和老年人试用。录下两端同一单号与时间。 |
| 2 · #18 / 60 分 | 30 天模拟流水 → 麦克风录入 → 日周报 → 天气备料 | 用 10 句实际语音，至少 9 句准确。保留原话、结构化字段、纠错前结果；日报和周报与原始流水独立求和比对。预设转写不算语音测试。 |
| 3 · #21 / 60 分 | 模拟会员 → 积分 → 生日券 → 提醒与复购 | 入会和退订各一步；未授权、退订后均零发送。做一笔核销、一次重复核销、一次退款，逐笔核算积分与复购。 |

验收口径来自《SAIG 比赛订单手册：34 道真实需求》T03 订单卡。四单分别准备可运行链接或仓库、一页说明、5 张实际截图、5 分钟演示；**不把同屏提案当作真实联调证明**。#20 海报和图文归设计印刷工坊，只共享已核对菜单。

**开发前向 T03 确认两件事：** ① #17 能否用店内局域网网页和后厨屏消息验收；② #19 的人工确认后模拟发送、#21 的站内提醒能否作为演示渠道。若要求外部实发，先落实测试账号和授权，再排联调。

