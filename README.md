# NGA优化摸鱼体验（性能优化版）

基于开源项目 [kisshang1993/NGA-BBS-Script](https://github.com/kisshang1993/NGA-BBS-Script)（[GreasyFork 原版 v4.5.7](https://greasyfork.org/zh-CN/scripts/393991)）的深度性能优化与 Bug 修复分支。

完全保留原版所有功能、配置键名、黑名单/标签数据格式与 `PluginSupport` 第三方插件体系。

## 一键安装

安装前请先安装浏览器脚本管理器（推荐 [Tampermonkey](https://www.tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/)），并**禁用原版脚本**以避免冲突：

- **GitHub Raw 一键安装**：[点击安装 nga-bbs-script-optimized.user.js](https://raw.githubusercontent.com/linbainian/NGA-BBS-Script-Optimized/main/nga-bbs-script-optimized.user.js)
- **jsDelivr 镜像安装（国内访问更快）**：[点击安装（jsDelivr）](https://cdn.jsdelivr.net/gh/linbainian/NGA-BBS-Script-Optimized@main/nga-bbs-script-optimized.user.js)

> 如果此前用过原版，可先在原版设置面板中使用「导入/导出」导出配置字符串，再导入到本版本，即可无损迁移黑名单、标签与设置。

## 主要优化与修复

### 1. 性能与冷启动大幅提速
- **替换失效镜像源**：原版使用的 `mirrors.sustech.edu.cn` 已返回 `403 Forbidden`，现已全部替换为国内直连高速源 `s4.zstatic.net`（并内置多 CDN 容灾）。
- **重型依赖按需加载 / 零依赖替代**：
  - 将约 1 MB 的 **ECharts 5.3.0** 移出首屏 `@require`，改为仅在点击「查看用户活动记录」时按需拉取并缓存到 IndexedDB；
  - 用原生 `<input type="color">` + 预设色板替代 **Spectrum 1.8.0** 及百余行样式（保留 `AuthorMark.initSpectrum` 兼容签名）；
  - `UserEnhance` 全站版面字典改为打开统计弹窗时按需拉取并缓存 7 天，首屏零冗余 AJAX；
  - `ExcelMode` DOM 与 `EyeCareMode`/`DarkMode` 主题 CSS 按开关按需加载。
- **`@run-at document-start` 零闪烁**：纯 CSS 规则（缩图/GIF、隐藏头像/签名/版头/背景、护眼/暗黑底色、字号）与域名重定向在首屏解析前即生效。
- **事件驱动取代 `setInterval(100)`**：改为 `MutationObserver` + `requestAnimationFrame` 合批渲染 + 后台自动暂停的低频兜底检查；全量替换非标准 `[attr!=val]` 为原生标准 `:not([attr="val"])`。
- **不再强制把缩略图替换成原图**：默认保留 NGA 的 `.medium.jpg` 缩略图大幅省流提速，点击大图预览时自动加载 `data-srcorg` 原图（高级设置新增「楼内直接加载原图」可选开关）。
- **数据结构与布局优化**：`MarkAndBan` 黑名单/标签名单改用 `Map` 索引（`O(1)` 查找 + 防抖写盘）；`KeywordsBlock` 预编译正则缓存并移除每楼 `clone()` 整棵 DOM 树；`FoldQuote` 读写分离消除强制回流；`AutoPage` 改用 `IntersectionObserver`。

### 2. 彻底修复“图片缩小偶发不生效”与“GIF 完全不缩小”
- **容器级纯 CSS 方案**：不再依赖一次性 JS 给 `<img>` 打 class，直接覆盖 `#m_posts .c2` 内的正文、`.ubbcode`、贴条 `.comment_c`、附件 `[id^="postattach"]` 中的 **`img` 与 `video`（NGA 转码的 GIF `.mp4`）**，对折叠块 `[collapse]`、附件展开和懒加载图片 0ms 生效。
- 补全 `width: auto !important; height: auto !important; object-fit: contain !important;`，新增高级设置 **「图片缩放最大高度」**（填 `0` 不限高，填正数可限制超长竖图）。
- 被缩小的 GIF `<video>` 支持**双击切换原尺寸/缩略尺寸**；快捷键 `E`（隐藏贴内图片）已同步支持 `<video>` 动图。
- `ImgEnhance` 改为 `document` 捕获阶段单次事件委托，**绝不删改原生 `onload` / `onclick`**，不破坏 NGA 原生图片/GIF 交互。

### 3. 修复的高危 Bug 与安全问题
- **事件与内存泄漏**：修复 `ImgEnhance` 每层楼重复绑定 `#mc` click、`1ms setInterval` 加载失败永久空转、`keyup` 累积与 `unbind("mousemove")` 误杀；修复 `MarkAndBan` 多次开关「名单管理」重复绑定 7 个全局 click 导致点一次误删多条黑名单/标签；修复 `UserEnhance` 关闭图表未 `dispose()`。
- **数据安全**：修复菜单「修复脚本」调用 `window.localStorage.clear()` 误删 NGA 站内及其他脚本数据的问题，改为仅清理 `hld__` 前缀键。
- **逻辑与 XSS 修复**：修复 `KeywordsBlock` 贴条错用 `$el` 误删整楼贴条与正则失效、`MarkAndBan` 楼层直接打标签报 `setting.callback is not a function` 与引用块不显示新版标签、`HideImage` 快捷键判断写反、`ImgEnhance` 含 `about:blank` 时索引错位、`UserEnhance` 裸读 `script_muti_get_var_store` / `Promise.allSettled().catch` 死代码 / 空数据永久 pending / 深度统计并发重叠、`ShortCutKeys` 误扫黑名单表与 `contenteditable` 误触、`vstr2num` 版本号比较缺陷、`EyeCareMode` 全局 CSS 泄漏，并全面补齐 HTML 转义防范 DOM XSS。

## 开源许可与致谢

本项目遵循 [MIT License](./LICENSE)。感谢原作者 **HLD ([kisshang1993](https://github.com/kisshang1993))** 开发并开源了优秀的原版 [NGA-BBS-Script](https://github.com/kisshang1993/NGA-BBS-Script)。
