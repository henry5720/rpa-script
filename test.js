const { Builder } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const { spawn } = require('child_process');
const path = require('path');
const run = require('./babyhome');

const TARGET_URL = 'https://www.mombaby.com.tw/channel/testers';
const CHROMEDRIVER = '/home/henry/.cache/selenium/chromedriver/linux64/149.0.7827.155/chromedriver';
const CHROME_BIN = '/snap/bin/chromium';

async function startChromedriver() {
    const proc = spawn(CHROMEDRIVER, ['--port=9515', '--verbose'], {
        stdio: ['ignore', 'pipe', 'pipe']
    });

    // Wait for it to be ready
    for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 500));
        try {
            const res = await fetch('http://localhost:9515/status');
            if (res.ok) {
                console.log('✅ chromedriver 已就緒 (port 9515)');
                return proc;
            }
        } catch (_) {}
    }
    throw new Error('chromedriver 啟動失敗');
}

async function main() {
    // Reuse existing Chrome if already on 9222
    let reuseExisting = false;
    try {
        const res = await fetch('http://localhost:9222/json/version');
        reuseExisting = res.ok;
    } catch (_) {}

    let chromeProc = null;
    let driver;

    if (reuseExisting) {
        console.log('✅ 使用已執行的 Chrome (port 9222)');

        const opts = new chrome.Options();
        opts.addArguments(`--remote-debugging-port=9222`);

        // For connecting to existing, we need to tell chromedriver to reuse
        // Instead, use the existing session directly via CDP approach.
        // Actually, let's just launch chromedriver and have it use the existing Chrome.
    }

    // Kill any existing chromedriver
    try { process.kill(require('child_process').execSync('pgrep -f chromedriver', {encoding:'utf8'}).trim()); } catch(_){}

    // Start chromedriver
    const cdProc = spawn(CHROMEDRIVER, ['--port=9515'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, CHROME_BIN: CHROME_BIN }
    });
    cdProc.stderr.on('data', d => process.stderr.write(d));

    // Wait for chromedriver to be ready
    let ready = false;
    for (let i = 0; i < 30; i++) {
        await new Promise(r => setTimeout(r, 1000));
        try {
            const res = await fetch('http://localhost:9515/status');
            if (res.ok) { ready = true; break; }
        } catch (_) {}
    }
    if (!ready) throw new Error('chromedriver 啟動失敗');
    console.log('✅ chromedriver 已就緒');

    const opts = new chrome.Options();
    opts.setChromeBinaryPath(CHROME_BIN);
    opts.addArguments('--no-sandbox', '--disable-dev-shm-usage',
        '--disable-gpu', '--window-size=1366,900');

    const service = new chrome.ServiceBuilder();
    // Hack: set the driver path via env variable
    process.env.SELENIUM_CHROMEDRIVER = CHROMEDRIVER;

    driver = await new Builder()
        .forBrowser('chrome')
        .usingServer('http://localhost:9515')
        .setChromeOptions(opts)
        .build();

    const chromeInstance = { driver };
    const params = { url: TARGET_URL, repeat: 1 };

    try {
        console.log(`📍 測試網址: ${TARGET_URL}\n`);
        const stats = await run(chromeInstance, params, {});
        console.log(`\n📊 最終結果:`, JSON.stringify(stats, null, 2));
    } catch (err) {
        console.error('❌ 測試失敗:', err.message);
    } finally {
        await driver.quit();
        cdProc.kill();
    }
}

main().catch(err => {
    console.error('❌ 嚴重錯誤:', err);
    process.exit(1);
});
