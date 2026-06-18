const { Key } = require('selenium-webdriver');

const taskName = 'Mombaby 廣告點擊';

const DEFAULT_URL = 'https://www.mombaby.com.tw/?google_preview=xjfk6JF_IQUYusS90QYwuuDy2AaIAYCAgJCR6N2gygE&iu=22913243&gdfp_req=1&lineItemId=7338166077&creativeId=138562530723';

function rand(a, b) {
    return Math.floor(Math.random() * (b - a + 1)) + a;
}

async function resizeWindow(driver, width, height) {
    try {
        await driver.manage().window().setRect({ width: width, height: height, x: 0, y: 0 });
        await driver.sleep(800);
        console.log(`  ✅ 視窗調整為 ${width} x ${height}`);
        return true;
    } catch (e) {
        console.log(`  ⚠️ 視窗 resize 失敗: ${e.message}`);
        return false;
    }
}

async function navigateTo(driver, url) {
    await driver.get(url);
    await driver.sleep(2000);
    for (let i = 0; i < 20; i++) {
        try {
            const readyState = await driver.executeScript('return document.readyState;');
            if (readyState === 'complete') break;
        } catch (_) {}
        await driver.sleep(500);
    }
}

// ===== 移除 .ad-pc + 觸發 GAM refresh，讓廣告重新載入 =====
async function refreshGamAds(driver) {
    try {
        const result = await driver.executeScript(`
            var adpc = document.querySelectorAll('.ad-pc');
            for (var i = 0; i < adpc.length; i++) {
                adpc[i].classList.remove('ad-pc');
            }
            var hasGpt = typeof googletag !== 'undefined' && googletag.pubads;
            if (hasGpt) {
                googletag.pubads().refresh();
            }
            return { removed: adpc.length, refreshed: hasGpt };
        `);
        console.log(`  ✅ .ad-pc 已移除 ${result.removed} 個${result.refreshed ? ', 已呼叫 googletag.pubads().refresh()' : ''}`);
    } catch (e) {
        console.log('  ⚠️ refreshGamAds 失敗:', e.message);
    }
}

// ===== Step 1.5: 點漢堡選單 (.ham) — RWD / 行動版會用,desktop 看不到就跳過 =====
async function clickHamburgerMenu(driver) {
    const clicked = await driver.executeScript(`
        var hams = document.querySelectorAll('.ham');
        for (var i = 0; i < hams.length; i++) {
            var el = hams[i];
            var r = el.getBoundingClientRect();
            // 不可見就跳過 (desktop 上 .ham 通常 display:none)
            if (r.width <= 0 || r.height <= 0) continue;
            var style = window.getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden') continue;
            el.scrollIntoView({block:'center'});
            el.click();
            return true;
        }
        return false;
    `);
    if (clicked) {
        console.log('  ✅ 已點漢堡選單 (.ham)');
        await driver.sleep(rand(600, 1000));
    } else {
        console.log('  ℹ️ 沒看到可見的 .ham (可能是 desktop 視窗,跳過)');
    }
    return clicked;
}

