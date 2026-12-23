<div align="center">
  <img src="docs/banner.png" alt="探索VPN" width="100%" />

  <br/>

  [![Version](https://img.shields.io/badge/version-1.1.9-6d5efc?style=flat-square)](https://github.com/dong2308/tansuo-vpn/releases)
  [![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0ea5e9?style=flat-square)](#-下载与运行)
  [![Kernel](https://img.shields.io/badge/kernel-mihomo%201.19.34-22c55e?style=flat-square)](https://github.com/MetaCubeX/mihomo)
  [![Sources](https://img.shields.io/badge/sources-49-8b5cf6?style=flat-square)](#-订阅源)
  [![Runtime](https://img.shields.io/badge/runtime-Node.js%20SEA-3c873a?style=flat-square)](#-从源码运行与构建)

  <h3>Windows 单文件代理客户端 · 延迟优先 · 国内 / 海外一键分流</h3>
  <p>一个原创的 Windows 代理客户端：单文件 EXE、开源 mihomo 内核、本地 Web 界面；<br/>
  自动抓取 49 个公开订阅源，去重、测速、按健康度排序，首页一键切换国内 / 海外节点池。</p>
</div>

---

## 📸 界面预览

| 首页 · 已连接 | 节点 · 测速排序 | 节点 · 国内筛选 | 设置 · 订阅源 |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/home.png" width="200" /> | <img src="docs/screenshots/nodes.png" width="200" /> | <img src="docs/screenshots/nodes-cn.png" width="200" /> | <img src="docs/screenshots/settings.png" width="200" /> |

| 我的 · 版本与日志 |
| :---: |
| <img src="docs/screenshots/me.png" width="200" /> |

> 窗口客户区固定为 **430 × 880**（手机比例），不可拉伸、不可最大化；背景皮肤是程序生成的原创抽象极光图 `ui/bg.jpg`（无第三方图片素材），替换后重新打包即可生效。

---

## ✨ 核心特性

- **单文件、免安装**：Node.js SEA 把服务端、前端资源和 mihomo 内核全部打进一个 `探索VPN.exe`，数据目录就在 EXE 同级的 `data\`，删掉即卸载，不写系统目录、不需要管理员权限。
- **延迟优先**：先 TCP 探测筛掉不可达服务器，再对存活节点做代理延迟测速，前 240 个节点二次复测并记录抖动；≤100ms 标记「极速」，历史成功率 ≥70% 标记「稳定」。
- **国内 / 海外一键分流**：首页连接按钮上方切换「国内 / 海外」，分别对应 `🇨🇳 国内节点` 与 `🌍 国外节点` 两个 `fallback` 组；选择会记忆到 `data/settings.json`。
- **49 个公开订阅源**：覆盖 GitHub 上主流的免费节点仓库、每日导出（TXT / Clash YAML / Sing-Box JSON）与 Telegram 公益订阅，多镜像并发竞速抓取，单源失败不影响其它源。
- **协议解析完整**：支持 `ss` / `vmess` / `vless` / `trojan` / `hysteria` / `hysteria2` / `tuic` / `anytls` / `socks` / `http`，以及 TLS、Reality、uTLS 指纹和 ws / grpc / h2 传输；输入格式支持 URI 列表、Base64、Clash YAML、Sing-Box JSON。
- **稳定性优先调度**：每轮测速记录成功 / 失败并按 0.8 衰减形成健康度，排序以健康度为主、延迟次之；当前节点真正失败才切换，延迟抖动不会导致频繁换线。
- **掉线自愈**：内核崩溃自动指数退避重启并恢复系统代理和上次选择；系统代理被其它软件关闭时 60 秒内自动恢复；已连接时当前节点失效会在 2 分钟内切到最快可用节点。
- **定时更新**：默认每 2 小时自动抓取并测速（可设 1 / 2 / 4 / 8 小时），每轮测速后重新计算「国内 16 + 海外 16」精选节点。
- **固定窗口**：Edge `--app` 无地址栏窗口 + Win32 守护脚本，去掉可缩放边框与最大化按钮，整个会话每秒校正一次，点最大化会立即还原为 430×880。
- **本地且安全**：所有服务只监听 `127.0.0.1`（Web UI `17777`、控制器 `9090`、混合代理 `7890`），单实例运行，请求体限制 1 MB，日志自动轮转。

---

## 📦 下载与运行

### 系统要求

| 项目 | 要求 |
| --- | --- |
| 系统 | Windows 10 / 11 x64 |
| 浏览器 | Microsoft Edge（用于显示 `--app` 窗口，系统自带） |
| 权限 | 普通用户即可，无需管理员 |
| 安装 | 免安装，单文件绿色版 |

### 获取

- **推荐**：前往 [Releases](https://github.com/dong2308/tansuo-vpn/releases/latest) 下载 `TansuoVPN-1.1.9.exe`（约 155 MB）。GitHub 附件不支持中文文件名，下载后可重命名为 `探索VPN.exe`；程序内部的产品名、窗口标题与图标均为「探索VPN」。
- 或从源码构建，见[从源码运行与构建](#-从源码运行与构建)。

### 运行

1. 双击 `探索VPN.exe`，首次启动会自动抓取 49 个订阅源并测速（约 1 分钟，取决于网络）。
2. 首页选择「国内 / 海外」，点击大圆按钮连接；连接后会开启系统代理 `127.0.0.1:7890`。
3. 窗口自动固定为 430×880；再次启动会激活已有实例，不会重复运行。

> **SmartScreen 提示**：EXE 未做代码签名，首次运行 Windows 可能提示「已保护你的电脑」，点击「更多信息 → 仍要运行」即可。
>
> **命令行参数**：`探索VPN.exe --no-open` 只启动后台服务，不自动打开 Edge 窗口。

### 卸载

退出程序后删除 `探索VPN.exe` 和同级的 `data\` 目录即可；若开启过「开机自启」，请先在设置页关闭再退出。

---

## 🧭 使用说明

| 页面 | 功能 |
| --- | --- |
| **首页** | 连接 / 断开、国内 / 海外切换、实时上下行速率与累计流量、当前节点、精选节点数量与下次刷新时间、系统代理开关、节点 / 存活 / 国内 / 国内最快 / 最快 统计 |
| **节点** | 搜索国家 / 名称 / 类型；按「全部 / 稳定 / 国内 / 国外 / 极速 <100ms / 低延迟 <300ms / 香港 / 日本 / 新加坡 / 美国」筛选；手动点选节点立即生效；「更新订阅」手动抓取 |
| **设置** | 自动更新间隔、测速地址、启动时自动连接、开机自启、本地混合端口、49 个订阅源独立开关与耗时统计、立即测速 |
| **我的** | 版本、内核版本、节点总数、最近更新时间、数据目录、查看内核日志、退出程序 |

### 数据目录

```
<EXE 所在目录>\data\
  settings.json     用户设置（端口、更新间隔、节点池、订阅源开关等）
  nodes.json        当前节点池
  meta.json         更新时间、来源统计等元数据
  health.json       节点历史成功率与健康度
  geo.json          国内节点 IP 归属地缓存
  config.yaml       生成的 mihomo 配置
  server.log        运行日志（自动轮转）
  lock-window.ps1   窗口锁定脚本
  edge-profile\     Edge 独立配置目录
```

### 本地端口

| 端口 | 用途 |
| --- | --- |
| `17777` | 本地 Web UI（`http://127.0.0.1:17777`，仅本机可访问） |
| `9090` | mihomo 外部控制器（Bearer 随机密钥） |
| `7890` | 混合代理端口（HTTP / SOCKS5，系统代理指向这里） |

---

## ⚙️ 工作原理

```mermaid
flowchart LR
    A[49 个公开订阅源] -->|多镜像并发竞速| B[解析器<br/>URI / Base64 / Clash YAML / Sing-Box JSON]
    B --> C[过滤占位与内网节点<br/>按 类型+服务器+端口+密钥 去重]
    C --> D[地区识别<br/>国内 / 海外分组]
    D --> E[TCP 探测 → 代理延迟测速<br/>二次采样 + 抖动 + 健康度]
    E --> F[裁剪与排序<br/>最多 1500 个节点]
    F --> G[mihomo 内核<br/>mixed-port 7890]
    G --> H[系统代理 / 浏览器]
    I[本地 Web UI<br/>127.0.0.1:17777] <-->|REST API| J[server.js 控制层]
    J --> E
    J --> G
```

### 节点自动更新流程

1. **并发抓取**：每个源独立抓取，`lib/fetcher.js` 在 gh-proxy / ghproxy.net / ghfast.top / gh.nxnow.top / hk.gh-proxy / 直连之间竞速，已带加速前缀的链接自动兼容。
2. **解析**：`lib/parse.js` 按源类型解析 URI、Base64、Clash YAML 或 Sing-Box JSON；对纯 emoji / 符号名称回退为 `服务器:端口`。
3. **过滤与去重**：过滤占位、广告、内网节点；同一 IP 上不同 UUID / 密码视为不同账号，不会被误判为重复。
4. **地区分组**：按名称与来源国旗识别中国大陆 / 港澳台 / 海外；没有地区标记的自动补国旗前缀，IP 归属地通过 `lib/geo.js` 批量补全并缓存。
5. **测速**：TCP 连通性探测（200 并发，1.2s 超时）→ 代理延迟测试（3s 超时，测速地址默认 `https://www.gstatic.com/generate_204`）→ 前 240 个存活节点复测（4s），取均值并记录抖动。
6. **排序与裁剪**：排序以健康度为主、延迟次之；保留 320 个最稳定 + 240 个最快 + 最多 400 个国内 + 80 个待复测节点，总上限 1500。
7. **热重载**：更新完成后重载 mihomo，已连接时优先保持当前可用节点；若当前节点失效，自动切到最快可用节点。

### 调度与自愈

- `♻️ 自动选择`（url-test）只观察前 60 个稳定节点；`🇨🇳 国内节点` / `🌍 国外节点` 使用 `fallback`，组内按健康度排序。
- 每 30 秒探测一次当前节点，失败后重试确认，再依次验证最多 5 个稳定候选；全部失效时自动刷新节点池。
- 内核异常退出时立即断开并关闭系统代理，随后指数退避重启并恢复之前的连接状态。
- 每 2 小时自动更新；每轮测速后重新计算「国内 16 + 海外 16」精选节点，优先取历史成功率 ≥50% 的存活节点。

---

## 🌐 订阅源

`lib/sources.js` 默认启用 **49 个源**（SoliSpirit 按地区拆分为 10 个），按「离得近优先」取样：

| 类别 | 源 |
| --- | --- |
| SoliSpirit（10） | `SoliSpirit/v2ray-configs`：中国、香港、台湾、日本、韩国、新加坡、马来西亚、泰国、越南、菲律宾 |
| 高频聚合 | `peasoft/NoMoreWalls`（Clash + 订阅）、`snakem982/proxypool`、`ripaojiedian/freenode`（Clash + 订阅，国内机场）、`mahdibland/V2RayAggregator`、`mahdibland/ShadowsocksAggregator`、`ALIILAPRO/v2rayNG-Config`、`Barabama/FreeNodes`、`mfuu/v2ray`、`aiboboxx/v2rayfree` |
| 每日 / 历史池 | `shuaidaoya/FreeNodes`（约 3.6k 历史池）、`TopFreeProxy`（约 2.4k 合并池）、`Au1rxx` 已验证池 ×2、`ermaozi01/free_clash_vpn`、`ermaozi` 免费机场、`chengaopan/AutoMergePublicNodes`、`free18/v2ray`、`freefq/free`、`zhangkai/passcro`、`w1770/Auto_proxy`、`Ruk1ng001/freeSub`、`hwanz` Bocchi 订阅、`hans-thomas/v2ray-subscription`、`Pawdroid/Free-servers`、`cbusifabcap/daily_free_vpn` |
| 实测型节点池 | `morpheusadam/v2ray-config`（约 2000 条逐条拨测精编）、`lemonnova/free-clash-nodes`（真实出网 + 带宽验证，亚洲优先）、`LeilaoMi/AutoMergePublicNodes-Optimized`（sing-box 实测 `verified`） |
| v2rayfree 每日导出 | `v2rayfree-sub` 订阅、`v2f-daily`（`node.v2rayfree.org` 每日 TXT 0–4 批）、`v2f-clash`（每日 Clash YAML 0–3 批）、`v2f-singbox`（每日 Sing-Box JSON，解析 `outbounds`） |
| Telegram 采集 | `MhdiTaheri/V2rayCollector`、`Kwinshadow/TelegramV2rayCollector`、`go4sharing`（频道 `@go4sharing` 每日重建的公益订阅） |
| 其它 | `jichangx/free-nodes`（机场查每日免费节点）、`haiwanai/free-nodes` |

> 新增源只需在 `SOURCES` 里加一项：`{ id, name, kind: 'clash' | 'uri' | 'singbox', cap, url }`，`url` 返回数组时会合并成一个源。

---

## 🗂 目录结构

```
探索VPN/
├─ server.js              本地服务 + 订阅抓取 + 配置生成 + 内核管理 + 窗口守护
├─ lib/
│  ├─ fetcher.js          GitHub 多镜像并发竞速抓取
│  ├─ parse.js            URI / Base64 / Clash YAML / Sing-Box JSON 解析与去重
│  ├─ mihomo.js           mihomo 进程、配置生成、外部控制器 API
│  ├─ sysproxy.js         Windows 系统代理开关（HKCU 注册表）
│  ├─ sources.js          49 个订阅源清单
│  ├─ health.js           健康度历史与衰减
│  ├─ geo.js              国内节点 IP 归属地批量补全与缓存
│  ├─ region.js           地区识别
│  ├─ assets.js           UI 资源读取（开发走磁盘，EXE 走 SEA 内嵌）
│  ├─ net.js / util.js    网络与工具函数
├─ ui/                    前端：index.html / style.css / app.js / 图标 / 背景
├─ core/mihomo.exe        mihomo v1.19.34 内核（Windows x64）
├─ vendor/js-yaml/        Clash YAML 解析依赖（MIT）
├─ build/
│  ├─ build-sea.js        一键构建单文件 EXE
│  ├─ sea-config.json     SEA 资源清单（UI + mihomo 内核）
│  └─ tansuo.ico          应用图标
├─ tools/bin/             构建工具：esbuild / rcedit / postject
├─ release/               使用说明（EXE 产物不提交，见 Releases）
├─ docs/                  README 截图与横幅
├─ 探索VPN.vbs            无窗口启动（源码运行）
├─ start.cmd              带控制台启动（源码运行 / 调试）
└─ README.md
```

---

## 🛠 从源码运行与构建

### 直接运行（开发模式）

需要 Node.js 20+ 与 Windows：

```powershell
# 带控制台运行，便于查看日志
.\start.cmd

# 或
node server.js
```

前端直接读取 `ui/` 下的文件，内核使用 `core/mihomo.exe`，数据写入 `data/`。双击 `探索VPN.vbs` 可无窗口启动。

### 构建单文件 EXE

```powershell
node build/build-sea.js
```

构建脚本会依次执行：

1. 用 `tools/bin/esbuild.exe` 把 `server.js` 打成 `build/bundle.js`；
2. 用 Node.js SEA 生成 `build/sea-prep.blob`（内嵌 `ui/*` 与 `core/mihomo.exe`）；
3. 复制当前 `node.exe` 为 `dist/探索VPN.exe`，用 `rcedit` 写入图标与版本信息；
4. 用 `postject` 注入 SEA blob；
5. 输出产物路径、大小与 SHA256，并同步到 `release/探索VPN.exe`（如果目录存在）。

产物位于 `dist\探索VPN.exe`，约 155 MB。构建依赖（esbuild / rcedit / postject）已随仓库放在 `tools/bin/`，无需额外 `npm install`。

> 构建机需要 Node.js 24+（当前版本使用 Node.js v26.15.1 的 SEA 运行时，Windows x64）。不同 Node 版本生成的 EXE 体积会略有差异。

---

## 📝 更新日志

### 1.1.9

- **新增 Telegram 公益订阅源**：接入频道 `@go4sharing` 每天重建的永久订阅（约 900 个候选里筛出的可用节点），是目前唯一可直接抓取、无需注册账号的 TG 免费机场池。
- 订阅源总数 48 → 49。
- 「我的」页头像由 `L` 改为 `探`，统一品牌标识。
- 背景皮肤改为程序生成的原创抽象极光图（`ui/bg.jpg`），不再包含人物插画，避免图片版权风险。

### 1.1.8

- **窗口锁定改为全程守护**：整个运行期间每秒检查一次；Edge 自绘的最大化按钮仍可点，但点完会立即还原为 430×880 客户区。
- **首启窗口兜底**：6 秒内未收到页面回执自动重试，最多 3 次。
- **最小化兼容**：窗口最小化时不干预，恢复后按当前 DPI 重新校正尺寸。
- **v2rayfree 增加 0 号批次**：每日导出主体约 260 个节点；Clash 源扩到 0–3 批。

### 1.1.7

- 每 2 小时精选刷新：每轮测速后重新计算「国内 16 + 海外 16」最优最稳节点。
- 首页新增精选卡片（数量 + 下次刷新时间）；fallback 组只保留精选节点。

### 1.1.6

- 国内 / 国外组由 url-test 改为 `fallback`，健康度历史 + 0.8 衰减，抖动大的节点降权。
- 掉线自愈、系统代理自动恢复、30 秒故障探测；节点页新增「稳定」筛选与徽章。
- 明文代理（HTTP / SOCKS5）保留作兜底，排序与切换优先加密节点。

### 1.1.5

- 新增 3 个实测型节点池：morpheusadam 精编池、lemonnova 实测池、LeilaoMi `verified`。
- 节点命名兜底；订阅源 45 → 48。

### 1.1.4

- 接入 `jichangx/free-nodes`、`haiwanai/free-nodes`、`node.v2rayfree.org` 每日 Sing-Box 导出。
- 新增 sing-box JSON 解析（shadowsocks / vmess / vless / trojan / hysteria / hysteria2 / tuic / anytls / socks / http）。

### 1.1.3

- 窗口固定为 430×880；订阅源扩充到 42 个；新增国内节点优先采集与 400 上限。
- 仅交付单文件 Windows EXE，移除 iOS 相关代码；服务只监听 `127.0.0.1`。
- 单实例、内核崩溃退避重启、并发代次计数、请求体与设置校验、日志轮转。

---

## ⚠️ 已知限制

- **免费节点质量波动大**：公开节点寿命短、可用率低，通常只有几十到一百多个节点能连通，最快延迟也会随网络环境变化，属正常现象。
- **国内节点可用性有限**：国内节点池可保留约 400 个，但免费回国节点经海外目标测速时多数超时；需要稳定的国内线路请使用付费中转机场并自行添加订阅。
- **付费机场无法自动加入**：v2rayfree 推荐机场、Telegram 机场目录与评测号推荐的机场均需注册 / 购买账号，没有公开订阅 token，程序无法自动抓取。
- **系统代理模式**：覆盖 HTTP / HTTPS；不读取系统代理的程序（部分命令行工具、游戏）需要 TUN 模式，本版本未启用。
- **Edge 窗口**：窗口由 Edge `--app` 承载，最大化按钮图标仍由 Chromium 自绘，点击后约 1 秒内自动还原，视觉上会闪一下。
- **测速依赖外网**：默认测速地址为 `https://www.gstatic.com/generate_204`，可在设置页修改。

---

## 📄 第三方组件与许可

| 组件 | 用途 | 许可 |
| --- | --- | --- |
| [mihomo](https://github.com/MetaCubeX/mihomo) v1.19.34 | 代理内核（`core/mihomo.exe`，独立进程调用） | GPL-3.0 |
| [js-yaml](https://github.com/nodeca/js-yaml) | Clash YAML 解析（`vendor/js-yaml`） | MIT |
| [Node.js](https://nodejs.org/) Single Executable Applications | 单文件 EXE 运行时 | MIT |
| esbuild / rcedit / postject | 构建工具（`tools/bin`） | MIT |

本仓库中的应用代码、界面与图标为原创实现，未包含任何第三方客户端的代码、图标、密钥或账号数据；第三方组件版权归各自作者所有。仓库未附带开源许可证，代码仅供学习与技术交流，请勿用于商业用途。

---

## ⚖️ 免责声明

- 本项目仅用于学习网络代理技术、了解 mihomo 内核与 Node.js SEA 打包方式。
- 所有节点均来自第三方公开订阅源，本项目不拥有、不运营、不保证任何节点的可用性、速度与安全性。
- 请遵守所在国家 / 地区的法律法规，不要用于访问违法内容或攻击他人；因使用本软件产生的一切后果由使用者自行承担。
- 公开订阅链路上的流量可能被节点运营者观察，切勿在代理链路上传输账号密码、支付信息等敏感凭据。

---

<div align="center">
  <sub>探索VPN · 用 Node.js SEA 与 mihomo 打造的轻量 Windows 代理客户端</sub>
</div>
