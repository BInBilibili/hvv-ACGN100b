# 四万分之一 · 本地完整副本

**在线版：https://binbilibili.github.io/ani-linxy-local/**

`https://ani.linxy.dev/` 的离线镜像。原站是**纯静态站点**（Cloudflare Pages 托管），
没有后端、没有账号系统，所谓「数据库」就是几个 JSON 文件，存档存在浏览器 localStorage 里。

## 怎么跑

```
双击 start.bat
```

或命令行：

```bash
npm start            # node server.js 8787  →  http://127.0.0.1:8787/
```

必须用 HTTP 打开，**不能双击 index.html**：`fetch('data/*.json')` 在 `file://` 下会被 CORS 拦死。

## 原站的运行方式

| 层 | 原站 | 本地副本 |
|---|---|---|
| 页面 | Cloudflare Pages，静态 `index.html` + `js/*.js` + `css/style.css` | 同一份文件，`node server.js` 提供 |
| 后端 | **无**。零 API、零数据库服务 | 无 |
| 卡池数据 | `data/cards.json` 等 JSON，浏览器 `fetch` 回来在内存里建索引 | 已下载，同路径 |
| 卡图 | 另一批域名 `ani-img{0,1,2}.linxy.dev/{id}.webp`（按 id%3 分桶，带 Referer 防盗链） | 下载到 `assets/cards/{id}.webp`，`js/site-config.js` 改成本地路径 |
| 存档 | localStorage（首页「存档数据」可导出/导入） | 相同，原样可用 |
| 数据来源 | Bangumi 番组计划（角色、作品、简介） | 相同 |

启动链路：`index.html` → `js/anime-boot.js` 并行 `fetch` 4 个 JSON
→ `AnimePool.createPool()` 建索引 → 动态插入 `js/game.js` → 游戏开始。
所以 `game.js` 不在 HTML 里，是加载完数据后注入的。

## 文件清单

```
index.html                页面骨架
css/style.css             全部样式
js/anime-pool.js          卡池纯逻辑：分档、按包筛选、抽卡、算分（node 也能跑）
js/anime-economy.js       经济数值（星辰、市场价格）
js/anime-trophy.js        奖杯定义
js/anime-face.js          卡面绘制、图鉴缩略图、简介加载
js/anime-boot.js          引导：拉数据 → 注入 game.js
js/game.js                主程序：UI、抽卡演出、动画、音效合成
js/site-config.js         ← 本地改动：卡图地址指向本地
data/cards.json           41,678 张卡 / 2,705 部作品（2.0 MB）
data/sr.json              SR 以上卡的属性、天赋、愿望（404 KB）
data/packs.json           战斗包角色 id 表（47 KB）
data/art-manifest.json    有卡图的 id（41,678 个，与卡一一对应）
data/summary/*.json       256 个简介分片，按 id%256 分桶（10 MB）
assets/cards/*.webp       41,678 张卡图（496 MB），每张卡都有图
fonts/*.woff              中文字体子集
server.js                 零依赖静态服务器
download-art.js           原站卡图下载器（可中断续传）
fetch-missing-art.py      第一轮补图：按角色 id 问 Bangumi
fetch-missing-art-by-name.py  第二轮补图：按名字严格同名匹配
remove-artless-cards.js   把补不到图的卡从卡池里删掉
removed-cards.txt         被删掉的 289 张卡（id / 档位 / 名字 / 作品）
_backup/                  动卡池前的 data/*.json 与 game.js 原件
```

## 卡池结构（`data/cards.json`）

```
pool   "v24"                      卡池版本
tiers  ["N","R","SR","SSR","UR"]
cards  { id[], tier[], name[], ja[], gender[], work[] }   ← 列式存储，41,678 行
works  [ [bangumi_id, 标题, media, 年份], ... ]           ← 2,705 部，按人气降序
media  {"1":"书籍","2":"动画","3":"音乐","4":"游戏","6":"三次元"}
legacy 旧存档的作品/国家包映射
```

档位数量：N 28,815 / R 8,993 / SR 3,000 / SSR 750 / UR 120。
N、R 的属性由卡 id 做种子确定性生成，SR 以上从 `sr.json` 读；人气档按排名取对数。
`cards[]` 的顺序就是人气排名，`i+1` 即 rank。

## 自选作品十连：取消全部门槛

原来这一屏只列「≥20 张卡 **且** 有 SR+」的作品（2,705 部里 259 部）。现在**门槛全删**：

- `ANIME.workCandidates()` = 所有至少 1 张卡的作品，**2,702 部**（3 部作品在删无图卡后已经 0 张）
- 对话框文案从「十张里至少 1 张 SSR 或以上」改成「**十张卡全部出自该作品**」

