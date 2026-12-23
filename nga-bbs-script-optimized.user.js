// ==UserScript==
// @name         NGA优化摸鱼体验 (性能优化版)
// @namespace    https://github.com/linbainian/NGA-BBS-Script-Optimized
// @version      4.5.8
// @author       HLD (Original) / linbainian (Optimized)
// @description  基于 NGA优化摸鱼体验 v4.5.7 的深度性能优化与 Bug 修复版：事件驱动渲染、纯 CSS 图片与 GIF/视频缩放、按需加载重型依赖、修复内存与事件泄漏
// @license      MIT
// @homepageURL  https://github.com/linbainian/NGA-BBS-Script-Optimized
// @supportURL   https://github.com/linbainian/NGA-BBS-Script-Optimized/issues
// @downloadURL  https://raw.githubusercontent.com/linbainian/NGA-BBS-Script-Optimized/main/nga-bbs-script-optimized.user.js
// @updateURL    https://raw.githubusercontent.com/linbainian/NGA-BBS-Script-Optimized/main/nga-bbs-script-optimized.user.js
// @require      https://s4.zstatic.net/ajax/libs/jquery/3.4.0/jquery.min.js#sha512=Pa4Jto+LuCGBHy2/POQEbTh0reuoiEXQWXGn8S7aRlhcwpVkO8+4uoZVSOqUjdCsE+77oygfu2Tl+7qGHGIWsw==
// @require      https://s4.zstatic.net/ajax/libs/localforage/1.10.0/localforage.min.js#sha512=+BMamP0e7wn39JGL8nKAZ3yAQT2dL5oaXWr4ZYlTGkKOaoXM/Yj7c4oy50Ngz5yoUutAG17flueD4F6QpTlPng==
// @require      https://greasyfork.org/scripts/424901-nga-script-resource/code/NGA-Script-Resource.js?version=1268947
// @icon         https://i.loli.net/2021/04/07/8x3yFj2pWEKluSY.png
// @match        *://bbs.nga.cn/*
// @match        *://ngabbs.com/*
// @match        *://nga.178.com/*
// @match        *://g.nga.cn/*
// @run-at       document-start
// @grant        GM_registerMenuCommand
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      s4.zstatic.net
// @connect      cdn.bootcdn.net
// @connect      cdn.jsdelivr.net
// @connect      cdnjs.cloudflare.com
// @inject-into  content
// ==/UserScript==
//
// Upstream / Original Project:
//   NGA-BBS-Script (NGA优化摸鱼体验) v4.5.7 by HLD (kisshang1993)
//   https://github.com/kisshang1993/NGA-BBS-Script
//   https://greasyfork.org/zh-CN/scripts/393991
// Licensed under the MIT License. See LICENSE for full copyright notice.

/* global $, jQuery, localforage, SVG_ICON_MSG, SVG_ICON_SETTING, IMG_REWARD_ALIPAY, IMG_REWARD_WXPAY, IMG_EXCEL_ICON, IMG_ICON_REFRESH, IMG_ICON_LEFT, POWER_BY_NGASCRIPT, CHINESE_CONVERT_ISO3166_1, CHINA_PROVINCE, getExcelTheme */

