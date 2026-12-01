---
title: "PrintEase 印易：从上传文件到商户打印"
published: 2026-10-18
updated: 2026-12-01
author: 翻糖-CK
description: "顺着一笔混合打印订单，看小程序怎样交文件、后端怎样算钱，以及门店电脑断网后凭什么决定要不要重印。"
permalink: /blog/printease/
category: 项目复盘
tags: [PrintEase, uni-app, NestJS, Python]
image: /assets/images/printease-paper.webp
pinned: true
---

假设有人发来两份文件：一份五页的 PDF 讲义，要双面印两份；另一份是 Excel 报名表，只要单面一份。如果是在柜台，店员会先打开表格，看最后一列有没有被挤到下一页，再问清楚每份印几张。搬到线上之后，这几个动作分散在小程序、服务器和门店电脑上。PrintEase 要做的，就是让店员接到单时，拿到的文件、收的钱和机器执行的参数都能对上。

## 六个工程怎样接成一家打印店

读这张图可以从蓝色的入口开始，沿着订单看谁接手下一步。绿色是业务后端，紫色是数据，黄色负责文件转换，玫红色负责收款，橙色是门店执行。后面的图沿用这套颜色。

```mermaid
---
config:
  flowchart:
    curve: step
    nodeSpacing: 64
    rankSpacing: 76
    diagramPadding: 24
---
flowchart TD
    App["微信小程序 · uni-app"]:::client --> API["业务后端 · NestJS"]:::api
    Admin["运营后台 · Vue"]:::client --> API
    Store["门店打印客户端"]:::shop --> API
    API --> DB["MySQL · Redis"]:::data
    API --> Convert["convert2api · 文档转换"]:::convert
    API --> Pay["mpay · 支付服务"]:::pay
    Store --> Printer["Windows 打印机"]:::shop
    classDef client fill:#193b51,stroke:#76c9ef,color:#fff,stroke-width:2px
    classDef api fill:#15443c,stroke:#72ceaf,color:#fff,stroke-width:2px
    classDef data fill:#363154,stroke:#b6a3eb,color:#fff,stroke-width:2px
    classDef convert fill:#513d1b,stroke:#edbf66,color:#fff,stroke-width:2px
    classDef pay fill:#522c43,stroke:#eaa1c5,color:#fff,stroke-width:2px
    classDef shop fill:#50322a,stroke:#f0a084,color:#fff,stroke-width:2px
```

| 工程 | 谁在用 | 在这一单里做什么 |
| --- | --- | --- |
| `PrintEase-uniapp` | 顾客、商户 | 顾客上传、选打印参数、付款和查单；商户在接单大厅接活，处理配送并上传完成图片。 |
| `PrintEase-admin` | 运营人员 | 从工作台进入订单、商户、用户、调度、收入和系统设置页面，查一笔单发生在哪个环节。 |
| `PrintEase-backend` | 各端共用 | NestJS 处理身份、文件归属、转换对接、报价、支付确认、接单、打印调度和配送。 |
| `convert2api` | 后端和转换节点 | FastAPI 接任务，持久化队列留住任务，Windows Worker 调 WPS，把 Office 文档转换成 PDF。 |
| `mpay` | 收银台与业务后端 | ThinkPHP 应用创建渠道交易、展示收银台、通知支付结果，实际收款方式取决于所配置的渠道。 |
| `PrintEase-dispatch` | 店里的 Windows 电脑 | Python/Tkinter 客户端认领任务、下载文件、选打印机并上报结果。客户端与商户使用的小程序各有职责。 |

## 文件先过哪几关

讲义已经是 PDF，可以直接统计页数。报名表要经过一次排版。小程序先分片上传，后端合并后计算 SHA-256。相同内容可以复用物理文件和已有转换结果，但每个用户都有自己的文件记录，后续下单仍要检查归属。分片解决的是单次请求太大的问题；当前上传会话的重启续传、两端整文件读取的内存占用，还有优化空间。