**货架 / 宝箱 / 星辰店的三档轮换作品包仍然只从 259 部里出**（`ANIME.workShelfList()`），
否则货架上会大量出现「只有 1 张卡的作品」的 3 张包＝3 张同名卡。

代价：小作品的十连会重复。实测《战神》（只有 1 张 SR）花 150 星辰开十连 → 抽到 10 次同一张，
9 张转成星辰，图鉴只 +1。列表里已经标了「共 N 张」，买之前能看到。
截图：`preview-work-picker.png`。

## 隐藏 前世回忆包 / 同名之缘包

这两种包要玩家先输入名字才抽，出没在**市场紫色货架**上。现在 `shelfKinds()` 里加了一条
`!SYMBOL_PACKS.has(k)`（`js/game.js`），货架不再刷出它们；紫色货架仍有「超稀有包 / 超大稀有包」。

副作用：奖杯里的「前世」「同名」两条计数（`pastLives` / `nameOverrides`）从此无法推进，
会一直停在你已有的进度上。要连这两个奖杯一起藏掉，删 `js/game.js` 里 `countTrack('past'…)`
和 `countTrack('namesake'…)` 两行即可。截图：`preview-market.png`。

## 市场：一键领取

货架标题行右侧（「货架重置」旁边）加了一个「**一键领取 ×N**」按钮（`#claimAll`）：
点一下把这层货架上**所有还没领的包**一次领完。每个包仍然走原来单点领取的那条路径
（`data-claim` 按钮的 click），所以背包写入、存档、粒子动画、导航角标都和手点完全一致。
N 是剩余数量，领完自动隐藏，换货架后重新出现。顶部的「黄金名人包 / 基础包×5」两个免费档位不在此列。

实测：6 个货位 → 点一次 → 背包总数 +6、`market.claimed` 6 项、6 个按钮全部变「已领取」、按钮消失。
截图：`preview-market-claimall.png`。

### 星辰商店怎么刷新

- **每 5 分钟**（`SHELF_INTERVAL`）换一个货架档：6 个货位包 **和** 商店里那三个「作品十连」一起重抽
  （`restock()` → `rollShelf()` + `rollShopWorks()`，结果存在存档的 `market.offers` / `market.works` 里，
  所以刷新页面不会变，等倒计时归零才变）
- **固定不动**：随机十连（基础包十连，100）、自选作品十连（150）、指定兑换（SR 150 / SSR 400 / UR 1,200）
- 货架倒计时就在「货架重置 00:04:46」，每小时 12 档

## 滚轮在空白处也能滚

页面在小屏是 520px 一列居中，两边背景属于 `<body>`，而 `html/body` 在 tab 布局下是 `overflow:hidden`，
所以鼠标停在空白处滚滚轮什么也不会发生（实测：列内滚 0→400，列外 0→0）。

现在 `js/game.js` 末尾加了一个 `wheel` 转发：指针不在当前屏幕的滚动容器里（背景、列边距、货架两侧空白）时，
直接把滚动量交给「当前屏幕会滚的那个元素」——连开结果页是 `#gridView`，其它页是 `#frame>main`。
指针本来就在可滚区域内时不动它，交给浏览器原生滚动，Ctrl+wheel 缩放也不拦。

实测：列外滚轮 `main 0→400`；连开结果列外滚轮 `gridView 0→300`；列内滚动照旧。

## 相对原站的八处改动

1. **卡图走本地**：`js/site-config.js` 的 `artBase` 从 `ani-img*.linxy.dev` 改成本地 `assets/cards/`。

2. **宽屏连开结果铺满窗口**（`css/style.css` 里的 `@media`）：

   原站把这一屏写死成「10 列、最宽 1100px、外层 1040px」，1280 以上屏幕上左右各空几百像素、
   卡片只有 86×133，下方还有大半屏空白。现在 ≥900px 且非竖屏时：框架放到 `min(94vw,2400px)`，
   10 列的宽度由屏幕高度反推（`(100svh - 280px)/3.2` 三行的高度），整轮结果不用滚动就排满，
   放得下时垂直居中（`justify-content:safe center`，放不下自动退回顶部滚动）。

   只作用于 `.ten-cards.many` 网格：普通十连仍是 1040px 两行五列，手机竖屏仍是 5 列。

   改前 / 改后：`preview-grid-before.png` / `preview-grid-after.png`（1920×1080）。