(function () {
    'use strict';

    /**
     * NGA摸鱼主脚本（性能优化重构版）
     * @class NGABBSScript
     * @constructor
     */
    class NGABBSScript {
        constructor() {
            // 配置
            this.setting = {
                original: [],
                normal: {},
                advanced: {}
            }
            // 模块
            this.modules = []
            // 样式
            this.style = ''
            // 数据存储
            this.store = {}
            // 引用库（echarts 按需懒加载后再挂载，保持插件兼容）
            this.libs = {$, echarts: null, localforage}
            // 懒加载 ECharts 的 Promise 缓存
            this._echartsPromise = null
            // 调度器内部状态
            this._observer = null
            this._bodyObserver = null
            this._observedTarget = null
            this._rafId = null
            this._fallbackTimer = null
            this._initialized = false
            this._settingLoaded = false
            this._lastHref = window.location.href
            this._pendingRootClasses = new Map()
            this._pendingStyles = new Map()
            this._earlyFlushBound = false
        }
        /**
         * HTML 转义，防范 DOM XSS 与属性截断
         * @method escapeHtml
         * @param {*} value
         * @return {String}
         */
        escapeHtml(value) {
            if (value === null || value === undefined) return ''
            return String(value)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;')
        }
        /**
         * 将 3 位或 6 位 Hex 颜色归一化为标准 #rrggbb（兼容原生 input[type=color] 并防 CSS 注入）
         * @method normalizeHexColor
         * @param {String} color
         * @param {String} fallback
         * @return {String}
         */
        normalizeHexColor(color, fallback = '#000000') {
            if (typeof color !== 'string') return fallback
            const c = color.trim()
            if (/^#[0-9a-fA-F]{6}$/.test(c)) return c.toLowerCase()
            if (/^#[0-9a-fA-F]{3}$/.test(c)) {
                return ('#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]).toLowerCase()
            }
            return fallback
        }
        /**
         * 语义化版本号逐段数值比较（修复 4.10.0 == 5.0.0 的旧算法缺陷）
         * @method compareVersion
         * @param {String} v1
         * @param {String} v2
         * @return {Number} 1 | 0 | -1
         */
        compareVersion(v1, v2) {
            const parse = v => String(v || '0').split('-')[0].split('.').map(n => parseInt(n, 10) || 0)
            const a = parse(v1)
            const b = parse(v2)
            const len = Math.max(a.length, b.length)
            for (let i = 0; i < len; i++) {
                const diff = (a[i] || 0) - (b[i] || 0)
                if (diff !== 0) return diff > 0 ? 1 : -1
            }
            return 0
        }
        /**
         * 同步在 <html> 与 <body> 上切换状态 class（兼容 document-start 极早阶段 documentElement 为 null）
         * @method toggleRootClass
         * @param {String} className
         * @param {Boolean} [force]
         * @return {Boolean}
         */
        toggleRootClass(className, force) {
            const root = document.documentElement
            if (!root) {
                const prev = this._pendingRootClasses.get(className) || false
                const next = force !== undefined ? Boolean(force) : !prev
                this._pendingRootClasses.set(className, next)
                this._bindEarlyRootFlush()
                return next
            }
            const has = force !== undefined ? Boolean(force) : !root.classList.contains(className)
            root.classList.toggle(className, has)
            if (document.body) {
                document.body.classList.toggle(className, has)
            }
            return has
        }
        /**
         * 注入或更新命名 <style> 标签（兼容 document-start 极早阶段）
         * @method injectStyle
         * @param {String} id
         * @param {String} cssText
         */
        injectStyle(id, cssText) {
            const parent = document.head || document.documentElement
            if (!parent) {
                this._pendingStyles.set(id, cssText)
                this._bindEarlyRootFlush()
                return
            }
            let el = document.getElementById(id)
            if (!el) {
                el = document.createElement('style')
                el.id = id
                parent.appendChild(el)
            }
            if (el.textContent !== cssText) {
                el.textContent = cssText
            }
        }
        _bindEarlyRootFlush() {
            if (this._earlyFlushBound) return
            this._earlyFlushBound = true
            const flush = () => {
                if (!document.documentElement) return false
                this._pendingRootClasses.forEach((val, cls) => {
                    document.documentElement.classList.toggle(cls, val)
                    if (document.body) document.body.classList.toggle(cls, val)
                })
                this._pendingRootClasses.clear()
                this._pendingStyles.forEach((css, id) => {
                    this.injectStyle(id, css)
                })
                this._pendingStyles.clear()
                return true
            }
            if (flush()) return
            const mo = new MutationObserver(() => {
                if (flush()) mo.disconnect()
            })
            mo.observe(document, {childList: true, subtree: true})
        }
        /**
         * 按需懒加载 ECharts（多 CDN 容灾 + IndexedDB 源码缓存，首屏零编译开销）
         * @method loadEcharts
         * @return {Promise<Object>}
         */
        loadEcharts() {
            if (this.libs.echarts) return Promise.resolve(this.libs.echarts)
            if (typeof unsafeWindow !== 'undefined' && unsafeWindow.echarts) {
                this.libs.echarts = unsafeWindow.echarts
                return Promise.resolve(this.libs.echarts)
            }
            if (this._echartsPromise) return this._echartsPromise

            const urls = [
                'https://s4.zstatic.net/ajax/libs/echarts/5.3.0/echarts.min.js',
                'https://cdn.bootcdn.net/ajax/libs/echarts/5.3.0/echarts.min.js',
                'https://cdn.jsdelivr.net/npm/echarts@5.3.0/dist/echarts.min.js',
                'https://cdnjs.cloudflare.com/ajax/libs/echarts/5.3.0/echarts.min.js'
            ]
            const cacheKey = 'HLD_ECHARTS_5_3_0_SRC'

            const evalEcharts = code => {
                const mod = {exports: {}}
                const fn = new Function('module', 'exports', `${code}\nreturn (typeof echarts !== 'undefined' ? echarts : (module.exports && module.exports.init ? module.exports : exports));`)
                const lib = fn(mod, mod.exports)
                if (!lib || typeof lib.init !== 'function') {
                    throw new Error('ECharts 模块求值失败')
                }
                this.libs.echarts = lib
                return lib
            }

            const fetchViaGM = url => new Promise((resolve, reject) => {
                if (typeof GM_xmlhttpRequest !== 'function') {
                    reject(new Error('GM_xmlhttpRequest 不可用'))
                    return
                }
                GM_xmlhttpRequest({
                    method: 'GET',
                    url,
                    timeout: 15000,
                    onload: res => {
                        if (res.status >= 200 && res.status < 300 && res.responseText && res.responseText.length > 50000) {
                            resolve(res.responseText)
                        } else {
                            reject(new Error(`HTTP ${res.status}`))
                        }
                    },
                    onerror: () => reject(new Error('网络错误')),
                    ontimeout: () => reject(new Error('请求超时'))
                })
            })

            const loadViaScriptTag = url => new Promise((resolve, reject) => {
                const s = document.createElement('script')
                s.src = url
                s.async = true
                s.onload = () => {
                    const lib = (typeof unsafeWindow !== 'undefined' && unsafeWindow.echarts) || window.echarts
                    if (lib && typeof lib.init === 'function') {
                        this.libs.echarts = lib
                        resolve(lib)
                    } else {
                        reject(new Error('script 标签加载后未找到 echarts'))
                    }
                }
                s.onerror = () => reject(new Error('script 标签加载失败'))
                ;(document.head || document.documentElement).appendChild(s)
            })

            this._echartsPromise = (async () => {
                // 优先读取本地 IndexedDB 源码缓存
                try {
                    const cached = await localforage.getItem(cacheKey)
                    if (cached && typeof cached === 'string') {
                        return evalEcharts(cached)
                    }
                } catch {}

                // 依次尝试各 CDN
                let lastErr = null
                for (const url of urls) {
                    try {
                        const code = await fetchViaGM(url)
                        const lib = evalEcharts(code)
                        localforage.setItem(cacheKey, code).catch(() => {})
                        return lib
                    } catch (err) {
                        lastErr = err
                    }
                }
                // 兜底降级：通过 <script> 标签注入
                for (const url of urls) {
                    try {
                        return await loadViaScriptTag(url)
                    } catch (err) {
                        lastErr = err
                    }
                }
                this._echartsPromise = null
                throw lastErr || new Error('ECharts 加载失败')
            })()

            return this._echartsPromise
        }
        /**
         * 获取模块对象
         * @method getModule
         * @param {String} name 模块name
         * @return {Object} 模块对象
         */
        getModule(name) {
            for (const m of this.modules) {
                if (m.name && m.name === name) {
                    return m
                }
            }
            return null
        }
        /**
         * 全程渲染函数（仅在 DOM 变动或低频兜底检查时调用）
         * @method renderAlways
         */
        renderAlways() {
            for (const module of this.modules) {
                if (!module.renderAlwaysFunc) continue
                try {
                    module.renderAlwaysFunc(this)
                } catch (error) {
                    this.printLog(`[${module.name}]模块在[renderAlwaysFunc()]中运行失败！`)
                    console.log(error)
                }
            }
        }
        /**
         * 列表页渲染函数（使用原生标准 :not() 选择器）
         * @method renderThreads
         */
        renderThreads() {
            const rows = document.querySelectorAll('.topicrow:not([hld-threads-render="ok"])')
            if (rows.length === 0) return
            for (let i = 0; i < rows.length; i++) {
                const $el = $(rows[i])
                for (const module of this.modules) {
                    if (!module.renderThreadsFunc) continue
                    try {
                        module.renderThreadsFunc($el, this)
                    } catch (error) {
                        this.printLog(`[${module.name}]模块在[renderThreadsFunc()]中运行失败！`)
                        console.log(error)
                    }
                }
                rows[i].setAttribute('hld-threads-render', 'ok')
            }
        }
        /**
         * 详情页渲染函数（使用原生标准 :not() 选择器，并支持增量动态内容钩子）
         * @method renderForms
         */
        renderForms() {
            const posts = document.querySelectorAll('.forumbox.postbox:not([hld-forms-render="ok"])')
            for (let i = 0; i < posts.length; i++) {
                const dom = posts[i]
                // 等待NGA页面渲染完成
                if (!dom.querySelector('.small_colored_text_btn')) continue
                const $el = $(dom)
                for (const module of this.modules) {
                    if (!module.renderFormsFunc) continue
                    try {
                        module.renderFormsFunc($el, this)
                    } catch (error) {
                        this.printLog(`[${module.name}]模块在[renderFormsFunc()]中运行失败！`)
                        console.log(error)
                    }
                }
                dom.setAttribute('hld-forms-render', 'ok')
            }
            // 处理楼层已渲染后才动态插入的内容（如展开折叠块、附件、动态贴条、点击加载的动图）
            for (const module of this.modules) {
                if (!module.renderDynamicFunc) continue
                try {
                    module.renderDynamicFunc(this)
                } catch (error) {
                    this.printLog(`[${module.name}]模块在[renderDynamicFunc()]中运行失败！`)
                    console.log(error)
                }
            }
        }
        /**
         * 添加模块
         * @method addModule
         * @param {Object} module 模块对象
         */
        addModule(module) {
            // 组件预处理函数
            if (module.preProcFunc) {
                try {
                    module.preProcFunc(this)
                } catch (error) {
                    this.printLog(`[${module.name}]模块在[preProcFunc()]中运行失败！`)
                    console.log(error)
                }
            }
            // 添加设置
            const addSetting = setting => {
                // 标准模块配置
                if (setting.shortCutCode && this.setting.normal.shortcutKeys) {
                    this.setting.normal.shortcutKeys.push(setting.shortCutCode)
                }
                if (setting.key) {
                    this.setting[setting.type || 'normal'][setting.key] = setting.default ?? ''
                    this.setting.original.push(setting)
                }
            }
            // 功能板块
            if (module.setting && !Array.isArray(module.setting)) {
                addSetting(module.setting)
            }
            if (module.settings && Array.isArray(module.settings)) {
                for (const setting of module.settings) {
                    addSetting(setting)
                }
            }
            // 添加样式
            if (module.style) {
                this.style += module.style
            }
            this.modules.push(module)
        }
        /**
         * 判断当前页面是否为列表页
         * @method isThreads
         * @return {Boolean} 判断状态
         */
        isThreads() {
            return !!document.getElementById('m_threads')
        }
        /**
         * 判断当前页面是否为详情页
         * @method isForms
         * @return {Boolean} 判断状态
         */
        isForms() {
            return !!document.getElementById('m_posts')
        }
        /**
         * 抛出异常
         * @method throwError
         * @param {String} msg 异常信息
         */
        throwError(msg) {
            alert(msg)
            throw new Error(msg)
        }
        /**
         * document-start 早期初始化：提前加载配置、执行域名重定向、注入预样式消除首屏闪烁
         * @method earlyInit
         */
        earlyInit() {
            this.loadSetting()
            let earlyCss = ''
            for (const module of this.modules) {
                if (module.earlyInitFunc) {
                    try {
                        const res = module.earlyInitFunc(this)
                        if (typeof res === 'string') earlyCss += res
                    } catch (error) {
                        this.printLog(`[${module.name}]模块在[earlyInitFunc()]中运行失败！`)
                        console.log(error)
                    }
                }
            }
            if (earlyCss) {
                this.injectStyle('hld__early_style', earlyCss)
            }
        }
        /**
         * 同步 <html> 上的 hld__* 状态类到 <body>
         * @method syncRootClassesToBody
         */
        syncRootClassesToBody() {
            if (!document.body) return
            document.documentElement.classList.forEach(cls => {
                if (cls.startsWith('hld__')) {
                    document.body.classList.add(cls)
                }
            })
        }
        /**
         * 初始化
         * @method init
         */
        init() {
            if (this._initialized) return
            this._initialized = true
            // 开始初始化
            this.printLog('初始化...')
            localforage.config({name: 'NGA BBS Script DB'})
            const startInitTime = Date.now()
            const modulesTable = []
        // 同步配置（已由 earlyInit 加载过则不重复）
            if (!this._settingLoaded) {
                this.loadSetting()
            }
            // 将 document-start 挂载在 <html> 的状态类同步至 <body>
            this.syncRootClassesToBody()
            // 组件初始化函数
            for (const module of this.modules) {
                if (module.initFunc) {
                    try {
                        module.initFunc(this)
                    } catch (error) {
                        this.printLog(`[${module.name}]模块在[initFunc()]中运行失败！`)
                        console.log(error)
                    }
                }
            }
            // 组件后处理函数
            for (const module of this.modules) {
                if (module.postProcFunc) {
                    try {
                        module.postProcFunc(this)
                    } catch (error) {
                        this.printLog(`[${module.name}]模块在[postProcFunc()]中运行失败！`)
                        console.log(error)
                    }
                }
            }
            // 动态样式
            for (const module of this.modules) {
                if (module.asyncStyle) {
                    try {
                        const css = module.asyncStyle(this)
                        if (css) this.style += css
                    } catch (error) {
                        this.printLog(`[${module.name}]模块在[asyncStyle()]中运行失败！`)
                        console.log(error)
                    }
                }
                modulesTable.push({
                    name: module.title || module.name || 'UNKNOW',
                    type: module.type == 'plugin' ? '插件' : '标准模块',
                    version: module.version || '-'
                })
            }
            // 插入主样式
            this.injectStyle('hld__main_style', this.style)
            // 初始化完成
            const endInitTime = Date.now()
            this.printLog(`[v${this.getInfo().version}] 初始化完成: 共加载${this.modules.length}个模块，总耗时${endInitTime - startInitTime}ms`)
            console.log('%c反馈问题请前往: https://github.com/kisshang1993/NGA-BBS-Script/issues', 'color:orangered;font-weight:bolder')
        }
        /**
         * 调度一次合并渲染（使用 rAF 合并同帧多次 DOM 变更）
         * @method scheduleRender
         */
        scheduleRender() {
            if (this._rafId !== null) return
            const raf = window.requestAnimationFrame || (cb => setTimeout(cb, 16))
            this._rafId = raf(() => {
                this._rafId = null
                this.renderTick()
            })
        }
        /**
         * 执行一轮渲染
         * @method renderTick
         */
        renderTick() {
            if (document.hidden) return
            this.renderAlways()
            if (this.isThreads()) this.renderThreads()
            if (this.isForms()) this.renderForms()
        }
        /**
         * 启动事件驱动渲染（MutationObserver + 后台感知低频兜底）
         * @method startObservers
         */
        startObservers() {
            // 首次立即渲染
            this.renderTick()

            const attachObserver = () => {
                const target = document.getElementById('mc') || document.body
                if (!target || this._observedTarget === target) return
                if (this._observer) this._observer.disconnect()
                this._observedTarget = target
                this._observer = new MutationObserver(mutations => {
                    for (let i = 0; i < mutations.length; i++) {
                        if (mutations[i].addedNodes.length > 0) {
                            this.scheduleRender()
                            return
                        }
                    }
                })
                this._observer.observe(target, {childList: true, subtree: true})
                // 浅层监听 body 直接子节点，0 开销感知 NGA 挂载在 body 下的顶层菜单（如 #startmenu）
                if (target !== document.body && document.body && !this._bodyObserver) {
                    this._bodyObserver = new MutationObserver(mutations => {
                        for (let i = 0; i < mutations.length; i++) {
                            if (mutations[i].addedNodes.length > 0) {
                                this.scheduleRender()
                                return
                            }
                        }
                    })
                    this._bodyObserver.observe(document.body, {childList: true, subtree: false})
                }
            }
            attachObserver()

            // 如果之前绑在 body 上，等 #mc 出现后收窄监听范围以进一步降耗
            const startFallbackTimer = () => {
                if (this._fallbackTimer) return
                this._fallbackTimer = setInterval(() => {
                    if (document.hidden) return
                    const mc = document.getElementById('mc')
                    if (mc && this._observedTarget !== mc) {
                        attachObserver()
                    }
                    // 仅在 URL 变化、未挂载设置菜单或检测到未渲染楼层/列表行时触发兜底渲染
                    const hrefChanged = window.location.href !== this._lastHref
                    if (hrefChanged) {
                        this._lastHref = window.location.href
                        this.scheduleRender()
                        return
                    }
                    if ((document.getElementById('startmenu') && !document.getElementById('hld__setting'))
                        || document.querySelector('.topicrow:not([hld-threads-render="ok"]), .forumbox.postbox:not([hld-forms-render="ok"])')) {
                        this.scheduleRender()
                    }
                }, 1000)
            }
            const stopFallbackTimer = () => {
                if (this._fallbackTimer) {
                    clearInterval(this._fallbackTimer)
                    this._fallbackTimer = null
                }
            }

            if (!document.hidden) startFallbackTimer()
            document.addEventListener('visibilitychange', () => {
                if (document.hidden) {
                    stopFallbackTimer()
                } else {
                    this.scheduleRender()
                    startFallbackTimer()
                }
            })
            window.addEventListener('hashchange', () => this.scheduleRender())
            window.addEventListener('popstate', () => this.scheduleRender())
        }
        /**
         * 通知弹框
         * @method popNotification
         * @param {String} msg 消息内容
         * @param {Number} duration 显示时长(ms)
         */
        popNotification(msg, duration=1000) {
            if (!document.body) return
            $('#hld__noti_container').length == 0 && $('body').append('<div id="hld__noti_container"></div>')
            let $msgBox = $('<div class="hld__noti-msg"></div>').text(msg)
            $('#hld__noti_container').append($msgBox)
            $msgBox.slideDown(100)
            setTimeout(() => { $msgBox.fadeOut(500) }, duration)
            setTimeout(() => { $msgBox.remove() }, duration + 500)
        }
        /**
         * 消息弹框
         * @method popMsg
         * @param {String} msg 消息内容
         * @param {String} type 消息类型 [ok, err, warn]
         */
        popMsg(msg, type='ok') {
            if (!document.body) return
            $('.hld__msg').length > 0 && $('.hld__msg').remove()
            let $msg = $(`<div class="hld__msg hld__msg-${type}">${msg}</div>`)
            $('body').append($msg)
            $msg.slideDown(200)
            setTimeout(() => { $msg.fadeOut(500) }, type == 'ok' ? 2000 : 5000)
            setTimeout(() => { $msg.remove() }, type == 'ok' ? 2500 : 5500)
        }
        /**
         * 打印控制台消息
         * @method printLog
         * @param {String} msg 消息内容
         */
        printLog(msg) {
            console.log(`%cNGA%cScript%c ${msg}`,
                'background: #222;color: #fff;font-weight:bold;padding:2px 2px 2px 4px;border-radius:4px 0 0 4px;',
                'background: #fe9a00;color: #000;font-weight:bold;padding:2px 4px 2px 2px;border-radius:0px 4px 4px 0px;',
                'background:none;color:#000;'
            )
        }
        /**
         * 读取值
         * @method getValue
         * @param {String} key
         */
        getValue(key) {
            try {
                const gmVal = GM_getValue(key)
                if (gmVal !== undefined && gmVal !== null) return gmVal
                return window.localStorage.getItem(key)
            } catch {
                // 兼容性代码
                try { return window.localStorage.getItem(key) } catch { return null }
            }
        }
        /**
         * 写入值
         * @method setValue
         * @param {String} key
         * @param {String} value
         */
        setValue(key, value) {
            try {
                GM_setValue(key, value)
            } catch {}
        }
        /**
         * 删除值
         * @method deleteValue
         * @param {String} key
         */
        deleteValue(key) {
            try {
                GM_deleteValue(key)
            } catch {}
            try {
                window.localStorage.removeItem(key)
            } catch {}
        }
        /**
         * 保存配置到本地
         * @method saveSetting
         * @param {String} msg 自定义消息信息
         */
        saveSetting(msg='保存配置成功，刷新页面生效') {
            // 基础设置
            for (let k in this.setting.normal) {
                const el = document.getElementById('hld__cb_' + k)
                if (el && el.nodeName === 'INPUT') {
                    this.setting.normal[k] = el.checked
                }
            }
            this.setValue('hld__NGA_setting', JSON.stringify(this.setting.normal))
            // 高级设置
            for (let k in this.setting.advanced) {
                const el = document.getElementById('hld__adv_' + k)
                if (el) {
                    const originalSetting = this.setting.original.find(s => s.type == 'advanced' && s.key == k)
                    if (!originalSetting) continue
                    const valueType = typeof originalSetting.default
                    const inputType = el.nodeName
                    if (inputType == 'SELECT') {
                        this.setting.advanced[k] = $(el).val()
                    } else {
                        if (valueType == 'boolean') {
                            this.setting.advanced[k] = el.checked
                        }
                        if (valueType == 'number') {
                            this.setting.advanced[k] = +$(el).val()
                        }
                        if (valueType == 'string') {
                            this.setting.advanced[k] = $(el).val()
                        }
                    }
                }
            }
            this.setValue('hld__NGA_advanced_setting', JSON.stringify(this.setting.advanced))
            msg && this.popMsg(msg)
        }
        /**
         * 从本地读取配置
         * @method loadSetting
         */
        loadSetting() {
            // 基础设置
            try {
                const settingStr = this.getValue('hld__NGA_setting')
                if (settingStr) {
                    let localSetting = JSON.parse(settingStr)
                    for (let k in this.setting.normal) {
                        !Object.prototype.hasOwnProperty.call(localSetting, k) && (localSetting[k] = this.setting.normal[k])
                        if (k == 'shortcutKeys') {
                            if (!Array.isArray(localSetting[k])) {
                                localSetting[k] = [...this.setting.normal[k]]
                            } else if (localSetting[k].length < this.setting.normal[k].length) {
                                const offset_count = this.setting.normal[k].length - localSetting[k].length
                                localSetting[k] = localSetting[k].concat(this.setting.normal[k].slice(-offset_count))
                            }
                            // 更改默认按键
                            let index = 0
                            for (const module of this.modules) {
                                if (module.setting && module.setting.shortCutCode) {
                                    if (localSetting[k][index] != module.setting.shortCutCode) {
                                        module.setting.rewriteShortCutCode = localSetting[k][index]
                                    }
                                    index += 1
                                } else if (module.settings) {
                                    for (const setting of module.settings) {
                                        if (setting.shortCutCode) {
                                            if (localSetting[k][index] != setting.shortCutCode) {
                                                setting.rewriteShortCutCode = localSetting[k][index]
                                            }
                                            index += 1
                                        }
                                    }
                                }
                            }
                        }
                    }
                    for (let k in localSetting) {
                        !Object.prototype.hasOwnProperty.call(this.setting.normal, k) && delete localSetting[k]
                    }
                    this.setting.normal = localSetting
                }
                // 高级设置
                const advancedSettingStr = this.getValue('hld__NGA_advanced_setting')
                if (advancedSettingStr) {
                    let localAdvancedSetting = JSON.parse(advancedSettingStr)
                    for (let k in this.setting.advanced) {
                        !Object.prototype.hasOwnProperty.call(localAdvancedSetting, k) && (localAdvancedSetting[k] = this.setting.advanced[k])
                    }
                    for (let k in localAdvancedSetting) {
                        !Object.prototype.hasOwnProperty.call(this.setting.advanced, k) && delete localAdvancedSetting[k]
                    }
                    this.setting.advanced = localAdvancedSetting
                }
                this._settingLoaded = true
            } catch (e) {
                this.throwError(`【NGA-Script】读取配置文件出现错误，无法加载配置文件!\n错误问题: ${e}\n\n请尝试使用【修复脚本】来修复此问题`)
            }
        }
        /**
         * 检查是否更新（使用语义化版本比较）
         * @method checkUpdate
         */
        checkUpdate() {
            const getMidVer = str => {
                const parts = String(str || '0.0').split('-')[0].split('.')
                return `${parts[0] || 0}.${parts[1] || 0}`
            }
            const curVer = this.getInfo().version
            const cver = this.getValue('hld__NGA_version')
            if (cver) {
                if (this.compareVersion(curVer, cver) > 0) {
                    this.setValue('hld__NGA_version', curVer)
                    if (this.compareVersion(getMidVer(curVer), getMidVer(cver)) > 0 && document.body) {
                        const focus = ''
                        $('body').append(`<div id="hld__updated" class="animated-1s bounce"><p><a href="javascript:void(0)" class="hld__setting-close">×</a><b>NGA-Script已更新至v${this.escapeHtml(curVer)}</b></p>${focus}<p><a class="hld__readme" href="https://greasyfork.org/zh-CN/scripts/393991-nga%E4%BC%98%E5%8C%96%E6%91%B8%E9%B1%BC%E4%BD%93%E9%AA%8C" target="_blank">查看更新内容</a></p></div>`)
                        $('body').one('click', '#hld__updated a', function () {
                            $(this).parents('#hld__updated').remove()
                        })
                    }
                }
            } else {
                this.setValue('hld__NGA_version', curVer)
            }
        }
        /**
         * 创建储存对象实例
         * @param {String} instanceName 实例名称
         */
        createStorageInstance(instanceName) {
            if (!instanceName || Object.keys(this.store).includes(instanceName)) {
                this.throwError('【NGA-Script】创建储存对象实例失败，实例名称不能为空或实例名称已存在')
            }
            const lfInstance = localforage.createInstance({name: instanceName})
            this.store[instanceName] = lfInstance
            return lfInstance
        }
        /**
         * 运行脚本（两阶段启动：document-start 预注样式 + DOMContentLoaded 完整初始化与事件驱动观察）
         * @method run
         */
        run() {
            this.earlyInit()
            const startMain = () => {
                if (this._mainScheduled) return
                this._mainScheduled = true
                // 让出一次事件循环，兼容其他在 document-end 挂载到 unsafeWindow.ngaScriptPlugins 的外部插件
                setTimeout(() => {
                    this.checkUpdate()
                    this.init()
                    this.startObservers()
                }, 0)
            }
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', startMain, {once: true})
                window.addEventListener('load', startMain, {once: true})
            } else {
                startMain()
            }
        }
        /**
         * 获取脚本信息
         * @method getInfo
         * @return {Object} 脚本信息对象
         */
        getInfo() {
            const ver = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) ? GM_info.script.version : '4.5.8'
            return {
                version: ver,
                author: 'HLD',
                github: 'https://github.com/kisshang1993/NGA-BBS-Script',
                update: 'https://greasyfork.org/zh-CN/scripts/393991-nga%E4%BC%98%E5%8C%96%E6%91%B8%E9%B1%BC%E4%BD%93%E9%AA%8C'
            }
        }
    }

    /* 注册菜单按钮 */
    try {
        // 设置面板
        GM_registerMenuCommand('设置面板', function () {
            $('#hld__setting_cover').css('display', 'block')
            $('html, body').animate({scrollTop: 0}, 500)
        })
        // 清理缓存
        GM_registerMenuCommand('清理缓存', function () {
            if (window.confirm('此操作为清理Local Storage与IndexedDB部分缓存内容，不会清理配置\n\n继续请点击【确定】')) {
                script.deleteValue('hld__NGA_post_author')
                localforage.clear()
                Object.values(script.store).forEach(st => st && st.clear && st.clear().catch(() => {}))
                alert('操作成功，请刷新页面重试')
            }
        })
        // 修复脚本（仅清理本脚本 hld__ 前缀数据，绝不误删 NGA 站内和其他脚本的 localStorage）
        GM_registerMenuCommand('修复脚本', function () {
            if (window.confirm('如脚本运行失败或无效，尝试修复脚本，这会清除本脚本的所有数据\n* 数据包含配置，各种名单等（不会影响 NGA 网站本身或其他脚本的数据）\n* 此操作不可逆转，请谨慎操作\n\n继续请点击【确定】')) {
                try {
                    GM_listValues().forEach(key => GM_deleteValue(key))
                } catch {}
                try {
                    const keysToRemove = []
                    for (let i = 0; i < window.localStorage.length; i++) {
                        const k = window.localStorage.key(i)
                        if (k && k.startsWith('hld__')) keysToRemove.push(k)
                    }
                    keysToRemove.forEach(k => window.localStorage.removeItem(k))
                } catch {}
                alert('操作成功，请刷新页面重试')
            }
        })
        // 反馈问题
        GM_registerMenuCommand('反馈问题', function () {
            if (window.confirm('如脚本运行失败而且修复后也无法运行，请反馈问题报告\n* 问题报告请包含使用的: [浏览器]，[脚本管理器]，[脚本版本]\n* 描述问题最好以图文并茂的形式\n* 如脚本运行失败，建议提供F12控制台的红色错误输出以辅助排查\n\n默认打开的为Greasy Fork的反馈页面，有能力最好去Github Issue反馈问题，可以获得优先处理\n\n即将打开反馈页面，继续请点击【确定】')) {
                window.open('https://greasyfork.org/zh-CN/scripts/393991-nga%E4%BC%98%E5%8C%96%E6%91%B8%E9%B1%BC%E4%BD%93%E9%AA%8C/feedback')
            }
        })
    } catch (e) {
        // 不支持此命令
        console.warn(`【NGA Script】警告: 此脚本管理器不支持菜单按钮，可能会导致新特性无法正常使用，建议更改脚本管理器为
        Tampermonkey[https://www.tampermonkey.net/] 或 Violentmonkey[https://violentmonkey.github.io/]`)
    }

    /* 标准模块 */
    /**
     * 设置模块
     * @name SettingPanel
     * @description 提供脚本的设置面板，提供配置修改，保存等基础功能
     */
    const SettingPanel = {
        name: 'SettingPanel',
        title: '设置模块',
        initFunc() {
            //设置面板
            let $panelDom = $(`
            <div id="hld__setting_cover" class="animated zoomIn">
                <div id="hld__setting_panel">
                    <a href="javascript:void(0)" id="hld__setting_close" class="hld__setting-close" close-type="hide">×</a>
                    <p class="hld__sp-title"><a title="更新地址" href="https://greasyfork.org/zh-CN/scripts/393991-nga%E4%BC%98%E5%8C%96%E6%91%B8%E9%B1%BC%E4%BD%93%E9%AA%8C" target="_blank">NGA优化摸鱼体验<span class="hld__script-info">v${script.getInfo().version}</span></a></p>
                    <div class="hld__field">
                        <p class="hld__sp-section">显示优化</p>
                        <div id="hld__normal_left"></div>
                    </div>
                    <div class="hld__field">
                        <p class="hld__sp-section">功能增强</p>
                        <div id="hld__normal_right"></div>
                    </div>
                    <div style="clear:both"></div>
                    <div class="hld__advanced-setting">
                        <button id="hld__advanced_button">+</button><span>高级设置</span>
                        <div class="hld__advanced-setting-panel">
                            <p><svg t="1590560820184" class="icon" viewBox="0 0 1040 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="2738" width="200" height="200"><path d="M896.355855 975.884143 127.652332 975.884143c-51.575656 0-92.993974-19.771299-113.653503-54.238298-20.708648-34.515095-18.194384-79.5815 6.9022-123.5632L408.803663 117.885897c25.244964-44.376697 62.767556-69.77004 102.953813-69.77004 40.136116 0 77.658707 25.393343 103.002932 69.671803L1003.006873 798.131763c25.097608 44.030819 27.711132 89.049129 6.952342 123.514081C989.348806 956.159916 947.881368 975.884143 896.355855 975.884143L896.355855 975.884143 896.355855 975.884143 896.355855 975.884143 896.355855 975.884143zM511.805572 119.511931c-12.769838 0-27.414373 12.376888-39.298028 33.134655L84.656075 832.892451c-12.130272 21.350261-14.989389 40.530089-7.741311 52.611242 7.297197 12.08013 25.787316 19.033495 50.737568 19.033495l768.703523 0c24.997324 0 43.439348-6.903224 50.736545-19.033495 7.197936-12.031011 4.387937-31.210839-7.791453-52.5611L551.055504 152.646586C539.220968 131.888819 524.527314 119.511931 511.805572 119.511931L511.805572 119.511931 511.805572 119.511931 511.805572 119.511931 511.805572 119.511931zM512.004093 653.807726c-20.1182 0-36.488029-15.975856-36.488029-35.69906L475.516064 296.773124c0-19.723204 16.369829-35.698037 36.488029-35.698037 20.117177 0 36.485983 15.975856 36.485983 35.698037l0 321.335543C548.490076 637.832893 532.12127 653.807726 512.004093 653.807726L512.004093 653.807726 512.004093 653.807726 512.004093 653.807726zM511.757476 828.308039c31.359218 0 56.851822-24.950252 56.851822-55.717999s-25.491581-55.716976-56.851822-55.716976c-31.408337 0-56.851822 24.949228-56.851822 55.716976S480.349139 828.308039 511.757476 828.308039L511.757476 828.308039 511.757476 828.308039 511.757476 828.308039z" p-id="2739"></path></svg> 鼠标停留在<span class="hld__help" title="详细描述">选项文字</span>上可以显示详细描述，设置有误可能会导致插件异常或者无效！</p>
                            <table id="hld__advanced_left"></table>
                            <table id="hld__advanced_right"></table>
                        </div>
                    </div>
                    <div class="hld__buttons">
                        <span id="hld_setting_panel_buttons"></span>
                        <span>
                            <button class="hld__btn" id="hld__save__data">保存设置</button>
                        </span>
                    </div>
                </div>
            </div>
            `)
            const insertDom = setting => {
                if (setting.type === 'normal') {
                    $panelDom.find(`#hld__normal_${setting.menu || 'left'}`).append(`
                    <p><label ${setting.desc ? 'class="hld__help" help="'+setting.desc+'"' : ''}><input type="checkbox" id="hld__cb_${setting.key}"> ${setting.title || setting.key}${setting.shortCutCode ? '（快捷键切换[<b>'+script.getModule('ShortCutKeys').getCodeName(setting.rewriteShortCutCode || setting.shortCutCode)+'</b>]）' : ''}</label></p>
                    `)
                    if (setting.extra) {
                        $panelDom.find(`#hld__cb_${setting.key}`).attr('enable', `hld__${setting.key}_${setting.extra.mode || 'fold'}`)
                        $panelDom.find(`#hld__normal_${setting.menu || 'left'}`).append(`
                        <div class="hld__sp-${setting.extra.mode || 'fold'}" id="hld__${setting.key}_${setting.extra.mode || 'fold'}" data-id="hld__${setting.key}">
                            <p><button id="${setting.extra.id}">${setting.extra.label}</button></p>
                        </div>
                        `)
                    }
                }
                if (setting.type === 'advanced') {
                    let formItem = ''
                    const valueType = typeof setting.default
                    if (valueType === 'boolean') {
                        formItem = `<input type="checkbox" id="hld__adv_${setting.key}">`
                    }
                    if (valueType === 'number') {
                        formItem = `<input type="number" id="hld__adv_${setting.key}">`
                    }
                    if (valueType === 'string') {
                        if (setting.options) {
                            let t = ''
                            for (const option of setting.options) {
                                t += `<option value="${option.value}">${option.label}</option>`
                            }
                            formItem = `<select id="hld__adv_${setting.key}">${t}</select>`
                        } else {
                            formItem = `<input type="text" id="hld__adv_${setting.key}">`
                        }
                    }
                    $panelDom.find(`#hld__advanced_${setting.menu || 'left'}`).append(`
                    <tr>
                        <td><span class="hld__help" help="${setting.desc || ''}">${setting.title || setting.key}</span></td>
                        <td>${formItem}</td>
                    </tr>`)
                }
            }
            for (const module of script.modules) {
                if (module.setting && module.setting.key) {
                    insertDom(module.setting)
                }
                if (module.settings) {
                    for (const setting of module.settings) {
                        setting.key && insertDom(setting)
                    }
                }
            }
            /**
             * Bind:Mouseover Mouseout
             * 提示信息Tips（转义防 XSS）
             */
            $('body').on('mouseover', '.hld__help', function(){
                const rawHelp = $(this).attr('help')
                if (!rawHelp) return
                $('.hld__help-tips').remove()
                const safeHelp = script.escapeHtml(rawHelp).replace(/\n/g, '<br>')
                const $help = $(`<div class="hld__help-tips">${safeHelp}</div>`)
                $help.css({
                    top: ($(this).offset().top + $(this).height() + 5) + 'px',
                    left: $(this).offset().left + 'px'
                })
                $('body').append($help)
            }).on('mouseout', '.hld__help', ()=>$('.hld__help-tips').remove())
            $('body').append($panelDom)
            // 关闭设置面板（仅绑定一次）
            $('#hld__setting_close').on('click', () => $('#hld__setting_cover').fadeOut(200))
            //本地恢复设置
            //基础设置
            for (let k in script.setting.normal) {
                if ($('#hld__cb_' + k).length > 0) {
                    $('#hld__cb_' + k)[0].checked = script.setting.normal[k]
                    const enableDomID = $('#hld__cb_' + k).attr('enable')
                    if (enableDomID) {
                        script.setting.normal[k] ? $('#' + enableDomID).show() : $('#' + enableDomID).hide()
                        $('#' + enableDomID).find('input').each(function () {
                            $(this).val() == script.setting.normal[$(this).attr('name').substring(8)] && ($(this)[0].checked = true)
                        })
                        $('#hld__cb_' + k).on('click', function () {
                            $(this)[0].checked ? $('#' + enableDomID).slideDown() : $('#' + enableDomID).slideUp()
                        })
                    }
                }
            }
            //高级设置
            for (let k in script.setting.advanced) {
                if ($('#hld__adv_' + k).length > 0) {
                    const valueType = typeof script.setting.advanced[k]
                    if (valueType == 'boolean') {
                        $('#hld__adv_' + k)[0].checked = script.setting.advanced[k]
                    }
                    if (valueType == 'number' || valueType == 'string') {
                        $('#hld__adv_' + k).val(script.setting.advanced[k])
                    }
                }
            }
            /**
             * Bind:Click
             * 设置面板-展开切换高级设置
             */
            $('body').on('click', '#hld__advanced_button', function () {
                if ($('.hld__advanced-setting-panel').is(':hidden')) {
                    $('.hld__advanced-setting-panel').css('display', 'flex')
                    $(this).text('-')
                } else {
                    $('.hld__advanced-setting-panel').css('display', 'none')
                    $(this).text('+')
                }
            })
            /**
             * Bind:Click
             * 关闭面板（通用）
             */
            $('body').on('click', '.hld__list-panel .hld__setting-close', function () {
                if ($(this).attr('close-type') == 'hide') {
                    $(this).parent().hide()
                } else {
                    $(this).parent().remove()
                }
            })
            /**
             * Bind:Click
             * 保存配置
             */
            $('body').on('click', '#hld__save__data', () => {
                script.saveSetting()
                $('#hld__setting_cover').fadeOut(200)
            })
        },
        renderAlwaysFunc() {
            if (document.getElementById('hld__setting')) return
            const $target = $('#startmenu > tbody > tr > td.last')
            if ($target.length === 0) return
            $target.append('<div><div class="item hld__setting-box"></div></div>')
            let $entry = $('<a id="hld__setting" title="打开NGA优化摸鱼插件设置面板">NGA优化摸鱼插件设置</a>')
            $entry.on('click', () => {
                $('#hld__setting_cover').css('display', 'block')
                $('html, body').animate({scrollTop: 0}, 500)
            })
            $('.hld__setting-box').append($entry)
        },
        addButton(button) {
            const $button = $(`<button class="hld__btn" id="${button.id}" title="${button.desc}">${button.title}</button>`)
            if (typeof button.click == 'function') {
                $button.on('click', function() {
                    button.click($(this))
                })
            }
            $('#hld_setting_panel_buttons').append($button)
        },
        style: `
        .animated {animation-duration:.3s;animation-fill-mode:both;}
        .animated-1s {animation-duration:1s;animation-fill-mode:both;}
        .zoomIn {animation-name:zoomIn;}
        .bounce {-webkit-animation-name:bounce;animation-name:bounce;-webkit-transform-origin:center bottom;transform-origin:center bottom;}
        .fadeInUp {-webkit-animation-name:fadeInUp;animation-name:fadeInUp;}
        #loader {display:none;position:absolute;top:50%;left:50%;margin-top:-10px;margin-left:-10px;width:20px;height:20px;border:6px dotted #FFF;border-radius:50%;-webkit-animation:1s loader linear infinite;animation:1s loader linear infinite;}
        @keyframes loader {0% {-webkit-transform:rotate(0deg);transform:rotate(0deg);}100% {-webkit-transform:rotate(360deg);transform:rotate(360deg);}}
        @keyframes zoomIn {from {opacity:0;-webkit-transform:scale3d(0.3,0.3,0.3);transform:scale3d(0.3,0.3,0.3);}50% {opacity:1;}}
        @keyframes bounce {from,20%,53%,80%,to {-webkit-animation-timing-function:cubic-bezier(0.215,0.61,0.355,1);animation-timing-function:cubic-bezier(0.215,0.61,0.355,1);-webkit-transform:translate3d(0,0,0);transform:translate3d(0,0,0);}40%,43% {-webkit-animation-timing-function:cubic-bezier(0.755,0.05,0.855,0.06);animation-timing-function:cubic-bezier(0.755,0.05,0.855,0.06);-webkit-transform:translate3d(0,-30px,0);transform:translate3d(0,-30px,0);}70% {-webkit-animation-timing-function:cubic-bezier(0.755,0.05,0.855,0.06);animation-timing-function:cubic-bezier(0.755,0.05,0.855,0.06);-webkit-transform:translate3d(0,-15px,0);transform:translate3d(0,-15px,0);}90% {-webkit-transform:translate3d(0,-4px,0);transform:translate3d(0,-4px,0);}}
        @keyframes fadeInUp {from {opacity:0;-webkit-transform:translate3d(-50%,100%,0);transform:translate3d(-50%,100%,0);}to {opacity:1;-webkit-transform:translate3d(-50%,0,0);transform:translate3d(-50%,0,0);}}
        .hld__msg{display:none;position:fixed;top:10px;left:50%;transform:translateX(-50%);color:#fff;text-align:center;z-index:99996;padding:10px 30px 10px 45px;font-size:16px;border-radius:10px;background-image:url("${SVG_ICON_MSG}");background-size:25px;background-repeat:no-repeat;background-position:15px}
        .hld__msg a{color:#fff;text-decoration: underline;}
        .hld__msg-ok{background:#4bcc4b}
        .hld__msg-err{background:#c33}
        .hld__msg-warn{background:#FF9900}
        .hld__flex{display:flex;}
        .hld__float-left{float: left;}
        .clearfix {clear: both;}
        #hld__noti_container {position:fixed;top:10px;left:10px;z-index:99;}
        .hld__noti-msg {display:none;padding:10px 20px;font-size:14px;font-weight:bold;color:#fff;margin-bottom:10px;background:rgba(0,0,0,0.6);border-radius:10px;cursor:pointer;}
        .hld__btn-groups {display:flex;justify-content:center !important;margin-top:10px;}
        button.hld__btn {padding:3px 8px;border:1px solid #591804;background:#fff8e7;color:#591804;}
        button.hld__btn:hover {background:#591804;color:#fff0cd;}
        button.hld__btn[disabled] {opacity:.5;}
        #hld__updated {position:fixed;top:20px;right:20px;width:230px;padding:10px;border-radius:5px;box-shadow:0 0 15px #666;border:1px solid #591804;background:#fff8e7;z-index: 9999;}
        #hld__updated .hld__readme {text-decoration:underline;color:#591804;}
        .hld__script-info {margin-left:4px;font-size:70%;color:#666;}
        #hld__setting {color:#6666CC;cursor:pointer;}
        #hld__setting_cover {display:none;padding-top: 70px;position:absolute;top:0;left:0;right:0;bottom:0;z-index:999;}
        #hld__setting_panel {position:relative;background:#fff8e7;width:600px;left: 50%;transform: translateX(-50%);padding:15px 20px;border-radius:10px;box-shadow:0 0 10px #666;border:1px solid #591804;}
        #hld__setting_panel > div.hld__field {float:left;width:50%;}
        #hld__setting_panel p {margin-bottom:10px;}
        #hld__setting_panel .hld__sp-title {font-size:15px;font-weight:bold;text-align:center;}
        #hld__setting_panel .hld__sp-section {font-weight:bold;margin-top:20px;}
        .hld__setting-close {position:absolute;top:5px;right:5px;padding:3px 6px;background:#fff0cd;color:#591804;transition:all .2s ease;cursor:pointer;border-radius:4px;text-decoration:none;z-index:9999;}
        .hld__setting-close:hover {background:#591804;color:#fff0cd;text-decoration:none;}
        #hld__setting_panel button {transition:all .2s ease;cursor:pointer;}
        .hld__advanced-setting {border-top: 1px solid #e0c19e;border-bottom: 1px solid #e0c19e;padding: 3px 0;margin-top:25px;}
        .hld__advanced-setting >span {font-weight:bold}
        .hld__advanced-setting >button {padding: 0px;margin-right:5px;width: 18px;text-align: center;}
        .hld__advanced-setting-panel {display:none;padding:5px 0;flex-wrap: wrap;}
        .hld__advanced-setting-panel>p {width:100%;}
        .hld__advanced-setting-panel>table {width:50%;}
        .hld__advanced-setting-panel>p {margin: 7px 0 !important;font-weight:bold;}
        .hld__advanced-setting-panel>p svg {height:16px;width:16px;vertical-align: top;margin-right:3px;}
        .hld__advanced-setting-panel>table td {padding-right:10px}
        .hld__advanced-setting-panel input[type=text],.hld__advanced-setting-panel input[type=number] {width:80px}
        .hld__advanced-setting-panel input[type=number] {border: 1px solid #e6c3a8;box-shadow: 0 0 2px 0 #7c766d inset;border-radius: 0.25em;}
        .hld__help {cursor:help;text-decoration: underline;}
        .hld__buttons {clear:both;display:flex;justify-content:space-between;padding-top:15px;}
        button.hld__btn {padding:3px 8px;border:1px solid #591804;background:#fff8e7;color:#591804;}
        button.hld__btn:hover {background:#591804;color:#fff0cd;}
        .hld__sp-fold {padding-left:23px;}
        .hld__sp-fold .hld__f-title {font-weight:bold;}
        .hld__help-tips {position: absolute;padding: 5px 10px;background: rgba(0,0,0,.8);color: #FFF;border-radius: 5px;z-index: 9999;}
        `
    }
    /**
     * 快捷键模块
     * @name ShortCutKeys
     * @description 为模块提供快捷键切换的能力，提供修改，保存快捷键等
    */
    const ShortCutKeys = {
        name: 'ShortCutKeys',
        title: '快捷键支持',
        setting: {
            type: 'advanced',
            key: 'dynamicEnable',
            default: true,
            title: '动态功能启用',
            desc: '此配置表示部分可以快捷键切换的功能默认行为策略\n选中时: 关闭功能(如隐藏头像)也可以通过快捷键切换显示/隐藏\n取消时: 关闭功能(如隐藏头像)将彻底关闭功能，快捷键会失效',
            menu: 'left'
        },
        preProcFunc() {
            script.setting.normal.shortcutKeys = []
        },
        initFunc() {
            const _this = this
            // 添加到配置面板的设置入口
            script.getModule('SettingPanel').addButton({
                id: 'hld__shortcut_manage',
                title: '编辑快捷键',
                desc: '编辑快捷键'
            })
            /**
             * Bind:keyup
             * 注册监听按键（排除输入框与 contenteditable 富文本编辑区）
             */
            $(document).on('keyup.hldShortcut', event => {
                const target = event.target
                if (!target) return
                if (target.isContentEditable
                    || /textarea|select|input/i.test(target.nodeName)
                    || /text|password|number|email|url|range|date|month/i.test(target.type)) {
                    return
                }
                if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return
                const code = event.keyCode
                if (!code || code < 0) return
                if (!script.setting.normal.shortcutKeys.includes(code)) return
                for (const module of script.modules) {
                    if (!module.shortcutFunc) continue
                    if (module.setting) {
                        const activeCode = module.setting.rewriteShortCutCode !== undefined
                            ? module.setting.rewriteShortCutCode
                            : module.setting.shortCutCode
                        if (activeCode === code && typeof module.shortcutFunc[module.setting.key] === 'function') {
                            module.shortcutFunc[module.setting.key].call(module)
                        }
                    }
                    if (module.settings) {
                        for (const setting of module.settings) {
                            const activeCode = setting.rewriteShortCutCode !== undefined
                                ? setting.rewriteShortCutCode
                                : setting.shortCutCode
                            if (activeCode === code && typeof module.shortcutFunc[setting.key] === 'function') {
                                module.shortcutFunc[setting.key].call(module)
                            }
                        }
                    }
                }
            })
            /**
             * Bind:Click
             * 快捷键编辑面板
             */
            $('body').on('click', '#hld__shortcut_manage', () => {
                if($('#hld__shortcut_panel').length > 0) return
                let $shortcutPanel = $(`<div id="hld__shortcut_panel" class="hld__list-panel animated fadeInUp">
                <a href="javascript:void(0)" class="hld__setting-close">×</a>
                <div>
                <div><p><b>编辑快捷键</b></p><div class="hld__float-left"><table class="hld__table hld__table-keyword"><thead><tr><td>功能</td><td width="60">快捷键</td></tr></thead>
                <tbody></tbody></table></div><div class="hld__float-left hld__shortcut-desc"><p><b>支持的快捷键范围</b></p><p>键盘 <code>A</code>~<code>Z</code></p><p>左箭头 <code>LEFT</code></p><p>右箭头 <code>RIGHT</code></p><p>上箭头 <code>UP</code></p><p>下箭头 <code>DOWN</code></p><p><i>* 留空则取消快捷键</i></p><br><p>如按键异常请尝试重置按键</p>
                </div>
                <div class="clearfix"></div></div>
                </div>
                <div class="hld__btn-groups">
                <button class="hld__btn" id="hld__reset_shortcut">重置按键</button>
                <button class="hld__btn" id="hld__save_shortcut">保存快捷键</button>
                </div>
                </div>`)
                const insertDom = setting => $shortcutPanel.find('.hld__table tbody').append(`<tr><td>${setting.title || setting.key}</td><td><input type="text" value="${this.getCodeName(setting.rewriteShortCutCode || setting.shortCutCode)}"></td></tr>`)
                for (const module of script.modules) {
                    if (module.setting && module.setting.shortCutCode) {
                        insertDom(module.setting)
                    }
                    if (module.settings) {
                        for (const setting of module.settings) {
                            if (setting.shortCutCode) {
                                insertDom(setting)
                            }
                        }
                    }
                }
                $('#hld__setting_cover').append($shortcutPanel)
            })
            /**
             * Bind:Click
             * 重置快捷键
             */
            $('body').on('click', '#hld__reset_shortcut', () => {
                const defaultShortcut = []
                for (const module of script.modules) {
                    if (module.setting && module.setting.shortCutCode) {
                        defaultShortcut.push(module.setting.shortCutCode)
                    }
                    if (module.settings) {
                        for (const setting of module.settings) {
                            setting.shortCutCode && defaultShortcut.push(setting.shortCutCode)
                        }
                    }
                }
                script.setting.normal.shortcutKeys = defaultShortcut
                script.saveSetting('重置按键成功，刷新页面生效')
                $('#hld__shortcut_panel').remove()
            })
            /**
             * Bind:Click
             * 保存快捷键（限定在快捷键面板内，避免误扫黑名单表）
             */
            $('body').on('click', '#hld__save_shortcut', () => {
                const _this = this
                let shortcutKeys = []
                let hasInvalid = false
                $('#hld__shortcut_panel .hld__table tbody > tr').each(function () {
                    const v = $(this).find('input').val().trim().toUpperCase()
                    if (v === '') {
                        shortcutKeys.push(-1)
                    } else {
                        const code = _this.getCodeName(v, 'name')
                        if (code > 0) shortcutKeys.push(code)
                        else {
                            hasInvalid = true
                            script.popMsg(`${script.escapeHtml(v)}是个无效的快捷键`, 'err')
                        }
                    }
                })
                if (hasInvalid || shortcutKeys.length != script.setting.normal.shortcutKeys.length) return
                script.setting.normal.shortcutKeys = shortcutKeys
                script.saveSetting('保存按键成功，刷新页面生效')
                $('#hld__shortcut_panel').remove()
            })
        },
        getCodeName(val, valType='code') {
            const shortcutCode = {
                'A': 65, 'B': 66, 'C': 67, 'D': 68, 'E': 69, 'F': 70, 'G': 71,
                'H': 72, 'I': 73, 'J': 74, 'K': 75, 'L': 76, 'M': 77, 'N': 78,
                'O': 79, 'P': 80, 'Q': 81, 'R': 82, 'S': 83, 'T': 84,
                'U': 85, 'V': 86, 'W': 87, 'X': 88, 'Y': 89, 'Z': 90,
                '0': 48, '1': 49, '2': 50, '3': 51, '4': 52, '5': 53, '6': 54, '7': 55, '8': 56, '9': 57,
                'LEFT': 37, 'RIGHT': 39, 'UP': 38, 'DOWN': 40
            }
            if (valType == 'code') {
                if (val === -1 || val === 0) return ''
                for (let [n, c] of Object.entries(shortcutCode)) {
                    if (c == val) return n
                }
                return ''
            } else {
                return Object.prototype.hasOwnProperty.call(shortcutCode, val) ? shortcutCode[val] : -1
            }
        },
        style: `
        code {padding:2px 4px;font-size:90%;font-weight:bold;color:#c7254e;background-color:#f9f2f4;border-radius:4px;}
        .hld__list-panel {position:absolute;top: 100px;left: 50%;background:#fff8e7;padding:15px 20px;border-radius:10px;box-shadow:0 0 10px #666;border:1px solid #591804;z-index:9999;}
        .hld__list-panel .hld__list-c {width:45%;}
        .hld__list-panel .hld__list-c textarea {box-sizing:border-box;padding:0;margin:0;height:200px;width:100%;resize:none;}
        .hld__list-panel .hld__list-desc {margin-top:5px;font-size:9px;color:#666;cursor:help;text-decoration: underline;}
        .hld__list-panel .hld__list-c > p:first-child {font-weight:bold;font-size:14px;margin-bottom:10px;}
        .hld__table-keyword {margin-top:10px;width:200px;}
        .hld__table-keyword tr td:last-child {text-align:center;}
        .hld__table-keyword input[type=text] {width:48px;text-transform:uppercase;text-align:center;}
        .hld__table{table-layout:fixed;border-top:1px solid #ead5bc;border-left:1px solid #ead5bc}
        .hld__table-banlist-buttons{margin-top:10px}
        .hld__table thead{background:#591804;border:1px solid #591804;color:#fff}
        .hld__table td,.hld__table th{padding:3px 5px;border-bottom:1px solid #ead5bc;border-right:1px solid #ead5bc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .hld__shortcut-desc {width:120px;margin-left:20px;padding-top:6px}
        .hld__shortcut-desc p {margin-bottom:5px;}

        `
    }
    /**
     * 配置备份模块
     * @name BackupModule
     * @description 提供配置的导入，导出功能
     */
    const BackupModule = {
        name: 'BackupModule',
        title: '配置备份',
        backupItems: [],
        initFunc() {
            /**
             * 导入导出设置面板
             */
            const _this = this
            // 在设置面板上添加按钮
            script.getModule('SettingPanel').addButton({
                id: 'hld__backup_panel',
                title: '导入/导出',
                desc: '导入/导出配置字符串，包含设置，黑名单，标记名单等等'
            })
            /**
             * Bind:Click
             * 导入导出面板
             */
            $('body').on('click', '#hld__backup_panel', function () {
                if($('#hld__export_panel').length > 0) return
                $('#hld__setting_cover').append(`
                    <div id="hld__export_panel" class="hld__list-panel animated fadeInUp">
                        <a href="javascript:void(0)" class="hld__setting-close">×</a>
                        <div class="hld__ep-container">
                            <div>
                                <p><b>选择导出的设置</b></p>
                                <div id="hld__export_panel_cb">
                                    <p><label><input type="checkbox" id="hld__cb_export_setting" checked="checked"> 配置</label></p>
                                </div>
                                <br>
                                <p><button id="hld__export__data">导出</button> <button id="hld__import__data">导入</button></p>
                            </div>
                            <div>
                                <p>
                                    <b class="hld__help" help="【导出】\n选择要导出的内容，点击导出，复制以下字符串用于备份，分享等\n【导入】\n将字符串复制到以下输入框中，点击导入，将会自动导入字符串中包含的内容">字符串</b>
                                    <label><input type="checkbox" id="hld__cb_export_encode" checked="checked"> Base64编码</label>
                                </p>
                                <textarea id="hld__export_str" rows="9"></textarea>
                                <p><a href="https://greasyfork.org/zh-CN/scripts?q=NGA%E4%BC%98%E5%8C%96%E6%91%B8%E9%B1%BC%E4%BD%93%E9%AA%8C%E6%8F%92%E4%BB%B6" target="_blank">使用WebDAV进行配置同步</a></p>
                            </div>
                        </div>
                        <div><p id="hld__export_msg"></p></div>
                    </div>
                `)
                // 加载其他模组备份项
                for (const item of _this.backupItems) {
                    $('#hld__export_panel_cb').append(`
                    <p><label><input type="checkbox" id="hld__cb_export_${item.writeKey}" checked="checked"> ${item.title}</label></p>
                    `)
                }
                /**
                 * Bind:Click
                 * 导出配置
                 */
                $('#hld__export__data').click(function(){
                    let exportItems = []
                    // 基础配置
                    if ($('#hld__cb_export_setting').prop('checked')) {
                        exportItems.push('setting')
                    }
                    // 其他模组备份项
                    for (const item of _this.backupItems) {
                        const $c = $(`#hld__cb_export_${item.writeKey}`)
                        if ($c.length > 0 && $c.prop('checked')) {
                            exportItems.push(item.writeKey)
                        }
                    }
                    if (Object.keys(exportItems).length == 0) {
                        $('#hld__export_msg').html('<span style="color:#CC0000">没有选择任何项目可供导出！</span>')
                        return
                    }
                    const backupB64 = _this.export(exportItems, $('#hld__cb_export_encode').prop('checked'))
                    $('#hld__export_str').val(backupB64)
                    $('#hld__export_msg').html(`<span style="color:#009900">导出成功(${_this.calculateSize(backupB64.length)})，请复制右侧字符串以备份</span>`)
                })
                /**
                 * Bind:Click
                 * 导入配置
                 */
                $('#hld__import__data').click(function(){
                    const dataStr = $('#hld__export_str').val()
                    if (dataStr) {
                        try {
                            const importStatus = _this.import(dataStr, $('#hld__cb_export_encode').prop('checked'))
                            importStatus && $('#hld__export_msg').html('<span style="color:#009900">导入成功，刷新浏览器以生效</span>')
                        } catch (err){
                            script.printLog(`JSON解析失败: ${err}`)
                            $('#hld__export_msg').html('<span style="color:#CC0000">字符串有误，解析失败！</span>')
                        }
                    }
                })
            })
        },
        addItem(item) {
            this.backupItems.push(item)
        },
        // 字符串版本转数字（保留向后兼容；实际比较改用 script.compareVersion）
        vstr2num(str) {
            const parts = String(str || '0').split('-')[0].split('.').map(n => parseInt(n, 10) || 0)
            return (parts[0] || 0) * 1e6 + (parts[1] || 0) * 1e3 + (parts[2] || 0)
        },
        calculateSize(num) {
            if (num == 0) return '0 B'
            let k = 1024
            let sizeStr = ['B','KB','MB','GB']
            let i = 0
            for(let l=0;l<8;l++){
                if(num / Math.pow(k, l) < 1) break
                i = l
            }
            return (num / Math.pow(k, i)).toFixed(2) + ' ' + sizeStr[i]
        },
        export(items, encode=true) {
            const exportData = {
                name: 'NGA-BBS-SCRIPT',
                ver: script.getInfo().version,
                exportDate: new Date().toLocaleString(),
                timestamp: new Date().getTime()
            }
            Array.isArray(items) || (items = [items])
            // 基础配置
            if (items.includes('setting') || items.includes('*')) {
                exportData['setting'] = script.setting.normal
                exportData['advanced_setting'] = script.setting.advanced
            }
            // 其他模组备份项
            for (const item of this.backupItems) {
                if (items.includes(item.writeKey) || items.includes('*')) {
                    exportData[item.writeKey] = item.module[item.valueKey]
                }
            }
            const exportDataStr = JSON.stringify(exportData)
            return encode ? this.Base64.encode(exportDataStr) : exportDataStr
        },
        import(dataStr, isEncode=true) {
            dataStr = isEncode ? this.Base64.decode(dataStr) : dataStr
            let obj = JSON.parse(dataStr)
            const unsupported = '3.3.0'
            const currentVer = script.getInfo().version
            if (obj.ver && script.compareVersion(obj.ver, currentVer) > 0) {
                script.popMsg(`此配置是由更高版本(v${script.escapeHtml(obj.ver)})的脚本导出，请升级您的脚本 <a title="更新地址" href="https://greasyfork.org/zh-CN/scripts/393991-nga%E4%BC%98%E5%8C%96%E6%91%B8%E9%B1%BC%E4%BD%93%E9%AA%8C" target="_blank">[脚本地址]</a>`, 'warn')
                return
            }
            if (obj.ver && script.compareVersion(obj.ver, unsupported) < 0) {
                script.popMsg(`此配置是由低版本(v${script.escapeHtml(obj.ver)})的脚本导出，当前版本(v${script.escapeHtml(currentVer)})已不支持！`, 'err')
                return
            }
            let confirm = window.confirm('此操作会覆盖你的配置，确认吗？')
            if (!confirm) return
            if (Object.keys(obj).includes('setting')) {
                obj.setting && (script.setting.normal = obj.setting)
                obj.advanced_setting && (script.setting.advanced = obj.advanced_setting)
                script.setValue('hld__NGA_setting', JSON.stringify(script.setting.normal))
                script.setValue('hld__NGA_advanced_setting', JSON.stringify(script.setting.advanced))
            }
            // 其他模组备份项
            for (const item of this.backupItems) {
                if (Object.keys(obj).includes(item.writeKey)) {
                    item.module[item.valueKey] = obj[item.writeKey]
                    script.setValue(`hld__NGA_${item.writeKey}`, JSON.stringify(obj[item.writeKey]))
                    if (typeof item.module.onImportFunc === 'function') {
                        item.module.onImportFunc(item.writeKey)
                    }
                }
            }
            script.popMsg('导入成功，刷新页面生效')
            return true
        },
        /**
         * Base64互转（采用标准 TextEncoder/TextDecoder，替代废弃的 escape/unescape）
         */
        Base64: {
            encode: (str) => {
                if (typeof TextEncoder !== 'undefined') {
                    const bytes = new TextEncoder().encode(str)
                    let binary = ''
                    const chunk = 0x8000
                    for (let i = 0; i < bytes.length; i += chunk) {
                        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
                    }
                    return window.btoa(binary)
                }
                return window.btoa(unescape(encodeURIComponent(str)))
            },
            decode: (str) => {
                const binary = window.atob(str)
                if (typeof TextDecoder !== 'undefined') {
                    const bytes = new Uint8Array(binary.length)
                    for (let i = 0; i < binary.length; i++) {
                        bytes[i] = binary.charCodeAt(i)
                    }
                    return new TextDecoder().decode(bytes)
                }
                return decodeURIComponent(escape(binary))
            }
        },
        style: `
        .hld__ep-container{display:flex;width:300px;margin-bottom: 7px;}
        .hld__ep-container p {margin-bottom:10px;}
        .hld__ep-container >div{width:50%;}
        .hld__ep-container textarea {width: 100%;padding:0;margin:0;resize:none;}
        `
    }
    /**
     * 赏面板
     * @name RewardPanel
     * @description 别问，好活当赏
     */
    const RewardPanel = {
        name: 'RewardPanel',
        title: '赏面板',
        initFunc() {
            /**
             * 打赏
             */
            script.getModule('SettingPanel').addButton({
                id: 'hld__reward',
                title: '<span style="margin-right:3px">¥</span>赏',
                desc: '好活当赏'
            })
            /**
             * Bind:Click
             * 打赏面板
             */
            $('body').on('click', '#hld__reward', function () {
                $('#hld__setting_cover').append(`
                <div class="hld__list-panel hld__reward-panel animated fadeInUp">
                    <a href="javascript:void(0)" class="hld__setting-close">×</a>
                    <div class="hld__reward-info">
                        <p><b>喜欢此脚本请可以去作者<a href="${script.getInfo().github}" target="_blank"><b>Github</b></a>点个⭐️</p>
                        <p>如果觉得脚本好用<span class="hld__delete-line">摸到鱼了</span>，也可以请作者喝杯☕意思意思，打多少零看缘分😎</p>
                        <p>如若有功能需求或者建议，欢迎在社区进行反馈</p>
                    </div>
                    <div class="hld__flex">
                        <div class="hld__list-c"><img src="${IMG_REWARD_ALIPAY}"></div>
                        <div class="hld__list-c"><img src="${IMG_REWARD_WXPAY}"></div>
                    </div>
                    <div class="hld__source">
                        <a href="${script.getInfo().github}" target="_blank"><img alt="Mozilla Add-on" src="https://img.shields.io/github/stars/kisshang1993/NGA-BBS-Script?label=Star&style=social"></a>
                        <a href="${script.getInfo().update}" target="_blank"><img alt="Mozilla Add-on" src="https://img.shields.io/badge/Greasy%20Fork-NGA优化摸鱼体验-brightgreen"></a>
                    </div>
                </div>
            `)
            })
        },
        style: `
        .hld__reward-panel {width:500px;}
        .hld__reward-panel .hld__reward-info {display:block;font-size:15px;margin-bottom:20px;line-height:20px;}
        .hld__reward-panel .hld__reward-info p {margin-bottom:5px;}
        .hld__delete-line {text-decoration:line-through;color:#666;}
        .hld__reward-panel .hld__list-c {width:50%;}
        .hld__reward-panel .hld__list-c:first-child {margin-right:15px;}
        .hld__reward-panel .hld__list-c>img {width:100%;height:auto;}
        .hld__reward-panel .hld__source {margin-top:15px;}
        .hld__reward-panel .hld__source > a {margin-right:10px;}
        `
    }
    /**
     * 隐藏头像模块
     * @name HideAvatar
     * @description 纯 CSS 零闪烁隐藏头像，支持快捷键瞬时切换
     */
    const HideAvatar = {
        name: 'HideAvatar',
        title: '隐藏头像',
        setting: {
            shortCutCode: 81, // Q
            type: 'normal',
            key: 'hideAvatar',
            default: true,
            title: '隐藏头像',
            menu: 'left'
        },
        earlyInitFunc() {
            if (script.setting.normal.hideAvatar) {
                script.toggleRootClass('hld__hide-avatar-on', true)
            }
            return `
            .hld__hide-avatar-on #m_posts .avatar,
            .hld__hide-avatar-on #m_posts .avatar + img,
            .hld__hide-avatar-on .posterinfo .avatar + img {display: none !important;}
            .hld__hide-avatar-on #m_posts .c1 {background-image: none !important;}
            `
        },
        shortcutFunc: {
            hideAvatar() {
                if (script.setting.normal.hideAvatar || script.setting.advanced.dynamicEnable) {
                    const isHidden = script.toggleRootClass('hld__hide-avatar-on')
                    script.popNotification(`${isHidden ? '隐藏' : '显示'}头像`)
                }
            }
        }
    }
    /**
     * 隐藏表情模块
     * @name HideSmile
     * @description 纯 CSS 控制表情显示/隐藏，增量适配动态插入的表情（折叠块/贴条）
     */
    const HideSmile = {
        name: 'HideSmile',
        title: '隐藏表情',
        setting: {
            shortCutCode: 87, // W
            type: 'normal',
            key: 'hideSmile',
            default: false,
            title: '隐藏表情',
            menu: 'left'
        },
        earlyInitFunc() {
            if (script.setting.normal.hideSmile) {
                script.toggleRootClass('hld__hide-smile-on', true)
            }
            return `
            .hld__hide-smile-on #m_posts .c2 img[class*="smile"] {display: none !important;}
            .smile_alt_text {display: none;}
            .hld__hide-smile-on .smile_alt_text {display: inline;}
            `
        },
        _ensureSmileAlt(root) {
            if (!document.documentElement.classList.contains('hld__hide-smile-on')) return
            const imgs = (root || document).querySelectorAll('#m_posts .c2 img[class*="smile"]:not([hld-smile-alt="ok"])')
            for (let i = 0; i < imgs.length; i++) {
                const img = imgs[i]
                img.setAttribute('hld-smile-alt', 'ok')
                const alt = img.getAttribute('alt') || '表情'
                const span = document.createElement('span')
                span.className = 'smile_alt_text'
                span.textContent = `[${alt}]`
                img.parentNode && img.parentNode.insertBefore(span, img.nextSibling)
            }
        },
        renderDynamicFunc() {
            this._ensureSmileAlt(document)
        },
        shortcutFunc: {
            hideSmile() {
                if (script.setting.normal.hideSmile || script.setting.advanced.dynamicEnable) {
                    const isHidden = script.toggleRootClass('hld__hide-smile-on')
                    if (isHidden) this._ensureSmileAlt(document)
                    script.popNotification(`${isHidden ? '隐藏' : '显示'}表情`)
                }
            }
        }
    }
    /**
     * 贴内图片与动图缩放模块
     * @name ImgResize
     * @description 采用容器级纯 CSS 规则，0ms 自动覆盖首屏图、懒加载图、折叠块/附件图及 NGA 转码的 GIF/MP4 <video>
     */
    const ImgResize = {
        name: 'ImgResize',
        title: '贴内图片缩放',
        settings: [{
            type: 'normal',
            key: 'imgResize',
            title: '贴内图片缩放',
            default: true,
            menu: 'left'
        }, {
            type: 'advanced',
            key: 'imgResizeWidth',
            default: 200,
            title: '图片缩放宽度',
            desc: '贴内图片及 GIF/动图缩放的最大宽度，高度自适应，单位px',
            menu: 'left'
        }, {
            type: 'advanced',
            key: 'imgResizeMaxHeight',
            default: 0,
            title: '图片缩放最大高度',
            desc: '限制超长竖图的最大高度，单位px（填 0 表示不限制高度）',
            menu: 'left'
        }],
        earlyInitFunc() {
            if (!script.setting.normal.imgResize) return ''
            script.toggleRootClass('hld__img-resize-on', true)
            const maxW = Math.max(20, parseInt(script.setting.advanced.imgResizeWidth, 10) || 200)
            const maxH = parseInt(script.setting.advanced.imgResizeMaxHeight, 10) || 0
            const maxHRule = maxH > 0 ? `max-height: ${maxH}px !important;` : 'max-height: none !important;'
            return `
            .hld__img-resize-on #m_posts .c2 .postcontent img:not([class*="smile"]):not(.hld__country-flag):not(.hld__no-resize),
            .hld__img-resize-on #m_posts .c2 .ubbcode img:not([class*="smile"]):not(.hld__country-flag):not(.hld__no-resize),
            .hld__img-resize-on #m_posts .c2 .comment_c img:not([class*="smile"]):not(.hld__country-flag):not(.hld__no-resize),
            .hld__img-resize-on #m_posts .c2 [id^="postattach"] img:not([class*="smile"]):not(.hld__country-flag):not(.hld__no-resize),
            .hld__img-resize-on #m_posts .c2 .postcontent video:not(.hld__no-resize),
            .hld__img-resize-on #m_posts .c2 .ubbcode video:not(.hld__no-resize),
            .hld__img-resize-on #m_posts .c2 .comment_c video:not(.hld__no-resize),
            .hld__img-resize-on #m_posts .c2 [id^="postattach"] video:not(.hld__no-resize) {
                outline: none !important;
                min-width: 0 !important;
                min-height: 0 !important;
                width: auto !important;
                height: auto !important;
                max-width: ${maxW}px !important;
                ${maxHRule}
                object-fit: contain !important;
                margin: 5px;
            }
            .hld__img-resize-on #m_posts .c2 .postcontent img:not([class*="smile"]):not(.hld__country-flag):not(.hld__no-resize),
            .hld__img-resize-on #m_posts .c2 .ubbcode img:not([class*="smile"]):not(.hld__country-flag):not(.hld__no-resize),
            .hld__img-resize-on #m_posts .c2 .comment_c img:not([class*="smile"]):not(.hld__country-flag):not(.hld__no-resize),
            .hld__img-resize-on #m_posts .c2 [id^="postattach"] img:not([class*="smile"]):not(.hld__country-flag):not(.hld__no-resize) {
                cursor: zoom-in;
            }
            .hld__img-resize-on #m_posts .c2 video.hld__no-resize {
                max-width: 100% !important;
                max-height: none !important;
                width: auto !important;
                height: auto !important;
            }
            `
        },
        initFunc() {
            if (!script.setting.normal.imgResize) return
            // 双击被缩小的 GIF/MP4 <video> 可在原尺寸与缩略尺寸之间切换，不干扰播放控件
            $(document).on('dblclick.hldVideoResize', '#m_posts .c2 video', function (e) {
                e.stopPropagation()
                $(this).toggleClass('hld__no-resize')
            })
        }
    }
    /**
     * 隐藏图片模块
     * @name HideImage
     * @description 纯 CSS + 按需按钮隐藏贴内图片及 GIF/MP4 动图，不再无条件强制下载原图
     */
    const HideImage = {
        name: 'HideImage',
        title: '隐藏图片',
        settings: [{
            shortCutCode: 69, // E
            type: 'normal',
            key: 'hideImage',
            default: false,
            title: '隐藏贴内图片',
            menu: 'left'
        }, {
            type: 'advanced',
            key: 'loadOriginalImg',
            default: false,
            title: '楼内直接加载原图',
            desc: '关闭时(推荐): 保留 NGA 缩略图，大幅节省流量与解码开销，点击大图预览时自动加载原图\n开启时: 使用 data-srcorg 将楼内缩略图替换为原图',
            menu: 'left'
        }],
        _mediaSelector: '#m_posts .c2 .postcontent img:not([class*="smile"]):not(.hld__country-flag), #m_posts .c2 .ubbcode img:not([class*="smile"]):not(.hld__country-flag), #m_posts .c2 .comment_c img:not([class*="smile"]):not(.hld__country-flag), #m_posts .c2 [id^="postattach"] img:not([class*="smile"]):not(.hld__country-flag), #m_posts .c2 .postcontent video, #m_posts .c2 .ubbcode video, #m_posts .c2 .comment_c video, #m_posts .c2 [id^="postattach"] video',
        earlyInitFunc() {
            if (script.setting.normal.hideImage) {
                script.toggleRootClass('hld__hide-images-on', true)
            }
            return `
            .hld__hide-images-on #m_posts .c2 .postcontent img:not([class*="smile"]):not(.hld__country-flag):not(.hld__media-force-show),
            .hld__hide-images-on #m_posts .c2 .ubbcode img:not([class*="smile"]):not(.hld__country-flag):not(.hld__media-force-show),
            .hld__hide-images-on #m_posts .c2 .comment_c img:not([class*="smile"]):not(.hld__country-flag):not(.hld__media-force-show),
            .hld__hide-images-on #m_posts .c2 [id^="postattach"] img:not([class*="smile"]):not(.hld__country-flag):not(.hld__media-force-show),
            .hld__hide-images-on #m_posts .c2 .postcontent video:not(.hld__media-force-show),
            .hld__hide-images-on #m_posts .c2 .ubbcode video:not(.hld__media-force-show),
            .hld__hide-images-on #m_posts .c2 .comment_c video:not(.hld__media-force-show),
            .hld__hide-images-on #m_posts .c2 [id^="postattach"] video:not(.hld__media-force-show) {
                display: none !important;
            }
            button.switch-img.hld__switch-img {display: none;}
            .hld__hide-images-on button.switch-img.hld__switch-img {display: inline-block;margin: 2px 4px;cursor: pointer;}
            `
        },
        initFunc() {
            // 单一全局委托处理所有“图/隐藏”切换按钮，避免逐图绑定事件
            $(document).on('click.hldHideImage', 'button.hld__switch-img', function (e) {
                e.preventDefault()
                e.stopPropagation()
                const $btn = $(this)
                const $media = $btn.prev('img, video')
                if ($media.length === 0) return
                const showing = !$media.hasClass('hld__media-force-show')
                $media.toggleClass('hld__media-force-show', showing)
                const isVideo = $media[0].nodeName === 'VIDEO'
                $btn.text(showing ? '隐藏' : (isVideo ? '动图' : '图'))
            })
        },
        _ensureButtons() {
            if (!document.documentElement.classList.contains('hld__hide-images-on')) return
            const nodes = document.querySelectorAll(this._mediaSelector)
            for (let i = 0; i < nodes.length; i++) {
                const el = nodes[i]
                if (el.getAttribute('hld-hideimg') === 'ok') continue
                el.setAttribute('hld-hideimg', 'ok')
                el.classList.add('hld__img-postimg')
                const btn = document.createElement('button')
                btn.type = 'button'
                btn.className = 'switch-img hld__switch-img'
                btn.textContent = el.nodeName === 'VIDEO' ? '动图' : '图'
                el.parentNode && el.parentNode.insertBefore(btn, el.nextSibling)
            }
        },
        _maybeLoadOriginalImgs() {
            if (!script.setting.advanced.loadOriginalImg) return
            const imgs = document.querySelectorAll('#m_posts .c2 .postcontent img[data-srcorg]:not([hld-org-loaded="ok"]), #m_posts .c2 .comment_c img[data-srcorg]:not([hld-org-loaded="ok"])')
            for (let i = 0; i < imgs.length; i++) {
                const img = imgs[i]
                img.setAttribute('hld-org-loaded', 'ok')
                const org = img.getAttribute('data-srcorg')
                if (org && img.getAttribute('src') !== org) {
                    img.setAttribute('src', org)
                }
            }
        },
        renderDynamicFunc() {
            this._maybeLoadOriginalImgs()
            this._ensureButtons()
        },
        shortcutFunc: {
            hideImage() {
                // 修复原版判断写反的问题：与 HideAvatar/HideSmile/ExcelMode 保持一致
                if (!script.setting.normal.hideImage && !script.setting.advanced.dynamicEnable) return
                const root = document.documentElement
                const currentlyHidden = root.classList.contains('hld__hide-images-on')
                if (!currentlyHidden) {
                    script.toggleRootClass('hld__hide-images-on', true)
                    this._ensureButtons()
                    $('#m_posts .hld__media-force-show').removeClass('hld__media-force-show')
                    $('#m_posts button.hld__switch-img').each(function () {
                        const prev = this.previousElementSibling
                        this.textContent = (prev && prev.nodeName === 'VIDEO') ? '动图' : '图'
                    })
                    script.popNotification('隐藏图片')
                } else {
                    const $forced = $('#m_posts .hld__media-force-show')
                    if ($forced.length > 0) {
                        // 若有单张展开的图片，首次按 E 先全部重新收起
                        $forced.removeClass('hld__media-force-show')
                        $('#m_posts button.hld__switch-img').each(function () {
                            const prev = this.previousElementSibling
                            this.textContent = (prev && prev.nodeName === 'VIDEO') ? '动图' : '图'
                        })
                        script.popNotification('隐藏图片')
                    } else {
                        script.toggleRootClass('hld__hide-images-on', false)
                        script.popNotification('显示图片')
                    }
                }
            }
        }
    }
    /**
     * 隐藏签名模块
     * @name HideSign
     * @description 纯 CSS 零闪烁默认隐藏签名
     */
    const HideSign = {
        name: 'HideSign',
        title: '隐藏签名',
        setting: {
            type: 'normal',
            key: 'hideSign',
            default: true,
            title: '隐藏签名',
            menu: 'left'
        },
        earlyInitFunc() {
            if (!script.setting.normal.hideSign) return ''
            script.toggleRootClass('hld__hide-sign-on', true)
            return `
            .hld__hide-sign-on #m_posts .sign,
            .hld__hide-sign-on #m_posts .sigline {display: none !important;}
            `
        }
    }
    /**
     * 隐藏版头模块
     * @name HideHeader
     * @description 纯 CSS 零闪烁隐藏版头与背景图片，不再每 100ms 写 DOM
     */
    const HideHeader = {
        name: 'HideHeader',
        title: '隐藏版头',
        settings: [{
            type: 'normal',
            key: 'hideHeader',
            default: true,
            title: '隐藏版头/版规/子版入口',
            menu: 'left'
        }, {
            type: 'advanced',
            key: 'hideCustomBg',
            default: true,
            title: '隐藏背景图片',
            desc: '选中时: 隐藏版头的同时顶部背景图片\n取消时: 无操作',
            menu: 'right'
        }],
        earlyInitFunc() {
            let css = ''
            if (script.setting.normal.hideHeader) {
                script.toggleRootClass('hld__hide-header-on', true)
                css += `
                .hld__hide-header-on:not(.hld__header-expanded) #toppedtopic,
                .hld__hide-header-on:not(.hld__header-expanded) #sub_forums {display: none !important;}
                `
                if (script.setting.advanced.hideCustomBg) {
                    script.toggleRootClass('hld__hide-bg-on', true)
                    css += `
                    .hld__hide-bg-on #custombg {display: none !important;}
                    .hld__hide-bg-on #mainmenu {margin: 0 !important;}
                    `
                }
            }
            return css
        },
        renderAlwaysFunc() {
            if (!script.setting.normal.hideHeader) return
            if (document.getElementById('hld__switch_header')) return
            const $h3 = $('#toptopics > div > h3')
            if ($h3.length === 0) return
            const $toggleHeaderBtn = $('<button style="position: absolute;right: 16px;" id="hld__switch_header">切换显示版头</button>')
            $toggleHeaderBtn.on('click', () => {
                script.toggleRootClass('hld__header-expanded')
            })
            $h3.append($toggleHeaderBtn)
        },
        style: `
        #m_threads .toptopicsRight {float:none;width:auto;}
        .topicrowsLeftC {margin-right:0;}
        `
    }
    /**
     * Excel模块
     * @name ExcelMode
     * @description 此模块提供了可以快捷键切换Excel模式
     *              以及一个高级配置可选更改Excel左侧序号的类型
     */
    const ExcelMode = {
        name: 'ExcelMode',
        title: 'Excel模式',
        settings: [{
            shortCutCode: 82, // R
            type: 'normal',
            key: 'excelMode',
            default: false,
            title: 'Excel模式',
            menu: 'left'
        }, {
            type: 'advanced',
            key: 'excelTheme',
            default: 'tencent',
            options: [{
                label: '腾讯文档',
                value: 'tencent'
            }, {
                label: 'WPS',
                value: 'wps'
            }, {
                label: 'Office',
                value: 'office'
            }],
            title: 'Excel皮肤',
            desc: 'Excel的皮肤\n腾云文档是矢量图形绘制，适应各种分辨率，不会失真，推荐优先使用\nWPS与Office为图片拼接而成，分辨率为1080P，高于此分辨率可能会失真',
            menu: 'left'
        }, {
            type: 'advanced',
            key: 'excelNoMode',
            default: false,
            title: 'Excel左列序号',
            desc: 'Excel最左列的显示序号，此策略为尽可能的更像Excel\n选中时: Excel最左栏为从1开始往下，逐行+1\n取消时: Excel最左栏为原始的回帖数\n*此功能仅在贴列表有效',
            menu: 'left'
        }, {
            type: 'advanced',
            key: 'excelTitle',
            default: '工作簿1',
            title: 'Excel覆盖标题',
            desc: 'Excel模式下标签栏的名称, 如留空, 则显示原始标题',
            menu: 'left'
        }],
        beforeUrl: window.location.href,
        _domMounted: false,
        _lastTitleText: '',
        _themeClassAdded: false,
        _ensureExcelDom() {
            if (this._domMounted) return
            this._domMounted = true
            // 生成列标题字母列表
            const columnLetters = () => {
                const capital = []
                const letters = []
                for (let i = 65; i < 91; i++) {
                    capital.push(String.fromCharCode(i))
                }
                const prefixes = ['', 'A', 'B', 'C']
                prefixes.forEach(n => capital.forEach(c => letters.push(`${n}${c}`)))
                return letters
            }
            const theme = script.setting.advanced.excelTheme
            if (theme == 'tencent') {
                // 腾讯文档元素
                $('body').append(`
                <div class="hld__excel-div hld__excel-header">
                    <div class="hld__excel-titlebar">
                        <div class="hld__excel-titlebar-content hld__excel-icon24" style="margin:2px 2px 2px 10px;background-image:url(${getExcelTheme(theme, 'icon_1')});"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon12" style="background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        <div style="height: 24px;border-right: 1px solid rgb(0, 0, 0);opacity: 0.06;margin: 0 12px;vertical-align: middle;"></div>
                        <div class="hld__excel-titlebar-title"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon16" style="margin-left: 10px;background-image:url(${getExcelTheme(theme, 'icon_3')});"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon16" style="margin-left: 12px;background-image:url(${getExcelTheme(theme, 'icon_4')});"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon16" style="margin-left: 10px;background-image:url(${getExcelTheme(theme, 'icon_5')});"></div>
                        <div style="margin-left: 5px;font-size: 12px;line-height: 20px;height: 18px;;color: #000;opacity: 0.48;font-weight:400;">上次修改是在2小时前进行的</div>
                        <div style="flex-grow: 1;"></div>
                        <div style="height: 24px;border-right: 1px solid rgb(0, 0, 0);opacity: 0.06;margin: 0 12px;vertical-align: middle;"></div>
                        <div style="width:28px;height:28px;border-radius: 4px;background: #e9e9e9;text-align: center;line-height: 32px;">🐟︎</div>
                    </div>
                    <div class="hld__excel-toolbar">
                        ${Array.from({length: 4}, (_, i) => '<div class="hld__excel-titlebar-content hld__excel-icon20" style="margin:0 6px;background-image:url(' + getExcelTheme(theme, "icon_"+(10+i)) + ');"></div>').join('')}
                        <div style="height: 16px;border-right: 1px solid rgb(0, 0, 0);opacity: 0.06;margin: 0 4px;vertical-align: middle;"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon20" style="margin-left: 8px;background-image:url(${getExcelTheme(theme, 'icon_14')});"></div>
                        <div style="padding: 0 2px;">插入</div>
                        <div class="hld__excel-titlebar-content hld__excel-icon12" style="background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        <div style="height: 16px;border-right: 1px solid rgb(0, 0, 0);opacity: 0.06;margin: 0 8px;vertical-align: middle;"></div>
                        <div style="padding: 0 30px 0 4px;">常规</div>
                        <div class="hld__excel-titlebar-content hld__excel-icon12" style="background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon20" style="margin-left: 12px;background-image:url(${getExcelTheme(theme, 'icon_15')});"></div>
                        <div style="margin-left: 1px;">
                            <div class="hld__excel-titlebar-content hld__excel-icon12" style="transform: rotate(180deg);background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                            <div class="hld__excel-titlebar-content hld__excel-icon12" style="background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        </div>
                        <div style="height: 16px;border-right: 1px solid #000;opacity: 0.06;margin: 0 4px;vertical-align: middle;"></div>
                        <div style="padding: 0 4px 0 16px;">默认字体</div>
                        <div class="hld__excel-titlebar-content hld__excel-icon12" style="background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        <div style="padding: 0 4px 0 13px;">10</div>
                        <div class="hld__excel-titlebar-content hld__excel-icon12" style="background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon20" style="margin-left: 10px;background-image:url(${getExcelTheme(theme, 'icon_16')});"></div>
                        <div class="hld__excel-titlebar-pick">
                            <div class="hld__excel-titlebar-content hld__excel-icon20" style="background-image:url(${getExcelTheme(theme, 'icon_17')});"></div>
                            <div class="hld__excel-titlebar-indication" style="background-color: #000;"></div>
                        </div>
                        <div class="hld__excel-titlebar-content hld__excel-icon12" style="margin-left: 4px;background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        <div class="hld__excel-titlebar-pick">
                            <div class="hld__excel-titlebar-content hld__excel-icon20" style="background-image:url(${getExcelTheme(theme, 'icon_18')});"></div>
                            <div class="hld__excel-titlebar-indication" style="background-color: #8cddfa;"></div>
                        </div>
                        <div class="hld__excel-titlebar-content hld__excel-icon12" style="margin-left: 4px;background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon20" style="margin-left: 10px;background-image:url(${getExcelTheme(theme, 'icon_19')});"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon12" style="margin-left: 2px;background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon20" style="margin-left: 10px;background-image:url(${getExcelTheme(theme, 'icon_20')});"></div>
                        <div style="height: 16px;border-right: 1px solid #000;opacity: 0.06;margin: 0 10px;vertical-align: middle;"></div>
                        ${Array.from({length: 4}, (_, i) => '<div class="hld__excel-titlebar-content hld__excel-icon20" style="background-image:url(' + getExcelTheme(theme, "icon_"+(21+i)) + ');"></div><div class="hld__excel-titlebar-content hld__excel-icon12" style="margin-left: 2px;margin-right: '+ (i==3?'0':'10') +'px;background-image:url(' + getExcelTheme(theme, "icon_2") + ');"></div>').join('')}
                        <div style="height: 16px;border-right: 1px solid #000;opacity: 0.06;margin: 0 10px;vertical-align: middle;"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon20" style="background-image:url(${getExcelTheme(theme, 'icon_25')});"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon12" style="margin-left: 4px;background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        <div style="height: 16px;border-right: 1px solid #000;opacity: 0.06;margin: 0 10px;vertical-align: middle;"></div>
                        ${Array.from({length: 4}, (_, i) => '<div class="hld__excel-titlebar-content hld__excel-icon20" style="background-image:url(' + getExcelTheme(theme, "icon_"+(26+i)) + ');"></div><div class="hld__excel-titlebar-content hld__excel-icon12" style="margin-left: 2px;margin-right: '+ (i==3?'0':'10') +'px;background-image:url(' + getExcelTheme(theme, "icon_2") + ');"></div>').join('')}
                        <div style="height: 16px;border-right: 1px solid #000;opacity: 0.06;margin: 0 10px;vertical-align: middle;"></div>
                        <div class="hld__excel-titlebar-content hld__excel-icon20" style="margin-left: 10px;background-image:url(${getExcelTheme(theme, 'icon_20')});"></div>
                        <div style="flex-grow: 1;"></div>
                    </div>
                    <div class="hld__excel-formulabar">
                        <div style="border-right: 1px solid #e0e2e4;color: #777;text-align: center;width: 50px;font-size: 12px;height: 25px;line-height: 25px;font-weight:400;">A1</div>
                    </div>
                    <div class="hld__excel-h4">
                        <div class="hld__excel-sub"><div></div></div>
                        ${(columnLetters().map(c => '<div class="hld__excel-column">'+c+'</div>')).join('')}
                    </div>
                </div>
                `)
                $('body').append(`
                    <div class="hld__excel-div hld__excel-footer">
                        <div class="hld__excel-icon24" style="margin-left: 10px;background-image:url(${getExcelTheme(theme, 'icon_33')});"></div>
                        <div class="hld__excel-icon24" style="margin-left: 10px;background-image:url(${getExcelTheme(theme, 'icon_34')});"></div>
                        <div class="hld__excel-sheet-tab">
                            <div class="hld__excel-sheet-name">
                                <div>工作表1</div>
                                <div class="hld__excel-icon12" style="margin-left: 4px;background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                            </div>
                            <div class="hld__excel-sheet-underblock"></div>
                        </div>
                        <div style="flex-grow: 1;"></div>
                        <div class="hld__excel-icon24" style="margin-left: 10px;background-image:url(${getExcelTheme(theme, 'icon_35')});"></div>
                        <div class="hld__excel-icon12" style="margin-left: 2px;background-image:url(${getExcelTheme(theme, 'icon_2')});"></div>
                        <div style="height: 16px;border-right: 1px solid #000;opacity: 0.12;margin: 0 10px;vertical-align: middle;"></div>
                        <div class="hld__excel-icon24" style="background-image:url(${getExcelTheme(theme, 'icon_36')});"></div>
                        <div class="hld__excel-footer-item" style="font-size: 20px;margin-left:20px;">-</div>
                        <div class="hld__excel-footer-item" style="font-weight: 400">100%</div>
                        <div class="hld__excel-footer-item" style="font-size: 20px;">+</div>
                        <div style="width:10px;"></div>
                    </div>
                `)
            } else {
                // WPS与Office元素
                $('body').append(`
                    <div class="hld__excel-div hld__excel-header">
                        <div class="hld__excel-h1">
                            <div class="hld__excel-title">${script.escapeHtml(script.setting.advanced.excelTitle || document.title)} - Excel</div>
                            <img class="hld__excel-img-h1-l1" src="${getExcelTheme(theme, 'H_L_1')}">
                            <img class="hld__excel-img-h1-r1" src="${getExcelTheme(theme, 'H_R_1')}">
                        </div>
                        <div class="hld__excel-h2">
                            <img class="hld__excel-img-h2-l1" src="${getExcelTheme(theme, 'H_L_2')}">
                            <img class="hld__excel-img-h2-r1" src="${getExcelTheme(theme, 'H_R_2')}">
                        </div>
                        <div class="hld__excel-h3">
                            <img class="hld__excel-img-h3-l1" src="${getExcelTheme(theme, 'H_L_3')}">
                            <img class="hld__excel-img-h3-r1" src="${getExcelTheme(theme, 'H_R_3')}">
                            <div class="hld__excel-fx"></div>
                        </div>
                        <div class="hld__excel-h4">
                            <div class="hld__excel-sub"><div></div></div>
                            ${(columnLetters().map(c => '<div class="hld__excel-column">'+c+'</div>')).join('')}
                        </div>
                    </div>
                `)
                $('body').append(`
                    <div class="hld__excel-div hld__excel-footer">
                        <div class="hld__excel-f1">
                            <img class="hld__excel-img-f1-l1" src="${getExcelTheme(theme, 'F_L_1')}">
                            <img class="hld__excel-img-f1-r1" src="${getExcelTheme(theme, 'F_R_1')}">
                        </div>
                        <div class="hld__excel-f2">
                        <img class="hld__excel-img-fl2" src="${getExcelTheme(theme, 'F_L_2')}">
                        <img class="hld__excel-img-fr2" src="${getExcelTheme(theme, 'F_R_2')}">
                        </div>
                    </div>
                `)
            }
            const $half = $('#mainmenu .half')
            if ($half.length > 0 && $('.hld__half-clone').length === 0) {
                $half.parent().append($half.clone(true).addClass('hld__half-clone').text($half.text().replace('你好', '')))
            }
            $('body').addClass('hld__excel-theme-' + theme)
            this._themeClassAdded = true
            // 补齐已存在楼层的左侧序号列
            $('#m_posts .postrow').each(function () {
                if ($(this).children('td.c0').length === 0) {
                    $(this).children('td:first-child').before('<td class="c0"></td>')
                }
            })
        },
        initFunc() {
            // 仅在开启 Excel 模式时才立即构建 Excel 伪装 DOM；否则延迟到按快捷键 R 首次切换时构建
            if (script.setting.normal.excelMode) {
                this._ensureExcelDom()
                if (this.beforeUrl.includes('thread.php') || this.beforeUrl.includes('read.php')) {
                    this.switchExcelMode(true)
                }
            }
        },
        renderAlwaysFunc() {
            const isExcelActive = document.body && document.body.classList.contains('hld__excel-body')
            if (script.setting.normal.excelMode && window.location.href != this.beforeUrl) {
                this.beforeUrl = window.location.href
                this._ensureExcelDom()
                const matchPage = this.beforeUrl.includes('thread.php') || this.beforeUrl.includes('read.php')
                document.body.classList.toggle('hld__excel-body', matchPage)
                document.body.classList.toggle('hld__excel-original-no', !script.setting.advanced.excelNoMode)
            }
            const activeNow = document.body && document.body.classList.contains('hld__excel-body')
            if (!activeNow && !isExcelActive) return

            const needErr = Boolean(script.setting.normal.excelMode && activeNow && !document.getElementById('mmc'))
            if (document.body.classList.contains('hld__excel-body-err') !== needErr) {
                document.body.classList.toggle('hld__excel-body-err', needErr)
            }
            // 仅在标题文本实际变更时更新 DOM（消除高频 innerHTML 重写）
            if (activeNow) {
                const excelTitle = script.setting.advanced.excelTitle
                if (excelTitle && document.title !== excelTitle) {
                    document.title = excelTitle
                }
                const displayTitle = excelTitle || document.title
                if (displayTitle !== this._lastTitleText) {
                    this._lastTitleText = displayTitle
                    const titleBar = document.querySelector('.hld__excel-titlebar-title')
                    if (titleBar) titleBar.textContent = displayTitle
                }
                if (!document.getElementById('hld__excel_icon')) {
                    $('head').append(`<link id="hld__excel_icon" rel="shortcut icon" type="image/png" href="${IMG_EXCEL_ICON}" />`)
                }
            }
        },
        renderFormsFunc($el) {
            // 仅当启用或挂载过 Excel 模式时才插入序号列，避免闲置 DOM 膨胀
            if (this._domMounted || script.setting.normal.excelMode) {
                $el.find('.postrow').each(function () {
                    if ($(this).children('td.c0').length === 0) {
                        $(this).children('td:first-child').before('<td class="c0"></td>')
                    }
                })
            }
        },
        shortcutFunc: {
            excelMode() {
                if (script.setting.normal.excelMode || script.setting.advanced.dynamicEnable) {
                    this.switchExcelMode()
                    script.popNotification(document.body.classList.contains('hld__excel-body') ? 'Excel模式' : '普通模式')
                }
            }
        },
        /**
         * 切换Excel模式
         * @method switchExcelMode
         * @param {Boolean} [force] 可选强制开启/关闭
         */
        switchExcelMode(force) {
            this._ensureExcelDom()
            if (force !== undefined) {
                $('body').toggleClass('hld__excel-body', Boolean(force))
            } else {
                $('body').toggleClass('hld__excel-body')
            }
            !script.setting.advanced.excelNoMode && $('body').addClass('hld__excel-original-no')
            script.setting.normal.darkMode && script.popMsg('Excel模式与暗黑模式不兼容, 请勿重合使用', 'warn')
            this.renderAlwaysFunc()
        },
        style: `
        /* WPS风格 */
        .hld__excel-body-err {padding-top: 200px}
        .hld__excel-header, .hld__excel-footer, .hld__excel-setting, .hld__half-clone {display: none;}
        .hld__excel-header>div, .hld__excel-footer>div {position: relative;box-sizing: border-box;}
        .hld__excel-header img, .hld__excel-footer img {position: absolute;}
        .hld__excel-header {border-bottom:1px solid #bbbbbb;}
        .hld__excel-title {display:none;}
        .hld__excel-h1 {height:30px;background:#f3f5f8;border-bottom:1px solid #c5cbd6;}
        .hld__excel-h2 {height:102px;background:#f4f4f4;}
        .hld__excel-img-h1-l1, .hld__excel-img-h2-l1, .hld__excel-img-f1-l1, .hld__excel-img-fl2 {top:0;left:0;}
        .hld__excel-img-h1-r1, .hld__excel-img-h2-r1, .hld__excel-img-f1-r1, .hld__excel-img-fr2 {top:0;right:0;}
        .hld__excel-h3 {height:44px;background:#e8e8e8;box-shadow: inset 0 3px 5px #d9d9d9;}
        .hld__excel-img-h3-l1 {top:12px;left:0;}
        .hld__excel-img-h3-r1 {toP:8px;right:0;}
        .hld__excel-fx {position: absolute;top:12px;left:253px;right:45px;height:24px;box-sizing: border-box;border:1px solid #cccccc;border-radius:4px;background:#ffffff;}
        .hld__excel-h4 {height:21px;display:flex;overflow: hidden;}
        .hld__excel-h4 > div {height:21px;border-right:1px solid #c8c8c8;box-sizing:border-box;flex-shrink: 0;}
        .hld__excel-sub {width:34px;position: relative;}
        .hld__excel-sub > div {position: absolute;right:4px;bottom:4px;width: 0px;height: 0px;border-top: 6px solid transparent;border-left: 6px solid transparent;border-right: 6px solid #b8b8b8;border-bottom: 6px solid #b8b8b8;}
        .hld__excel-column {width: 72px;line-height:21px;text-align:center;color:#444444;font-family: sans-serif;font-weight:100;font-size:14px;}
        .hld__excel-f1 {height:22px;background:#e8e8e8;}
        .hld__excel-f2 {height:28px;background:#f4f4f4;}
        .hld__excel-body {background:#fff !important;}
        .hld__excel-body #mainmenu {position: fixed;top: 5px;right: 75px;width: 425px;z-index: 98;}
        .hld__excel-body #mainmenu .right {float:none;}
        .hld__excel-body #mainmenu .stdbtn {background:none;box-shadow:none;}
        .hld__excel-body #mainmenu .half {display:none;}
        .hld__excel-body #mainmenu .hld__half-clone {display:block;width: 150px;text-align: right;overflow: hidden;text-overflow:ellipsis;white-space: nowrap;}
        .hld__excel-body #mainmenu .half {color:#f4f4f4 !important;}
        .hld__excel-body #mainmenu .stdbtn a:hover {background:none;text-decoration:underline;color:#2c5787 !important;}
        .hld__excel-body #mainmenu .mmdefault.cell input {padding:0;margin:0;background:#ededed;border:1px solid #c9d0dc;border-radius:10px;box-shadow:none;font-size:13px !important;}
        .hld__excel-body #mainmenu, .hld__excel-body #mainmenu .half, .hld__excel-body #mainmenu td a, .hld__excel-body #mainmenu .stdbtn .innerbg, .hld__excel-body #mainmenu, .hld__excel-body #mainmenu .stdbtn a, .hld__excel-body #mainmenu .stdbtn .td {height: 20px !important;line-height: 20px !important;padding: 0 5px !important;background:none;color:#424242 !important;}
        .hld__excel-body #mainmenu .innerbg > div:nth-child(2) > div:first-child {display:none;}
        .hld__excel-body .single_ttip2 {position: fixed !important;z-index:999 !important;top:30px !important;border-color:#888;}
        .hld__excel-body .catenew,.hld__excel-body #toptopics,.hld__excel-body #m_pbtntop,.hld__excel-body #m_fopts,.hld__excel-body #b_nav,.hld__excel-body #fast_post_c,.hld__excel-body #custombg,.hld__excel-body #m_threads th,.hld__excel-body #m_posts th,.hld__excel-body .r_container,.hld__excel-body #footer,.hld__excel-body .clickextend {display:none !important;}
        .hld__excel-body #mmc {margin-top:195px;margin-bottom:35px;}
        .hld__excel-body .postBtnPos > div, .hld__excel-body .postBtnPos .stdbtn a {background:#fff !important;border-color:#bbb;}
        .hld__excel-body .hld__excel-div,.hld__excel-body .hld__excel-setting {display:block;}
        .hld__excel-body .hld__excel-setting {position:fixed;width:60px;height:20px;top:5px;right:95px;background:#f2f4f7;z-index:999;}
        .hld__excel-body .hld__excel-setting img {width:20px;height:auto;vertical-align:middle;}
        .hld__excel-body .hld__excel-setting a {margin-left:5px;vertical-align:middle;}
        .hld__excel-body .hld__excel-header {position:fixed;top:0;left:0;height:196px;}
        .hld__excel-body .hld__excel-footer {position:fixed;bottom:0;left:0;height:50px;}
        .hld__excel-body .hld__excel-header, .hld__excel-body .hld__excel-footer {width: 100%;text-align: center;font-size: 16px;font-weight: bold;background:#e8e8e8;color:#337ab7;line-height: 45px;}
        .hld__excel-body .hld__excel-header>img, .hld__excel-body .hld__excel-footer>img{position:absolute;top:0;left:0}
        .hld__excel-body #m_nav {position:fixed;top:136px;left:261px;margin:0;padding:0;z-index:99;width: 9999px;}
        .hld__excel-body #m_nav .nav_spr {display:block;border:0;border-radius:0;padding:0;box-shadow:none;background:none;margin-top: 18px;margin-left: 10px;}
        .hld__excel-body #m_nav .nav_spr span {color:#000;font-size:16px;vertical-align:unset;font-weight:normal;}
        .hld__excel-body #m_nav .nav_root,.hld__excel-body #m_nav .nav_link {background:none;border:none;box-shadow:none;padding:0;color:#000;border-radius:0;font-weight:normal;}
        .hld__excel-body .nav {font-size:14px !important;}
        .hld__excel-body #mainmenu .stdbtn a {font-size:13px !important;}
        .hld__excel-body #m_threads {margin:0;}
        .hld__excel-body .postBtnPos > div {z-index:9991;}
        .hld__excel-body #topicrows {border:none;box-shadow:none;border-radius:0;margin:0;background-color:#fff;counter-reset:num;border-spacing:0;}
        .hld__excel-body #topicrows tbody {border-spacing:0;}
        .hld__excel-body .topicrow {border-spacing:0;}
        .hld__excel-body #topicrows td {background:#fff;padding:5px 0;margin:0;border:none;border-right:1px solid #bbbbbb;border-bottom:1px solid #bbbbbb;margin-right:-1px;}
        .hld__excel-body .topicrow .c1 {width:33px;background:#e8e8e8 !important;}
        .hld__excel-body .topicrow .c1 a {display:none;color: #777777 !important;font-size: 16px !important;font-family: auto;}
        .hld__excel-body.hld__excel-original-no .topicrow .c1:before {display:none;}
        .hld__excel-body.hld__excel-original-no .topicrow .c1 a {display:inline-block;}
        .hld__excel-body.hld__excel-original-no .topicrow .c1 img {width:20px;}
        .hld__excel-body .topicrow .c1:before {content:counter(num);counter-increment:num;color:#777777;font-size:16px;}
        .hld__excel-body .topicrow .c2 {padding-left:5px !important;}
        .hld__excel-body .topicrow .c3 {color:#1a3959 !important;}
        .hld__excel-body .topicrow .c3 > div, .hld__excel-body .topicrow .c4 > div {background:#FFF !important;}
        .hld__excel-body .topicrow .c3 > div a, .hld__excel-body .topicrow .c4 > div a {color:#888 !important;}
        .hld__excel-body .block_txt {background:#fff !important;color:#1a3959 !important;border-radius:0;padding:0 !important;min-width:0 !important;font-weight:normal;}
        .hld__excel-body .quote {background:#fff !important;}
        .hld__excel-body #m_posts .block_txt {font-weight:bold;}
        .hld__excel-body .topicrow .postdate,.hld__excel-body .topicrow .replydate {display:inline;margin:10px;}
        .hld__excel-body #m_pbtnbtm {margin:0;border-bottom:1px solid #bbbbbb;}
        .hld__excel-body .hld__country-flag {border:.5px solid rgba(0,0,0,.2);}
        .hld__excel-body #pagebbtm,.hld__excel-body #m_pbtnbtm .right_ {margin:0;}
        .hld__excel-body #pagebbtm:before {display:block;line-height:35px;width:33px;float:left;content:"#";border-right:1px solid #bbbbbb;color:#777;font-size:16px;background:#e8e8e8;}
        .hld__excel-body #m_pbtnbtm td {line-height:35px;padding:0 5px;}
        .hld__excel-body #m_pbtnbtm .stdbtn {box-shadow:none;border:none !important;padding:0;padding-left:5px;background:#fff;border-radius:0;font-size:13px !important;}
        .hld__excel-body #m_pbtnbtm .stdbtn .invert {color:#591804;}
        .hld__excel-body #m_pbtnbtm td a {background:#fff;padding:0;border:0;}
        .hld__excel-body #m_posts .comment_c .comment_c_1 {border-top-color:#bbbbbb;}
        .hld__excel-body #m_posts .comment_c .comment_c_2 {border-color:#bbbbbb;}
        .hld__excel-body #m_posts {border:0;box-shadow:none;padding-bottom:0;margin:0;counter-reset:num;}
        .hld__excel-body #m_posts td {background:#fff;border-top:1px solid #bbbbbb;border-right:1px solid #bbbbbb;border-bottom:1px solid #bbbbbb;}
        .hld__excel-body #m_posts .c0 {width:32px;color:#777;font-size:16px;background:#e8e8e8;text-align:center;}
        .hld__excel-body #m_posts .c0:before {content:counter(num);counter-increment:num;}
        .hld__excel-body #m_posts .vertmod {background:#fff !important;color:#ccc;}
        .hld__excel-body #m_posts a[name="uid"]:before {content:"UID:"}
        .hld__excel-body #m_posts .white,.hld__excel-body #m_posts .block_txt_c2,.hld__excel-body #m_posts .block_txt_c0 {background:#fff !important;color:#777777;}
        .hld__excel-body #m_posts .quote {background:#fff;border-color:#bbbbbb;}
        .hld__excel-body #m_posts .postrow .postinfob .iconfont,.hld__excel-body #m_posts .ogoodbtn a:hover .iconfont {fill: #10273f;}
        .hld__excel-body #m_posts .postInfo svg {fill:#10273f !important;}
        .hld__excel-body #m_posts .recommendvalue {color:#10273f !important;}
        .hld__excel-body #m_posts button {background:#eee;}
        .hld__excel-body #m_posts button:active {outline-color:#bbbbbb;}
        .hld__excel-body #m_posts .postbox {border:none !important;}
        .hld__excel-body .posterInfoLine {background: #FFF !important;border-bottom-color: #FFF !important;}
        .hld__excel-body.hld__reply-fixed #postbbtm {position:fixed;right:30px;top:75px;z-index:999;border-radius: 10px;overflow: hidden;}
        .hld__excel-body .row2 .comment_c .comment_c_1_1 {border-top-color: #FFF;}
        .hld__excel-body #m_posts .comment_c .comment_c_1 {border-color: #FFF;border-top-color: #BBB;}
        /* Office风格 */
        .hld__excel-body.hld__excel-theme-office .hld__excel-header {height:221px;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-h1 {height:59px;background:#227447;display:flex;justify-content: center;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-title {display: block;color:#FFF;font-size: 12px;font-weight: 400;font-family: sans-serif;line-height:30px;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-h2 {height:95px;background:#f1f1f1;border-bottom:1px solid #d5d5d5;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-h3 {height:48px;background:#e6e6e6;box-shadow:none;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-fx {left:250px;right: 5px;border-color:#c6c6c6;border-radius:0;height:28px;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-h4 {height:20px;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-f1 {height:29px;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-f2 {height:21px;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-f1 {border-top:1px solid #999999;border-bottom:1px solid #bfbfbf;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-img-f1-l1, .hld__excel-body.hld__excel-theme-office .hld__excel-img-f1-r1 {top:-1px;}
        .hld__excel-body.hld__excel-theme-office #mmc {margin-top:221px;}
        .hld__excel-body.hld__excel-theme-office #m_nav {top:160px;}
        .hld__excel-body.hld__excel-theme-office #m_posts .c0,
        .hld__excel-body.hld__excel-theme-office .topicrow .c1 {width:32px;}
        .hld__excel-body.hld__excel-theme-office #pagebbtm:before,
        .hld__excel-body.hld__excel-theme-office .topicrow .c1 a {width:28px;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-setting {top: 36px;background:none;text-align: center;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-setting a {color:#FFFFFF;}
        .hld__excel-body.hld__excel-theme-office .hld__excel-setting img {display:none;}
        .hld__excel-body.hld__excel-theme-office.hld__reply-fixed #postbbtm {top: 162px;}
        .hld__excel-body.hld__excel-theme-office #m_pbtnbtm td a,
        .hld__excel-body.hld__excel-theme-office #m_pbtnbtm .stdbtn {background: none;}
        .hld__excel-body.hld__excel-theme-office #mainmenu {top:35px;right:45px;}
        .hld__excel-body.hld__excel-theme-office #mainmenu .mmdefault.cell input {border-radius:0;}
        .hld__excel-body.hld__excel-theme-office #mainmenu .stdbtn a, .hld__excel-body.hld__excel-theme-office #mainmenu .hld__half-clone {color:#FFF !important;}
        .hld__excel-body.hld__excel-theme-office .single_ttip2 {top:59px !important;}
        /* 腾讯文档风格 */
        .hld__excel-body.hld__excel-theme-tencent {font-family: -apple-system, Helvetica Neue, Helvetica, PingFang SC, Microsoft YaHei, Source Han Sans SC, Noto Sans CJK SC, WenQuanYi Micro Hei, sans-serif !important;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-header {height:125px;background:#FFF;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-titlebar-title {height: 36px;line-height: 36px;font-size: 18px;font-weight: 500;color: #000;opacity: 0.88;margin: 0 9px;max-width: 30%;overflow: hidden;text-overflow: ellipsis;white-space: nowrap;}
        .hld__excel-body.hld__excel-theme-tencent #mmc {margin-top: 145px;}
        .hld__excel-body.hld__excel-theme-tencent #m_nav {top: 94px;left: 65px;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-sub {width: 51px;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-titlebar {height:56px;display: flex;align-items: center;flex-shrink: 0;padding: 0 4px;border-bottom:1px solid #ebebeb;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-toolbar {height:44px;display: flex;align-items: center;flex-shrink: 0;padding: 0 12px;border-bottom:1px solid #ebebeb;line-height: 24px;font-size: 12px;color:rgba(0, 0, 0, 0.88);font-weight:400;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-toolbar > div {flex-shrink: 0;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-titlebar-pick {margin-left: 12px;margin-top: -2px;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-titlebar-pick .hld__excel-titlebar-content {width:17px;height:17px}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-titlebar-pick .hld__excel-titlebar-indication {height: 3px;width: 14px;margin-left: 2px;margin-top: -2px;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-formulabar {height:25px;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-icon24 {width:24px;height:24px;background-size: 100% 100%;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-icon20 {width:20px;height:20px;background-size: 100% 100%;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-icon16 {width:16px;height:16px;background-size: 100% 100%;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-icon12 {width:12px;height:12px;background-size: 100% 100%;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-h4 > div {background-color:#f9fafb;border-bottom: 1px solid #ebebeb;border-top: 1px solid #ebebeb;border-color:#ebebeb;}
        .hld__excel-body.hld__excel-theme-tencent #m_posts .c0, .hld__excel-body.hld__excel-theme-tencent .topicrow .c1, .hld__excel-body.hld__excel-theme-tencent #pagebbtm:before {width:50px;background-color:#f9fafb !important;}
        .hld__excel-body.hld__excel-theme-tencent #topicrows td, .hld__excel-body.hld__excel-theme-tencent #m_posts td {border-color:#ebebeb;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-footer {height:32px;background:#FFF;display:flex;align-items: center;border-top: 1px solid #e0e0e0;padding: 0 10px;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-sheet-tab {margin-left: 8px;width:104px;border: 1px solid #e0e0e0;border-top: 1px solid #fff;text-align:center;height: 30px;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-sheet-tab .hld__excel-sheet-name {font-size: 14px;color: rgba(0,0,0,.88);font-weight: 400;height: 26px;line-height: 26px;border-bottom:2px solid #1e6fff;display:flex;justify-content: center;align-items: center;}
        .hld__excel-body.hld__excel-theme-tencent .hld__excel-footer-item {color:#464d5a;font-size:14px;margin:0 4px;height: 32px;line-height: 32px;}
        .hld__excel-body.hld__excel-theme-tencent #mainmenu {top: 18px;right: 20px;}
        .hld__excel-body.hld__excel-theme-tencent #postbbtm {top: 60px;right: 5px;}
        .hld__excel-body.hld__excel-theme-tencent #m_pbtnbtm .stdbtn, .hld__excel-body.hld__excel-theme-tencent #m_pbtnbtm .stdbtn a {background: none;font-weight:400;}
        .hld__excel-body.hld__excel-theme-tencent #m_pbtnbtm .uitxt1 span {font-size: 1em !important;color: #10273f;}
        .hld__excel-body.hld__excel-theme-tencent #mainmenu .mmdefault.cell input {background: #FFF;}
        `
    }
    /**
     * 折叠引用模块
     * @name FoldQuote
     * @description 此模块提供了可以选择配置自动折叠过长引用
     *              提供一个高级配置可以设置折叠的阈值
     */
    const FoldQuote = {
        name: 'FoldQuote',
        title: '折叠引用',
        settings: [{
            type: 'normal',
            key: 'foldQuote',
            default: true,
            title: '折叠过长引用与附件',
            menu: 'left'
        },{
            type: 'advanced',
            key: 'foldQuoteHeight',
            default: 300,
            title: '自动折叠引用高度',
            desc: '自动折叠引用的高度阈值，单位为像素(px)',
            menu: 'right'
        }],
        renderFormsFunc($el) {
            if (!script.setting.normal.foldQuote) return
            const maxH = script.setting.advanced.foldQuoteHeight || 300
            const FOLD_HEIGHT = 150
            // 读写分离：先批量读取高度，再统一批量写 DOM，避免 Layout Thrashing
            const toFold = []
            const quotes = $el[0].querySelectorAll('.postcontent .quote')
            for (let i = 0; i < quotes.length; i++) {
                const q = quotes[i]
                const h = q.offsetHeight
                if (h > maxH) {
                    toFold.push({el: q, height: h})
                }
            }
            for (let i = 0; i < toFold.length; i++) {
                const {el, height} = toFold[i]
                const remainPct = Math.max(0, 100 - Math.floor((FOLD_HEIGHT / height) * 100))
                el.classList.add('hld__quote-fold')
                const $openBtn = $(`<div class="hld__quote-box"><button type="button">查看全部 (剩余${remainPct}%)</button></div>`)
                $openBtn.on('click', 'button', function () {
                    $openBtn.remove()
                    el.classList.remove('hld__quote-fold')
                })
                $(el).append($openBtn)
            }
            // 折叠附件（安全判空 id）
            const subtitles = $el[0].querySelectorAll('h4.silver.subtitle')
            for (let i = 0; i < subtitles.length; i++) {
                const h4 = subtitles[i]
                const nextEl = h4.nextElementSibling
                if (h4.textContent === '附件' && nextEl && (nextEl.id || '').includes('postattach')) {
                    const $attach = $(nextEl)
                    $attach.hide()
                    const $openBtn = $('<button type="button">显示附件</button>')
                    $openBtn.on('click', function () {
                        $(this).remove()
                        $attach.show()
                    })
                    $attach.after($openBtn)
                }
            }
        },
        style: `
        .hld__quote-fold{height:150px;overflow:hidden;position: relative;}
        .hld__quote-box{padding:10px;position: absolute;left:0;right:0;bottom:0;background:#f2eddf;}
        .hld__excel-body .hld__quote-box{background:#FFF;}
        `
    }
    /**
     * 新页面打开模块
     * @name LinkTargetBlank
     * @description 此模块提供了可以选择配置在新页面打开链接
     */
    const LinkTargetBlank = {
        name: 'LinkTargetBlank',
        title: '新页面打开',
        setting: {
            type: 'normal',
            key: 'linkTargetBlank',
            default: false,
            title: '论坛列表新窗口打开',
            menu: 'right'
        },
        renderThreadsFunc($el) {
            if (script.setting.normal.linkTargetBlank) {
                let $link = $el.find('.topic')
                $link.data('href', $link.attr('href')).attr('href', 'javascript:void(0)')
                $link.click(() => {
                    window.open($link.data('href'))
                    return false
                })
            }
        }
    }
    /**
     * 链接直接跳转
     * @name DirectLinkJump
     * @description 此模块提供了超链接等直接跳转无须弹窗确认
     */
    const DirectLinkJump = {
        name: 'DirectLinkJump',
        title: '链接直接跳转',
        setting: {
            type: 'normal',
            key: 'directLinkJump',
            default: true,
            title: '链接直接跳转',
            menu: 'right'
        },
        renderFormsFunc($el) {
            if (script.setting.normal.directLinkJump) {
                $el.find('a[onclick]').each(function(){
                    if ($(this).attr('onclick').includes('showUrlAlert')) {
                        $(this).removeAttr('onclick onmouseover onmouseout')
                    }
                })
            }
        }
    }
    /**
     * 图片增强模块
     * @name ImgEnhance
     * @description 单一捕获阶段事件委托（绝不删原生 onload/onclick、零每楼重复绑定）、无 1ms 轮询泄漏、支持动态展开图片与索引精准匹配
     */
    const ImgEnhance = {
        name: 'ImgEnhance',
        title: '图片增强',
        settings: [{
            type: 'normal',
            key: 'imgEnhance',
            default: true,
            title: '贴内图片功能增强',
            menu: 'right'
        }, {
            shortCutCode: 37, // LEFT
            key: 'imgEnhancePrev',
            title: '楼内上一张图'
        }, {
            shortCutCode: 39, // RIGHT
            key: 'imgEnhanceNext',
            title: '楼内下一张图'
        }],
        _isEnhanceableImg(el) {
            if (!el || el.nodeName !== 'IMG') return false
            const cls = el.className || ''
            if (typeof cls === 'string' && (cls.includes('smile') || cls.includes('hld__country-flag') || cls.includes('avatar'))) {
                return false
            }
            if (el.closest('#hld__img_full')) return false
            return Boolean(el.closest('#m_posts .c2 .postcontent, #m_posts .c2 .ubbcode, #m_posts .c2 .comment_c, #m_posts .c2 [id^="postattach"]'))
        },
        _resolveOriginalUrl(imgEl) {
            const ds = imgEl.dataset || {}
            if (ds.srcorg) return ds.srcorg
            if (ds.srclazy) return ds.srclazy
            const src = imgEl.getAttribute('src') || ''
            if (!src || src === 'about:blank') return ''
            // 点击放大预览时才将 .medium.jpg 还原为原图，保留 query 参数
            return src.replace(/\.medium\.jpg(\?.*)?$/i, '$1')
        },
        initFunc() {
            if (!script.setting.normal.imgEnhance) return
            // 使用捕获阶段单次绑定：在元素自身内联 onclick 执行前拦截，无需破坏原生的 onload / onclick 属性
            document.addEventListener('click', e => {
                const target = e.target
                if (!this._isEnhanceableImg(target)) return
                const url = this._resolveOriginalUrl(target)
                if (!url) return
                e.preventDefault()
                e.stopImmediatePropagation()
                this.resizeImg($(target))
            }, true)
        },
        resizeImg(el) {
            if (document.getElementById('hld__img_full')) return
            const targetDom = el[0]
            const scope = targetDom.closest('.postcontent, .comment_c, [id^="postattach"]') || targetDom.parentElement
            const candidateImgs = scope ? Array.from(scope.querySelectorAll('img')) : [targetDom]

            // 同步过滤有效图片与 URL，确保 currentIndex 与 urlList 严格一一对应
            const urlList = []
            let currentIndex = -1
            for (let i = 0; i < candidateImgs.length; i++) {
                const imgEl = candidateImgs[i]
                if (!this._isEnhanceableImg(imgEl)) continue
                const url = this._resolveOriginalUrl(imgEl)
                if (!url) continue
                if (imgEl === targetDom) {
                    currentIndex = urlList.length
                }
                urlList.push(url)
            }
            if (currentIndex < 0) {
                const fallbackUrl = this._resolveOriginalUrl(targetDom)
                if (!fallbackUrl) return
                urlList.unshift(fallbackUrl)
                currentIndex = 0
            }

            let $imgBox = $('<div id="hld__img_full" title="点击背景或按 ESC 关闭"><div id="loader"></div><div class="hld__img-err" style="display:none;color:#fff;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(0,0,0,.75);padding:8px 14px;border-radius:6px;">图片加载失败</div></div>')
            let $imgContainer = $('<div class="hld__img_container hld__zoom-target"></div>')
            let $img = $('<img title="鼠标滚轮放大/缩小\n左键拖动移动" class="hld__img hld__zoom-target">')
            let renderToken = 0

            const closeModal = () => {
                renderToken += 1
                $(document).off('.hldImgFull')
                $imgBox.remove()
            }

            const renderImg = index => {
                const token = ++renderToken
                const $loader = $imgBox.find('#loader')
                const $errTip = $imgBox.find('.hld__img-err')
                $errTip.hide()
                $loader.show()
                const boxSize = Math.round(Math.min($(window).width() * 0.9, $(window).height() * 0.85))
                $imgContainer.css({
                    top: Math.round(($(window).height() - boxSize) / 2) + 'px',
                    left: Math.round(($(window).width() - boxSize) / 2) + 'px',
                    width: boxSize + 'px',
                    height: boxSize + 'px'
                })
                $img.css({transform: ''}).data('rotate-deg', 0).hide()

                const imgDom = $img[0]
                imgDom.onload = () => {
                    if (token !== renderToken) return
                    $loader.hide()
                    $img.show()
                }
                imgDom.onerror = () => {
                    if (token !== renderToken) return
                    $loader.hide()
                    $errTip.show()
                }
                imgDom.src = urlList[index]
                if (imgDom.complete && imgDom.naturalWidth > 0) {
                    $loader.hide()
                    $img.show()
                }
            }

            // 拖拽：使用命名空间绑在 document 上，拖出图外松开也能正常释放且不误杀其他模块事件
            $img.on('mousedown', function (e) {
                if (e.button !== 0) return
                e.preventDefault()
                const startLeft = parseFloat($imgContainer.css('left')) || 0
                const startTop = parseFloat($imgContainer.css('top')) || 0
                const downX = e.pageX
                const downY = e.pageY
                $(document)
                    .off('mousemove.hldImgFull mouseup.hldImgFull')
                    .on('mousemove.hldImgFull', es => {
                        $imgContainer.css({
                            left: (es.pageX - downX + startLeft) + 'px',
                            top: (es.pageY - downY + startTop) + 'px'
                        })
                    })
                    .on('mouseup.hldImgFull', () => {
                        $(document).off('mousemove.hldImgFull mouseup.hldImgFull')
                    })
            })

            $imgContainer.append($img)
            $imgBox.append($imgContainer)
            $imgBox.on('click', function (e) {
                if (!$(e.target).hasClass('hld__img') && !$(e.target).closest('.hld__if_control').length) {
                    closeModal()
                }
            })
            $imgBox.append(`
                <div class="hld__if_control">
                <div class="change prev-img" title="本楼内上一张"><div></div></div>
                <div class="change rotate-right" title="逆时针旋转90°"><div></div></div>
                <div class="change rotate-left" title="顺时针旋转90°"><div></div></div>
                <div class="change next-img" title="本楼内下一张"><div></div></div>
                </div>
            `)

            // 切换与旋转图片
            $imgBox.on('click', '.change', function () {
                if ($(this).hasClass('prev-img')) {
                    if (currentIndex - 1 >= 0) renderImg(--currentIndex)
                } else if ($(this).hasClass('next-img')) {
                    if (currentIndex + 1 < urlList.length) renderImg(++currentIndex)
                } else if ($(this).hasClass('rotate-right') || $(this).hasClass('rotate-left')) {
                    let deg = ($img.data('rotate-deg') || 0) - ($(this).hasClass('rotate-right') ? 90 : -90)
                    if (deg >= 360 || deg <= -360) deg = 0
                    $img.css('transform', `rotate(${deg}deg)`).data('rotate-deg', deg)
                }
                if (window.getSelection) window.getSelection().removeAllRanges()
                return false
            })

            // 滚轮缩放
            $imgBox.on('wheel mousewheel DOMMouseScroll', function (e) {
                const oe = e.originalEvent || e
                const delta = oe.deltaY !== undefined ? (oe.deltaY < 0 ? 1 : -1)
                    : ((oe.wheelDelta && (oe.wheelDelta > 0 ? 1 : -1)) || (oe.detail && (oe.detail > 0 ? -1 : 1)) || 0)
                if (!delta) return
                const curW = $imgContainer.width()
                const curH = $imgContainer.height()
                if (curW > 50 || delta > 0) {
                    const offsetY = curH * 0.2
                    const offsetX = curW * 0.2
                    let offsetTop = offsetY / 2
                    let offsetLeft = offsetX / 2
                    const pos = $imgContainer.position()
                    if ($(e.target).hasClass('hld__zoom-target')) {
                        const targetOffsetX = Math.round(e.clientX - pos.left)
                        const targetOffsetY = Math.round(e.clientY - pos.top)
                        offsetLeft = (targetOffsetX / (curW / 2)) * offsetLeft
                        offsetTop = (targetOffsetY / (curH / 2)) * offsetTop
                    }
                    const sign = delta > 0 ? 1 : -1
                    $imgContainer.css({
                        width: (curW + sign * offsetX) + 'px',
                        height: (curH + sign * offsetY) + 'px',
                        top: (pos.top - sign * offsetTop) + 'px',
                        left: (pos.left - sign * offsetLeft) + 'px'
                    })
                }
                e.preventDefault()
                e.stopPropagation()
            })

            // ESC 关闭大图（带命名空间，关闭时自动解绑，零泄漏）
            $(document).off('keyup.hldImgFull').on('keyup.hldImgFull', event => {
                if (event.keyCode === 27 || event.key === 'Escape') {
                    closeModal()
                }
            })

            $('body').append($imgBox)
            renderImg(currentIndex)
        },
        shortcutFunc: {
            imgEnhancePrev() {
                if (document.getElementById('hld__img_full')) {
                    $('#hld__img_full .prev-img').click()
                }
            },
            imgEnhanceNext() {
                if (document.getElementById('hld__img_full')) {
                    $('#hld__img_full .next-img').click()
                }
            }
        },
        style: `
        .hld__img_container {position:absolute;display:flex;justify-content:center;align-items:center;}
        .hld__if_control {position:absolute;display:flex;left:50%;bottom:15px;width:160px;margin-left:-80px;height:40px;background:rgba(0,0,0,0.6);z-index:9999999;}
        .postcontent img {margin:0 5px 5px 0 !important;box-shadow:none !important;outline:none !important;}
        #hld__img_full {position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.6);z-index:99999;}
        #hld__img_full img {max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;cursor:move;transition:transform .2s ease;}
        #hld__img_full .hld__imgcenter {top:50%;left:50%;transform:translate(-50%,-50%);}
        #hld__img_full .change {width:40px;height:40px;cursor:pointer;}
        #hld__img_full .rotate-right,#hld__img_full .rotate-left {background:url(${IMG_ICON_REFRESH}) center no-repeat;background-size:25px;}
        #hld__img_full .rotate-right {transform:rotateY(180deg);}
        #hld__img_full .rotate-left:hover {transform:scale(1.2);}
        #hld__img_full .rotate-right:hover {transform:scale(1.2) rotateY(180deg);}
        #hld__img_full .prev-img,#hld__img_full .next-img {background:url(${IMG_ICON_LEFT}) center no-repeat;}
        #hld__img_full .next-img {transform:rotate(180deg);}
        #hld__img_full .prev-img:hover {transform:scale(1.2);}
        #hld__img_full .next-img:hover {transform:scale(1.2) rotate(180deg);}
        `
    }
    /**
     * 标记楼主模块
     * @name AuthorMark
     * @description 自动标记楼主（O(1) Set 缓存），并用零依赖原生取色器替代 spectrum.js
     */
    const AuthorMark = {
        name: 'AuthorMark',
        title: '标记楼主',
        settings: [{
            type: 'normal',
            key: 'authorMark',
            default: true,
            title: '高亮楼主',
            menu: 'right'
        }, {
            type: 'advanced',
            key: 'authorMarkColor',
            default: '#ff0000',
            title: '标记楼主颜色',
            desc: '标记楼主中的[楼主]的背景颜色，单位为16进制颜色代码',
            menu: 'left'
        }],
        // 预设色板（供原生取色器 datalist 使用）
        colorPickerConfig: {
            palette: [
                '#000000','#444444','#5b5b5b','#999999','#bcbcbc','#eeeeee','#f3f6f4','#ffffff',
                '#f44336','#cc0000','#e69138','#f1c232','#6aa84f','#2986cc','#6a329f','#c90076',
                '#990000','#b45f06','#bf9000','#38761d','#134f5c','#0b5394','#351c75','#741b47'
            ]
        },
        postAuthor: [],
        _postAuthorSet: new Set(),
        _cachedHref: '',
        _cachedTid: null,
        initFunc() {
            const localPostAuthor = script.getValue('hld__NGA_post_author')
            if (localPostAuthor) {
                this.postAuthor = localPostAuthor.split(',').filter(Boolean)
                this._postAuthorSet = new Set(this.postAuthor)
            }
            // 初始化零依赖原生颜色选择器
            this.initSpectrum('#hld__setting_cover #hld__adv_authorMarkColor')
        },
        renderFormsFunc($el) {
            if (!script.setting.normal.authorMark) return
            const href = window.location.href
            if (href !== this._cachedHref) {
                this._cachedHref = href
                this._cachedTid = this.getQueryString('tid', href)
            }
            const tid = this._cachedTid
            const authorEl = document.getElementById('postauthor0')
            if (authorEl && tid && !href.includes('authorid=') && !href.includes('pid=')) {
                const author = authorEl.textContent.replace('楼主', '')
                const authorStr = `${tid}:${author}`
                if (author && !this._postAuthorSet.has(authorStr)) {
                    this.postAuthor.unshift(authorStr)
                    if (this.postAuthor.length > 20) this.postAuthor.pop()
                    this._postAuthorSet = new Set(this.postAuthor)
                    script.setValue('hld__NGA_post_author', this.postAuthor.join(','))
                }
            }
            if (!tid) return
            const links = $el[0].querySelectorAll('a.userlink')
            for (let i = 0; i < links.length; i++) {
                const a = links[i]
                const name = a.getAttribute('hld-mark-before-name') || a.textContent.replace('[', '').replace(']', '')
                if (name && this._postAuthorSet.has(`${tid}:${name}`) && !a.querySelector('.hld__post-author')) {
                    const badge = document.createElement('span')
                    badge.className = 'hld__post-author'
                    badge.textContent = '楼主'
                    a.appendChild(badge)
                }
            }
        },
        /**
         * 获取URL参数
         * @method getQueryString
         * @param {String} name key
         * @param {String} url 要解析的URL
         * @return {String|null} value
         */
        getQueryString(name, url='') {
            url ||= decodeURIComponent(window.location.href.replace(/&amp;/g, "&"))
            let reg = new RegExp("(?:\\?|&)" + name + "=([^&]*)(&|$)")
            let r = url.substring(1).match(reg)
            if (r != null) return encodeURIComponent(r[1])
            return null
        },
        /**
         * 初始化零依赖原生颜色选择器（保留 initSpectrum 签名以兼容外部插件）
         * @method initSpectrum
         * @param {String|jQuery} selector 元素选择器
         */
        initSpectrum(selector) {
            if (!document.getElementById('hld__color_datalist') && document.body) {
                const opts = this.colorPickerConfig.palette.map(c => `<option value="${c}">`).join('')
                $('body').append(`<datalist id="hld__color_datalist">${opts}</datalist>`)
            }
            const $targets = selector instanceof jQuery ? selector : $(selector)
            $targets.each(function () {
                const el = this
                if (el.getAttribute('hld-color-init') === 'ok') return
                el.setAttribute('hld-color-init', 'ok')
                const normalized = script.normalizeHexColor(el.value || el.getAttribute('value'), '#ff0000')
                el.type = 'color'
                el.value = normalized
                el.setAttribute('list', 'hld__color_datalist')
                el.classList.add('hld__native-color')
            })
        },
        asyncStyle() {
            const safeColor = script.normalizeHexColor(script.setting.advanced.authorMarkColor, '#ff0000')
            return `
            .hld__post-author {background:${safeColor};color: #FFF;display: inline-block;padding:0 5px;margin-left: 5px;border-radius: 5px;font-weight:bold;line-height: 1.4em;padding-top: 0.1em;padding-bottom: 0;}
            `
        },
        style: `
        input.hld__native-color {width:40px !important;height:24px;padding:1px 2px;border:1px solid #aaa;border-radius:3px;background:#fff;cursor:pointer;vertical-align:middle;}
        `
    }
    /**
     * 自动翻页模块
     * @name AutoPage
     * @description 使用 IntersectionObserver（降级 rAF 节流 scroll）实现低开销自动翻页
     */
    const AutoPage = {
        name: 'AutoPage',
        title: '自动翻页',
        settings: [{
            type: 'normal',
            key: 'autoPage',
            default: true,
            title: '自动翻页',
            menu: 'right'
        }],
        _io: null,
        _observedBtn: null,
        _scrollTicking: false,
        initFunc() {
            script.setting.normal.autoPage && script.toggleRootClass('hld__reply-fixed', true)
        },
        _triggerNextPage(nextLink) {
            if (!nextLink || !nextLink.isConnected || nextLink.getAttribute('hld-page-clicked') === '1') return
            nextLink.setAttribute('hld-page-clicked', '1')
            nextLink.removeAttribute('id')
            if (this._io) {
                this._io.disconnect()
                this._observedBtn = null
            }
            $(window).off('scroll.autoPage')
            nextLink.click()
        },
        renderAlwaysFunc() {
            if (!script.setting.normal.autoPage) return
            if (document.getElementById('hld__next_page')) return
            const stdBtns = document.querySelectorAll('#pagebbtm > .stdbtn:not([hld-auto-page="ok"])')
            if (stdBtns.length === 0) return

            let nextLink = null
            for (let i = 0; i < stdBtns.length; i++) {
                const links = stdBtns[i].querySelectorAll('td > a')
                for (let j = 0; j < links.length; j++) {
                    if (links[j].textContent.trim() === '>') {
                        nextLink = links[j]
                        break
                    }
                }
                stdBtns[i].setAttribute('hld-auto-page', 'ok')
                if (nextLink) break
            }
            if (!nextLink) return

            nextLink.id = 'hld__next_page'
            if (typeof IntersectionObserver !== 'undefined') {
                if (this._io) this._io.disconnect()
                this._observedBtn = nextLink
                this._io = new IntersectionObserver(entries => {
                    for (let i = 0; i < entries.length; i++) {
                        if (entries[i].isIntersecting && (window.scrollY || document.documentElement.scrollTop) > 0) {
                            this._triggerNextPage(nextLink)
                            break
                        }
                    }
                }, {rootMargin: '0px 0px 60px 0px'})
                this._io.observe(nextLink)
            } else {
                const _this = this
                $(window).off('scroll.autoPage').on('scroll.autoPage', () => {
                    if (_this._scrollTicking) return
                    _this._scrollTicking = true
                    const raf = window.requestAnimationFrame || (cb => setTimeout(cb, 16))
                    raf(() => {
                        _this._scrollTicking = false
                        const top = window.scrollY || document.documentElement.scrollTop
                        if (top > 0 && Math.ceil(top) + window.innerHeight >= document.documentElement.scrollHeight - 20) {
                            _this._triggerNextPage(document.getElementById('hld__next_page'))
                        }
                    })
                })
            }
        }
    }
    /**
     * 关键字屏蔽模块
     * @name KeywordsBlock
     * @description 预编译正则缓存（去 g/y 防止 lastIndex 漏匹配）、零 DOM clone 提取正文、修复贴条误删整楼与正则失效
     */
    const KeywordsBlock = {
        name: 'KeywordsBlock',
        title: '关键字屏蔽',
        settings: [{
            type: 'normal',
            key: 'keywordsBlock',
            default: true,
            title: '关键字屏蔽',
            menu: 'right',
            extra: {
                type: 'button',
                label: '关键字管理',
                id: 'hld__keywords_manage'
            }
        }, {
            type: 'advanced',
            key: 'kwdBlockContent',
            default: 'ALL',
            options: [{
                label: '标题跟正文',
                value: 'ALL'
            }, {
                label: '仅标题',
                value: 'TITLE'
            }, {
                label: '仅正文',
                value: 'BODY'
            }],
            title: '关键字屏蔽方式',
            desc: '此配置表示关键字的屏蔽方式',
            menu: 'right'
        }],
        keywordsList: [],
        _compiledRules: [],
        _compileKeywords() {
            const rules = []
            for (let i = 0; i < this.keywordsList.length; i++) {
                const kw = this.keywordsList[i]
                if (!kw) continue
                if (kw.startsWith('/')) {
                    const match = kw.match(/^\/(.*)\/([gimsuy]*)$/)
                    if (match) {
                        try {
                            // 去除 g/y 标志，避免多次 regex.test() 因 lastIndex 产生交替漏匹配
                            const safeFlags = match[2].replace(/[gy]/g, '')
                            rules.push({raw: kw, regex: new RegExp(match[1], safeFlags)})
                        } catch {}
                    }
                } else {
                    rules.push({raw: kw, regex: null})
                }
            }
            this._compiledRules = rules
        },
        onImportFunc() {
            this._compileKeywords()
        },
        _findHitKeyword(text) {
            if (!text || this._compiledRules.length === 0) return null
            for (let i = 0; i < this._compiledRules.length; i++) {
                const rule = this._compiledRules[i]
                if (rule.regex) {
                    if (rule.regex.test(text)) return rule.raw
                } else if (text.includes(rule.raw)) {
                    return rule.raw
                }
            }
            return null
        },
        /**
         * 不克隆 DOM 直接提取节点纯文本（跳过指定 class 如 quote）
         */
        _extractTextSkippingClass(rootEl, skipClass) {
            if (!rootEl) return ''
            let out = ''
            const stack = [rootEl]
            while (stack.length > 0) {
                const node = stack.pop()
                if (node.nodeType === 3) {
                    out += node.nodeValue || ''
                } else if (node.nodeType === 1) {
                    if (skipClass && node !== rootEl && node.classList && node.classList.contains(skipClass)) {
                        continue
                    }
                    const children = node.childNodes
                    for (let i = children.length - 1; i >= 0; i--) {
                        stack.push(children[i])
                    }
                }
            }
            return out
        },
        initFunc() {
            const _this = this
            // 同步本地数据
            const localKeywordsList = script.getValue('hld__NGA_keywords_list')
            try {
                localKeywordsList && (_this.keywordsList = JSON.parse(localKeywordsList))
            } catch {
                localKeywordsList && (_this.keywordsList = localKeywordsList.split(','))
                script.setValue('hld__NGA_keywords_list', JSON.stringify(_this.keywordsList))
            }
            _this._compileKeywords()
            // 添加到导入导出配置
            script.getModule('BackupModule').addItem({
                title: '关键字列表',
                writeKey: 'keywords_list',
                valueKey: 'keywordsList',
                module: this
            })
            /**
             * Bind:Click
             * 管理弹窗面板
             */
            $('body').on('click', '#hld__keywords_manage', function () {
                if($('#hld__keywords_panel').length > 0) return
                $('#hld__setting_cover').append(`<div id="hld__keywords_panel" class="hld__list-panel animated fadeInUp">
                <a href="javascript:void(0)" class="hld__setting-close">×</a>
                <div>
                <div class="hld__list-c"><p>屏蔽关键字</p><textarea row="20" id="hld__keywords_list_textarea"></textarea><p class="hld__list-desc hld__help" help="以/开头会被识别为正则表达式">一行一条，支持正则表达式</p></div>
                </div>
                <div class="hld__btn-groups"><button class="hld__btn" id="hld__save_keywords">保存列表</button></div>
                </div>`)
                $('#hld__keywords_list_textarea').val(_this.keywordsList.join('\n'))
            })
            /**
             * Bind:Click
             * 保存关键字
             */
            $('body').on('click', '#hld__save_keywords', function () {
                let keywordsList = $('#hld__keywords_list_textarea').val().split('\n')
                keywordsList = _this.removeBlank(keywordsList)
                keywordsList = _this.uniq(keywordsList)
                _this.keywordsList = keywordsList
                _this._compileKeywords()
                script.setValue('hld__NGA_keywords_list', JSON.stringify(_this.keywordsList))
                $('#hld__keywords_panel').remove()
                script.popMsg('保存成功，刷新页面生效')
            })
        },
        renderThreadsFunc($el) {
            if (!script.setting.normal.keywordsBlock || this._compiledRules.length === 0) return
            const mode = script.setting.advanced.kwdBlockContent
            if (mode !== 'ALL' && mode !== 'TITLE') return
            const titleLink = $el[0].querySelector('.c2 > a')
            if (!titleLink) return
            const title = titleLink.textContent
            const hit = this._findHitKeyword(title)
            if (hit) {
                script.printLog(`关键字屏蔽: 命中关键字: ${hit} 标题: ${title} 链接: ${titleLink.getAttribute('href')}`)
                $el.remove()
            }
        },
        renderFormsFunc($el) {
            if (!script.setting.normal.keywordsBlock || this._compiledRules.length === 0) return
            const mode = script.setting.advanced.kwdBlockContent
            if (mode !== 'ALL' && mode !== 'BODY') return

            const postcontentEl = $el[0].querySelector('.postcontent')
            if (postcontentEl) {
                // 不再 clone 整个楼层 DOM，先快速提取跳过 .quote 的正文文本
                const hasQuote = !!postcontentEl.querySelector('.quote')
                const bodyText = hasQuote
                    ? this._extractTextSkippingClass(postcontentEl, 'quote')
                    : postcontentEl.textContent

                if (bodyText && this._findHitKeyword(bodyText)) {
                    script.printLog(`关键字屏蔽: 正文命中`)
                    $el.remove()
                    return
                }
                if (hasQuote) {
                    const quotes = postcontentEl.querySelectorAll('.quote')
                    for (let i = 0; i < quotes.length; i++) {
                        const rawQuoteText = quotes[i].textContent || ''
                        const endIndex = rawQuoteText.indexOf(')')
                        const quoteBody = endIndex > -1 ? rawQuoteText.substring(endIndex + 1) : rawQuoteText
                        if (quoteBody && this._findHitKeyword(quoteBody)) {
                            script.printLog(`关键字屏蔽: 引用命中`)
                            quotes[i].remove()
                        }
                    }
                }
            }
            // 修复原版贴条误查 $el 且不支持正则的问题：改为逐条检测当前 .comment_c
            const commentList = $el[0].querySelectorAll('.comment_c')
            for (let i = 0; i < commentList.length; i++) {
                const commentEl = commentList[i]
                const ubbEl = commentEl.querySelector('.ubbcode')
                if (!ubbEl) continue
                const rawReply = ubbEl.textContent || ''
                const endIdx = rawReply.indexOf(')')
                const replyBody = endIdx > -1 ? rawReply.substring(endIdx + 1) : rawReply
                if (replyBody && this._findHitKeyword(replyBody)) {
                    script.printLog(`关键字屏蔽: 贴条命中`)
                    commentEl.remove()
                }
            }
        },
        /**
         * 列表去空
         * @method removeBlank
         * @param {Array} array 列表
         * @return {Array} 处理后的列表
         */
        removeBlank(array) {
            let r = []
            array.forEach(val => {
                if (val !== '' && val !== undefined) r.push(val)
            })
            return r
        },
        /**
         * 判断是否命中单个关键字（保留兼容接口）
         * @method isKeywordHits
         * @param {String} keyword 关键字
         * @param {String} text 文本
         * @return {Boolean} 是否命中
         */
        isKeywordHits(keyword, text) {
            if (!keyword || !text) return false
            if (keyword.startsWith('/')) {
                const matchRegKeyword = keyword.match(/^\/(.*)\/([gimsuy]*)$/)
                if (matchRegKeyword) {
                    try {
                        const regex = new RegExp(matchRegKeyword[1], matchRegKeyword[2].replace(/[gy]/g, ''))
                        return regex.test(text)
                    } catch {
                        return false
                    }
                }
                return false
            }
            return text.includes(keyword)
        },
        /**
         * 列表去重
         * @method uniq
         * @param {Array} array 列表
         * @return {Array} 处理后的列表
         */
        uniq(array) {
            return [...new Set(array)]
        },
        style: `
        #hld__keywords_panel {width:182px;}
        #hld__keywords_panel .hld__list-c {width:100%;}
        `
    }
    /**
     * 黑名单标记模块
     * @name MarkAndBan
     * @description O(1) Map 索引查找、单次事件委托防重复误删、防抖持久化、全面防 DOM XSS 与引用块标签适配
     */
    const MarkAndBan = {
        name: 'MarkAndBan',
        title: '黑名单标记',
        settings: [{
            type: 'normal',
            key: 'markAndBan',
            default: true,
            title: '拉黑/标签功能',
            menu: 'right',
            extra: {
                type: 'button',
                label: '名单管理',
                id: 'hld__list_manage'
            }
        }, {
            type: 'advanced',
            key: 'classicRemark',
            default: false,
            title: '经典备注风格',
            desc: '此配置表示标记功能的风格显示\n选中时: v2.9及以前的备注风格(仿微博)，此风格不能更改颜色\n取消时: 新版标记风格',
            menu: 'right'
        }, {
            type: 'advanced',
            key: 'autoHideBanIcon',
            default: false,
            title: '按需显示标注拉黑按钮',
            desc: '选中时: 默认隐藏标注与拉黑按钮, 当鼠标停留区域时, 才会显示\n取消时: 一直显示',
            menu: 'right'
        }, {
            type: 'advanced',
            key: 'banStrictMode',
            default: 'HIDE',
            options: [{
                label: '屏蔽',
                value: 'HIDE'
            }, {
                label: '删除',
                value: 'REMOVE'
            }, {
                label: '全部删除',
                value: 'ALL'
            }],
            title: '拉黑模式',
            desc: '此配置表示拉黑某人后对帖子的屏蔽策略\n屏蔽: 保留楼层, 仅会屏蔽用户的回复\n删除: 将会删除楼层\n全部删除: 回复被拉黑用户的回复也会被删除',
            menu: 'right'
        }],
        banList: [],
        markList: [],
        markedTags: [],
        _banUidMap: new Map(),
        _banNameMap: new Map(),
        _markUidMap: new Map(),
        _markNameMap: new Map(),
        _saveBanTimer: null,
        _saveMarkTimer: null,
        _rebuildBanIndex() {
            this._banUidMap.clear()
            this._banNameMap.clear()
            for (let i = 0; i < this.banList.length; i++) {
                const u = this.banList[i]
                if (!u) continue
                if (u.uid !== undefined && u.uid !== '') this._banUidMap.set(String(u.uid), u)
                if (u.name) this._banNameMap.set(String(u.name), u)
            }
        },
        _rebuildMarkIndex() {
            this._markUidMap.clear()
            this._markNameMap.clear()
            const tagCountMap = new Map()
            for (let i = 0; i < this.markList.length; i++) {
                const item = this.markList[i]
                if (!item) continue
                if (item.uid !== undefined && item.uid !== '') this._markUidMap.set(String(item.uid), item)
                if (item.name) this._markNameMap.set(String(item.name), item)
                if (Array.isArray(item.marks)) {
                    for (let j = 0; j < item.marks.length; j++) {
                        const mark = item.marks[j]
                        if (!mark || !mark.mark) continue
                        const existing = tagCountMap.get(mark.mark)
                        if (existing) {
                            existing.count += 1
                        } else {
                            tagCountMap.set(mark.mark, {
                                mark: mark.mark,
                                text_color: mark.text_color,
                                bg_color: mark.bg_color,
                                count: 1
                            })
                        }
                    }
                }
            }
            this.markedTags = Array.from(tagCountMap.values()).sort((a, b) => b.count - a.count)
        },
        _scheduleSaveBanList() {
            if (this._saveBanTimer) return
            this._saveBanTimer = setTimeout(() => {
                this._saveBanTimer = null
                script.setValue('hld__NGA_ban_list', JSON.stringify(this.banList))
            }, 300)
        },
        _scheduleSaveMarkList() {
            if (this._saveMarkTimer) return
            this._saveMarkTimer = setTimeout(() => {
                this._saveMarkTimer = null
                script.setValue('hld__NGA_mark_list', JSON.stringify(this.markList))
            }, 300)
        },
        onImportFunc(writeKey) {
            if (writeKey === 'ban_list') this._rebuildBanIndex()
            if (writeKey === 'mark_list') this._rebuildMarkIndex()
        },
        initFunc() {
            const _this = this
            // 读取本地数据
            const localBanList = script.getValue('hld__NGA_ban_list')
            try {
                localBanList && (_this.banList = JSON.parse(localBanList))
            } catch (e) {
                script.throwError(`【NGA-Script】无法加载黑名单列表，数据解析失败!\n错误问题: ${e}\n\n请尝试使用【修复脚本】来修复此问题`)
            }
            _this._rebuildBanIndex()

            const localMarkList = script.getValue('hld__NGA_mark_list')
            try {
                if (localMarkList) {
                    _this.markList = JSON.parse(localMarkList)
                }
            } catch (e) {
                script.throwError(`【NGA-Script】无法加载标记列表，数据解析失败!\n错误问题: ${e}\n\n请尝试使用【修复脚本】来修复此问题`)
            }
            _this._rebuildMarkIndex()

            // 添加到导入导出配置
            script.getModule('BackupModule').addItem({
                title: '黑名单列表',
                writeKey: 'ban_list',
                valueKey: 'banList',
                module: this
            })
            script.getModule('BackupModule').addItem({
                title: '标记名单列表',
                writeKey: 'mark_list',
                valueKey: 'markList',
                module: this
            })
            // 拉黑标签-名单：所有全局事件委托仅在此绑定一次，彻底杜绝重复绑定导致一次删多条数据的 Bug
            if (script.setting.normal.markAndBan) {
                $('body').on('click', '.hld__extra-icon', function () {
                    const type = $(this).attr('data-type')
                    const name = $(this).attr('data-name') || ''
                    const uid = ($(this).attr('data-uid') || '') + ''
                    $('.hld__dialog').remove()
                    if (type == 'ban') {
                        _this.banlistPopup({
                            type: 'confirm',
                            name,
                            uid,
                            top: $(this).offset().top + 20,
                            left: $(this).offset().left - 10
                        })
                    }
                    if (type == 'mark') {
                        _this.userMarkPopup({
                            name,
                            uid,
                            top: $(this).offset().top + 20,
                            left: $(this).offset().left - 10
                        })
                    }
                })
                $('body').on('click', '.hld__banned-block', function () {
                    if ($(this).parent().hasClass('quote')) {
                        $(this).parent().prev().show()
                        $(this).parent().hide()
                    } else {
                        $(this).prev().show()
                        $(this).hide()
                    }
                })
                $('body').on('click', '#hld__list_manage', function () {
                    if ($('#hld__banlist_panel').length > 0) return
                    $('#hld__setting_cover').append(`<div id="hld__banlist_panel" class="hld__list-panel animated fadeInUp">
                    <a href="javascript:void(0)" class="hld__setting-close">×</a>
                    <div class="hld__tab-header"><span class="hld__table-active">简易模式</span><span>原始数据</span></div>
                    <div class="hld__tab-content hld__format-list hld__table-active">
                    <div class="hld__list-c"><p>黑名单</p>
                    <div class="hld__scroll-area">
                    <table class="hld__table hld__table-banlist">
                    <thead><tr><th width="175">用户名</th><th>UID</th><th>备注</th><th width="25">操作</th></tr></thead><tbody id="hld__banlist"></tbody></table>
                    </div>
                    <div class="hld__table-banlist-buttons"><button id="hld__banlist_add_btn" class="hld__btn">+添加用户</button></div>
                    </div>
                    <div class="hld__list-c"><p>标签名单</p>
                    <div class="hld__scroll-area">
                    <table class="hld__table hld__table-banlist">
                    <thead><tr><th width="100">用户名</th><th>UID</th><th width="50">标签数</th><th width="50">操作</th></tr></thead><tbody id="hld__marklist"></tbody></table>
                    </div>
                    <div class="hld__table-banlist-buttons"><button id="hld__marklist_add_btn" class="hld__btn">+添加用户</button></div>
                    </div>
                    </div>
                    <div class="hld__tab-content hld__source-list">
                    <div class="hld__list-c"><p>黑名单</p><textarea row="20" id="hld__ban_list_textarea"></textarea><p class="hld__list-desc" title='[{\n    "uid": "UID",\n    "name": "用户名"\n  }, ...]'>查看数据结构</p></div>
                    <div class="hld__list-c"><p>标签名单</p><textarea row="20" id="hld__mark_list_textarea"></textarea><p class="hld__list-desc" title='[{\n    "uid": "UID",\n    "name": "用户名",\n    "marks": [{\n        "mark": "标记",\n        "text_color": "文字色",\n        "bg_color": "背景色"\n    }, ...]\n  }, ...]'>查看数据结构</p></div>
                    <div class="hld__btn-groups" style="width: 100%;"><button class="hld__btn" id="hld__save_banlist">保存列表</button></div>
                    </div>
                    </div>`)
                    _this.reloadBanlist()
                    _this.reloadMarklist()
                })
                // 以下 7 个原版被错误放进 #hld__list_manage 回调的委托事件，现已统一提升到 initFunc 只绑定一次
                $('body').on('click', '#hld__banlist_panel .hld__tab-header > span', function () {
                    $('#hld__banlist_panel .hld__tab-header > span, #hld__banlist_panel .hld__tab-content').removeClass('hld__table-active')
                    $(this).addClass('hld__table-active')
                    $('#hld__banlist_panel .hld__tab-content').eq($(this).index()).addClass('hld__table-active')
                })
                $('body').on('click', '.hld__bl-del', function () {
                    const index = parseInt($(this).attr('data-index'), 10)
                    if (!isNaN(index) && index >= 0 && index < _this.banList.length) {
                        _this.banList.splice(index, 1)
                        _this._rebuildBanIndex()
                        script.setValue('hld__NGA_ban_list', JSON.stringify(_this.banList))
                        _this.reloadBanlist()
                    }
                })
                $('body').on('click', '#hld__banlist_add_btn', function () {
                    _this.banlistPopup({
                        type: 'add',
                        name: $(this).attr('data-name') || '',
                        uid: $(this).attr('data-uid') || '',
                        top: $(this).offset().top + 30,
                        left: $(this).offset().left - 5,
                        callback: () => { _this.reloadBanlist() }
                    })
                })
                $('body').on('click', '#hld__save_banlist', function () {
                    const banListStr = $('#hld__ban_list_textarea').val()
                    const markListStr = $('#hld__mark_list_textarea').val()
                    try {
                        const parsed = JSON.parse(banListStr)
                        if (!Array.isArray(parsed)) throw new Error('非数组')
                        _this.banList = parsed
                        _this._rebuildBanIndex()
                        script.setValue('hld__NGA_ban_list', JSON.stringify(_this.banList))
                        _this.reloadBanlist()
                    } catch {
                        script.popMsg('黑名单数据有误！', 'err')
                        return
                    }
                    try {
                        const parsed = JSON.parse(markListStr)
                        if (!Array.isArray(parsed)) throw new Error('非数组')
                        _this.markList = parsed
                        _this._rebuildMarkIndex()
                        script.setValue('hld__NGA_mark_list', JSON.stringify(_this.markList))
                        _this.reloadMarklist()
                    } catch {
                        script.popMsg('标记单数据有误！', 'err')
                        return
                    }
                    script.popMsg('数据保存成功')
                })
                $('body').on('click', '.hld__ml-edit', function () {
                    const name = $(this).attr('data-name') || ''
                    const uid = ($(this).attr('data-uid') || '') + ''
                    _this.userMarkPopup({
                        name,
                        uid,
                        top: $(this).offset().top + 30,
                        left: $(this).offset().left - 5,
                        callback: () => { _this.reloadMarklist() }
                    })
                })
                $('body').on('click', '.hld__ml-del', function () {
                    const index = parseInt($(this).attr('data-index'), 10)
                    if (!isNaN(index) && index >= 0 && index < _this.markList.length) {
                        _this.markList.splice(index, 1)
                        _this._rebuildMarkIndex()
                        script.setValue('hld__NGA_mark_list', JSON.stringify(_this.markList))
                        _this.reloadMarklist()
                    }
                })
                $('body').on('click', '#hld__marklist_add_btn', function () {
                    _this.userMarkPopup({
                        type: 'add',
                        name: $(this).attr('data-name') || '',
                        uid: $(this).attr('data-uid') || '',
                        top: $(this).offset().top + 30,
                        left: $(this).offset().left - 5,
                        callback: () => { _this.reloadMarklist() }
                    })
                })
            }
        },
        renderThreadsFunc($el) {
            if (!script.setting.normal.markAndBan || this.banList.length === 0) return
            const $author = $el.find('.author')
            const href = $author.attr('href') || ''
            const uid = href.indexOf('uid=') > -1 ? href.split('uid=')[1].split('&')[0] : ''
            const name = $author.text()
            const banUser = this.getBanUser({name, uid})
            if (banUser) {
                const title = $el.find('.c2>a').text()
                script.printLog(`黑名单屏蔽: 标题: ${title} 链接: ${$el.find('.c2>a').attr('href')}`)
                $el.parents('tbody').remove()
            }
        },
        renderFormsFunc($el) {
            const _this = this
            if (!script.setting.normal.markAndBan) return
            // 插入操作面板（转义属性防 XSS / 引号截断）
            const currentUid = ($el.find('[name=uid]').text() || '').trim()
            $el.find('.small_colored_text_btn.block_txt_c2.stxt').each(function () {
                let currentName = ''
                if ($(this).parents('td').prev('td').html() == '') {
                    currentName = $(this).parents('table').prev('.posterinfo').children('.author').text()
                } else {
                    currentName = $(this).parents('td').prev('td').find('.author').text()
                }
                currentName.endsWith('楼主') && (currentName = currentName.substring(0, currentName.length - 2))
                const safeName = script.escapeHtml(currentName)
                const safeUid = script.escapeHtml(currentUid)
                const mbDom = `
                    <a class="hld__extra-icon hld__help" data-type="mark" help="标签此用户" data-name="${safeName}" data-uid="${safeUid}">🏷️</a>
                    <a class="hld__extra-icon hld__help" help="拉黑此用户(屏蔽所有言论)" data-type="ban" data-name="${safeName}" data-uid="${safeUid}">⛔</a>
                `
                script.setting.advanced.autoHideBanIcon ? $(this).after(`<span class="hld__extra-icon-box">${mbDom}</span>`) : $(this).append(mbDom)
            })
            // 标记与拉黑渲染
            $el.find('a.userlink').each(function () {
                const href = $(this).attr('href') || ''
                const uid = href.indexOf('uid=') > -1 ? href.split('uid=')[1].split('&')[0] : ''
                let name = ''
                if ($(this).find('span.hld__post-author').length > 0 || $(this).find('span.hld__remark').length > 0) {
                    const $a = $(this).clone()
                    $a.find('span.hld__post-author, span.hld__remark').remove()
                    name = $a.text()
                } else {
                    name = $(this).attr('hld-mark-before-name') || $(this).text().replace('[', '').replace(']', '')
                }
                const banUser = _this.getBanUser({name, uid})
                if (banUser) {
                    const safeDesc = banUser.desc ? `<div>备注: ${script.escapeHtml(banUser.desc)}</div>` : ''
                    if (script.setting.advanced.banStrictMode == 'HIDE') {
                        if ($(this).hasClass('author')) {
                            const $blocktips = $(`<div class="hld__banned hld__banned-block">此用户在你的黑名单中，已屏蔽其言论，点击查看${safeDesc}</div>`)
                            if ($(this).parents('div.comment_c').length > 0) {
                                $(this).parents('div.comment_c').find('.ubbcode').hide().after($blocktips)
                            } else {
                                $(this).parents('.forumbox.postbox').find('.c2 .postcontent').hide().after($blocktips)
                            }
                        } else {
                            if (!$(this).parent().is(':hidden')) {
                                $(this).parent().hide().after(`<div class="quote"><div class="hld__banned hld__banned-block">此用户在你的黑名单中，已屏蔽其言论，点击查看${safeDesc}</div></div>`)
                            }
                        }
                    } else if (script.setting.advanced.banStrictMode == 'ALL') {
                        if ($(this).parents('div.comment_c').length > 0) $(this).parents('div.comment_c').remove()
                        else $(this).parents('.forumbox.postbox').remove()
                    } else {
                        if ($(this).hasClass('author')) {
                            if ($(this).parents('div.comment_c').length > 0) $(this).parents('div.comment_c').remove()
                            else $(this).parents('.forumbox.postbox').remove()
                        } else {
                            $(this).parent().html(`<div class="hld__banned">此用户在你的黑名单中，已删除其言论${safeDesc}</div>`)
                        }
                    }
                    script.printLog(`黑名单屏蔽: 用户: ${name}, UID:${uid}, 备注:${banUser.desc || ''}`)
                }
                const userMarks = _this.getUserMarks({name, uid})
                if (userMarks && Array.isArray(userMarks.marks) && userMarks.marks.length > 0) {
                    if (script.setting.advanced.classicRemark) {
                        const f = userMarks.marks.map(e => e.mark)
                        const $remark = $('<span class="hld__remark"></span>').text(` (${f.join(', ')}) `)
                        $(this).attr('hld-mark-before-name', name).append($remark)
                    } else {
                        const marksDom = userMarks.marks.map(item => {
                            const safeText = script.escapeHtml(item.mark)
                            const safeHelp = item.desc ? ` class="hld__help" help="${script.escapeHtml(item.desc)}"` : ''
                            const safeColor = script.normalizeHexColor(item.text_color, '#ffffff')
                            const safeBg = script.normalizeHexColor(item.bg_color, '#1f72f1')
                            return `<span${safeHelp} style="color: ${safeColor};background-color: ${safeBg};">${safeText}</span>`
                        }).join('')
                        const $c1ClickExtend = $(this).parents('.c1').find('.clickextend')
                        if ($c1ClickExtend.length > 0) {
                            $c1ClickExtend.before(`<div class="hld__marks-container">标签: ${marksDom}</div>`)
                        } else {
                            // 引用块与贴条中无 .c1 祖先时，在用户链接后渲染紧凑徽章
                            $(this).after(`<span class="hld__marks-container hld__marks-inline"> ${marksDom}</span>`)
                        }
                    }
                }
            })
        },
        /**
         * 黑名单弹窗
         * @method banlistPopup
         */
        banlistPopup(setting) {
            const _this = this
            $('.hld__dialog').remove()
            let $banDialog = $(`<div class="hld__dialog hld__dialog-sub-top hld__list-panel animated zoomIn" style="top: ${setting.top}px;left: ${setting.left}px;"><a href="javascript:void(0)" class="hld__setting-close">×</a><div id="container_dom"></div><div class="hld__dialog-buttons"></div></div>`)
            if (setting.type == 'confirm') {
                $banDialog.find('#container_dom').append(`<div><span>您确定要拉黑用户</span><span class="hld__dialog-user">${script.escapeHtml(setting.name)}</span><span>吗？</span></div><div><input type="text" class="hld__ban-desc" placeholder="可选备注"></div>`)
                let $okBtn = $('<button class="hld__btn">拉黑</button>')
                $okBtn.on('click', function () {
                    _this.setBanUser({
                        name: setting.name,
                        uid: setting.uid,
                        desc: $('.hld__ban-desc').val().trim()
                    })
                    $('.hld__dialog').remove()
                    script.popMsg('拉黑成功，重载页面生效')
                })
                $banDialog.find('.hld__dialog-buttons').append($okBtn)
            } else if (setting.type == 'add') {
                $banDialog.find('#container_dom').append(`<div>添加用户: </div><div><input id="hld__dialog_add_uid" type="text" value="" placeholder="UID"></div><div><input id="hld__dialog_add_name" type="text" value="" placeholder="用户名"></div><div><input type="text" id="hld__dialog_add_desc" placeholder="可选备注"></div>`)
                let $okBtn = $('<button class="hld__btn">添加</button>')
                $okBtn.on('click', function () {
                    const name = $banDialog.find('#hld__dialog_add_name').val().trim()
                    const uid = $banDialog.find('#hld__dialog_add_uid').val().trim() + ''
                    const desc = $banDialog.find('#hld__dialog_add_desc').val().trim()
                    if (!name && !uid) {
                        script.popMsg('UID与用户名必填一个，其中UID权重较大', 'err')
                        return
                    }
                    _this.setBanUser({name, uid, desc})
                    $('.hld__dialog').remove()
                    typeof setting.callback === 'function' && setting.callback()
                })
                $banDialog.find('.hld__dialog-buttons').append($okBtn)
            }
            $('body').append($banDialog)
        },
        /**
         * 获取黑名单用户（O(1) Map 查找 + 防抖持久化补全）
         * @method getBanUser
         */
        getBanUser(banObj) {
            if (!banObj) return null
            const uidStr = banObj.uid ? String(banObj.uid) : ''
            const nameStr = banObj.name ? String(banObj.name) : ''
            const found = (uidStr && this._banUidMap.get(uidStr)) || (nameStr && this._banNameMap.get(nameStr)) || null
            if (found && ((!found.uid && uidStr) || (!found.name && nameStr))) {
                if (!found.uid && uidStr) {
                    found.uid = uidStr
                    this._banUidMap.set(uidStr, found)
                }
                if (!found.name && nameStr) {
                    found.name = nameStr
                    this._banNameMap.set(nameStr, found)
                }
                this._scheduleSaveBanList()
            }
            return found
        },
        /**
         * 拉黑用户
         * @method setBanUser
         */
        setBanUser(banObj) {
            if (!this.getBanUser(banObj)) {
                this.banList.push(banObj)
                this._rebuildBanIndex()
            }
            script.setValue('hld__NGA_ban_list', JSON.stringify(this.banList))
        },
        /**
         * 重新渲染黑名单列表（全面转义防 XSS）
         * @method reloadBanlist
         */
        reloadBanlist() {
            const _this = this
            const $tbody = $('#hld__banlist').empty()
            const html = _this.banList.map((item, index) => {
                const sName = script.escapeHtml(item.name || '')
                const sUid = script.escapeHtml(item.uid || '')
                const sDesc = script.escapeHtml(item.desc || '')
                return `
                <tr>
                    <td title="${sName}">${sName}</td>
                    <td title="${sUid}">${sUid}</td>
                    <td title="${sDesc}">${sDesc}</td>
                    <td>
                        <span class="hld__us-action hld__us-del hld__bl-del" title="删除" data-index="${index}" data-name="${sName}" data-uid="${sUid}">
                            <svg t="1686881304570" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="2976" width="48" height="48"><path d="M341.312 85.312l64-85.312h213.376l64 85.312H960v85.376H64V85.312h277.312zM170.688 256h682.624v768H170.688V256zM256 341.312v597.376h512V341.312H256z m213.312 85.376v426.624H384V426.688h85.312z m170.688 0v426.624H554.688V426.688H640z" fill="#111111" p-id="2977"></path></svg>
                        </span>
                    </td>
                </tr>`
            }).join('')
            $tbody.html(html)
            $('#hld__ban_list_textarea').val(JSON.stringify(_this.banList))
        },
        /**
         * 重新渲染标签列表（全面转义防 XSS）
         * @method reloadMarklist
         */
        reloadMarklist() {
            const _this = this
            const $tbody = $('#hld__marklist').empty()
            const html = _this.markList.map((user_mark, index) => {
                const sName = script.escapeHtml(user_mark.name || '')
                const sUid = script.escapeHtml(user_mark.uid || '')
                const len = Array.isArray(user_mark.marks) ? user_mark.marks.length : 0
                return `
                    <tr>
                        <td title="${sName}">${sName}</td>
                        <td title="${sUid}">${sUid}</td>
                        <td title="${len}">${len}</td>
                        <td>
                            <span class="hld__us-action hld__us-edit hld__ml-edit" title="编辑" data-index="${index}" data-name="${sName}" data-uid="${sUid}">
                                <svg t="1686881523486" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="4234" width="48" height="48"><path d="M652.4 156.6125a112.5 112.5 0 1 1 155.925 161.15625L731.375 394.71875 572.3 235.5875l79.5375-79.5375 0.5625 0.5625zM333.63125 792.40625v0.1125H174.5v-159.1875l358.03125-357.975 159.075 159.13125-357.975 357.91875zM62 849.5h900v112.5H62v-112.5z" fill="#111111" p-id="4235"></path></svg>
                            </span>
                            <span class="hld__us-action hld__us-del hld__ml-del" title="删除" data-index="${index}" data-name="${sName}" data-uid="${sUid}">
                                <svg t="1686881304570" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="2976" width="48" height="48"><path d="M341.312 85.312l64-85.312h213.376l64 85.312H960v85.376H64V85.312h277.312zM170.688 256h682.624v768H170.688V256zM256 341.312v597.376h512V341.312H256z m213.312 85.376v426.624H384V426.688h85.312z m170.688 0v426.624H554.688V426.688H640z" fill="#111111" p-id="2977"></path></svg>
                            </span>
                        </td>
                    </tr>`
            }).join('')
            $tbody.html(html)
            $('#hld__mark_list_textarea').val(JSON.stringify(_this.markList))
        },
        /**
         * 标记弹窗
         * @method userMarkPopup
         */
        userMarkPopup(setting) {
            const _this = this
            $('.hld__dialog').remove()
            let $markDialog = $(`<div class="hld__dialog hld__dialog-sub-top hld__list-panel animated zoomIn" style="top: ${setting.top}px;left: ${setting.left}px;">
            <a href="javascript:void(0)" class="hld__setting-close">×</a>
            ${setting.type == 'add' ? `<div style="display:block;">添加用户: <input id="hld__dialog_add_uid" type="text" value="" placeholder="UID"><input id="hld__dialog_add_name" type="text" value="" placeholder="用户名"></div>` : ''}
            <table class="hld__dialog-mark-table">
            <thead>
            <tr>
            <th width="100">标签</th><th width="50">文字</th><th width="50">背景</th><th>备注</th><th>操作</th>
            </tr>
            </thead>
            <tbody id="hld__mark_body"></tbody>
            </table>
            <div class="hld__dialog-buttons hld__button-insert" style="justify-content: left !important;"></div>
            <div class="hld__mark_history"><div class="hld__mark_history-title">选择已添加过的标签</div><div class="hld__mark_history-content"><div class="hld__mark_history-scrollarea">暂无</div></div></div>
            <div class="hld__dialog-buttons hld__button-save" style="justify-content: right !important;"></div>
            </div>`)
            const insertRemarkRow = (r='', t='#ffffff', b='#1f72f1', d='', n=true) => {
                const safeT = script.normalizeHexColor(t, '#ffffff')
                const safeB = script.normalizeHexColor(b, '#1f72f1')
                let $tr = $(`<tr>
                <td><input type="text" class="hld__mark-mark"></td>
                <td><input class="hld__dialog-color-picker hld__mark-text-color" value="${safeT}"></td>
                <td><input class="hld__dialog-color-picker hld__mark-bg-color" value="${safeB}"></td>
                <td><textarea rows="1" class="hld__mark-desc"></textarea></td>
                <td><button type="button" title="删除此标签" class="hld__mark-del">x</button></td>
                </tr>`)
                $tr.find('.hld__mark-mark').val(r)
                $tr.find('.hld__mark-del').on('click', function () { $(this).parents('tr').remove() })
                $tr.find('.hld__mark-desc').val(d)
                script.getModule('AuthorMark').initSpectrum($tr.find('.hld__dialog-color-picker'))
                $markDialog.find('#hld__mark_body').append($tr)
                n && $tr.find('.hld__mark-mark').focus()
            }

            if (_this.markedTags.length > 0) {
                const $scrollArea = $markDialog.find('.hld__mark_history-scrollarea').empty()
                _this.markedTags.forEach(tag => {
                    const sMark = script.escapeHtml(tag.mark)
                    const sText = script.normalizeHexColor(tag.text_color, '#ffffff')
                    const sBg = script.normalizeHexColor(tag.bg_color, '#1f72f1')
                    $scrollArea.append(
                        `<span title="${sMark}" textcolor="${sText}" bgcolor="${sBg}" style="color: ${sText};background-color: ${sBg};">${sMark} (${tag.count})</span>`
                    )
                })
            }
            $markDialog.on('click', '.hld__mark_history-scrollarea > span', function () {
                insertRemarkRow($(this).attr('title'), $(this).attr('textcolor'), $(this).attr('bgcolor'), '', false)
            })

            // 恢复标签
            const existMark = _this.getUserMarks({name: setting.name, uid: setting.uid})
            existMark !== null && Array.isArray(existMark.marks) && existMark.marks.forEach(item => insertRemarkRow(item.mark, item.text_color, item.bg_color, item.desc, false))

            let $addBtn = $('<button type="button" class="hld__btn">+添加新标签</button>')
            $addBtn.on('click', () => insertRemarkRow())
            $markDialog.find('.hld__button-insert').append($addBtn)
            let $okBtn = $('<button type="button" class="hld__btn">保存</button>')

            $okBtn.on('click', function () {
                let userMarks = {marks: []}
                if (setting.type == 'add') {
                    userMarks.name = $markDialog.find('#hld__dialog_add_name').val().trim()
                    userMarks.uid = $markDialog.find('#hld__dialog_add_uid').val().trim() + ''
                } else {
                    userMarks.name = setting.name
                    userMarks.uid = setting.uid + ''
                }
                if (!userMarks.name && !userMarks.uid) {
                    script.popMsg('UID与用户名必填一个，其中UID权重较大', 'err')
                    return
                }
                $('#hld__mark_body > tr').each(function () {
                    const mark = $(this).find('.hld__mark-mark').val().trim()
                    const textColor = script.normalizeHexColor($(this).find('.hld__mark-text-color').val(), '#ffffff')
                    const bgColor = script.normalizeHexColor($(this).find('.hld__mark-bg-color').val(), '#1f72f1')
                    const desc = $(this).find('.hld__mark-desc').val().trim()
                    if (mark) {
                        userMarks.marks.push({mark, text_color: textColor, bg_color: bgColor, desc})
                    }
                })
                if (setting.type == 'add' && userMarks.marks.length == 0) {
                    script.popMsg('至少添加一个标签内容', 'err')
                    return
                }
                _this.setUserMarks(userMarks)
                script.popMsg('保存成功，重载页面生效')
                $('.hld__dialog').remove()
                // 修复楼层点击标签入口未传 callback 导致的 TypeError
                typeof setting.callback === 'function' && setting.callback()
            })
            $markDialog.find('.hld__button-save').append($okBtn)
            $('body').append($markDialog)
            script.getModule('AuthorMark').initSpectrum($markDialog.find('.hld__dialog-color-picker'))
        },
        /**
         * 获取用户标签对象（O(1) Map 查找 + 防抖持久化补全）
         * @method getUserMarks
         */
        getUserMarks(user) {
            if (!user) return null
            const uidStr = user.uid ? String(user.uid) : ''
            const nameStr = user.name ? String(user.name) : ''
            const found = (uidStr && this._markUidMap.get(uidStr)) || (nameStr && this._markNameMap.get(nameStr)) || null
            if (found && ((!found.uid && uidStr) || (!found.name && nameStr))) {
                if (!found.uid && uidStr) {
                    found.uid = uidStr
                    this._markUidMap.set(uidStr, found)
                }
                if (!found.name && nameStr) {
                    found.name = nameStr
                    this._markNameMap.set(nameStr, found)
                }
                this._scheduleSaveMarkList()
            }
            return found
        },
        /**
         * 保存标签并同步重建索引与历史标签统计
         * @method setUserMarks
         */
        setUserMarks(userMarks) {
            const check = this.markList.findIndex(v => (v.uid && userMarks.uid && v.uid == userMarks.uid) ||
                (v.name && userMarks.name && v.name == userMarks.name))
            if (check > -1) {
                if (userMarks.marks.length == 0) {
                    this.markList.splice(check, 1)
                } else {
                    this.markList[check] = userMarks
                }
            } else if (userMarks.marks.length > 0) {
                this.markList.push(userMarks)
            }
            this._rebuildMarkIndex()
            script.setValue('hld__NGA_mark_list', JSON.stringify(this.markList))
        },
        style: `
        #hld__setting {color:#6666CC !important;cursor:pointer;}
        .hld__list-panel {position:fixed;background:#fff8e7;padding:15px 20px;border-radius:10px;box-shadow:0 0 10px #666;border:1px solid #591804;z-index:9999;}
        #hld__banlist_panel {width:500px;}
        #hld__keywords_panel {width:182px;}
        .hld__extra-icon-box {padding: 5px 5px 5px 0;opacity: 0;transition: all ease .2s;}
        .hld__extra-icon-box:hover {opacity: 1;}
        .hld__extra-icon {position: relative;padding:0 2px;text-decoration:none;cursor:pointer;}
        .hld__extra-icon {text-decoration:none !important;}
        span.hld__remark {color:#666;font-size:0.8em;}
        .hld__banned {display: inline-block;color:#ba2026;border: 1px dashed #ba2026;padding: 10px 20px;font-weight: bold;}
        .hld__banned > div {font-weight: normal;}
        .hld__banned-block:hover {text-decoration: underline;cursor: pointer;}
        .hld__dialog{position:absolute;padding-right:35px}
        .hld__dialog>div{line-height:30px}
        .hld__dialog:before{position:absolute;content:' ';width:10px;height:10px;background-color:#fff6df;left:10px;transform:rotate(45deg)}
        .hld__dialog-sub-top:before{top:-6px;border-top:1px solid #591804;border-left:1px solid #591804}
        .hld__dialog-sub-bottom:before{bottom:-5px;border-bottom:1px solid #591804;border-right:1px solid #591804}
        .hld__dialog-buttons{display:flex;justify-content:flex-end!important;margin-top:10px}
        .hld__dialog-buttons>button{cursor:pointer}
        .hld__dialog-user{font-size:1.5em;color:red;margin:0 5px}
        .hld__dialog input[type=text]{width:100px;margin-right:15px}
        .hld__dialog-mark-table td{padding-bottom:3px}
        .hld__dialog-mark-table button{padding:0 6px;margin:0;height:20px;line-height:20px;width:20px;text-align:center;cursor:pointer}
        .hld__mark_history {margin-top: 10px;}
        .hld__mark_history .hld__mark_history-title {font-weight: bold;}
        .hld__mark_history .hld__mark_history-content {max-height: 200px;overflow: hidden;overflow-y: scroll;}
        .hld__mark_history .hld__mark_history-scrollarea  {display: flex;flex-wrap: wrap;width:250px;}
        .hld__mark_history .hld__mark_history-content span {display: inline-block;padding: 2px 5px;border-radius: 3px;margin-right: 5px;margin-top: 5px;line-height: 20px;cursor: pointer;}
        .hld__ban-desc {width: 100% !important;}
        .hld__mark-desc {width: 50px;resize: none;}
        .hld__mark-desc:focus {width:150px;height:3em;}
        .hld__tab-content {display:flex;justify-content:space-between;flex-wrap: wrap;}
        .hld__table-keyword {margin-top:10px;width:200px;}
        .hld__table-keyword tr td:last-child {text-align:center;}
        .hld__table-keyword input[type=text] {width:48px;text-transform:uppercase;text-align:center;}
        .hld__tab-header{height:40px}
        .hld__tab-header>span{margin-right:10px;padding:5px;cursor:pointer}
        .hld__tab-header .hld__table-active,.hld__tab-header>span:hover{color:#591804;font-weight:700;border-bottom:3px solid #591804}
        .hld__tab-content{display:none}
        .hld__tab-content.hld__table-active{display:flex}
        .hld__marks-container>span{display: inline-block;padding:1px 5px;border-radius:3px;margin-right:5px;margin-top:5px;color:#fff;background-color:#1f72f1}
        .hld__marks-container.hld__marks-inline{display:inline;margin-left:4px}
        .hld__marks-container.hld__marks-inline>span{margin-top:0;font-size:12px}
        .hld__table{table-layout:fixed;border-top:1px solid #ead5bc;border-left:1px solid #ead5bc}
        .hld__table-banlist-buttons{margin-top:10px}
        .hld__table thead{background:#591804;border:1px solid #591804;color:#fff}
        .hld__scroll-area{position:relative;height:200px;overflow:auto;border:1px solid #ead5bc}
        .hld__scroll-area::-webkit-scrollbar{width:6px;height:6px}
        .hld__scroll-area::-webkit-scrollbar-thumb{border-radius:10px;box-shadow:inset 0 0 5px rgba(0,0,0,.2);background:#591804}
        .hld__scroll-area::-webkit-scrollbar-track{box-shadow:inset 0 0 5px rgba(0,0,0,.2);border-radius:10px;background:#ededed}
        .hld__table td,.hld__table th{padding:3px 5px;border-bottom:1px solid #ead5bc;border-right:1px solid #ead5bc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .hld__us-action{display: inline-block;width:18px;height:18px;margin:0 3px;}
        .hld__us-action svg{width:100%;height:100%;}
        .hld__us-action:hover{opacity:.8}
        `
    }
    /**
     * 护眼模式
     * @name EyeCareMode
     * @description 此模块提供了护眼模式（绿色）
     */
    const EyeCareMode = {
        name: 'EyeCareMode',
        title: '护眼模式',
        setting: {
            type: 'normal',
            key: 'eyeCareMode',
            default: false,
            title: '护眼模式',
            desc: 'NGA自带的界面色调会与此功能有一定冲突\n使用前请先将NGA的界面色调设置为默认',
            menu: 'left'
        },
        mainColor: '#cce8cc', // 主背景颜色
        textColor: '#10273f', //文字颜色
        buttonColor: '#c7edcc', // 按钮颜色
        borderColor: '#ffffff', // 边框颜色
        earlyInitFunc() {
            if (!script.setting.normal.eyeCareMode || script.setting.normal.darkMode) return ''
            script.toggleRootClass('hld__eye-care', true)
            return `html.hld__eye-care, html.hld__eye-care body {background-color: ${this.mainColor} !important;color: ${this.textColor} !important;}`
        },
        initFunc() {
            if (script.setting.normal.eyeCareMode && !script.setting.normal.darkMode) {
                script.toggleRootClass('hld__eye-care', true)
            }
        },
        asyncStyle() {
            if (!script.setting.normal.eyeCareMode || script.setting.normal.darkMode) return ''
            return `
            body.hld__eye-care, .hld__eye-care #msg_block_c .menu a, .hld__eye-care #msg_block_c .pager a, .hld__eye-care .nav_link, .hld__eye-care button.hld__btn:hover {color: ${this.textColor} !important;}
            .hld__eye-care body, .hld__eye-care .stdbtn, .hld__eye-care .stdbtn .innerbg, .hld__eye-care .stdbtn a, .hld__eye-care .nav_root,
            .hld__eye-care .nav_link, .hld__eye-care .nav_spr, .hld__eye-care .stdbtn a:hover, .hld__eye-care .row2c1, .hld__eye-care .row1c1,
            .hld__eye-care .c1, .hld__eye-care .c2, .hld__eye-care .c3, .hld__eye-care .c4, .hld__eye-care .catenew,
            .hld__eye-care .cateblock, .hld__eye-care .forumbox, .hld__eye-care .quote, .hld__eye-care textarea, .hld__eye-care select, .hld__eye-care input,
            .hld__eye-care #m_posts .white, .hld__eye-care #m_posts .block_txt_c0, .hld__eye-care #m_posts .block_txt_c2, .hld__eye-care .block_txt_c3, .hld__eye-care .block_txt, .hld__eye-care .hld__docker-sidebar,
            .hld__eye-care .hld__docker-btns > div, .hld__eye-care .forumbox th, .hld__eye-care .contentBlock, .hld__eye-care .catenew .b2, .hld__eye-care .catenew .b3,
            .hld__eye-care .catenew h2, .hld__eye-care .catenew div, .hld__eye-care .topicrow .c2 > span:first-child, .hld__eye-care .urltip.nobr,
            .hld__eye-care #hld__setting_panel, .hld__eye-care .hld__list-panel, .hld__eye-care .single_ttip2 .tip_title, .hld__eye-care .single_ttip2 .div2,
            .hld__eye-care  .postBtnPos > div, .hld__eye-care .postBtnPos .stdbtn a, .hld__eye-care .postbtnsc td, .hld__eye-care #mc > div:not(.module_wrap):not(#mainmenu), .hld__eye-care #m_nav > div:not(.nav),
            .hld__eye-care {background-color: ${this.mainColor} !important;}
            .hld__eye-care .nav_root, .hld__eye-care .nav_link, .hld__eye-care .nav_spr, .hld__eye-care .stdbtn, .hld__eye-care .quote, .hld__eye-care textarea,
            .hld__eye-care select, .hld__eye-care input, .hld__eye-care .block_txt_c2, .hld__eye-care .block_txt_c3, .hld__eye-care .hld__docker-btns>div,
            .hld__eye-care .r_container, .hld__eye-care .forumbox .postrow .stat {border:1px solid ${this.borderColor} !important;}
            .hld__eye-care .b .block_txt, .hld__eye-care .block_txt.block_txt_c0 {color: #1a3959 !important;padding:0 !important;}
            .hld__eye-care .forumbox.postbox {border-bottom: 2px solid  ${this.borderColor} !important;border: none !important;}
            .hld__eye-care .r_bar {background-color:  ${this.borderColor};}
            .hld__eye-care .forumbox .postrow .sigline, .hld__eye-care #m_posts .block_txt_c0 {color:  ${this.borderColor} !important;border-color:  ${this.borderColor} !important;}
            .hld__eye-care .nav_root, .hld__eye-care .invert, .hld__eye-care #mainmenu .stdbtn .half, .hld__eye-care .catenew .invert .uitxt1, .hld__eye-care .catenew .invert .uitxt3 {color:#591804;}
            .hld__eye-care:not(.hld__excel-body) #mainmenu {border-bottom: 1px solid  ${this.borderColor} !important;}
            .hld__eye-care #m_posts, .hld__eye-care #toptopics, .hld__eye-care #topicrows, .hld__eye-care #mc > div:not(.module_wrap):not(#mainmenu),
            .hld__eye-care #msg_block_c .subblock {box-shadow:none;border-color:  ${this.borderColor} !important;}
            .hld__eye-care .stdbtn a, .hld__eye-care .hld__advanced-setting, .hld__eye-care .hld__docker-sidebar {border-color:  ${this.borderColor};}
            .hld__eye-care .block_txt.block_txt_c3 {border:none !important;}
            .hld__eye-care button, .hld__eye-care .hld__setting-close, .hld__eye-care .colored_text_btn, .hld__eye-care .rep.block_txt_big {border: 1px solid ${this.borderColor} !important;background: ${this.buttonColor} !important;}
            .hld__eye-care #toppedtopic table, .hld__eye-care .single_ttip2 .tip_title, .hld__eye-care .collapse_btn {border-color:  ${this.borderColor} !important;}
            .hld__eye-care .apd {color: ${this.borderColor} !important;}
            .hld__eye-care .forumbox td:not(.c0) {border-color:  ${this.borderColor} !important;border-bottom: 1px solid  ${this.borderColor};border-right: 1px solid  ${this.borderColor};}
            .hld__eye-care .c4 {border-right:none !important;}
            /* Excel 适配 */
            .hld__eye-care.hld__excel-body .hld__quote-box, .hld__eye-care.hld__excel-body #m_pbtnbtm td a {background: ${this.mainColor};}
            .hld__eye-care.hld__excel-body #postbbtm .stdbtn, .hld__eye-care.hld__excel-body #postbbtm td a {background: #FFF !important;}
            .hld__eye-care.hld__excel-body .nav_root, .hld__eye-care.hld__excel-body .nav_spr,.hld__eye-care.hld__excel-body .nav_link,
            .hld__eye-care.hld__excel-body #mainmenu .stdbtn, .hld__eye-care.hld__excel-body #mainmenu .innerbg, .hld__eye-care.hld__excel-body #mainmenu .stdbtn a {background: none !important;border: none !important;}
            .hld__eye-care.hld__excel-body #mainmenu .mmdefault.cell input {background-color:#ededed !important;border-color: #c9d0dc !important;}
            `
        }
    }
    /**
     * 暗黑模式
     * @name DarkMode
     * @description 此模块提供了暗黑主题(仿Github Dark efault Theme)
     */
    const DarkMode = {
        name: 'DarkMode',
        title: '暗黑模式',
        setting: {
            type: 'normal',
            key: 'darkMode',
            default: false,
            title: '暗黑模式',
            desc: 'NGA自带的界面色调会与此功能有一定冲突\n使用前请先将NGA的界面色调设置为默认\n与Excel模式不兼容，请勿混用',
            menu: 'left'
        },
        mainColor: '#0c1117', // 主背景颜色
        minorColor: '#141b22', // 次要背景颜色
        textColor: '#e6edf3', // 文字颜色
        muteColor: '#7d8590', // 次要文字颜色
        linkColor: '#2f81f7', // 主链接颜色
        buttonColor: '#1f262d', // 按钮颜色
        buttonHoverColor: '#2e363d', // 按钮停留颜色
        borderColor: '#21262d', // 边框颜色
        earlyInitFunc() {
            if (!script.setting.normal.darkMode) return ''
            script.toggleRootClass('hld__eye-care', false)
            script.toggleRootClass('hld__dark-mode', true)
            return `html.hld__dark-mode, html.hld__dark-mode body {background-color: ${this.mainColor} !important;color: ${this.textColor} !important;}`
        },
        initFunc() {
            if (script.setting.normal.darkMode) {
                script.toggleRootClass('hld__eye-care', false)
                script.toggleRootClass('hld__dark-mode', true)
            }
        },
        asyncStyle() {
            if (!script.setting.normal.darkMode) return ''
            return `
            body.hld__dark-mode, .hld__dark-mode #msg_block_c .menu a, .hld__dark-mode #msg_block_c .pager a, .hld__dark-mode .nav_link, .hld__dark-mode button.hld__btn:hover {color: ${this.textColor} !important;}
            .hld__dark-mode #m_threads a, .hld__dark-mode .forumbox h2, .hld__dark-mode .forumbox h1, .hld__dark-mode textarea, .hld__dark-mode select, .hld__dark-mode input,
            .hld__dark-mode .catetitle {color:${this.textColor} !important;}
            .hld__dark-mode #m_threads a:hover {background-color:${this.buttonHoverColor} !important;}
            .hld__dark-mode svg, .hld__dark-mode svg path {fill:${this.textColor} !important;}
            .hld__dark-mode a, .hld__dark-mode .uitxt1, .hld__dark-mode #hld__setting_panel .hld__sp-title a, .hld__dark-mode .author, .hld__dark-mode #m_posts .author .block_txt, .hld__dark-mode #m_posts .urlincontent,
            .hld__dark-mode .cell.rep, .hld__dark-mode .uitxt1 {color:${this.linkColor} !important;}
            .hld__dark-mode #hld__setting_panel, .hld__dark-mode .hld__list-panel, .hld__dark-mode .single_ttip2 {border-color:${this.borderColor};box-shadow:0 8px 24px #010409;}
            .hld__dark-mode #mainmenu .stdbtn a:hover {border-bottom:4px solid ${this.linkColor} !important;}
            .hld__dark-mode #m_threads .block_txt_c0, .hld__dark-mode .block_txt_c0 .iconfont, .hld__dark-mode .nav_root {background-color:${this.buttonColor} !important;}
            .hld__dark-mode .invert {color:${this.linkColor} !important;background-color:${this.minorColor} !important;}
            .hld__dark-mode .hld__scroll-area::-webkit-scrollbar-thumb {background:#9f9f9f !important;}
            .hld__dark-mode .innerbg, .hld__dark-mode .innerbg .mmdefault, .hld__dark-mode #usernamebg,
            .hld__dark-mode .hld__table thead {background-color:${this.minorColor} !important;color:${this.textColor} !important;}
            .hld__dark-mode .hld__tab-header > span.hld__table-active, .hld__dark-mode .hld__tab-header > span:hover {color:${this.linkColor} !important;border-color:${this.linkColor} !important;}
            .hld__dark-mode .hld__dialog-sub-top:before, .hld__dark-mode .nav_root_c {background-color:${this.mainColor} !important;border-color:${this.borderColor} !important;}
            .hld__dark-mode body, .hld__dark-mode .stdbtn, .hld__dark-mode .forumbox .topicrow .c3 > div:first-child, .hld__dark-mode .forumbox .topicrow .c4  > div:first-child,
            .hld__dark-mode .nav_link, .hld__dark-mode .nav_spr, .hld__dark-mode .row2c1, .hld__dark-mode .row1c1, .hld__dark-mode .uitxt1, .hld__dark-mode .nav_link,
            .hld__dark-mode .c1, .hld__dark-mode .c2, .hld__dark-mode .c3, .hld__dark-mode .c4, .hld__dark-mode .catenew, .hld__dark-mode .stdbtn a, .hld__dark-mode .block_txt,
            .hld__dark-mode .cateblock, .hld__dark-mode .forumbox, .hld__dark-mode .quote, .hld__dark-mode textarea, .hld__dark-mode select, .hld__dark-mode input,
            .hld__dark-mode #m_posts .white, .hld__dark-mode #m_posts .block_txt_c2, .hld__dark-mode .block_txt_c3, .hld__dark-mode .hld__docker-sidebar, .hld__dark-mode #hld__updated,
            .hld__dark-mode .hld__docker-btns > div, .hld__dark-mode .forumbox th, .hld__dark-mode .contentBlock, .hld__dark-mode .catenew .b2, .hld__dark-mode .catenew .b3,
            .hld__dark-mode .catenew h2, .hld__dark-mode .catenew div, .hld__dark-mode .topicrow .c2 > span:first-child, .hld__dark-mode .urltip.nobr, .hld__dark-mode #m_posts .small_colored_text_btn,
            .hld__dark-mode #hld__setting_panel, .hld__dark-mode .hld__list-panel, .hld__dark-mode .single_ttip2 .tip_title, .hld__dark-mode .single_ttip2 .div2, .hld__dark-mode #startmenu .recent,
            .hld__dark-mode .postBtnPos > div, .hld__dark-mode .postBtnPos .stdbtn a, .hld__dark-mode .postbtnsc td, .hld__dark-mode #mc > div:not(.module_wrap):not(#mainmenu), .hld__dark-mode #m_nav > div:not(.nav),
            .hld__dark-mode {background-color: ${this.mainColor} !important;}
            .hld__dark-mode .nav_root, .hld__dark-mode .nav_link, .hld__dark-mode .nav_spr, .hld__dark-mode .stdbtn, .hld__dark-mode .quote, .hld__dark-mode textarea,
            .hld__dark-mode select, .hld__dark-mode input, .hld__dark-mode .block_txt_c2, .hld__dark-mode .block_txt_c3, .hld__dark-mode .hld__docker-btns>div,
            .hld__dark-mode .r_container, .hld__dark-mode .forumbox .postrow .stat {border:1px solid ${this.borderColor} !important;}
            .hld__dark-mode .b .block_txt, .hld__dark-mode .block_txt.block_txt_c0 {color: ${this.linkColor} !important;padding:0 !important;}
            .hld__dark-mode .forumbox.postbox {border-bottom: 2px solid  ${this.borderColor} !important;border: none !important;}
            .hld__dark-mode .r_bar {background-color:  ${this.borderColor};}
            .hld__dark-mode .nav_root, .hld__dark-mode .invert, .hld__dark-mode #mainmenu .stdbtn .half, .hld__dark-mode .catenew .invert .uitxt1, .hld__dark-mode .catenew .invert .uitxt3,
            .hld__dark-mode .single_ttip2 .tip_title, .hld__dark-mode #startmenu .item > a {color:${this.textColor} !important;}
            .hld__dark-mode:not(.hld__excel-body) #mainmenu {border-bottom: 1px solid  ${this.borderColor} !important;}
            .hld__dark-mode #m_posts, .hld__dark-mode #toptopics, .hld__dark-mode #topicrows, .hld__dark-mode #mc > div:not(.module_wrap):not(#mainmenu),
            .hld__dark-mode #msg_block_c .subblock, .hld__dark-mode #hld__updated {box-shadow:none;border-color:  ${this.borderColor} !important;}
            .hld__dark-mode .stdbtn a, .hld__dark-mode .hld__advanced-setting, .hld__dark-mode .hld__docker-sidebar {border-color:  ${this.borderColor};}
            .hld__dark-mode .block_txt.block_txt_c3 {border:none !important;}
            .hld__dark-mode button, .hld__dark-mode .hld__setting-close, .hld__dark-mode .colored_text_btn, .hld__dark-mode .rep.block_txt_big,
            .hld__dark-mode #main a {border: 1px solid ${this.borderColor} !important;background: ${this.buttonColor} !important;color:#c9d1d9 !important;box-shadow:none !important;}
            .hld__dark-mode button:hover {background:${this.buttonHoverColor} !important;}
            .hld__dark-mode button:active {outline:none !important;}
            .hld__dark-mode #toppedtopic table, .hld__dark-mode .single_ttip2 .tip_title, .hld__dark-mode .collapse_btn {border-color:  ${this.borderColor} !important;}
            .hld__dark-mode .apd {color: ${this.borderColor} !important;}
            .hld__dark-mode .forumbox td:not(.c0) {border-color:  ${this.borderColor} !important;border-bottom: 1px solid  ${this.borderColor};border-right: 1px solid  ${this.borderColor};}
            .hld__dark-mode .c4 {border-right:none !important;}
            .hld__dark-mode #m_threads .replyer, .hld__dark-mode #m_threads .replyer > b, .hld__dark-mode .small_colored_text_btn, .hld__dark-mode .forumbox .postrow .stat,
            .hld__dark-mode #m_posts .postrow .userval, .hld__dark-mode #m_nav .bbsinfo, .hld__dark-mode .catenew p, .hld__dark-mode #m_posts .postrow .posterInfoLine .usercol, .hld__dark-mode .postrow .postinfot  {color:${this.muteColor} !important;}
            .hld__dark-mode #m_posts .postrow .posterInfoLine {background-color: ${this.mainColor} !important;border-color:${this.borderColor} !important;}
            `
        }
    }
    /**
     * 字体大小调整
     * @name FontResize
     * @description 此模块提供了调整字体大小的功能
     */
    const FontResize = {
        name: 'FontResize',
        title: '字体大小调整',
        setting: {
            type: 'advanced',
            key: 'fontResize',
            default: 12,
            title: '字体大小调整',
            desc: '字体大小调整，单位为像素(px)，初始值是12，注意: 此值调整过大会导致页面混乱',
            menu: 'left'
        },
        earlyInitFunc() {
            const fontSize = parseInt(script.setting.advanced.fontResize, 10)
            if (!isNaN(fontSize) && fontSize > 0 && fontSize !== 12) {
                return `body {font-size: ${fontSize}px;}`
            }
            return ''
        },
        initFunc() {
            const fontResizeInput = script.setting.advanced.fontResize
            const fontSize = parseInt(fontResizeInput, 10)
            if (isNaN(fontSize) || fontSize <= 0) {
                script.printLog(`字体大小的值${fontResizeInput}无效，不是一个有效的数字`)
            }
        }
    }
    /**
     * 扩展坞模块
     * @name ExtraDocker
     * @description 此模块提供了一个悬浮的扩展坞，来添加某些功能
     *              目前添加的功能有: 
     *                  返回顶部: 无跳转返回当前页面的第一页/刷新当页
     *                  打开菜单: 打开个人主菜单
     *                  收藏: 收藏主题
     *                  回复: 回复主题
     *                  跳转尾页: 跳转到当前帖子的尾页
     */
    const ExtraDocker = {
        name: 'ExtraDocker',
        title: '扩展坞',
        settings: [{
            shortCutCode: 84, // T
            key: 'backTop',
            title: '返回顶部'
        }, {
            shortCutCode: 66, // B
            key: 'backBottom',
            title: '跳转尾页'
        }],
        initFunc() {
            const _this = this
            const $dockerDom = $(`
                <div class="hld__docker">
                    <div class="hld__docker-sidebar">
                        <svg t="1603961015993" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="3634" width="64" height="64"><path d="M518.344359 824.050365c-7.879285 0-15.758569-2.967523-21.693614-9.004897l-281.403018-281.403018c-5.730389-5.730389-9.004897-13.609673-9.004897-21.693614s3.274508-15.963226 9.004897-21.693614l281.403018-281.403018c11.972419-11.972419 31.41481-11.972419 43.387229 0 11.972419 11.972419 11.972419 31.41481 0 43.387229L280.32857 511.948836l259.709403 259.709403c11.972419 11.972419 11.972419 31.41481 0 43.387229C534.0006 821.082842 526.223643 824.050365 518.344359 824.050365z" p-id="3635" fill="#888888"></path><path d="M787.160987 772.88618c-7.879285 0-15.758569-2.967523-21.693614-9.004897l-230.238833-230.238833c-11.972419-11.972419-11.972419-31.41481 0-43.387229l230.238833-230.238833c11.972419-11.972419 31.41481-11.972419 43.387229 0 11.972419 11.972419 11.972419 31.41481 0 43.387229L600.309383 511.948836l208.545218 208.545218c11.972419 11.972419 11.972419 31.41481 0 43.387229C802.817228 769.918657 794.937943 772.88618 787.160987 772.88618z" p-id="3636" fill="#888888"></path></svg>
                    </div>
                    <div class="hld__docker-btns">
                        <div data-type="TOP" id="hld__jump_top"><svg t="1603962702679" title="返回顶部" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="9013" width="64" height="64"><path d="M528.73 161.5c-9.39-9.38-24.6-9.38-33.99 0L319.65 336.59a24.028 24.028 0 0 0-7.05 23.59A24.04 24.04 0 0 0 330 377.6c8.56 2.17 17.62-0.52 23.6-7.02l158.14-158.14 158.1 158.14a23.901 23.901 0 0 0 17 7.09c6.39 0 12.5-2.55 17-7.09 9.38-9.39 9.38-24.61 0-34L528.73 161.5zM63.89 607.09h102.79V869.5h48.04V607.09h102.79v-48.04H63.89v48.04z m518.69-48.05h-127.3c-15.37 0-30.75 5.85-42.49 17.59a59.846 59.846 0 0 0-17.59 42.49v190.3c0 15.37 5.89 30.75 17.59 42.49 11.74 11.74 27.12 17.59 42.49 17.59h127.3c15.37 0 30.75-5.85 42.49-17.59 11.7-11.74 17.59-27.12 17.59-42.49V619.17a59.903 59.903 0 0 0-17.53-42.55 59.912 59.912 0 0 0-42.55-17.54v-0.04z m12 250.38c0 2.31-0.6 5.59-3.5 8.54a11.785 11.785 0 0 1-8.5 3.5h-127.3c-3.2 0.02-6.26-1.26-8.5-3.54a11.785 11.785 0 0 1-3.5-8.5V619.17c0-2.31 0.6-5.59 3.5-8.54 2.24-2.27 5.31-3.53 8.5-3.5h127.3c2.27 0 5.55 0.64 8.5 3.55 2.27 2.24 3.53 5.31 3.5 8.5v190.29-0.05z m347.4-232.78a59.846 59.846 0 0 0-42.49-17.59H734.74V869.5h48.04V733.32h116.71a59.94 59.94 0 0 0 42.54-17.55 59.923 59.923 0 0 0 17.55-42.54v-54.07c0-15.37-5.85-30.74-17.59-42.49v-0.03z m-30.44 96.64c0 2.26-0.64 5.55-3.55 8.5a11.785 11.785 0 0 1-8.5 3.5H782.78v-78.15h116.71c2.27 0 5.59 0.6 8.54 3.5 2.27 2.24 3.53 5.31 3.5 8.5v54.15z m0 0" p-id="9014" fill="#591804"></path></svg></div>
                        <div data-type="MENU" id="hld__jump_menu"><svg t="1687167394269" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="5137" width="48" height="48"><path d="M708.367 353.656c0-56.745-22.729-110.092-63.996-150.218s-96.132-62.224-154.494-62.224-113.229 22.099-154.498 62.224-63.996 93.473-63.996 150.218c0 43.987 13.713 86.196 39.651 122.064 7.273 10.060 21.559 12.479 31.904 5.406 10.343-7.073 12.834-20.963 5.561-31.019-20.486-28.329-31.315-61.684-31.315-96.451 0-92.585 77.471-167.911 172.694-167.911s172.689 75.325 172.689 167.911-77.471 167.906-172.694 167.906c-47.055 0-92.711 8.965-135.702 26.646-41.516 17.076-78.796 41.509-110.806 72.632-32.007 31.123-57.142 67.371-74.705 107.736-18.181 41.808-27.401 86.199-27.401 131.948 0 12.298 10.252 22.266 22.898 22.266s22.898-9.968 22.898-22.266c0-162.35 135.843-294.425 302.816-294.425 58.361 0 113.229-22.099 154.497-62.22s63.996-93.477 63.996-150.221zM530.991 631.551c0 12.298 10.252 22.266 22.898 22.266h304.337c12.647 0 22.898-9.968 22.898-22.266s-10.252-22.266-22.898-22.266h-304.337c-12.647 0-22.898 9.968-22.898 22.266zM858.229 722.671h-304.337c-12.65 0-22.898 9.968-22.898 22.266s10.252 22.266 22.898 22.266h304.337c12.647 0 22.898-9.968 22.898-22.266 0-12.294-10.252-22.266-22.898-22.266zM858.229 836.056h-304.337c-12.65 0-22.898 9.967-22.898 22.266s10.252 22.266 22.898 22.266h304.337c12.647 0 22.898-9.968 22.898-22.266 0-12.294-10.252-22.266-22.898-22.266z" fill="#591804" p-id="5138"></path></svg></div>
                        <div data-type="FAVOR" id="hld__jump_favor"><svg t="1687168828546" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="6134" width="48" height="48"><path d="M512 776.533333l-238.933333 85.333334 8.533333-251.733334L128 405.333333l243.2-72.533333L512 128l140.8 209.066667L896 405.333333l-153.6 200.533334 8.533333 251.733333-238.933333-81.066667z m0-93.866666l149.333333 51.2-4.266666-157.866667 98.133333-123.733333-153.6-42.666667L512 277.333333 422.4 409.6l-153.6 42.666667 98.133333 123.733333-4.266666 157.866667L512 682.666667z" fill="#591804" p-id="6135"></path></svg></div>
                        <div data-type="REPLY" id="hld__jump_reply"><svg t="1687169791224" class="icon" viewBox="0 0 1025 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="8570" width="48" height="48"><path d="M415.937331 320 415.937331 96 20.001331 438.176C-6.718669 461.28-6.622669 498.784 20.033331 521.824L415.937331 864 415.937331 640C639.937331 640 847.937331 688 1023.937331 928 943.937331 480 607.937331 320 415.937331 320" p-id="8571" fill="#591804"></path></svg></div>
                        <div data-type="BOTTOM" id="hld__jump_bottom"><svg t="1603962680160" title="跳转至最后一页" class="icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" p-id="7501" width="64" height="64"><path d="M792.855 465.806c-6.24-6.208-14.369-9.312-22.56-9.312s-16.447 3.169-22.688 9.44l-207.91 207.74v-565.28c0-17.697-14.336-32-32-32s-32.002 14.303-32.002 32v563.712l-206.24-206.164c-6.271-6.209-14.432-9.344-22.624-9.344-8.224 0-16.417 3.135-22.656 9.407-12.511 12.513-12.48 32.768 0.032 45.248L483.536 770.38c3.265 3.263 7.104 5.6 11.136 7.135 4 1.793 8.352 2.88 13.024 2.88 1.12 0 2.08-0.544 3.2-0.64 8.288 0.064 16.608-3.009 22.976-9.408l259.11-259.292c12.48-12.511 12.448-32.8-0.127-45.248z m99.706 409.725c0 17.665-14.303 32.001-31.999 32.001h-704c-17.665 0-32-14.334-32-31.999s14.335-32 32-32h704c17.696 0 32 14.334 32 31.998z" p-id="7502" fill="#591804"></path></svg></div>
                    </div>
                </div>
            `)
            $('body').append($dockerDom)
            /**
             * Bind:Click
             * 按钮点击事件
             */
            $('body').on('click', '.hld__docker-btns>div', function (e) {
                const type = $(this).data('type')
                if (type == 'TOP') {
                    const $nav_link = $('#m_nav a.nav_link')
                    if ($nav_link.length > 0) {
                        $nav_link[$nav_link.length-1].click()
                    }
                }
                if (type == 'MENU') {
                    unsafeWindow.commonui.mainMenu.menuOpen()
                    unsafeWindow.commonui.mainMenu.menuOpenAct({
                        clientX: window.screen.width - 30,
                        clientY: 30,
                        pageX: window.screen.width - 30,
                        pageY: 30
                    }, null, 8)
                }
                if (type == 'FAVOR') {
                    const tid = script.getModule('AuthorMark').getQueryString('tid')
                    if (script.isForms() && tid) {
                        unsafeWindow.commonui.favor(e, null, tid)
                    }
                }
                if (type == 'REPLY') {
                    if (script.isForms()) {
                        window.location.href = $('#postbbtm a.rep.uitxt1').attr('href')
                    }
                }
                if (type == 'BOTTOM') {
                    let queryset = _this.getQuerySet()
                    queryset.page = 9999
                    let search = ''
                    for (let key in queryset) {
                        search += `${search == '' ? '?' : '&'}${key}=${queryset[key]}`
                    }
                    window.location.href = `${window.location.origin}${window.location.pathname}${search}`
                }
            })
        },
        _lastShowDocker: null,
        _lastIsForms: null,
        renderAlwaysFunc(script) {
            const isForms = script.isForms()
            const showDocker = script.isThreads() || isForms
            if (showDocker !== this._lastShowDocker) {
                this._lastShowDocker = showDocker
                $('.hld__docker').toggle(showDocker)
            }
            if (isForms !== this._lastIsForms) {
                this._lastIsForms = isForms
                $('#hld__jump_favor, #hld__jump_reply').toggle(isForms)
            }
        },
        shortcutFunc: {
            backTop() {
                $('#hld__jump_top').click()
                script.popNotification('返回顶部')
            },
            backBottom() {
                $('#hld__jump_bottom').click()
                script.popNotification('最后一页')
            }
        },
        /**
         * 获取URL参数对象
         * @method getQuerySet
         * @return {Object} 参数对象
         */
        getQuerySet() {
            let queryList = {}
            let url = decodeURI(window.location.search.replace(/&amp;/g, "&"))
            url.startsWith('?') && (url = url.substring(1))
            url.split('&').forEach(item => {
                let t = item.split('=')
                if (t[0] && t[1]) {
                    queryList[t[0]] = t[1]
                }
            })
            return queryList
        },
        style: `
        .hld__docker{position:fixed;height:80px;width:30px;bottom:180px;right:0;transition:all ease .2s}
        .hld__docker:hover{width:150px;height:300px;bottom:75px}
        .hld__docker-sidebar{background:#0f0;position:fixed;height:50px;width:20px;bottom:195px;right:0;display:flex;justify-content:center;align-items:center;background:#fff6df;border:1px solid #591804;box-shadow:0 0 1px #333;border-right:none;border-radius:5px 0 0 5px}
        .hld__excel-body .hld__docker-sidebar{background:#fff;border:1px solid #bbb}
        .hld__docker-btns{position:absolute;top:0;left:50px;bottom:0;right:50px;display:flex;justify-content:center;align-items:center;flex-direction:column}
        .hld__docker .hld__docker-btns>div{opacity:0;flex-shrink: 0;}
        .hld__docker:hover .hld__docker-btns>div{opacity:1}
        .hld__docker-btns>div{background:#fff6df;border:1px solid #591804;box-shadow:0 0 5px #444;width:50px;height:50px;border-radius:50%;margin:10px 0;cursor:pointer;display:flex;justify-content:center;align-items:center}
        .hld__excel-body .hld__docker-btns>div{background:#fff;border:1px solid #bbb}
        .hld__docker-btns svg{width:30px;height:30px;transition:all ease .2s}
        .hld__docker-btns svg:hover{width:40px;height:40px}
        .hld__excel-body .hld__docker-sidebar{background:#fff;border:1px solid #bbb}
        .hld__excel-body .hld__docker-btns>div{background:#fff;border:1px solid #bbb}
        `
    }
    /**
     * 域名重定向
     * @name DomainRedirect
     * @description 此模块提供了将不同域名重定向到一个指定的目标域名
     */
    const DomainRedirect = {
        name: 'DomainRedirect',
        title: '域名重定向',
        setting: {
            type: 'advanced',
            key: 'domainRedirectTarget',
            default: '',
            options: [{
                label: '未配置',
                value: ''
            }, {
                label: 'bbs.nga.cn',
                value: 'bbs.nga.cn'
            }, {
                label: 'ngabbs.com',
                value: 'ngabbs.com'
            }],
            title: '域名重定向目标',
            desc: '此配置设置将域名重定向到的目标域名\n警告:不同域名的配置文件中的此配置应该保持一致，如不一致将会反复重定向陷入死循环!',
            menu: 'left'
        },
        earlyInitFunc() {
            const domainRedirectTarget = script.setting.advanced.domainRedirectTarget
            if (domainRedirectTarget && window.location.host != domainRedirectTarget) {
                const newRedirectUrl = window.location.href.replace(window.location.host, domainRedirectTarget)
                window.location.replace(newRedirectUrl)
            }
            return ''
        }
    }
    /**
     * 用户增强
     * @name UserEnhance
     * @description 此模块提供了用户功能类的增强，如显示注册天数，IP所属地等
     */
    const UserEnhance = {
        name: 'UserEnhance',
        title: '用户增强',
        settings: [{
            type: 'normal',
            key: 'userEnhance',
            default: true,
            title: '用户增强',
            menu: 'right'
        }, {
            type: 'advanced',
            key: 'locationFlagMode',
            default: 'FLAG_AND_TEXT',
            options: [{
                label: '国旗',
                value: 'FLAG'
            }, {
                label: '文字',
                value: 'TEXT'
            }, {
                label: '国旗加文字',
                value: 'FLAG_AND_TEXT'
            }],
            title: '属地显示模式',
            desc: '调整属地显示模式: \n全部国旗: 显示国旗不显示文字\n全部文字: 显示文字不显示国旗\n国旗加文字: 前面显示国旗后面显示文字',
            menu: 'right'
        }],
        forumData: {
            '108': '垃圾处理'
        },
        _forumDataLoaded: false,
        _forumDataPromise: null,
        _inflightUserReq: new Map(),
        chart: null,
        activeCount: [],
        requestTasks: [],
        currentUserInfo: {},
        pageInfo: {},
        queryTimer: null,
        _deepRunning: false,
        store: null,
        flagIconBaseUrls: [
            'https://s4.zstatic.net/ajax/libs/flag-icon-css/3.5.0/flags/4x3',
            'https://cdn.jsdelivr.net/npm/flag-icons@7.5.0/flags/4x3',
            'https://cdnjs.cloudflare.com/ajax/libs/flag-icon-css/3.5.0/flags/4x3',
            'https://unpkg.com/flag-icons@7.5.0/flags/4x3'
        ],
        initFunc() {
            // 创建storage实例
            this.store = script.createStorageInstance('NGA_BBS_Script__UserInfoCache')
            this.cleanupExpiredCache()
        },
        renderFormsFunc($el) {
            if (!script.setting.normal.userEnhance) return
            const uid = parseInt($el.find('a[name="uid"]').text(), 10)
            const userInfo = unsafeWindow?.commonui?.userInfo?.users?.[uid]
            if (!userInfo || uid <= 0) return
            const regSeconds = Math.ceil(Date.now() / 1000) - userInfo.regdate
            const regDays = Math.round(regSeconds / 3600 / 24)
            const regYear = (regSeconds / 3600 / 24 / 365).toFixed(1)
            // 插入UI
            const $userEnhanceContainer = $(`<div class="hld__user-enhance hld__user-enhance-${uid}"></div>`)
            const $node = $el.find('.posterinfo div.stat .clickextend').siblings('div:first-child')
            $node.after($userEnhanceContainer)
            $userEnhanceContainer.append(`<div><span title="注册天数: ${regDays}天\n注册年数: ${regYear}年">坛龄: <span class="numeric userval" name="regday">${regDays}天</span></span></div>`)
            $userEnhanceContainer.append(`<div><span title="发帖数量: ${userInfo.postnum}">发帖: <span class="numeric userval" name="postnum">${userInfo.postnum}</span></span></div>`)
            $userEnhanceContainer.append(`<div><span style="display: inline-flex;align-items: center;" class="hld__user-location">属地: <span class="userval numeric hld__req-retry" style="margin-left:5px;">点击获取</span></span></div>`)
            $userEnhanceContainer.append(`<div class="hld__qbc"><button type="button">查看用户活动记录</button></div>`)
            $userEnhanceContainer.find('.hld__user-location > span').on('click', e => {
                if (!$(e.target).hasClass('hld__req-retry')) return
                this.getUserLocation(uid)
            })
            $userEnhanceContainer.find('.hld__qbc > button').on('click', () => this.queryUserActivityRecords(userInfo))
        },
        /**
         * 每日仅执行一次清理超期缓存（不再在首屏拉取全站版面列表）
         */
        async cleanupExpiredCache() {
            try {
                const currentDate = new Date()
                const lastClear = await this.store.getItem('USERENHANCE_CLEAR_DAY')
                if (lastClear != currentDate.getDate()) {
                    const expireSeconds = 7 * 24 * 3600
                    const currentTime = Math.ceil(currentDate.getTime() / 1000)
                    let removedCount = 0
                    await this.store.iterate((value, key) => {
                        if (key.startsWith('USERINFO_')) {
                            if (!value || !value._queryTime || currentTime - value._queryTime >= expireSeconds) {
                                this.store.removeItem(key)
                                removedCount += 1
                            }
                        }
                    })
                    await this.store.setItem('USERENHANCE_CLEAR_DAY', currentDate.getDate())
                    script.printLog(`用户增强: 已清除${removedCount}条用户超期数据`)
                }
            } catch (err) {
                console.error('用户增强清除超期数据失败，错误原因:', err)
            }
        },
        /**
         * 按需加载并缓存版面字典（仅在查看用户活动记录时触发，且安全访问 unsafeWindow）
         */
        async ensureForumData() {
            if (this._forumDataLoaded) return
            if (this._forumDataPromise) return this._forumDataPromise
            this._forumDataPromise = (async () => {
                try {
                    const cached = await this.store.getItem('HLD_FORUM_DATA_CACHE')
                    const nowSec = Math.ceil(Date.now() / 1000)
                    if (cached && cached.data && cached.time && (nowSec - cached.time < 7 * 24 * 3600)) {
                        Object.assign(this.forumData, cached.data)
                        this._forumDataLoaded = true
                        return
                    }
                } catch {}
                try {
                    let storeObj = (typeof unsafeWindow !== 'undefined' && unsafeWindow.script_muti_get_var_store) || window.script_muti_get_var_store
                    if (!storeObj?.data && unsafeWindow?.__API?.indexForumList) {
                        await $.ajax({
                            url: unsafeWindow.__API.indexForumList(),
                            dataType: 'script',
                            cache: true
                        })
                        storeObj = (typeof unsafeWindow !== 'undefined' && unsafeWindow.script_muti_get_var_store) || window.script_muti_get_var_store
                    }
                    const _forumData = storeObj?.data?.['0']?.all
                    if (_forumData && typeof _forumData == 'object') {
                        const extracted = {}
                        for (const v1 of Object.values(_forumData)) {
                            if (v1 && v1.content && typeof v1.content == 'object') {
                                for (const v2 of Object.values(v1.content)) {
                                    if (v2 && v2.content && typeof v2.content == 'object') {
                                        for (const v3 of Object.values(v2.content)) {
                                            if (v3 && v3.fid != null) {
                                                this.forumData[v3.fid] = v3.name
                                                extracted[v3.fid] = v3.name
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        this.store.setItem('HLD_FORUM_DATA_CACHE', {time: Math.ceil(Date.now() / 1000), data: extracted}).catch(() => {})
                    }
                } catch (err) {
                    script.printLog(`版面字典按需加载失败: ${err}`)
                } finally {
                    this._forumDataLoaded = true
                    this._forumDataPromise = null
                }
            })()
            return this._forumDataPromise
        },
        getUserLocation(uid) {
            $('.hld__user-enhance-' + uid).find('.hld__user-location > span').attr('class', 'userval numeric loading').empty()
            // 调用数据接口获取属地
            this.getRemoteUserInfo(uid)
            .then(remoteUserInfo => {
                const ipLoc = remoteUserInfo?.ipLoc || '未知'
                $('.hld__user-enhance-' + uid).find('.hld__user-location').attr('title', `IP属地: ${ipLoc}`)
                $('.hld__user-enhance-' + uid).find('.hld__user-location > span').replaceWith(this.getCountryFlag(ipLoc))
            })
            .catch(err => {
                const status = err?.status || err?.message || '未知错误'
                $('.hld__user-enhance-' + uid).find('.hld__user-location > span').attr('class', 'userval numeric hld__req-retry').text(`获取失败(${status}), 点击重试`)
            })
        },
        /**
         * 调用接口获取用户信息（带并发去重，并修复无数据时 Promise 永不 settle 的缺陷）
         * @param {String|Number} uid 用户UID
         * @returns Promise 用户信息对象
         */
        getRemoteUserInfo(uid) {
            const uidKey = String(uid)
            if (this._inflightUserReq.has(uidKey)) {
                return this._inflightUserReq.get(uidKey)
            }
            const storageKey = `USERINFO_${uidKey}`
            const task = (async () => {
                try {
                    const cached = await this.store.getItem(storageKey)
                    if (cached) return cached
                    const res = await $.ajax({url: `https://${window.location.host}/nuke.php?__output=11&__act=get&__lib=ucp&uid=${encodeURIComponent(uidKey)}`})
                    if (res && Array.isArray(res.data) && res.data.length > 0 && res.data[0]) {
                        const remoteUserInfo = res.data[0]
                        remoteUserInfo['_queryTime'] = res.time || Math.ceil(Date.now() / 1000)
                        this.store.setItem(storageKey, remoteUserInfo).catch(() => {})
                        return remoteUserInfo
                    }
                    const errMsg = res?.error ? (Array.isArray(res.error) ? res.error.join(' ') : String(res.error)) : '返回数据为空'
                    throw {status: errMsg}
                } finally {
                    this._inflightUserReq.delete(uidKey)
                }
            })()
            this._inflightUserReq.set(uidKey, task)
            return task
        },
        /**
         * 获取属地标识代码
         * @param {String} chsName 中文国家名称
         * @returns HTML代码
         */
        getCountryFlag(chsName) {
            const safeName = script.escapeHtml(chsName || '未知')
            let textElement = `<span class="numeric userval" name="location">${safeName}</span>`
            let flagElement = ''
            if (script.setting.advanced.locationFlagMode != 'TEXT' && chsName) {
                if (CHINESE_CONVERT_ISO3166_1[chsName]) {
                    flagElement = this.getCountryFlagElement(chsName, CHINESE_CONVERT_ISO3166_1[chsName])
                } else if (CHINA_PROVINCE.includes(chsName.endsWith('省') ? chsName.slice(0, -1) : chsName)) {
                    flagElement = `${this.getCountryFlagElement('中国', 'CN')} `
                    const specialArea = ['香港', '澳门', '台湾'].find(name => chsName.endsWith(name))
                    if (specialArea) {
                        flagElement += `${this.getCountryFlagElement('中国' + chsName, CHINESE_CONVERT_ISO3166_1['中国'+chsName])} `
                    }
                }
            }
            switch (script.setting.advanced.locationFlagMode) {
                case 'FLAG':
                    return flagElement || textElement
                case 'TEXT':
                    return textElement
                case 'FLAG_AND_TEXT':
                    return flagElement + textElement
                default:
                    return textElement
            }
        },
        getCountryFlagElement(alt, countryCode) {
            if (!countryCode) return ''
            const flagUrls = this.flagIconBaseUrls.map(baseUrl => `${baseUrl}/${countryCode.toLowerCase()}.svg`)
            const fallbackUrls = flagUrls.slice(1).join('|')
            const onerror = `var urls=this.dataset.fallbackUrls?this.dataset.fallbackUrls.split('|'):[];var url=urls.shift();if(url){this.dataset.fallbackUrls=urls.join('|');this.src=url}else{this.style.width='auto'}`
            return `<img class="hld__country-flag" data-fallback-urls="${fallbackUrls}" onerror="${onerror}" alt="${script.escapeHtml(alt)}" src="${flagUrls[0]}"/>`
        },
        _disposeChart() {
            if (this.chart) {
                try { this.chart.dispose() } catch {}
                this.chart = null
            }
        },
        /**
         * 查询用户最近活动记录（按需懒加载 ECharts 与版面字典，关闭时正确 dispose 防止内存泄漏）
         * @param {Object} userInfo 用户信息对象
         */
        async queryUserActivityRecords(userInfo) {
            this.queryUserDeepRecords('end')
            this._disposeChart()
            $('#hld__chart_cover').remove()
            $('body').append(`
                <div id="hld__chart_cover" class="animated zoomIn">
                    <a href="javascript:void(0)" class="hld__setting-close">×</a>
                    <div id="hld__chart_container">
                        <div class="loading"></div>
                    </div>
                    <div class="hld__chart-statistics">
                        <div class="hld__statistics-status">
                            <div class="hld__st-t">🏷️ 当前统计的数据量</div>
                            <div class="hld__st-s1">用户发布的主题(页):</div>
                            <div class="hld__st-s1-1">- 已统计
                                <span class="hld__st-c" id="hld__statistics_post_pages">0</span>页
                                <span class="hld__st-l" id="hld__statistics_post_status"></span>
                            </div>
                            <div class="hld__st-s1">用户回复的主题(页)</div>
                            <div class="hld__st-s1-1">- 已统计
                                <span class="hld__st-c" id="hld__statistics_reply_pages">0</span>页
                                <span class="hld__st-l" id="hld__statistics_reply_status"></span>
                            </div>
                            <div class="hld__st-s1">数据天数跨度</div>
                            <div class="hld__st-s1-1">- 已统计
                                <span class="hld__st-c" id="hld__statistics_days_range">-</span>天内
                            </div>
                            <div class="hld__st-t">🏷️ 统计结果</div>
                            <div class="hld__st-s2">✔️ 发布主题: <span class="hld__st-c" id="hld__statistics_post_count">-</span></div>
                            <div class="hld__st-s2">✔️ 回复主题: <span class="hld__st-c" id="hld__statistics_reply_count">-</span></div>
                            <div class="hld__st-s2">✔️ 总计发帖: <span class="hld__st-c" id="hld__statistics_total_count">-</span></div>
                        </div>
                        <button type="button" id="hld__chart_deep_query">深度统计</button>
                    </div>
                </div>
            `)
            $('#hld__chart_cover .hld__setting-close').on('click', () => {
                this.queryUserDeepRecords('end')
                this._disposeChart()
                $('#hld__chart_cover').remove()
            })
            $('#hld__chart_cover #hld__chart_deep_query').on('click', () => this.queryUserDeepRecords())

            this.activeCount = []
            this.requestTasks = []
            this.currentUserInfo = userInfo
            this.pageInfo = {
                post: {
                    label: '发布主题',
                    pages: 0,
                    status: '',
                    earliestPostdate: Date.now() / 1000
                },
                reply: {
                    label: '回复主题',
                    pages: 0,
                    status: '',
                    earliestPostdate: Date.now() / 1000
                }
            }

            // 并行按需加载 ECharts、版面字典和首屏回复记录
            let echartsLib = null
            try {
                const [lib, , results] = await Promise.all([
                    script.loadEcharts(),
                    this.ensureForumData(),
                    Promise.allSettled([this.requestUserRecords(userInfo.uid, 'reply', 1)])
                ])
                echartsLib = lib
                // 修复原版 Promise.allSettled().catch() 死代码，显式处理 rejected 项
                for (const r of results) {
                    if (r.status === 'rejected' && r.reason) {
                        const err = r.reason
                        const label = this.pageInfo[err.type]?.label || err.type || ''
                        script.popMsg(`查询【${label}第${err.page || ''}页】数据接口失败! 原因: ${script.escapeHtml(err.errMsg || err)}`, 'err')
                    }
                }
            } catch (err) {
                script.popMsg(`加载图表资源失败: ${script.escapeHtml(err?.message || err)}`, 'err')
                $('#hld__chart_cover').remove()
                return
            }

            const chartContainer = document.getElementById('hld__chart_container')
            if (!chartContainer || !echartsLib) return
            this._disposeChart()
            this.chart = echartsLib.init(chartContainer)
            this.statisticsCount()
            this.updateChart()
        },
        /**
         * 查询当前用户深度活动记录（递归 setTimeout 串行执行，杜绝请求超 2s 时并发重叠）
         */
        queryUserDeepRecords(status) {
            const stop = isEnd => {
                this._deepRunning = false
                if (this.queryTimer) {
                    clearTimeout(this.queryTimer)
                    this.queryTimer = null
                }
                const $btn = $('#hld__chart_deep_query')
                $btn.removeClass('hld__query-loading')
                if (isEnd) {
                    $btn.attr('disabled', 'disabled').text('统计完成')
                } else {
                    $btn.text('继续统计')
                }
            }

            if (status === 'end') {
                stop(true)
                return
            }
            if (status === 'pause' || this._deepRunning) {
                stop(false)
                return
            }

            this._deepRunning = true
            $('#hld__chart_deep_query').addClass('hld__query-loading').text('暂停统计')

            const step = async () => {
                if (!this._deepRunning || !document.getElementById('hld__chart_cover')) {
                    stop(false)
                    return
                }
                try {
                    if (!this.pageInfo.post.status.endsWith('max')) {
                        await this.requestUserRecords(this.currentUserInfo.uid, 'post', this.pageInfo.post.pages + 1)
                    } else if (!this.pageInfo.reply.status.endsWith('max')) {
                        await this.requestUserRecords(this.currentUserInfo.uid, 'reply', this.pageInfo.reply.pages + 1)
                    }
                    if (this.pageInfo.post.status.endsWith('max') && this.pageInfo.reply.status.endsWith('max')) {
                        this.statisticsCount()
                        this.updateChart()
                        stop(true)
                        return
                    }
                } catch (err) {
                    const label = this.pageInfo[err?.type]?.label || ''
                    script.popMsg(`查询【${label}第${err?.page || ''}页】数据接口失败! 原因: ${script.escapeHtml(err?.errMsg || err)}`, 'err')
                    this.statisticsCount()
                    this.updateChart()
                    stop(false)
                    return
                }
                this.statisticsCount()
                this.updateChart()
                if (this._deepRunning) {
                    this.queryTimer = setTimeout(step, 2000)
                }
            }
            this.queryTimer = setTimeout(step, 2000)
        },
        /**
         * 统计数量
         */
        statisticsCount(validList, incrField) {
            if (validList && incrField) {
                validList.forEach(item => {
                    const pName = item.parent && item.parent['2'] ? item.parent['2'] : ''
                    let existRecord = this.activeCount.find(p => p.fid == item.fid)
                    if (!existRecord) {
                        existRecord = {fid: item.fid, name: pName, postdate: item.postdate, value: 0, post: 0, reply: 0}
                        this.activeCount.push(existRecord)
                    }
                    existRecord['fid'] = item.fid
                    existRecord['name'] ||= pName
                    existRecord['value'] += 1
                    existRecord[incrField] += 1
                })
            }
            const postCount = this.activeCount.reduce((p, c) => p + c.post, 0)
            const replyCount = this.activeCount.reduce((p, c) => p + c.reply, 0)
            // 计算统计数据
            $('#hld__statistics_post_pages').text(this.pageInfo.post.pages)
            $('#hld__statistics_post_status').attr('class', `hld__st-l ${this.pageInfo.post.status}`)
            $('#hld__statistics_reply_pages').text(this.pageInfo.reply.pages)
            $('#hld__statistics_reply_status').attr('class', `hld__st-l ${this.pageInfo.reply.status}`)
            $('#hld__statistics_post_count').text(postCount)
            $('#hld__statistics_reply_count').text(replyCount)
            $('#hld__statistics_total_count').text(postCount + replyCount)
            // 计算时间跨度
            const minPostDate = Math.min(this.pageInfo.post.earliestPostdate, this.pageInfo.reply.earliestPostdate)
            const daysRange = Math.ceil((new Date().getTime() / 1000 - minPostDate) / 86400)
            $('#hld__statistics_days_range').text(daysRange)
        },
        /**
         * 发起查询用户记录
         */
        requestUserRecords(uid, type, page) {
            return new Promise((resolve, reject) => {
                let url = `https://${window.location.host}/thread.php?__output=11&authorid=${uid}&page=${page}`
                if (type == 'reply') {
                    url += '&searchpost=1'
                }
                $.ajax({url})
                .then(postRes => {
                    const err = postRes.error
                    if (postRes.data && postRes.data.__T) {
                        if (page > this.pageInfo[type].pages) {
                            this.pageInfo[type].pages = page
                        }
                        if (this.pageInfo[type].status != 'hld__grab-max') {
                            this.pageInfo[type].status = ''
                        }
                        postRes.data.__T.forEach(item => {
                            if (item?.__P?.postdate && item.__P.postdate < this.pageInfo[type].earliestPostdate) {
                                this.pageInfo[type].earliestPostdate = item.__P.postdate
                            }
                        })
                        this.statisticsCount(postRes.data.__T, type)
                    }
                    if (err) {
                        const errMsg = (err && Array.isArray(err)) ? err.join(' ') : err
                        if (errMsg.includes('没有符合条件的结果')) {
                            this.pageInfo[type].status = 'hld__grab-max'
                        } else {
                            this.pageInfo[type].status = 'hld__grab-err'
                            reject({errMsg, type, page})
                            return
                        }
                    }
                    resolve()
                })
                .catch(err => reject({
                    errMsg: `服务器HTTP返回:${err.status}`,
                    type,
                    page
                }))
            })
        },
        /**
         * 更新图表
         */
        updateChart() {
            if (!this.chart) return
            // 处理未命名板块
            this.activeCount.forEach(item => item.name ||= (this.forumData[item.fid] || `板块FID: ${item.fid}`))
            this.chart.setOption({
                title: {
                    text: '用户活跃板块记录',
                    subtext: this.currentUserInfo.username || `UID: ${this.currentUserInfo.uid}`,
                    top: 10,
                    left: 'center'
                },
                tooltip: {
                    formatter: function(row) {
                        return `${row.data.name}<br />总计: ${row.data.value}<br>发布: ${row.data.post}<br>回复: ${row.data.reply}`
                    }
                },
                toolbox: {
                    show: true,
                    bottom: 10,
                    left: 10,
                    itemSize: 16,
                    feature: {
                        saveAsImage: {show: true},
                    },
                },
                legend: {
                    type: 'scroll',
                    orient: 'vertical',
                    left: 10,
                    top: 'middle'
                },
                series: [{
                    name: '板块',
                    type: 'pie',
                    radius: '50%',
                    label: {
                        formatter: function(row) {
                            return `{name|${row.data.name}}\n{detail|发布: ${row.data.post}} {detail|回复: ${row.data.reply}}`
                        },
                        minMargin: 5,
                        edgeDistance: 10,
                        lineHeight: 15,
                        rich: {detail: {
                            fontSize: 10,
                            color: '#999'
                        }}
                    },
                    labelLine: {
                        length: 15,
                        length2: 0,
                        maxSurfaceAngle: 80
                    },
                    labelLayout: params => {
                        const isLeft = params.labelRect.x < this.chart.getWidth() / 2
                        const points = params.labelLinePoints
                        if (points) {
                            points[2][0] = isLeft ? params.labelRect.x : params.labelRect.x + params.labelRect.width
                        }
                        return {labelLinePoints: points}
                    },
                    data: this.activeCount,
                    emphasis: {
                        itemStyle: {shadowBlur: 10, shadowOffsetX: 0, shadowColor: 'rgba(0, 0, 0, 0.5)'}
                    }
                }],
                graphic: [{
                    type: 'image',
                    right: 10,
                    bottom: 30,
                    style: {
                        image: POWER_BY_NGASCRIPT,
                        width: 150
                    }
                }]
            })
            $('.hld__chart-statistics').show()
        },
        style: `
        .hld__user-enhance {display:flex;flex-wrap:wrap;}
        .hld__user-enhance > div {box-sizing:border-box;width:50%;padding-right:3px;}
        .hld__user-enhance span[name=location] {margin-left:5px;}
        .hld__country-flag {width:20px;height:auto;margin-left:5px;}
        .hld__user-location .loading {width:8px;height:8px;border:1px solid #9c958b;border-top-color:transparent;border-radius:100%;animation:loading-circle infinite 0.75s linear;}
        .hld__user-location .hld__req-retry:hover {text-decoration: underline;cursor: pointer;}
        .hld__qbc {width:100% !important;padding:5px 0;}
        .hld__qbc > button {margin:0;}
        #hld__chart_cover {position:fixed;top:50%;left:50%;transform:translate(-50%, -50%);border-radius:10px;background:#FFF;border:1px solid #AAA;box-shadow:0 0 10px rgba(0,0,0,.3);z-index:9993;}
        #hld__chart_cover > .hld__setting-close {background:#FFF;border:1px solid #AAA;color:#AAA;}
        #hld__chart_cover > .hld__setting-close:hover {background:#AAA;border:1px solid #FFF;color:#FFF;}
        #hld__chart_container {width:1000px;height:600px;}
        #hld__chart_cover .loading {position:absolute;top: 50%;left:50%;margin-top:-20px;margin-left:-25px;width:40px;height:40px;border:2px solid #AAA;border-top-color:transparent;border-radius:100%;animation:loading-circle infinite 0.75s linear;}
        .hld__chart-statistics {display:none;position:absolute;top:calc(50% - 220px);right:10px;min-width:140px;height:400px;}
        .hld__statistics-status > div {padding: 2px 0;}
        .hld__statistics-status > .hld__st-t {font-weight:bold;font-size:1.1em;padding-top: 25px;}
        .hld__statistics-status > .hld__st-s1 {margin-top: 10px;}
        .hld__statistics-status > .hld__st-s1-1 {font-size:0.9em;color:#00000073;}
        .hld__statistics-status .hld__st-c {font-weight:bold;font-size:18px;color:#1677ff;margin:0px 2px;}
        .hld__statistics-status .hld__st-l {display: inline-block;padding: 1px 5px;color: #FFF;transform: scale(0.8);border-radius: 5px;}
        .hld__statistics-status .hld__st-l.hld__grab-max {background: #67c23a;}
        .hld__statistics-status .hld__st-l.hld__grab-max:after {content: '最大';}
        .hld__statistics-status .hld__st-l.hld__grab-err {background: #f56c6c;}
        .hld__statistics-status .hld__st-l.hld__grab-err:after {content: '错误';}
        #hld__chart_deep_query {display:flex;align-items:center;margin-top:30px;background:#1677ff;border-color:#1677ff;color:#FFF;padding:6px 15px;border-radius:8px;text-align:center;cursor:pointer;}
        #hld__chart_deep_query:not(:disabled):hover {opacity:.7;}
        #hld__chart_deep_query:disabled {background: #67c23a;}
        .hld__query-loading:before {content:"";display: inline-block;margin-right: 5px;width: 8px;height: 8px;border: 2px solid #fff;border-top-color: transparent;border-radius: 100%;animation: loading-circle infinite 0.75s linear;}
        .hld__statistics-status {padding:10px 0;}
        @keyframes loading-circle {0% {transform:rotate(0);}100% {transform:rotate(360deg);}}
        `
    }
    /**
     * 插件支持模块
     * @name PluginSupport
     * @description 此模块提供了插件支持的能力
     */
    const PluginSupport = {
        name: 'PluginSupport',
        title: '插件支持',
        pluginSetting: null,
        preProcFunc() {
            script.setting.plugin = {}
            this.pluginSetting = script.setting.plugin
        },
        initFunc() {
            // 添加到配置面板的设置入口
            script.getModule('SettingPanel').addButton({
                title: '插件管理',
                desc: '插件管理',
                click: () => $('#hld__plugin_panel').show()
            })
            try {
                // 注册插件管理面板
                GM_registerMenuCommand('插件管理', () => $('#hld__plugin_panel').show())
            } catch {}
            // 添加插件到导入导出配置
            script.getModule('BackupModule').addItem({
                title: '插件配置',
                writeKey: 'plugin_setting',
                valueKey: 'pluginSetting',
                module: this
            })
            // 添加插件
            if (unsafeWindow.ngaScriptPlugins) {
                script.printLog(`检测到个${unsafeWindow.ngaScriptPlugins.length}插件`)
                unsafeWindow.ngaScriptPlugins.forEach(module => {
                    module.name && this.addPlugin(module)
                })
            }
            // 加载配置
            this.loadSetting()
            this.initSettingPanel()
        },
        initSettingPanel() {
            const _this = this
            // 插件设置面板
            const $pluginPanel = $(`
                <div id="hld__plugin_panel" class="hld__list-panel animated fadeInUp">
                    <a href="javascript:void(0)" class="hld__setting-close" close-type="hide">×</a>
                    <div class="hld__plugin-header"><b>插件管理</b></div>
                    <div class="hld__plugin-scorllarea">
                        <div class="hld__plugin-content"></div>
                    </div>
                    <div class="hld__plugin-footer">
                        <button class="hld__btn" id="hld__plugin_getmore">获取更多插件</button>
                        <button class="hld__btn" id="hld__plugin_save">保存</button>
                    </div>
                </div>
            `)
            const ngaScriptPlugins = unsafeWindow?.ngaScriptPlugins || []
            ngaScriptPlugins.forEach(module => {
                const $plugin = $(`
                    <div class="hld__plugin">
                        <div class="hld__plugin-info">
                            <div class="hld__plugin-name">
                                <a href="${module.meta.updateURL || module.meta.namespace}" target="_blank">${module.title || module.name}<span>v${module.version}</span></a>
                            </div>
                            <div class="hld__plugin-desc" title="${module.desc}">${module.desc}</div>
                        </div>
                    </div>
                `)
                if (module.error) {
                    // 插件有误
                    $plugin.addClass('hld__plugin-error hld__help')
                    $plugin.attr('error', module.error).attr('help', '插件未执行，原因: ' + module.errorMsg)
                }
                const pluginID = this.getPluginID(module)
                if (!module.error && (module.setting || module.settings)) {
                    let settings = []
                    if (Array.isArray(module.settings)) {
                        settings.push(...module.settings)
                    } else if (Array.isArray(module.setting)) {
                        settings.push(...module.setting)
                    } else if (typeof module.setting == 'object') {
                        settings.push(module.setting)
                    }
                    const $pluginSettings = $('<div class="hld__plugin-settings"><table></table></div>')
                    // 渲染表单
                    settings.forEach(setting => {
                        let formItem = ''
                        const valueType = typeof setting.default
                        if (valueType === 'boolean') {
                            formItem = `<input type="checkbox" plugin-id="${pluginID}" plugin-setting-key="${setting.key}">`
                        }
                        if (valueType === 'number') {
                            formItem = `<input type="number" plugin-id="${pluginID}" plugin-setting-key="${setting.key}">`
                        }
                        if (valueType === 'string') {
                            if (setting.options) {
                                let t = ''
                                for (const option of setting.options) {
                                    t += `<option value="${option.value}">${option.label}</option>`
                                }
                                formItem = `<select plugin-id="${pluginID}" plugin-setting-key="${setting.key}">${t}</select>`
                            } else if (setting.type == 'textarea') {
                                formItem = `<textarea rows="3" plugin-id="${pluginID}" plugin-setting-key="${setting.key}" />`
                            } else {
                                formItem = `<input type="text" plugin-id="${pluginID}" plugin-setting-key="${setting.key}" />`
                            }
                        }
                        $pluginSettings.find('table').append(`
                            <tr>
                                <td><span ${setting.desc ? 'class="hld__help" help="' + setting.desc + '" ' : ''}>${setting.title || setting.key}</span></td>
                                <td>${formItem}</td>
                            </tr>
                        `)
                        // 恢复设置
                        let defaultValue = setting.default
                        if (script.setting.plugin?.[pluginID]?.[setting.key] != undefined) {
                            defaultValue = script.setting.plugin[pluginID][setting.key]
                        }
                        const $input = $pluginSettings.find(`[plugin-id="${pluginID}"][plugin-setting-key="${setting.key}"]`)
                        if (typeof defaultValue == 'boolean') {
                            $input[0].checked = defaultValue
                        }
                        if (typeof defaultValue == 'number' || typeof defaultValue == 'string') {
                            $input.val(defaultValue)
                        }
                        setting.$el = $input
                    })
                    // 添加按钮及设置面板
                    $plugin.append($pluginSettings)
                    $plugin.find('.hld__plugin-info').append(`<div class="hld__plugin-expand hld__help" help="查看插件设置"><img src="${SVG_ICON_SETTING}"></div>`)
                }
                // 自定义按钮
                if (module.buttons && Array.isArray(module.buttons) && module.buttons.length > 0) {
                    const $pluginButtons = $('<div class="hld__plugin-buttons"></div>')
                    module.buttons.forEach((button, index) => {
                        const buttonid = `${pluginID}_button_${index}`
                        const $button = $(`<button class="hld__btn" id="${buttonid}">${button.title || '未命名按钮'}</button>`)
                        $button.click(() => {
                            // 插件注入对象
                            const moduleProxy = this.createModuleProxy(module)
                            if (typeof button.action == 'string' && typeof module[button.action] == 'function') {
                                module[button.action].apply(moduleProxy, [button.args])
                            }
                            if (typeof button.action == 'function') {
                                button.action.apply(moduleProxy, [button.args])
                            }
                        })
                        button.$el = $button
                        $pluginButtons.append($button)
                    })
                    $plugin.find('.hld__plugin-settings').append($pluginButtons)
                }
                if ($plugin.find('.hld__plugin-settings tr').length == 0 && $plugin.find('.hld__plugin-settings button').length == 0) {
                    $plugin.find('.hld__plugin-settings').append('<div class="hld__plugin-nosettings">暂无可配置项</div>')
                }
                $pluginPanel.find('.hld__plugin-content').append($plugin)
            })
            if (ngaScriptPlugins.length == 0) {
                $pluginPanel.find('.hld__plugin-content').html('<div class="hld_plugin-empty">未安装任何插件</div>')
            }
            // 展开设置
            $pluginPanel.find('.hld__plugin-expand').click(function(){
                $(this).parent().siblings('.hld__plugin-settings').slideToggle(100)
            })
            // 获取更多插件
            $pluginPanel.find('#hld__plugin_getmore').click(function(){
                window.open('https://greasyfork.org/zh-CN/scripts?q=NGA%E4%BC%98%E5%8C%96%E6%91%B8%E9%B1%BC%E4%BD%93%E9%AA%8C%E6%8F%92%E4%BB%B6')
            })
            // 保存设置
            $pluginPanel.find('#hld__plugin_save').click(function(){
                _this.saveSetting()
            })
            $('body').append($pluginPanel)
        },
        /**
         * 添加插件
         * @param {*} module 插件模块
         */
        addPlugin(module) {
            module.type = 'plugin'
            module.title = module.title || module.meta.name
            module.desc = module.desc || module.meta.description
            module.author = module.author || module.meta.author || 'Unknown'
            module.version = module.meta.version || '1.0.0'
            // 检测是否与标准模块命名冲突，此检测是为了未来可以合并插件功能进主脚本内而做的预设性检查
            const pluginID = this.getPluginID(module)
            const existBasicModule = script.modules.find(m => m.type != 'plugin' && m.name == module.name)
            if (existBasicModule) {
                module.error = 'UNIQUE_BASIC'
                module.errorMsg = `插件[${module.name}]与标准模块重名，可能是标准模块已有此功能`
                script.printLog(`[${module.name}]${module.errorMsg}`)
                return
            }
            // 检测重复插件，插件Name@Author字符串为唯一key值，如重复导入将不会运行
            const duplicatePlugin = script.modules.find(m => m.type == 'plugin' && `${m.name}@${this.hashCode(m.author)}` == pluginID)
            if (duplicatePlugin) {
                module.error = 'DUPLICATED'
                module.errorMsg = `重复导入，插件[${pluginID}]当前已加载`
                script.printLog(`[${module.name}]${module.errorMsg}`)
                return
            }
            // 插件预处理函数
            if (module.preProcFunc) {
                try {
                    module.preProcFunc()
                } catch (error) {
                    script.printLog(`[${module.name}]插件在[preProcFunc()]中运行失败！`)
                    console.log(error)
                }
            }
            // 添加设置
            const addSetting = setting => {
                // // 插件配置
                // if (setting.shortCutCode && script.setting.plugin.shortcutKeys) {
                //     script.setting.plugin.shortcutKeys.push(setting.shortCutCode)
                // }
                if (setting.key) {
                    if (!script.setting.plugin[pluginID]) {
                        script.setting.plugin[pluginID] = {}
                    }
                    script.setting.plugin[pluginID][setting.key] = setting.default ?? ''
                    script.setting.original.push(Object.assign({type: 'plugin', pluginID}, setting))
                }
            }
            // 功能板块
            if (module.setting && !Array.isArray(module.setting)) {
                addSetting(module.setting)
            }
            if (module.settings && Array.isArray(module.settings)) {
                for (const setting of module.settings) {
                    addSetting(setting)
                }
            }
            // 添加样式
            if (module.style) {
                script.style += module.style
            }
            const moduleProxy = this.createModuleProxy(module)
            script.modules.push(moduleProxy)
        },
        /**
         * 插件注入对象
         * @param {*} module 插件模块
         */
        createModuleProxy(module) {
            const pluginID = this.getPluginID(module)
            return new Proxy(module, {
                get: function (target, key) {
                    if (key == 'mainScript') return script  // 主脚本
                    if (key == 'pluginID') return pluginID  // 插件ID
                    if (key == 'pluginSettings') return script.setting.plugin[pluginID]  // 插件保存配置
                    // 插件输入控件dom
                    if (key == 'pluginInputs') {
                        const pluginInputs = {}
                        Object.keys(script.setting.plugin[pluginID]).forEach(key => {
                            pluginInputs[key] = $(`[plugin-id="${pluginID}"][plugin-setting-key="${key}"]`)
                        })
                        return pluginInputs
                    }
                    return target[key]
                },
                set: function (target, key, newValue) {
                    if (['mainScript', 'pluginID', 'pluginSettings', 'pluginInputs'].includes(key)) {
                        throw new TypeError(`[${key}]为插件保留字段，不可手动设值`)
                    }
                    target[key] = newValue
                    return true
                }
            })
        },
        /**
         * 读取插件配置
         * @method loadSetting
         */
        loadSetting() {
            try {
                // 插件设置
                const pluginSettingStr = script.getValue('hld__NGA_plugin_setting')
                if (pluginSettingStr) {
                    let localPluginSetting = JSON.parse(pluginSettingStr)
                    for (const pluginName of Object.keys(localPluginSetting)) {
                        let currentSetting = script.setting.plugin[pluginName]
                        let localSetting = localPluginSetting[pluginName]
                        if (currentSetting) {
                            for (let k in currentSetting) {
                                !localSetting.hasOwnProperty(k) && (localSetting[k] = currentSetting[k])
                            }
                            for (let k in localSetting) {
                                !currentSetting.hasOwnProperty(k) && delete localSetting[k]
                            }
                        }
                        script.setting.plugin[pluginName] = localSetting
                    }
                }
            } catch(e) {
                script.throwError(`【NGA-Script】读取插件配置文件出现错误，无法加载配置文件!\n错误问题: ${e}\n\n请尝试使用【修复脚本】来修复此问题`)
            }
        },
        /**
         * 保存插件配置
         * @method saveSetting
         * @param {String} msg 自定义消息信息
         */
        saveSetting (msg='保存插件配置成功，刷新页面生效') {
            script.modules.forEach(module => {
                if (module.type == 'plugin' && module.name) {
                    const pluginID = this.getPluginID(module)
                    const pluginSetting = Object.assign({}, script.setting.plugin[pluginID])
                    const $controls = $(`[plugin-id="${pluginID}"]`)
                    if (pluginSetting && $controls) {
                        $controls.each((index, element) => {
                            const k = $(element).attr('plugin-setting-key')
                            const inputType = $(element)[0].nodeName
                            const originalSetting = script.setting.original.find(s => s.type == 'plugin' && s.pluginID == pluginID && s.key == k)
                            const valueType = typeof originalSetting.default
                            if (inputType == 'SELECT') {
                                pluginSetting[k] = $(element).val()
                            } else {
                                if (valueType == 'boolean') {
                                    pluginSetting[k] = $(element)[0].checked
                                }
                                if (valueType == 'number') {
                                    pluginSetting[k] = +$(element).val()
                                }
                                if (valueType == 'string') {
                                    pluginSetting[k] = $(element).val()
                                }
                            }
                        })
                        // 预检查配置参数
                        if (module.beforeSaveSettingFunc) {
                            const errorMsg = module.beforeSaveSettingFunc(pluginSetting)
                            if (errorMsg && typeof errorMsg === 'string') {
                                script.throwError(`插件【${module.title || module.name || 'UNKNOW'}】检查配置返回错误: \n${'-'.repeat(50)}\n${errorMsg}`)
                            }
                        }
                        script.setting.plugin[pluginID] = Object.assign({}, pluginSetting)
                    }
                }
            })
            script.setValue('hld__NGA_plugin_setting', JSON.stringify(script.setting.plugin))
            msg && script.popMsg(msg)
            $('#hld__plugin_panel').hide()
        },
        /**
         * 获取插件的唯一ID
         * @param {obj} module 插件对象
         */
        getPluginID(module) {
            return `${module.name}@${this.hashCode(module.author)}`
        },
        /**
         * 生成字符串哈希值
         * @param {String} str 字符串
         * @returns 哈希值
         */
        hashCode(str) {
            return str.split('').reduce((prevHash, currVal) => (((prevHash << 5) - prevHash) + currVal.charCodeAt(0))|0, 0)
        },
        style: `
        #hld__plugin_panel {display:none;width:400px;min-height:300px;}
        #hld__plugin_panel .hld__plugin-header {min-height:20px;}
        #hld__plugin_panel .hld__plugin-scorllarea {margin:10px 0;height:300px;padding-right:10px;overflow-y:auto;border-top:1px solid #e0c19e;border-bottom:1px solid #e0c19e;}
        #hld__plugin_panel .hld__plugin-content {height:auto;}
        #hld__plugin_panel .hld_plugin-empty {margin-top:20%;text-align:center;font-size:16px;color:#666;}
        #hld__plugin_panel .hld__plugin-footer {min-height:32px;display:flex;justify-content:space-between;}
        #hld__plugin_panel button {transition:all .2s ease;cursor:pointer;}
        .hld__plugin {padding:10px 0;border-bottom:1px dashed #666;}
        .hld__plugin-error {text-decoration: line-through;}
        .hld__plugin-info {position:relative;padding-right:30px;box-sizing:border-box;}
        .hld__plugin-name {margin-bottom:5px;}
        .hld__plugin-name a {font-weight:bold;font-size:16px;color:#591804;}
        .hld__plugin-name span {margin-left:4px;font-size:70%;color:#666;}
        .hld__plugin-desc {white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .hld__plugin-expand {width:20px;display:flex;align-items:center;cursor:pointer;position:absolute;top:10px;right:0px;}
        .hld__plugin-expand img {width:100%;transition:all .2s ease}
        .hld__plugin-expand:hover img {width:100%;transform:rotate(45deg);}
        .hld__plugin-settings {display:none;width:100%;height:auto;border-top:1px dashed #999;margin-top:10px;padding-top:10px;}
        .hld__plugin-settings table td {padding-right:10px;}
        .hld__plugin-settings textarea {resize:none;}
        .hld__plugin-settings input[type=number] {border: 1px solid #e6c3a8;box-shadow: 0 0 2px 0 #7c766d inset;border-radius: 0.25em;}
        .hld__plugin-buttons {padding-top:5px;}
        .hld__plugin-buttons > button {margin-right:5px;margin-top:5px;}
        .hld__plugin-nosettings {color:#666;}
        `
    }

    /**
     * 初始化脚本
     */
    const script = new NGABBSScript()
    /**
     * 添加模块
     */
    script.addModule(SettingPanel)
    script.addModule(ShortCutKeys)
    script.addModule(BackupModule)
    script.addModule(PluginSupport)
    script.addModule(RewardPanel)
    script.addModule(HideAvatar)
    script.addModule(HideSmile)
    script.addModule(HideImage)
    script.addModule(ImgResize)
    script.addModule(HideSign)
    script.addModule(HideHeader)
    script.addModule(ExcelMode)
    script.addModule(FoldQuote)
    script.addModule(UserEnhance)
    script.addModule(LinkTargetBlank)
    script.addModule(DirectLinkJump)
    script.addModule(ImgEnhance)
    script.addModule(AuthorMark)
    script.addModule(AutoPage)
    script.addModule(KeywordsBlock)
    script.addModule(MarkAndBan)
    script.addModule(EyeCareMode)
    script.addModule(DarkMode)
    script.addModule(FontResize)
    script.addModule(ExtraDocker)
    script.addModule(DomainRedirect)
    /**
     * 运行脚本
     */
    script.run()
})();