```mermaid
---
config:
  flowchart:
    curve: step
    nodeSpacing: 64
    rankSpacing: 76
    diagramPadding: 24
---
flowchart TD
    Upload["小程序 · 分片上传"]:::client --> File["后端 · 合并并识别文件"]:::api
    File --> PDF["已有 PDF"]:::data
    File --> Queue["Office 文档进入转换队列"]:::convert
    Queue --> Worker["Windows Worker · WPS 排版"]:::convert
    Worker --> Result["上传 PDF 与转换结果"]:::convert
    Result --> Check["后端 · 检查产物与页数"]:::api
    PDF --> Check
    Check --> Ready["小程序 · 开放页码选择"]:::client
    classDef client fill:#193b51,stroke:#76c9ef,color:#fff,stroke-width:2px
    classDef api fill:#15443c,stroke:#72ceaf,color:#fff,stroke-width:2px
    classDef data fill:#363154,stroke:#b6a3eb,color:#fff,stroke-width:2px
    classDef convert fill:#513d1b,stroke:#edbf66,color:#fff,stroke-width:2px
```

这里有两台很容易混淆的 Windows 机器。转换机需要 WPS 的交互会话，负责把表格排成固定页面；门店电脑要装好对应型号的打印机驱动，负责把 PDF 打到纸上。转换任务写进 MySQL，Worker 通过租约领取并维持心跳，回传产物时还要校验文件大小、摘要和 PDF 页数。小程序轮询文件状态，转换进度条可以估算，能否下单要等服务端结果。

转换工程里还有两个单文件命令行程序。`office2pdf.exe` 会分析页数和覆盖率；`converter.exe` 保留兼容接口，读取实际页数并返回固定覆盖率。演示表格时，我更关心转换后的第一页和最后一页：总页数对了，仍可能有一列被单独挤到另一张纸上。

## 一笔订单，按两份文件算钱

顾客给讲义设置“五页、双面、两份”，给报名表设置“单面、一份”。按现有计价规则，讲义每份占三个双面计费单位，两份一共六个；最后一页背面空白也占一张纸。报名表按转换后的分页和自己的参数另算。订单明细保留每份文件的页码范围、颜色、单双面和份数，后端按价格配置重算，再汇总成订单金额。当前建单仍会读取客户端提交的页数和范围，把它们与实际产物逐页核对，是这条链路值得补的一项校验。

```mermaid
---
config:
  flowchart:
    curve: step
    nodeSpacing: 64
    rankSpacing: 76
    diagramPadding: 24
---
flowchart TD
    Param["小程序 · 逐文件选择参数"]:::client --> Order["后端 · 验证归属并计算总额"]:::api
    Order --> Trade["mpay · 创建或复用交易"]:::pay
    Trade --> Cash["小程序 WebView · 打开收银台"]:::client
    Cash --> Query["用户返回 · 请求查单"]:::client
    Trade --> Notify["支付渠道 · 结果通知"]:::pay
    Query --> Confirm["后端 · 核实支付结果"]:::api
    Notify --> Confirm
    Confirm --> Paid["更新订单支付记录"]:::data
    classDef client fill:#193b51,stroke:#76c9ef,color:#fff,stroke-width:2px
    classDef api fill:#15443c,stroke:#72ceaf,color:#fff,stroke-width:2px
    classDef data fill:#363154,stroke:#b6a3eb,color:#fff,stroke-width:2px
    classDef pay fill:#522c43,stroke:#eaa1c5,color:#fff,stroke-width:2px
```

小程序里的“我已支付”按钮会发起查询。服务端可以收到异步通知，也可以主动查单，这两条路最后要落到同一笔交易。用户关掉收银台再回来，仍有效的待支付交易可以复用。支付回调后的部分处理目前在进程内完成，进程中断后怎样补齐通知，是生产验收时要单独走一遍的场景。

## 商户接单以后，谁能决定重印

商户在小程序确认接单，后端锁住订单并生成打印任务。店里的客户端带商户凭据和稳定的节点 UUID 来认领，再下载 PDF。界面用 Tkinter，网络请求用 aiohttp，本地任务状态写 SQLite。pywin32 能查本机打印机，实际提交 PDF 交给 SumatraPDF 和驱动。商户接到订单、电脑领到任务和打印工具返回成功，是三个不同的时刻。