3. **点卡面看原图**（`js/game.js` 末尾 + `css/style.css` 的 `.art-viewer`）：

   卡片会把 `assets/cards/{id}.webp` 裁进人像框，原图看不到。现在点开卡结果页（含图鉴里打开的卡）
   的人像 → 全屏查看整张原图，背景压暗虚化；点任意处 / 右上角 × / Esc / Enter / 空格关闭，
   关闭后焦点回到图片。比窗口大时等比缩小，比窗口小时 1:1。截图：`preview-viewer.png`。

4. **修掉「选中卡名再拖一下就翻页」**（`js/game.js` 的结果页手势）：

   结果页有一条隐藏手势：卡片上按下、横向移动超过 9px（且横向 > 纵向 1.25 倍）、松手位移 > 50px
   就当作左/右滑，翻到下一包。于是「选中名字后往 SR 和名字之间的空隙拖」会被判成挥手，卡片直接关掉。
   现在只要拖动已经产生了文字选区，手势就不启动（松手也不翻页）；没选区时滑动照旧。

5. **宝箱一次开完**（`js/game.js` 的 `openChest` / `settleChests`，`css/style.css` 的 `.chest-gain`）：

   奖励本来就一次写入存档，但演出是一包一包飞：每包间隔 500ms、飞行 1700ms，期间输入全锁。
   现在 1 个宝箱保留飞出动画；**2 个及以上直接一次结算**——全部包立刻进卡包列表，胸口一次爆发，
   浮出一条 `宝箱 ×N` + 掉落清单，右上角有 × 可立即关掉，不点也会在 4.5 秒后淡出。
   浮条位置在卡包托盘上方（原来压在底部导航上）。截图：`preview-chest.png`。

6. **连开结果出现时不再「先小后大」**（`js/game.js` 的 `openTen` / `renderTen` / `closeTen`）：

   汇总页替换的是「已显示在屏上」的十连网格，它要用的 10 列宽度、底部固定按钮栏都是新匹配的 CSS，
   浏览器算完比铺卡片晚一帧，于是第一帧画的是旧几何（返回还是小胶囊、网格 980px），约 100ms 后才跳成
   1087px——就是那个「一瞬间很小」。

   改法：① `many` / `grid-many` 类在铺卡片之前加上；② 卡片晚一帧再填，填之前网格隐藏，
   容器不会在卡片上屏后重排；③ 整屏 200ms 淡入盖住这一帧；④ `.ten-pull:has(.ten-cards.many)`
   换成普通类 `.ten-pull.grid-many`——`:has()` 对这种祖先样式失效是最慢的一条路径。
   普通十连与手机竖屏不走这段逻辑。截图：`preview-summary.png`。

   **从汇总页点开一张卡再「返回连开结果」，会停回原来的滚动位置**：`renderTen()` 是重建整块卡片的，
   滚动位置会被清掉，所以点开卡片时把 `#gridView.scrollTop` / `main` 的滚动都记下来，`showTen()` 里复原；
   因为网格的十列宽度要等一帧才生效（这时 scrollTop 会被夹成 0），复原动作跑 4 次：当帧、下一帧、
   再下一帧、150ms、420ms。新开一轮（`openTen`）时清零。
   `js/game.js` 末尾有一行 `console.info('[ani-local] build …')`，用来确认浏览器跑的是不是新版本。

7. **图鉴：按人气排序 + 页码跳转**（`index.html` 的 `#binderSort`、`js/game.js` 的 `binderOrder` / `pagerJump`）：

   图鉴列表上方是一排「最新 / 人气」：「最新」就是原来的顺序（最后抽到的在最前），「人气」按六维里的
   人气值（Bangumi 人气排名换算）从高到低重排，数值并列时保持「最新」的先后。
   与稀有度 / 媒介 / 年代 / 已收藏过滤叠加生效，翻页与计数一起走；「按作品」视图里这排自动隐藏。
   翻页器现在是「第一页 / 上一页 · 页码 · 下一页 / 最后一页」+ 页码输入框 + 「跳转」按钮：
   四个箭头在最前 / 最后两页会自动置灰，输入数字回车或点「跳转」直达，超出范围夹到 1..总页数。
   页数状态存在 `data-now` / `data-pages` 上——**不能叫 `data-page`**，那样点翻页器空白处会被
   `closest('[data-page]')` 当成点了按钮（step=0），重渲染并滚回顶部。截图：`preview-pager.png`。

