<div align="center">

# 🌱 智慧农业大棚数字孪生可视化平台

**Greenhouse Web · 智慧大棚 Web 上位机 / 可视化大屏**

面向 STC8G2K64S4 智慧大棚的纯前端 Web 平台：MQTT 实时监控 · 远程控制 · 阈值配置 · 告警决策 · 多节点 3D 仿真

![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![ECharts](https://img.shields.io/badge/ECharts-5.x-AA344D?logo=apacheecharts&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r128-000000?logo=threedotjs&logoColor=white)
![MQTT](https://img.shields.io/badge/MQTT-3.1.1%20over%20WebSocket-660066?logo=mqtt&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-3DA639?logo=opensourceinitiative&logoColor=white)

</div>

> 本仓库是「智慧大棚物联网系统」毕业设计项目的 **Web 可视化上位机**（数字孪生大屏）。
> 整套系统由 **STC8G2K64S4 主控固件 + 微信小程序 + Web 可视化平台 + 小智语音 MCP 桥接** 组成，本仓库仅包含 Web 端；
> 页面通过 **MQTT over WebSocket** 接入主控上报的数据，**无硬件时自动进入内置演示模式**，所有图表、告警、控制与 3D 场景均可离线体验。

---

## 📖 目录

- [项目简介](#-项目简介)
- [界面预览](#-界面预览)
- [功能特性](#-功能特性)
- [系统架构](#-系统架构)
- [MQTT 通信协议](#-mqtt-通信协议)
- [自动控制与告警规则](#-自动控制与告警规则)
- [多节点 3D 仿真场景](#-多节点-3d-仿真场景)
- [技术栈](#-技术栈)
- [目录结构](#-目录结构)
- [快速开始](#-快速开始)
- [部署与公网访问](#-部署与公网访问)
- [安全与隐私](#-安全与隐私)
- [与硬件 / 固件的对应关系](#-与硬件--固件的对应关系)
- [二次开发指南](#-二次开发指南)
- [Roadmap](#-roadmap)
- [License](#-license)

---

## 🌿 项目简介

智慧大棚以 **STC8G2K64S4** 单片机为主控，采集棚内空气温湿度、光照、CO₂ / TVOC / 甲醛 / VOC / AQI、土壤湿度、水箱水位共 **10 路环境数据**，驱动水泵、风扇、加热棒、补光灯、遮阳卷帘 **5 类执行器**，并通过 **ESP-01S（AT 固件）** 将状态以 MQTT 协议每 2 秒上报云端。

本仓库的 Web 平台就是这套系统的「驾驶舱」：在浏览器里实时看到大棚状态、远程下发控制指令、在线修改控制阈值与 WiFi 配网，还能在**没有硬件**的情况下，用内置的**多节点 3D 仿真场景**完整演示整套自动控制流程。

### 整套系统组成

| 组成部分 | 技术栈 | 职责 | 是否在本仓库 |
|---|---|------|---|
| 主控固件 | STC8G2K64S4 · Keil C51 | 传感器采集、执行器驱动、带滞回的自动控制、ESP-01S AT 状态机、串口屏 / 蓝牙 / 触摸交互 | — |
| **Web 可视化平台** | 原生 HTML / CSS / JS · ECharts · Three.js | 实时监控、设备控制、阈值读写、告警中心、智能决策、数据分析、3D 仿真 | ✅ |
| 微信小程序 | 微信小程序原生 | BLE 直连 + MQTT 云端双通道、WiFi 配网、移动端控制 | — |
| 小智语音桥接 | Python · MCP · paho-mqtt | 把「小智」语音助手的工具调用翻译成 MQTT 控制指令 | — |

### 硬件一览（主控侧）

| 类别 | 器件 | 说明 |
|---|---|---|
| 主控 | STC8G2K64S4 | 51 内核，IRC 11.0592 MHz，64 KB Flash |
| 联网 | ESP-01S | AT 固件，UART 9600，MQTT over TCP 1883 |
| 温湿度 | SHT30 | 软件 I²C（0x44） |
| 光照 | BH1750 | 软件 I²C（0x23） |
| 空气质量 | 4MZ-HH 四合一 | 软串口 Modbus-RTU：CO₂ / TVOC / 甲醛 / VOC / AQI |
| 土壤湿度 | YL-69 | ADC 通道 8 |
| 水位 | M03 | ADC 通道 9（到达阈值即 100%） |
| 时钟 | DS1302 | 掉电走时，支持 `TIME` 校时 |
| 执行器 | 3 路继电器 + WS2812 + SG90 | 水泵 / 风扇 / 加热棒；16 颗灯珠补光；舵机卷帘 |
| 交互 | 淘晶驰串口屏、BT04-A 蓝牙、TTP23 触摸、无源蜂鸣器 | 本地控制与告警 |

---

## 🖼️ 界面预览

> 以下均为**演示模式**截图，数据由前端仿真生成，不含任何真实设备信息。

| 总览驾驶舱 | 多节点 3D 仿真场景 |
|---|---|
| ![总览驾驶舱](docs/screenshots/dashboard.png) | ![多节点 3D 仿真场景](docs/screenshots/scene3d.png) |

| 设备控制 | 数据分析 |
|---|---|
| ![设备控制](docs/screenshots/control.png) | ![数据分析](docs/screenshots/analysis.png) |

<details>
<summary>展开更多界面（环境监测 / 告警中心 / 智能决策 / 系统设置）</summary>

| 环境监测 | 告警中心 |
|---|---|
| ![环境监测](docs/screenshots/env.png) | ![告警中心](docs/screenshots/alarm.png) |

| 智能决策 | 系统设置 |
|---|---|
| ![智能决策](docs/screenshots/decision.png) | ![系统设置](docs/screenshots/system.png) |

</details>

---

## ✨ 功能特性

### 🖥️ 总览驾驶舱
- 关键指标卡：空气温湿度、土壤湿度、水箱水位、光照、CO₂、AQI 等 10 路指标，带阈值高亮与迷你趋势线
- **2D 大棚剖面数字孪生**（SVG）：实时驱动水流、风扇旋转、补光灯、加热棒、卷帘开合、蜂鸣告警等动画，支持「3D / 热力 / 标注 / 全屏」切换
- 温湿度实时趋势、逐时光照柱状图、空气质量雷达、设备运行占比、实时告警、智能建议、指令日志
- 快捷控制：水泵 / 风扇 / 加热棒 / 补光灯开关、补光亮度与卷帘开度滑块、自动 / 手动模式、一键通风 / 一键补光

### 🌡️ 环境监测
- 10 路指标趋势对比（近 2 小时 / 6 小时 / 24 小时）
- 空气四合一仪表盘（CO₂ / TVOC / 甲醛 / VOC / AQI 评分 0~100）
- 传感器点位详情、数据健康度、土壤湿度与水位对比

### 🎛️ 设备控制
- 设备卡片：水泵、风扇、加热棒、补光灯、卷帘，点击即下发指令并等待设备回执
- 补光灯亮度 `LIGHT,0~100`、卷帘开度 `CURTAIN,0~100` 无级调节
- 自动 / 手动模式切换；场景一键操作：通风、补光、展开卷帘、全部关闭
- **12 项控制阈值在线读写**：`TEMP / HUMI / SOIL / WATER / LIGHT / HEAT` 各上下限，支持「读取设备参数 → 修改 → 保存」与恢复默认
- 指令日志：每条指令的下发、回执与超时状态一目了然

### 📊 数据分析
- 单指标趋势分析（温度 / 湿度 / 土壤 / 水位 / 光照 / CO₂ / AQI / TVOC / 甲醛 / VOC）
- 统计摘要（最大 / 最小 / 平均 / 标准差 / 越限次数）
- 光照-温度关联图、数值分布直方图、环境适宜度雷达
- 历史数据按来源筛选（实时 / 演示），支持 **CSV / JSON 导出**，最多保留 1800 个历史采样点

### 🚨 告警中心
- 12 条告警规则：温度过高 / 过低、湿度过高 / 过低、土壤缺水 / 过湿、水位过低 / 达上限、光照不足 / 过强、AQI 异常、CO₂ 偏高
- 三级告警（严重 / 重要 / 一般），带**消抖**（连续命中 3 次触发、连续恢复 4 次解除）避免读数抖动刷屏
- 告警确认、清除、统计图表（等级占比、类型分布、时段趋势），支持一键执行建议动作

### 🧠 智能决策
- 环境适宜度评分（0~100 分）与分项雷达
- 基于当前读数与阈值的规则建议（如「温度偏高 → 开启风扇」「土壤偏干 → 开启水泵」），支持一键执行
- 每条建议附带当前值、阈值与原因说明

### ⚙️ 系统设置
- **云端 MQTT 接入**：Broker 地址、WebSocket 端口、路径、用户名、密码、三个主题均可配置，保存并连接 / 断开 / 重连
- **WiFi 配网**：扫描周边 2.4 GHz 热点、下发 `WIFI,ssid,pass`、回读状态与失败回滚，支持 WiFi 历史
- 时间同步（`TIME` 指令校时）、固件版本查询（`VER`）、参数同步（`PARAM`）、指令终端（手动发送任意命令）
- 演示模式开关：无设备时使用内置模型驱动全部界面

### 🧊 多节点 3D 仿真场景（`scene3d.html`）
- 基于 **Three.js r128**（本地化，不依赖 CDN）的等轴测大棚场景
- **8 个传感节点 + 1 个主控网关** 按「该测哪里就挂哪里」布置，标签实时显示读数与状态色
- 执行器可视化：滴灌水流与水滴粒子、风扇旋转、加热棒红热与气泡、补光灯条与光晕、棚顶遮阳卷帘
- 昼夜节律与动力学仿真：棚外温湿度 / 光照 / 风速 → 棚内温室效应、蒸散、滴灌、加热、补光、水泵耗水
- **6 个演示场景自动循环**（清晨 → 正午高温 → 傍晚补光 → 夜间低温 → 缺水灌溉 → 水位告警），也可单场景播放
- 「接入实机」模式：只读订阅 `dev/greenhouse/status`，把真实主控数据映射到对应节点

---

## 🏗️ 系统架构

```mermaid
flowchart LR
  subgraph FIELD["现场层（大棚）"]
    S1["SHT30 温湿度"]
    S2["BH1750 光照"]
    S3["4MZ-HH 四合一气体"]
    S4["YL-69 土壤湿度"]
    S5["M03 水位"]
    S6["DS1302 RTC"]
    MCU["STC8G2K64S4 主控<br/>采集 · 自动控制 · 命令解析"]
    ACT["执行器<br/>水泵 / 风扇 / 加热棒 / 补光 / 卷帘"]
    HMI["淘晶驰串口屏"]
    BT["BT04-A 蓝牙"]
    ESP["ESP-01S（AT 固件）"]
    S1 --> MCU
    S2 --> MCU
    S3 --> MCU
    S4 --> MCU
    S5 --> MCU
    S6 --> MCU
    MCU --> ACT
    MCU <--> HMI
    MCU <--> BT
    MCU <--> ESP
  end
  subgraph CLOUD["云端"]
    MQ["EMQX Broker<br/>TCP 1883 / WebSocket 8083"]
  end
  subgraph APPS["应用层"]
    WEB["Web 可视化平台（本仓库）"]
    WX["微信小程序"]
    XZ["小智语音 MCP 桥接"]
  end
  ESP <-->|"MQTT TCP 1883"| MQ
  MQ <-->|"MQTT over WebSocket 8083"| WEB
  MQ <--> WX
  MQ <--> XZ
```

**数据链路说明**

```mermaid
sequenceDiagram
  autonumber
  participant U as Web 平台
  participant M as EMQX Broker
  participant E as ESP-01S
  participant C as STC8G 主控
  Note over C,E: 设备每 2 秒主动上报一次状态
  C->>E: 串口发送 key=value 状态串
  E->>M: PUBLISH dev/greenhouse/status
  M-->>U: 下发 status
  U->>M: PUBLISH dev/greenhouse/cmd（如 PUMP,1）
  M-->>E: 下发 cmd
  E->>C: 串口透传命令
  C->>C: 解析并执行
  C->>E: 应答 OK / ERR
  E->>M: PUBLISH dev/greenhouse/reply
  M-->>U: 下发 reply（回执）
```

- 设备 → 云端：每 2 秒发布状态串；命令应答与查询结果（`VER` / `PARAM` / `WIFI?`）发布到 reply 主题
- Web → 设备：向 cmd 主题发布纯文本命令；`store.js` 的命令队列保证指令串行下发并等待回执（超时降级为「已下发未回执」提示）
- 断线重连：`mqtt-lite.js` 内置 3 秒自动重连与心跳保活，重连后自动重新订阅

---

## 📡 MQTT 通信协议

> 以下主题名、字段名与固件保持一致；命令**大小写不敏感**，分隔符支持 `,` `:` `=` 和空格。

### 主题

| 主题 | 方向 | 说明 |
|---|---|---|
| `dev/greenhouse/cmd` | Web / 小程序 / 小智 → 设备 | 下发控制命令（纯文本，payload 不要带双引号） |
| `dev/greenhouse/status` | 设备 → 云端 | 每 2 秒上报状态串（`temp=...` 开头） |
| `dev/greenhouse/reply` | 设备 → 云端 | 命令应答与查询结果（`OK` / `ERR,...` / `VER,...` / `PARAM,...` / `WIFI,...`） |

### 状态串字段

示例（数值为演示数据）：

```text
temp=26.8,humi=62,lux=3800,tvoc=1.2,co2=620,hcho=0.03,voc=0.4,aqi=34,soil=56,water=72,pump=0,fan=0,heat=0,light=2,lbri=2,lman=0,curtain=55,mode=AUTO,alarm=0
```

| 字段 | 含义 | 单位 / 取值 |
|---|---|---|
| `temp` / `humi` | 空气温度 / 湿度 | ℃ / %RH |
| `lux` | 棚内光照 | lx |
| `tvoc` / `hcho` / `voc` | TVOC / 甲醛 / VOC | mg/m³ |
| `co2` / `aqi` | CO₂ 浓度 / 空气质量指数 | ppm / 0~100 |
| `soil` / `water` | 土壤湿度 / 水箱水位 | % |
| `pump` / `fan` / `heat` | 水泵 / 风扇 / 加热棒 | 0 关 / 1 开 |
| `light` / `lbri` / `lman` | 补光灯开关 / 亮度 / 手动锁灯 | 0/1；0~100；0/1 |
| `curtain` | 遮阳卷帘开度 | 0 全关 ~ 100 全开 |
| `mode` | 自动 / 手动模式 | `AUTO` / `MANUAL` |
| `alarm` | 水位报警 | 0 正常 / 1 报警 |

> 传感器无效时字段值显示为 `--`，Web 端会显示为「--」并跳过统计。

### 命令

| 命令 | 说明 |
|---|---|
| `PUMP,1` / `PUMP,0` | 水泵开 / 关（自动切手动） |
| `FAN,1` / `FAN,0` | 风扇开 / 关 |
| `HEAT,1` / `HEAT,0` | 加热棒开 / 关 |
| `LIGHT,1` / `LIGHT,0` | 补光灯开 / 关 |
| `LIGHT,0~100` | 设置补光亮度（百分比） |
| `LIGHT,AUTO` | 补光交回光照自动控制 |
| `CURTAIN,0~100` | 卷帘开度；也支持 `OPEN` / `CLOSE` / `DEMO`（三档演示） |
| `MODE,AUTO` / `MODE,MANUAL` | 切换自动 / 手动模式 |
| `SET,KEY,VALUE` | 修改阈值，如 `SET,TEMP_HI,32` |
| `SAVE` / `DEFAULT` | 保存参数 / 恢复默认参数 |
| `STATUS` | 立即回一条完整状态串 |
| `VER` | 查询固件版本，回 `VER,GH-2026.12.28` |
| `PARAM` | 查询 12 项阈值，回 `PARAM,TEMP_HI=32,...` |
| `TIME` / `TIME 2026-12-28 19:58:00` | 读取 / 设置 DS1302 时间 |
| `WIFI,ssid,pass` | 修改 WiFi 并重连（也支持分块配网 `WIFIS` / `WIFIP` / `WIFIEND`） |
| `WIFI?` | 查询当前 WiFi 与连接状态，回 `WIFI,<ssid>,<state>,<fallback>` |

**应答格式**：成功 `OK`；参数错误 `ERR,ARG`；未知命令 `ERR,CMD`；WiFi 失败 `ERR,WIFI`；版本 `VER,...`；阈值 `PARAM,...`；WiFi 状态 `WIFI,<ssid>,<state>,<fallback>`（`state`：0 启动中 / 1 模块无应答 / 2 连 WiFi / 3 连 MQTT / 4 在线 / 5 WiFi 失败 / 6 MQTT 失败 / 7 重试中）。

---

## 🌡️ 自动控制与告警规则

### 默认阈值（可在「设备控制 → 自动控制阈值」在线修改）

| 指标 | 上限 | 下限 | 指标 | 上限 | 下限 |
|---|---|---|---|---|---|
| 空气温度 `TEMP` | 32 ℃ | 12 ℃ | 水箱水位 `WATER` | 95 % | 30 % |
| 空气湿度 `HUMI` | 80 % | 40 % | 光照 `LIGHT` | 20000 lx | 2000 lx |
| 土壤湿度 `SOIL` | 70 % | 45 % | 加热棒 `HEAT` | 22 ℃ | 14 ℃ |

### 自动控制逻辑（固件执行，带滞回）

| 对象 | 开启条件 | 关闭条件 |
|---|---|---|
| 风扇 | 温度 ≥ 上限，或湿度 ≥ 上限，或气体超标（CO₂ ≥ 1000 ppm / 甲醛 ≥ 0.10 mg/m³ / VOC ≥ 1.0 mg/m³ / AQI ≥ 100） | 温度 ≤ 下限，湿度 ≤ 上限 − 5%，气体全部回落（20% 回差） |
| 加热棒 | 温度 ≤ 加热下限 | 温度 ≥ 加热上限 |
| 水泵 | 土壤湿度 ≤ 下限 | 土壤湿度 ≥ 上限 |
| 补光灯 | 光照 ≤ 下限 | 光照 ≥ 上限 |
| 水位报警 | 水位到达传感器（100%） | 水位离开传感器（0%），蜂鸣器间歇报警 |

### Web 端告警与决策

- 告警规则 12 条，等级分为 `critical` / `major` / `minor`，规则与阈值实时联动（修改阈值后告警线同步变化）
- 消抖：连续命中 3 次才触发告警，连续恢复 4 次才自动解除
- 智能决策基于同一套阈值做规则推理，给出等级、原因与一键执行动作；**不是机器学习模型**
- 所有自动控制最终由主控固件执行，Web 端负责展示、下发与本地提醒（双保险）

---

## 🧊 多节点 3D 仿真场景

入口：主平台左侧导航 **「3D 场景」**，或直接打开 `greenhouse_web/scene3d.html`。

### 节点部署

| 节点 | 安装位置 | 测量对象 |
|---|---|---|
| `GW-01` 主控网关 | 入口控制柜（STC8G + ESP-01S） | 汇聚 8 个节点并经 MQTT 上云 |
| `TH-01` 空气温湿度 | 棚内中部 · 离地 1.6 m 百叶箱 | 空气温度 / 湿度 |
| `LX-01` 光照 | 冠层顶部 · 2.35 m 球罩 | 棚内光照 |
| `AQ-01` 空气质量 | 棚内中部 · 1.45 m | CO₂ / TVOC / 甲醛 / VOC / AQI |
| `SM-01 / 02 / 03` 土壤 | 1 / 2 / 3 号畦 · 埋深 20 cm 三针探头 | 土壤湿度 / 土温 |
| `WL-01` 水位水温 | 蓄水箱顶部 | 水位 / 水温 |
| `WX-01` 棚外气象站 | 西北角 3.1 m 立杆 | 外温 / 外湿 / 外光照 / 风速 |

### 演示脚本

| 场景 | 时间 | 演示内容 |
|---|---|---|
| 清晨 | 07:10 | 各节点正常，执行器全部待机 |
| 正午高温 | 13:30 | 温度、光照超上限 → 自动展开遮阳帘 + 启动风扇降温 |
| 傍晚补光 | 18:20 | 光照跌破 2000 lx → 补光灯自动开启 80% |
| 夜间低温 | 02:00 | 棚温跌破 12 ℃ → 加热棒启动，水温上升，告警解除 |
| 缺水灌溉 | 08:40 | 土壤跌破 45% → 水泵滴灌至 67% 停泵，水位下降 |
| 水位告警 | 08:40 | 水位 24% 低于下限 → 停泵保护并告警 |

- ▶ **自动演示**：6 个场景按 10~17 秒/段循环；时间流速 1× ≈ 1 仿真分钟/秒（24 分钟走完一天），可切 4× / 16×，空格暂停
- 交互：左键旋转 / 滚轮缩放 / 右键平移；点击节点列表、3D 标签或模型可聚焦并查看安装位置、传感类型、上报路径与分项读数
- 顶栏：仿真演示 / 接入实机、标签、链路、重置视角、面板、全屏、控制台

### URL 参数

| 参数 | 说明 | 示例 |
|---|---|---|
| `scene` | 直接进入场景：`morning` / `noon` / `dusk` / `night` / `dry` / `lowwater` / `auto` | `scene3d.html?scene=noon` |
| `warp` | 快进指定仿真秒数（0~120），用于截图 / 录屏 | `scene3d.html?scene=noon&warp=7` |
| `speed` | 初始倍速 `1` / `4` / `16` | `&speed=4` |
| `panels` / `labels` / `links` | 设为 `0` 隐藏面板 / 标签 / 数据链路 | `?panels=0&labels=0` |
| `mode` | `real` 直接进入实机接入模式 | `?mode=real` |
| `node` | 选中并聚焦某节点 | `&node=SM-01` |

### 实机接入

切换到「接入实机」后，通过 `MqttLite` 只读订阅 `dev/greenhouse/status`（配置读取主平台保存在浏览器 `localStorage` 中的 MQTT 设置）：
12 秒内收到 `temp=...` 状态串，就把 `GW-01 / TH-01 / LX-01 / AQ-01 / SM-02 / WL-01` 及水泵 / 风扇 / 加热 / 补光 / 遮阳状态映射为真实数据（标签带「实时」标记）；
`SM-01 / SM-03`、土壤温度、水温与 `WX-01` 仍为仿真推算；超时未上报则退回仿真并在顶部横幅提示。

---

## 🛠️ 技术栈

- **原生 HTML5 + CSS3 + JavaScript（ES5）**：无框架、无构建工具、无 npm 依赖，双击即可运行
- **[ECharts 5](https://echarts.apache.org/)**：本地化 `assets/js/echarts.min.js`，封装 17 类图表（趋势、柱状、雷达、仪表盘、环形图、直方图等）
- **[Three.js r128](https://threejs.org/) + OrbitControls**：本地化到 `assets/vendor/`，不依赖外网 CDN
- **`mqtt-lite.js`**：约 300 行自研 MQTT 3.1.1 over WebSocket 客户端，支持 CONNECT / CONNACK / SUBSCRIBE / PUBLISH（QoS 0）/ PINGREQ / DISCONNECT，断线自动重连、心跳保活，按页面协议自动选择 `ws://` 或 `wss://`
- **`scene.js`**：2D 大棚剖面数字孪生（SVG + CSS 动画）
- **localStorage 持久化**：MQTT 配置（`gh_web_cfg_v1`）、历史数据（`gh_web_hist_v1`）、告警（`gh_web_alarms_v1`）、WiFi 历史
- **内置演示模型**：无真实数据时自动生成昼夜曲线、告警与指令应答，便于离线演示与录屏

---

## 📁 目录结构

```text
.
├── README.md
├── LICENSE
├── docs/
│   └── screenshots/              # 界面预览截图
└── greenhouse_web/
    ├── index.html                # 主平台单页应用（7 个视图）
    ├── scene3d.html              # 多节点 3D 仿真场景
    └── assets/
        ├── css/
        │   ├── app.css           # 深色科技大屏主题与布局
        │   └── scene3d.css       # 3D 场景 HUD 样式
        ├── js/
        │   ├── store.js          # 数据仓库：MQTT 接入、解析、历史、告警、决策、命令队列
        │   ├── mqtt-lite.js      # 轻量 MQTT over WebSocket 客户端
        │   ├── charts.js         # ECharts 图表封装
        │   ├── scene.js          # 2D 大棚剖面数字孪生
        │   ├── scene3d.js        # 3D 场景、仿真引擎与实机映射
        │   ├── app.js            # 视图渲染与交互事件
        │   └── echarts.min.js    # ECharts 5（本地）
        └── vendor/
            ├── three.min.js      # Three.js r128（本地）
            └── OrbitControls.js
```

---

## 🚀 快速开始

### 1. 打开页面（任选一种）

```bash
# 方式 A：直接双击 greenhouse_web/index.html（file:// 可用，无需任何服务器）

# 方式 B：本地静态服务器
cd greenhouse_web
python -m http.server 8080
# 浏览器访问 http://localhost:8080
```

打开后如果还没配置 MQTT，约 3.6 秒后自动进入 **演示数据** 模式：总览、趋势、告警、控制、3D 场景全部可用，控制指令由内置演示模型应答。

### 2. 接入真实设备

1. 准备一个 MQTT Broker（EMQX / Mosquitto 等），开启 **WebSocket 监听**（EMQX 默认 `8083`，路径 `/mqtt`）
2. 打开 Web 平台 →「**系统设置 → 云端 MQTT 接入**」，填写：
   - Broker 地址（域名或 IP）、WebSocket 端口、路径
   - 用户名 / 密码（若 Broker 关闭了匿名访问）
   - 命令 / 状态 / 应答主题（默认 `dev/greenhouse/cmd`、`dev/greenhouse/status`、`dev/greenhouse/reply`）
3. 点击「**保存并连接**」，状态变为「已连接」且收到 `temp=...` 状态串后自动切换为实时数据
4. 设备端（固件 `config.h`）中的 `MQTT_HOST / MQTT_USER / MQTT_PASS` 与三个主题需与 Broker 一致
5. 连接信息只保存在**当前浏览器**的 `localStorage`，不会上传到任何服务器

### 3. 打开 3D 场景

点击左侧导航「**3D 场景**」或直接打开 `greenhouse_web/scene3d.html`；「接入实机」会复用主平台保存的 MQTT 配置。

### 常见问题

- **HTTPS 页面连不上 `ws://`**：浏览器禁止 HTTPS 页面发起明文 WebSocket，请为 Broker 开启 `wss://`（EMQX 8084）或使用反向代理 + 证书，页面会按 `location.protocol` 自动选择 `ws://` / `wss://`
- **连上 Broker 但收不到数据**：确认主题一致、设备在线、Broker ACL 允许订阅 `status` / `reply`；可在「系统设置 → 指令终端」发送 `STATUS` 验证
- **设备回执超时**：固件同一时刻只保留一个发布槽，短应答会排队发送；Web 端超时会提示「已下发未回执」，稍后自动刷新状态
- **页面中文乱码**：请用 UTF-8 编码保存 / 打开文件，不要用记事本另存为 ANSI

---

## 🌐 部署与公网访问

- 本项目是**纯静态站点**，可部署到 GitHub Pages、Vercel、Netlify、Nginx、对象存储等任意静态托管
- 建议部署后同时启用 HTTPS，并把 MQTT 接入改为 **WSS**（TLS 加密），避免明文传输
- EMQX 参考配置：
  - 监听器：`ws` 8083（`/mqtt`），生产建议 `wss` 8084（`/mqtt`）并配置证书
  - 认证：关闭匿名访问，使用强密码或客户端证书；为不同端（Web / 小程序 / 小智桥接）分配独立账号与 ACL
  - 主题 ACL 示例：Web 端允许 `dev/greenhouse/cmd` 发布、`status` / `reply` 订阅；设备端只允许 `cmd` 订阅、`status` / `reply` 发布
- 页面为纯前端，Broker 地址与账号由使用者在浏览器内填写，**部署到公网无需改动任何代码**

---

## 🔐 安全与隐私

本项目在开源时已做脱敏处理，仓库中**不包含**以下任何内容：

- ❌ 真实的 MQTT Broker 地址、端口、用户名、密码
- ❌ 小智 MCP 接入点地址与 Token
- ❌ WiFi 名称、密码、固件中保存的现场凭据
- ❌ 作者真实姓名、学校、学号、邮箱、手机号等个人信息
- ❌ 任何本地绝对路径或设备序列号

**代码层面的保护**

- `store.js` / `scene3d.js` 的默认 MQTT 配置为空，首次使用需自行在「系统设置」填写；凭据仅保存在本机浏览器 `localStorage`，不会写入代码或提交到仓库
- 页面内置的「演示数据」由前端模型生成，与真实设备无关；README 截图也全部来自演示模式

**给使用者的建议**

1. 不要把真实 Broker 地址、账号密码写进前端代码或提交到 Git；如必须内置，请使用独立的只读演示账号并限制 ACL
2. Broker 务必关闭匿名访问、使用强密码，并通过防火墙 / 安全组限制 8083 / 8084 端口的来源
3. 公网演示请使用 HTTPS + WSS；不要直接暴露 EMQX 1883 / 18083 管理端口
4. 如果怀疑凭据已泄露（例如曾误提交到公开仓库），请立即修改密码并检查 Broker 日志

---

## 🔌 与硬件 / 固件的对应关系

| Web 字段 / 功能 | 器件 | 主控接口 / 引脚 |
|---|---|---|
| `temp` / `humi` | SHT30 | 软件 I²C：P1.0 SDA / P1.1 SCL |
| `lux` | BH1750 | 软件 I²C：P1.0 / P1.1 |
| `co2` / `tvoc` / `hcho` / `voc` / `aqi` | 4MZ-HH 四合一 | 软串口：P4.0 RX / P4.1 TX，Modbus-RTU |
| `soil` | YL-69 | ADC8：P0.0 |
| `water` | M03 水位 | ADC9：P0.1 |
| `pump` | 水泵继电器 | P2.0 |
| `fan` | 风扇继电器 | P2.1 |
| `heat` | 加热棒继电器 | P2.2 |
| `light` / `lbri` | WS2812 灯带 | P2.3 |
| `curtain` | SG90 舵机 | P2.6（50 Hz PWM） |
| 蓝牙 / 配网 | BT04-A | UART3：P5.0 / P5.1，9600 |
| 云端 MQTT | ESP-01S | UART4：P0.2 / P0.3，9600 |
| 本地屏 | 淘晶驰串口屏 | UART2：P4.6 / P4.7，9600 |
| 调试日志 | 串口 | UART1：P3.0 / P3.1，9600 |
| 时间同步 `TIME` | DS1302 | P3.3 CLK / P3.4 DAT / P3.5 RST |

> 自动控制、参数存储与 MQTT 上报均由固件完成；Web 端只负责展示、下发指令、在线读写参数与本地告警/建议。

---

## 🧩 二次开发指南

- **新增监测指标**：在 `store.js` 的 `METRICS`、`parseStatus` 中加入字段 → `app.js` 的 `buildTiles` / `renderSensorTiles` 会自动生成指标卡 → 需要图表时在 `charts.js` 中添加
- **新增页面视图**：在 `index.html` 增加 `<section class="view" id="view-xxx">` 与左侧导航项 → `app.js` 的 `VIEW_NAMES`、`switchView`、`renderXxx` 中注册 → `app.css` 添加布局
- **新增 3D 演示场景**：在 `scene3d.js` 的 `SCENES` 中添加场景对象（初始温湿度、光照、土壤、水位、执行器状态），并加入 `AUTO_ORDER`
- **接入其他 Broker / 主题**：直接在「系统设置」填写即可；如需修改默认主题，改 `store.js` 的 `DEFAULT_MQTT`（保持不含凭据）
- **调试入口**：控制台可用 `window.GH.store.state`、`GH.app.switchView('analysis')`；3D 页可用 `__scene3d.sim`、`__scene3d.applyScene('noon')`

---

## 🗺️ Roadmap

- [x] MQTT over WebSocket 接入、断线重连与心跳
- [x] 总览 / 环境 / 控制 / 分析 / 告警 / 决策 / 设置 七大视图
- [x] 12 项阈值在线读写、WiFi 配网与回滚、RTC 校时
- [x] 多节点 3D 仿真场景与 6 场景自动演示
- [x] 内置演示数据模型（无硬件可完整演示）
- [ ] 多节点实机接入（每个节点独立主题 / 设备影子）
- [ ] 历史数据后端持久化（时序数据库）
- [ ] 深色 / 浅色主题切换
- [ ] 固件、微信小程序、小智桥接仓库开源并互相链接

---

## 📄 License

本项目基于 [MIT License](LICENSE) 开源，© 2026 TimBo-007。

---

## 📌 声明

- 本项目为本科毕业设计作品，仅用于学习、答辩与交流；开源协议以 [LICENSE](LICENSE) 为准
- 演示模式数据、3D 仿真结果均为前端模型推算，不代表真实农业建议
- 传感器标定值（土壤干湿 ADC、水位阈值、气体换算系数）需按实际器件与现场环境调整
- 硬件接线请以 STC8G2K64S4 数据手册的引脚复用表为准

如果这个项目对你有帮助，欢迎点个 ⭐ Star 支持一下～