```mermaid
---
config:
  flowchart:
    curve: step
    nodeSpacing: 64
    rankSpacing: 76
    diagramPadding: 24
---
flowchart TD
    Accept["商户小程序 · 接单"]:::client --> Task["后端 · 创建打印任务"]:::api
    Task --> Claim["门店节点 · 认领并下载"]:::shop
    Claim --> Journal["SQLite · 记录提交状态"]:::data
    Journal --> Print["SumatraPDF · 逐份打印"]:::shop
    Print --> Success["工具返回成功"]:::shop
    Print --> Unknown["提交中断 · 店员核对"]:::shop
    Success --> Pending["SQLite · report_pending"]:::data
    Pending --> Report["后端 · 接收完成回报"]:::api
    classDef client fill:#193b51,stroke:#76c9ef,color:#fff,stroke-width:2px
    classDef api fill:#15443c,stroke:#72ceaf,color:#fff,stroke-width:2px
    classDef data fill:#363154,stroke:#b6a3eb,color:#fff,stroke-width:2px
    classDef shop fill:#50322a,stroke:#f0a084,color:#fff,stroke-width:2px
```

这套设计最能说明问题的地方，是讲义第二份刚进队列，店里就断电。恢复后如果把整笔单从头再发，顾客可能会收到三份讲义。如果 SQLite 已经记下 `report_pending`，程序可以只补发完成结果。如果断电发生在提交过程中，本地记录无法确定驱动收到了几份，任务会暂停，留给店员对照队列和纸张。两个分支的处理方式不同，差别就在断电前最后一条可靠记录。

配送是接下来的一段。用户下单时填配送信息，商户端查看已接订单、处理配送并上传完成图片。运营人员可以从后台查看订单和调度情况。顾客问“我的材料到哪儿了”，排查时先看支付是否确认，再看商户是否接单、节点是否领活、打印结果是否回报，最后才是配送交付。

## 部署时，数据放在哪里

工程根目录通过 Git 子模块组织六个应用，联合部署入口是 `start-printease-docker.ps1`。业务后端和反向代理、共享数据库、转换 API 和支付服务各有部署配置。共享 MySQL 实例可以承载不同服务的库，支付使用独立库和账号；转换服务也有自己的任务表和产物存储。后端另接 Redis，订单模块包含缓存和定时任务。账号、证书和各端地址通过部署环境提供。

| 查什么 | 去哪里看 |
| --- | --- |
| 谁上传的、这一单多少钱、哪家店接的 | 业务后端的文件记录、订单明细和调度记录 |
| 哪份文档还在等待 WPS、哪一个 PDF 已经转好 | 转换 API 的任务队列、Worker 记录和 PDF 产物 |
| 钱是否收到、订单是否同步了结果 | mpay 的交易记录与业务后端的订单支付记录 |
| 驱动收到任务后有没有断网、是否还欠一次回报 | 门店客户端 SQLite、任务日志、Windows 打印队列 |
| 最后一份有没有出纸、配送是否完成 | 门店实物核对、商户端配送记录与完成图片 |

## 怎样把项目演示完整

我会把同一笔订单留在三个窗口里：左边看小程序，中间看后台订单，右边看门店客户端。先上传五页讲义和一张容易跨页的表格，等表格转换完，对照原表检查分页。接着给两份文件选不同参数，用讲义的六个计费单位核对报价。打开收银台，再回到订单页，观察服务端确认交易后状态怎样变化。

后半段换到商户端接单，观察节点认领和逐份提交。最值得演示的是打印工具成功返回后暂时断网：记下本地任务，再恢复网络，看完成结果能否补报、队列是否多出一份。最后由商户登记交付。软件日志能核对流程，版式要看转换产物，支付要看渠道记录，纸张还得在机器旁清点。这样，六个工程就落到了同一笔可以从头追到尾的订单上。
