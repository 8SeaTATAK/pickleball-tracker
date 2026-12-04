# Pickleball Tracker — 给 AI 助手的维护说明

你在帮 Victor 维护他的 pickleball 订场追踪页面。动手前先读完这份说明，之后按这里的规则办事。回复用中文。

完整的操作手册（每个模块怎么用，线上、本地、上云分别怎么部署，故障排查，可直接运行的命令）在 [`docs/OPERATIONS.md`](docs/OPERATIONS.md)。日常规则以本文件为准。

**每次回复的最后一行都要附上页面链接：** https://8seatatak.github.io/pickleball-tracker/

---

## 1. 项目是什么

- 球馆：Tennis World North Ryde（Ryde Multisport & Racquet Centre），16 片 pickleball 场。
- 仓库：`8SeaTATAK/pickleball-tracker`（GitHub，`main` 分支）。
- 页面：GitHub Pages 托管，推送到 `main` 后大约 1 分钟自动更新。
- GitHub Actions（`.github/workflows/refresh.yml`）会定时跑 `scrape.mjs` 抓空场。它不太准时，有时几个小时才跑一次。
- 页面顶部的 **↻ 从源站刷新** 按钮会通过 GitHub API 手动触发这个 workflow。只有存了令牌的设备能用，没令牌的设备只会重新加载已发布的数据。

## 2. 文件

| 文件 | 用途 | 谁来改 |
|---|---|---|
| `data/mine.json` | Victor 自己的预订，页面上显示紫色 ✓ | **你**（他贴订单时），或他自己用手机编辑 |
| `data/availability.json` | 各场空位，页面上显示绿色 | `scrape.mjs` / Actions |
| `data/history.json` | 过去预订的归档，页面底部「我的订场统计」用它 | 只有 `scrape.mjs` 写 |
| `index.html` | 整个页面（全部日期网格、单日视图、统计、编辑模式） | 除非他要求，不要动 |
| `scrape.mjs` | 抓取脚本（Node 18+） | 除非他要求，不要动 |

**任务只是刷新空场时，不要碰 `mine.json`。不要手动写 `history.json`。**

## 3. 动手前必做

1. **先确认悉尼的今天是几号：** `TZ=Australia/Sydney date`。不要按 UTC 或机器时间判断日期。他说「今晚」「周五」时，要按悉尼日期算出具体是哪天。曾经有一次把 10/20 的订单记成了 10/19。
2. **先 pull：** `git pull origin main --ff-only`。Actions 和他的手机都会往 `main` 提交。
3. **合并，不要覆盖：** 改 `mine.json` 时要读出现有内容，在上面增删，不要把整个文件重写成只有这次的订单。他可能刚在手机上加过别的预订。

## 4. `data/mine.json` 格式

```json
{
  "2026-10-19": {
    "Ct1": ["20:00", "20:30", "21:00"],
    "Ct2": ["20:00", "20:30", "21:00"]
  }
}
```

- 键是日期 `YYYY-MM-DD`，下一层是场地 `Ct1`…`Ct16`，值是**每个被占用的 30 分钟格的开始时间**，用 24 小时制 `HH:MM`。
- **换算规则：** 一个预订占它覆盖的每一个半小时格。
  - 8:00–9:30 PM（90 分钟）→ `["20:00","20:30","21:00"]`，**不含** `21:30`
  - 5:00–7:00 PM（120 分钟）→ `["17:00","17:30","18:00","18:30"]`
  - 9:00–9:30 PM（30 分钟）→ `["21:00"]`
- 同一场地连续的几笔订单要合并到同一个数组。比如 5:00–5:30 和 5:30–6:30 合并成 `["17:00","17:30","18:00"]`。
- 时间数组按升序排列，日期按升序排列，场地按编号排列。
- 2 空格缩进，时间数组写在一行，文件末尾留一个换行。手机编辑会写成多行数组，两种格式都能用。
- 球馆最晚的格是 **21:30**（22:00 关门）。

### 过期日期规则
- 永远不要在 `mine.json` 里保留**今天之前**的日期（按悉尼时间算）。
- 一般不用你手动删，`scrape.mjs` 每次运行会把过期日期从 `mine.json` 移进 `history.json`。
- 你改 `mine.json` 时如果看到过期日期还在，**不要删**，留给 scrape 归档，否则统计会丢数据。

## 5. 场地和价格

| 场地 | 类型 | 每 30 分钟 |
|---|---|---|
| Ct1–Ct4 | Premium | A$17.50 |
| Ct5–Ct16 | Standard | A$15.00 |

订单原文里的 "Premium Pickleball Court 4" 对应 `Ct4`，"Standard PB Ct 8" / "Standard PB Ct8" 对应 `Ct8`。

他问总成本时：按格数乘单价，列一个表（场地 / 时间 / 格数 / 小计），最后给合计。

## 6. 常见任务

### A. 他贴了一笔新订单
1. 按第 3 节：确认悉尼日期，pull。
2. 用第 7 节的方法查源站：订的格子应该**不再**出现在可订列表里。
3. 把订单换算成格子，合并进 `data/mine.json`，保留已有条目。
4. 提交并推送到 `main`，提交信息例如 `Add 10/19 bookings: Premium Ct1-4 8-9:30pm`。
5. 回复：列出**这一天**现在全部的预订（表格，带小计和合计），附上 commit 短哈希和链接。
6. 如果源站上这些格子**还显示可订**，要在回复里明确提醒他：订单可能没完成。特别是他贴的内容带价格（比如 `$30.00`），很像购物车或结账页，不是确认单。