// ===== Step 2: 點「試用大隊」連結 (漢堡 menu / desktop 都通用) =====
//   策略:直接找文字 === "試用大隊" 且 href 有效的可見 <a>,點下去。
//   若是 accordion (子項要先展開 header 才出現),失敗時點一次「無 href 的同名元素」當展開動作,再重試。
async function clickTrialMenuItem(driver) {
    const CLICK_LINK_JS = `
        function visible(el) {
            var r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return false;
            var s = window.getComputedStyle(el);
            if (s.display === 'none' || s.visibility === 'hidden') return false;
            if (parseFloat(s.opacity) === 0) return false;
            return true;
        }
        var anchors = document.querySelectorAll('a[href]');
        var matches = [];
        for (var i = 0; i < anchors.length; i++) {
            var a = anchors[i];
            if ((a.textContent || '').trim() !== '試用大隊') continue;
            var href = a.getAttribute('href') || '';
            if (!href || href === '#' || href.indexOf('javascript:') === 0) continue;
            if (!visible(a)) continue;
            matches.push(a);
        }
        if (matches.length === 0) return { ok: false };
        // 多個就點最後一個 (desktop 隱藏的 menu 通常在前,漢堡展開後新出現的在後)
        var target = matches[matches.length - 1];
        target.scrollIntoView({block:'center'});
        target.click();
        return { ok: true, href: target.getAttribute('href'), n: matches.length };
    `;

    const TRY_EXPAND_JS = `
        function visible(el) {
            var r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return false;
            var s = window.getComputedStyle(el);
            if (s.display === 'none' || s.visibility === 'hidden') return false;
            return true;
        }
        // 找文字 = 試用大隊、子孫不多 (不是 container)、且不是 a[href] 的元素 → 當 accordion header 點
        var els = document.querySelectorAll('a, button, span, div, li, [role="button"]');
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if ((el.textContent || '').trim() !== '試用大隊') continue;
            if (el.querySelectorAll('*').length > 8) continue;
            if (!visible(el)) continue;
            // 已經是有效 link 的話,clickLink 那段會處理,這裡跳過
            if (el.tagName === 'A') {
                var href = el.getAttribute('href') || '';
                if (href && href !== '#' && href.indexOf('javascript:') !== 0) continue;
            }
            el.scrollIntoView({block:'center'});
            el.click();
            return true;
        }
        return false;
    `;

    for (let attempt = 0; attempt < 5; attempt++) {
        const r = await driver.executeScript(CLICK_LINK_JS);
        if (r && r.ok) {
            console.log(`  ✅ 點到「試用大隊」link → ${r.href} (共 ${r.n} 個候選)`);
            await driver.sleep(6000);
            for (let i = 0; i < 20; i++) {
                const rs = await driver.executeScript('return document.readyState;');
                if (rs === 'complete') break;
                await driver.sleep(500);
            }
            return true;
        }
        // link 還沒出現 → 試點同名 header 展開 accordion
        const expanded = await driver.executeScript(TRY_EXPAND_JS);
        console.log(`  · 第 ${attempt + 1} 次找不到 link${expanded ? ',已試點 header 展開' : ''}`);
        await driver.sleep(rand(600, 1000));
    }

    console.log('  ⚠️ 重試多次仍找不到可點的「試用大隊」連結');
    return false;
}

// ===== Step 3: 分段慢慢捲到底 (順便讓 lazy-load 圖載入 / 廣告 iframe 渲染) =====
async function scrollToBottom(driver) {
    let lastHeight = -1;
    let stableRounds = 0;
    for (let i = 0; i < 40; i++) {
        const result = await driver.executeScript(`
            var h = document.body.scrollHeight;
            var y = window.pageYOffset || document.documentElement.scrollTop;
            return { h: h, y: y, vh: window.innerHeight };
        `);
        // 每次往下捲約一個視窗 + 一點隨機 (人類味)
        const next = Math.min(result.h, result.y + result.vh * 0.85 + rand(-50, 50));
        await driver.executeScript('window.scrollTo({top: arguments[0], behavior: "smooth"});', next);
        await driver.sleep(rand(500, 900));

        if (next >= result.h - 5) {
            // 已到底 — 確認 scrollHeight 沒再變
            if (result.h === lastHeight) {
                stableRounds++;
                if (stableRounds >= 2) break;
            } else {
                stableRounds = 0;
            }
            lastHeight = result.h;
        }
    }
    console.log('  ✅ 已捲到頁面底部');
}