8. **宽屏结果页：卡片跟着屏幕放大**（`css/style.css` 末尾的 `@media`）：

   结果页原本是 520px 一列，卡面高度还被 `--ch` 卡在 680px，所以大屏中间一张小卡、两边全空。
   现在 ≥900px 且非竖屏时，`--ch` 放宽到 `min(100svh - 200px,900px)`：卡片从 340×680 长到 360×900，
   仍是**单列居中**——上面顶栏、中间卡片、下面按钮，旁边什么都不放。
   手机/竖屏的 `--ch` 上限 680px 不变，版式也完全没动。
   截图：`preview-result-single.png`（2550×1233）。

   **天赋 ≤3 个的卡直接全部显示，不再折叠成「查看更多」**：UR 卡更窄（1:2.5），原来只露 1 个、
   其余收进按钮；而数据里最多也就 3 个天赋（SR 2–3、SSR 2–3、UR 恒 3），所以现在 UR 也直接铺开，
   超过 3 个才走原来的折叠逻辑。窄屏下会自动换行，卡片不溢出。
   截图：`preview-card-tags.png`。

## 版本漂移：上游删掉了「连开」

本副本取自 2026-12-07 20:0x 那一版（有 `连开`）。之后 `ani.linxy.dev` 又发了一版，
**把连开功能整个删了**：新 `game.js` / `index.html` 里没有 `multiOpen`，新 `css/style.css` 里没有 `.multi-open`。

修 CSS 注释乱码时我重新下载了他们的新样式表，于是按钮丢了定位和外观，变成舞台顶部一段裸文字。

现在**重新开启了**（`js/game.js` 的 `MULTI_MIN`）：

- 包里**少于 10 个可用包**时按钮不出现（原来 2 个就出现，容易误点）
- 选项：`开 10 包` / `开 50 包` / **`全部开完`**（按托盘实际数量，`startMulti()` 会把上限夹到 `multiTotal()`）
- 同名之缘 / 前世回忆包不参与连开，提示文案已去掉（这两个包现在也不再出现在货架上）

原有的保护都在：连开中 SSR / UR 仍然逐张翻牌（`up: !!run && p.tier<3`），不是一键扫荡；
「停止」随时中断并立即结算已抽到的卡。

**连开结果滚不动的问题**也一起修了：这一屏会摘掉 `<html class="tab-layout">`，于是 `#frame` 不再限高、
内容被 `#frame{overflow:clip}` 直接裁掉，任何元素都不是滚动容器——滚轮自然没反应。
现在 grid / result 两屏把 `#frame` 钉成 `100svh`、让 `main` 成为滚动容器。
实测：`scrollHeight 1165 / clientHeight 894`，可滚 271px。

截图：`preview-multi-dialog.png`。

## 缩放闪烁

滚轮缩放时页面会「先显示 100% 大小再跳成缩放后的大小」。这主要是浏览器把缩放分两步做（先按旧比例重绘、
再重排），页面只能减轻、不能根除。已去掉 3 处 `background-attachment:fixed`——它会让浏览器每次缩放都
重绘一整屏背景，是这类闪烁最常见的放大器；页面本身不滚动，去掉后视觉完全一致。

类名审计：HTML+JS 用了 356 个类，除 `resting` / `ten-done` / `trophy-exp-tag` 外都有样式，
这三个在原站同样没有样式规则（是 JS 状态钩子），不是缺失。截图：`preview-home-multi.png`。

## 补图：1,629 张，删掉 289 张

原站清单里 1,571 个 id 的图在三个 `ani-img*` 主机上全是 404，另有 353 张卡从一开始就没进清单。
合计 1,918 张卡打开只有占位卡面。补法：

1. **第一轮** `fetch-missing-art.py`：`cards[].id` 就是 Bangumi 角色 id，直接问
   `api.bgm.tv/v0/characters/{id}` 拿 `images.large`，下载后 Pillow 转成 webp。**补回 1,566 张**。
2. **第二轮** `fetch-missing-art-by-name.py`：剩下的是「角色有条目但没图」，就按名字搜，
   只接受**名字完全相同**的另一条记录（同一个人重复登记），别的拼写一律不要，避免把别人的脸贴上去。
   **再补 63 张**。
3. **删除** `remove-artless-cards.js`：剩下 289 张确实无图（Bangumi 只有文字条目），从卡池里移除。
   只删卡片行，`works` 数组与下标原样保留，所以存档里的作品包不会指错；
   存档里被删卡的 key 由 `validKey()` 自动丢弃（列表文件 `removed-cards.txt`，删卡前的数据在 `_backup/`）。

结果：**41,678 张卡，41,678 张图，0 张缺图**。档位 N 28,815 / R 8,993 / SR 3,000 / SSR 750 / UR 120。
截图：`preview-recovered.png`（黑木小夜子、兄沢命斗就是补回来的）。

## 注意

角色资料与图片版权属 Bangumi 及其贡献者、各作品权利方，仅供本地个人研究使用，不要二次分发。