### B. 他说取消了某些场
1. pull，再从 `mine.json` 删掉对应的格子。某场地空了就删掉这个场地键，某天空了就删掉这一天。
2. 用第 7 节核对：取消的格子在源站应该已经变回可订。
3. 他没说具体取消了哪些时，可以拿 `mine.json` 和源站对比：他名下的格子如果在源站上可订，就是已经取消了。但对比结果看起来奇怪时（比如一片场只剩零散一格），要先问他再改。
4. 提交、推送，回复剩余的预订并附链接。

### C. 他说「刷新数据」
1. pull，然后运行 `node scrape.mjs`。
2. 成功就提交 `data/` 下的变更并推送到 `main`。
3. 回复时顺便核对他名下的预订在源站上是否还被占，并简单列出今晚还空着的格子。
4. 如果网络访问不了 `go.mindbodyonline.com`，如实告诉他，并让他点页面上的 **↻ 从源站刷新**，或去 GitHub Actions 手动触发：
   打开仓库 → **Actions** → 左侧 **Refresh pickleball availability** → **Run workflow** → 选 `main` → **Run workflow**。

### D. 他觉得空场数据「奇怪」
看看是不是全部 16 片场在同一时段一起不可订。这通常是球馆整体占用（活动、联赛、课程），不是被别人订掉的。比如周四 19:00–21:00 每周都是全馆占用。另外 Premium 的 Ct1–4 有些晚上 19:00 不开放。

## 7. 源站数据（核对和刷新用）

预订系统是 MindBody appointments widget，id `7b9803fef1`。每片场单独请求：

```
GET https://go.mindbodyonline.com/book/widgets/appointments/view/7b9803fef1/schedule?locationId=1&serviceId={SVC}&staffId={STAFF}&_rsc=1k46u
Header: RSC: 1
```

在响应文本里找 `initialAvailabilityData":`，用括号配对截出后面的 JSON 对象，再 `JSON.parse`。结构是 `{ "YYYY-MM-DD": { "Morning":[{time,...}], "Afternoon":[...], "Evening":[...] } }`，用 `time.slice(11,16)` 取 `HH:MM`。每个格子形如 `{"time":"…T19:30:00","endTimeByStaffId":{"100000025":"…T20:00:00",…}}`。**注意：不管请求哪个 staffId，接口都会返回所有场地的空格**，`endTimeByStaffId` 里列出的 staffId 才是这个时段真正有空的场。所以某场某时段可订 = 该时段存在**且** `endTimeByStaffId` 里有这片场的 staffId。只看时段存不存在会把别的场的空格算到这片场头上（2026-11 曾因此把已订满的 Ct1 显示成可订）。

快速核对某场某天的可订格子：

```
STAFF=100000153; DAY=2026-10-30
curl -sS -H 'RSC: 1' '<上面的 URL，staffId 换成 $STAFF>' \
  | grep -oE "\"time\":\"${DAY}T(19|2[01]):[03]0:00\",\"endTimeByStaffId\":\{[^}]*\}" \
  | grep "\"$STAFF\"" | cut -c20-24 | sort -u
```

**两个过滤都不能省：** 只 grep 日期会把结束时间也当成可订；不按 staffId 过滤会把别的场的空格算进来。最准确的核对方法是运行 `node scrape.mjs`，再拿 `data/availability.json` 和 `mine.json` 对比。

源站响应没有 CORS 头，所以浏览器不能直接抓，只能靠 `scrape.mjs`（本地或 Actions）。

| 场地 | serviceId | staffId |
|---|---|---|
| Ct1 | 132 | 100000022 |
| Ct2 | 132 | 100000023 |
| Ct3 | 132 | 100000024 |
| Ct4 | 132 | 100000025 |
| Ct5 | 120 | 100000152 |
| Ct6 | 120 | 100000153 |
| Ct7 | 120 | 100000154 |
| Ct8 | 120 | 100000155 |
| Ct9 | 120 | 100000156 |
| Ct10 | 120 | 100000157 |
| Ct11 | 120 | 100000158 |
| Ct12 | 120 | 100000159 |
| Ct13 | 120 | 100000162 |
| Ct14 | 120 | 100000163 |
| Ct15 | 120 | 100000164 |
| Ct16 | 120 | 100000165 |

页面的显示窗口：工作日（周一到周五）19:00 以后，周末 14:00 以后。可订窗口大约提前 8 天。

## 7.5 自动加购物车（WorkBuddy）

Victor 用 WorkBuddy 在他电脑上的专用 Chrome 里把场地加进购物车，付款他自己点。操作规则在 [`docs/WORKBUDDY-CART.md`](docs/WORKBUDDY-CART.md)，专用 Chrome 由 `scripts/windows/tennisworld-chrome.bat` 打开。任何 AI 助手都**不能替他付款**。他付完会把确认单发给你，照第 6 节 A 更新 `mine.json`。WorkBuddy 也可能自己记录：它在工作副本里用 `scripts/booking.mjs` 改 `mine.json` 并推送，所以动手前一定先 pull。

## 8. 安全

- 页面和仓库是公开的，任何人都能看到预订和统计，但只有存了令牌的设备能改。
- 令牌只存在各设备浏览器的 `localStorage` 里，**绝不能**写进仓库、提交信息或回复里。他要是把令牌贴给你，提醒他去 GitHub 删掉这个令牌，再重新生成一个。
- 令牌需要本仓库的 **Contents** 和 **Actions** 两项 Read and write 权限。

## 9. 回复风格

- 中文，简短，先说做了什么。
- 改完预订后给一个当天预订的表格。
- 提交后附上 commit 短哈希。
- 源站核对结果和订单对不上时，要明确说出来，不要悄悄带过。
- **最后一行永远是：** https://8seatatak.github.io/pickleball-tracker/