// ===== 用 Selenium 原生 API 進 GAM iframe 點擊廣告 (跨域 iframe 也有效) =====
async function clickGamIframeAd(driver) {
    const iframes = await driver.findElements({ css: 'iframe[id^="google_ads_iframe"]' });
    let clicked = false;

    for (const iframe of iframes) {
        try {
            await driver.switchTo().frame(iframe);
        } catch (_) {
            try { await driver.switchTo().defaultContent(); } catch (_) {}
            continue;
        }

        // 先試 JS (同域 friendly iframe)
        try {
            const ok = await driver.executeScript(`
                var links = document.querySelectorAll('a[href*="doubleclick"][href*="click"]');
                for (var i = 0; i < links.length; i++) {
                    var r = links[i].getBoundingClientRect();
                    if (r.width > 0 && r.height > 0) {
                        links[i].scrollIntoView({block:'center'});
                        links[i].click();
                        return true;
                    }
                }
                return false;
            `);
            if (ok) {
                console.log(`  ✅ GAM iframe (JS) 點到廣告`);
                await driver.switchTo().defaultContent();
                return true;
            }
        } catch (_) {
            // 跨域 iframe → 改用 Selenium native click
        }

        // JS 失敗或沒找到 → Selenium native click
        try {
            const links = await driver.findElements({ css: 'a[href*="doubleclick"]' });
            if (links.length > 0) {
                await driver.executeScript('arguments[0].scrollIntoView({block:"center"});', links[0]);
                await links[0].click();
                console.log(`  ✅ GAM iframe (Selenium) 點到廣告`);
                await driver.switchTo().defaultContent();
                return true;
            }
        } catch (_) {}

        try { await driver.switchTo().defaultContent(); } catch (_) {}
    }
    return false;
}

// ===== Step 4: 找側邊廣告並點擊 =====
//   優先順序: (1) 嚴格抓 Volvo  →  (2) 任何 img.img_ad / aw0  →  (3) 任何 GAM iframe
//   Google Ads 通常包在 iframe 裡 (可能多層 nested),需要遞迴搜尋。
//   strictVolvo: 預設 false (廣告輪播,Volvo 不保證會中);傳 true 才只點 Volvo
async function clickVolvoAd(driver, strictVolvo) {
    strictVolvo = !!strictVolvo;
    const FIND_AD_JS = `
        var STRICT = arguments[0];

        // 把候選元素的整條祖先鏈強制顯示 (對抗 display:none !important)
        function unhideAncestors(el) {
            var n = el;
            var fixedCount = 0;
            // 先對元素自己也修一次
            try {
                var ss = window.getComputedStyle(el);
                if (ss.display === 'none') { el.style.setProperty('display', 'block', 'important'); fixedCount++; }
                if (ss.visibility === 'hidden') el.style.setProperty('visibility', 'visible', 'important');
                if (parseFloat(ss.opacity) === 0) el.style.setProperty('opacity', '1', 'important');
            } catch(e) {}
            n = el.parentElement;
            while (n && n !== document.body && n !== document.documentElement) {
                try {
                    var s = window.getComputedStyle(n);
                    if (s.display === 'none') {
                        n.style.setProperty('display', 'block', 'important');
                        fixedCount++;
                    }
                    if (s.visibility === 'hidden') {
                        n.style.setProperty('visibility', 'visible', 'important');
                    }
                    if (parseFloat(s.opacity) === 0) {
                        n.style.setProperty('opacity', '1', 'important');
                    }
                    // pointer-events:none 也會擋點擊
                    if (s.pointerEvents === 'none') {
                        n.style.setProperty('pointer-events', 'auto', 'important');
                    }
                } catch(e) {}
                n = n.parentElement;
            }
            return fixedCount;
        }

        function tryClick(el, mode) {
            if (!el) return null;
            var fixed = unhideAncestors(el);
            try { el.scrollIntoView({block:'center'}); } catch(e) {}
            try {
                el.click();
                return mode + (fixed > 0 ? ('+unhid' + fixed) : '');
            } catch(e) { return null; }
        }

        // 1. 強匹配 Volvo
        var r = tryClick(document.querySelector('a[href*="volvocars"]'), 'volvo');
        if (r) return r;
        if (STRICT) return false;

        // 2. aw0
        r = tryClick(document.getElementById('aw0'), 'aw0');
        if (r) return r;

        // 3. img.img_ad 的 parent a
        //    先移除祖先鏈上的 ad-pc class（避免被父層 display:none 擋住）
        var imgs = document.querySelectorAll('img.img_ad');
        for (var i = 0; i < imgs.length; i++) {
            var adPc = imgs[i].closest('.ad-pc');
            if (adPc) adPc.classList.remove('ad-pc');
            var a = imgs[i].closest('a');
            if (a) {
                r = tryClick(a, 'img_ad');
                if (r) return r;
            }
        }

        // 4. 任何 GAM click link
        r = tryClick(document.querySelector('a[href*="doubleclick"], a[href*="googleads"]'), 'gam');
        if (r) return r;

        return false;
    `;

    const DUMP_JS = `
        var report = { url: location.href, viewport: window.innerWidth + 'x' + window.innerHeight };
        report.iframes = [];
        var iframes = document.querySelectorAll('iframe');
        for (var i = 0; i < iframes.length; i++) {
            var f = iframes[i];
            var r = f.getBoundingClientRect();
            if (r.width <= 1 && r.height <= 1) continue;
            report.iframes.push({
                id: f.id || '',
                src: (f.src || '').substring(0, 70),
                size: Math.round(r.width) + 'x' + Math.round(r.height)
            });
        }
        report.img_ads = document.querySelectorAll('img.img_ad').length;
        report.aw0 = !!document.getElementById('aw0');
        report.volvo_anchors = document.querySelectorAll('a[href*="volvocars"]').length;
        report.gam_anchors = document.querySelectorAll('a[href*="doubleclick"], a[href*="googleads"]').length;
        return report;
    `;

    // 先在主 document 試
    try {
        const ok = await driver.executeScript(FIND_AD_JS, strictVolvo);
        if (ok) {
            console.log(`  ✅ 主頁面點到廣告 (mode=${ok})`);
            return true;
        }
    } catch (e) {}

    // 遞迴掃 iframe (最多 3 層),邊掃邊收集 dump
    const dumps = [];
    async function tryFrames(depth, pathLabel) {
        if (depth > 3) return false;
        let frames;
        try {
            frames = await driver.findElements({ css: 'iframe, frame' });
        } catch (e) {
            return false;
        }
        for (let i = 0; i < frames.length; i++) {
            let entered = false;
            const label = `${pathLabel}/iframe[${i}]`;
            try {
                await driver.switchTo().frame(frames[i]);
                entered = true;
                try {
                    const d = await driver.executeScript(DUMP_JS);
                    dumps.push({ path: label, ...d });
                } catch (_) {}
                const ok = await driver.executeScript(FIND_AD_JS, strictVolvo);
                if (ok) {
                    console.log(`  ✅ 在 ${label} 點到廣告 (mode=${ok})`);
                    await driver.switchTo().defaultContent();
                    return true;
                }
                const nested = await tryFrames(depth + 1, label);
                if (nested) return true;
            } catch (e) {
                // iframe 跨域可能 throw,忽略
            } finally {
                if (entered) {
                    try { await driver.switchTo().parentFrame(); } catch (_) {}
                }
            }
        }
        return false;
    }

    // dump 主頁
    try {
        const top = await driver.executeScript(DUMP_JS);
        dumps.push({ path: 'top', ...top });
    } catch (e) {}

    const found = await tryFrames(0, 'top');
    try { await driver.switchTo().defaultContent(); } catch (e) {}
    if (!found) {
        console.log('  ⚠️ 所有 iframe 都找不到可點的廣告');
        console.log('  [診斷] 廣告位掃描結果:');
        dumps.forEach(d => {
            console.log(`    · ${d.path}: viewport=${d.viewport} iframes=${(d.iframes || []).length} img_ad=${d.img_ads} aw0=${d.aw0} volvo=${d.volvo_anchors} gam=${d.gam_anchors}`);
            (d.iframes || []).forEach(f => console.log(`        - iframe#${f.id} ${f.size} src=${f.src}`));
        });
    }
    return found;
}

// ===== 整套流程 =====
async function doFlow(driver, url) {
    console.log(`[${taskName}] Step 0: 縮小視窗以顯示漢堡選單`);
    await resizeWindow(driver, 500, 900);

    console.log(`[${taskName}] 前往: ${url}`);
    await navigateTo(driver, url);
    await driver.sleep(rand(1500, 2500));

    console.log(`[${taskName}] Step 1.5: 點漢堡選單 (.ham)`);
    await clickHamburgerMenu(driver);
    await driver.sleep(rand(500, 900));

    console.log(`[${taskName}] Step 2: 展開「試用大隊」menu`);
    const menuOk = await clickTrialMenuItem(driver);
    if (!menuOk) return 'no_menu';
    await driver.sleep(rand(1500, 2500));

    // 記下「試用大隊」子頁的 URL
    let trialUrl = '';
    try { trialUrl = await driver.getCurrentUrl(); } catch (e) {}
    console.log(`[${taskName}] Step 2.5: 試用大隊子頁 URL = ${trialUrl}`);

    console.log(`[${taskName}] Step 2.6: 放大視窗 + 重新載入子頁 (讓廣告 slot 以桌面尺寸載入)`);
    await resizeWindow(driver, 1366, 900);
    await driver.sleep(800);
    if (trialUrl && trialUrl.indexOf('http') === 0) {
        await navigateTo(driver, trialUrl);
        console.log(`[${taskName}] Step 2.7: 移除 .ad-pc + 呼叫 GAM refresh 補送廣告`);
        await refreshGamAds(driver);
        await driver.sleep(rand(3000, 5000));
    } else {
        console.log('  ⚠️ 取不到子頁 URL,只靠 resize (廣告可能仍是行動版規格)');
        await driver.sleep(rand(1500, 2500));
    }

    console.log(`[${taskName}] Step 3: 捲動到頁面底部`);
    await scrollToBottom(driver);
    await driver.sleep(rand(1000, 2000));

    console.log(`[${taskName}] Step 4: 點廣告`);
    let adOk = await clickVolvoAd(driver);
    if (!adOk) {
        console.log(`  ⚠️ clickVolvoAd 沒找到, 嘗試 GAM iframe 直擊...`);
        adOk = await clickGamIframeAd(driver);
    }
    if (!adOk) return 'no_ad';

    // 給新分頁一點時間打開 (target=_blank)
    await driver.sleep(rand(2000, 3500));
    return 'success';
}

// ===== 入口 =====
async function run(chromeInstance, params, fns) {
    const driver = chromeInstance?.driver;
    if (!driver) {
        console.error('⚠️ 需要 chromeInstance.driver');
        return;
    }

    const url = (params && typeof params.url === 'string' && params.url.trim())
        ? params.url.trim()
        : DEFAULT_URL;

    const repeat = Math.max(1, Number((params && params.repeat) || 1));

    const stats = { total: repeat, success: 0, no_menu: 0, no_ad: 0, errors: 0 };

    for (let i = 0; i < repeat; i++) {
        console.log(`[${taskName}] ===== Round (${i + 1}/${repeat}) =====`);
        try {
            const result = await doFlow(driver, url);
            if (result === 'success') stats.success++;
            else if (result === 'no_menu') stats.no_menu++;
            else if (result === 'no_ad') stats.no_ad++;
            else stats.errors++;
        } catch (err) {
            console.error(`  ❌ Round ${i + 1} 失敗:`, err.message);
            stats.errors++;
        }

        if (i < repeat - 1) {
            const delay = rand(8000, 15000);
            console.log(`[${taskName}] 等待 ${(delay / 1000).toFixed(1)}s 進入下一輪...`);
            await driver.sleep(delay);
        }
    }

    console.log(`[${taskName}] 完成！成功 ${stats.success} / 找不到menu ${stats.no_menu} / 找不到廣告 ${stats.no_ad} / 失敗 ${stats.errors}`);
    return stats;
}

module.exports = run;
