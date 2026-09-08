const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer-core');

describe('🌐 真实浏览器端到端 (E2E) 与 DOM 胶水层集成测试', () => {
    let server;
    let browser;
    let port;
    const errors = [];

    before(async () => {
        // 1. 启动轻量静态测试服务器
        server = http.createServer((req, res) => {
            let reqPath = req.url.split('?')[0];
            if (reqPath === '/favicon.ico') {
                res.writeHead(204);
                res.end();
                return;
            }
            if (reqPath === '/') reqPath = '/index.html';
            const filePath = path.join(__dirname, '..', reqPath);

            if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
                const ext = path.extname(filePath);
                const mimeMap = {
                    '.html': 'text/html; charset=utf-8',
                    '.js': 'application/javascript; charset=utf-8',
                    '.css': 'text/css; charset=utf-8',
                    '.png': 'image/png'
                };
                res.writeHead(200, { 'Content-Type': mimeMap[ext] || 'application/octet-stream' });
                fs.createReadStream(filePath).pipe(res);
            } else {
                res.writeHead(404);
                res.end('Not found');
            }
        });

        await new Promise(resolve => server.listen(0, '127.0.0.1', () => {
            port = server.address().port;
            resolve();
        }));

        // 2. 启动真实本地 Chrome 无头浏览器
        const chromePath = process.env.CHROME_PATH || [
            '/usr/bin/google-chrome',
            '/usr/bin/chromium-browser',
            '/usr/bin/chromium'
        ].find(p => fs.existsSync(p));

        if (!chromePath) {
            console.warn('⚠️ 未找到系统 Chrome 可执行文件，跳过浏览器端集成测试');
            return;
        }

        browser = await puppeteer.launch({
            executablePath: chromePath,
            headless: true,
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--use-gl=swiftshader',
                '--enable-unsafe-swiftshader'
            ]
        });
    });

    after(async () => {
        if (browser) await browser.close();
        if (server) await new Promise(resolve => server.close(resolve));
    });

    it('1. 页面加载零未捕获异常：杜绝 isExploded 等全局变量未定义导致脚本中断', async (t) => {
        if (!browser) {
            t.skip('未检测到 Chrome，跳过浏览器 E2E 测试');
            return;
        }
        const page = await browser.newPage();
        const pageErrors = [];
        const consoleErrors = [];

        page.on('pageerror', err => {
            pageErrors.push(err.toString());
        });

        page.on('console', msg => {
            if (msg.type() === 'error') {
                consoleErrors.push(msg.text());
            }
        });

        await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
        // 等待 800ms 确保脚本与 3D 动画主循环 animate() 稳定执行
        await new Promise(r => setTimeout(r, 800));

        await page.close();

        assert.deepEqual(
            pageErrors,
            [],
            `页面存在未捕获异常: ${pageErrors.join(', ')}`
        );
        assert.deepEqual(
            consoleErrors,
            [],
            `控制台出现错误日志: ${consoleErrors.join(', ')}`
        );
    });

    it('2. Three.js 场景与渲染器初始化校验：Canvas 成功挂载且 animate 主循环保持运转', async (t) => {
        if (!browser) {
            t.skip('未检测到 Chrome，跳过浏览器 E2E 测试');
            return;
        }
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
        await new Promise(r => setTimeout(r, 500));

        // 检查全局变量与 DOM 结构
        const state = await page.evaluate(() => {
            const canvas = document.querySelector('#canvas-container canvas');
            const versionBadge = document.getElementById('app-version-display');
            return {
                hasCanvas: !!canvas,
                canvasWidth: canvas ? canvas.width : 0,
                canvasHeight: canvas ? canvas.height : 0,
                physicsLoaded: typeof window.physics !== 'undefined',
                vfdLoaded: typeof window.vfdController !== 'undefined',
                oscilloscopeLoaded: typeof window.motorOscilloscope !== 'undefined',
                assemblyLoaded: typeof window.assemblyManager !== 'undefined',
                rotorRpm: window.physics ? window.physics.state.rotorRpm : null,
                activeFrequency: window.physics ? window.physics.state.activeFrequency : null,
                versionBadgeText: versionBadge ? versionBadge.innerText.trim() : null,
                appVersionGlobal: window.APP_VERSION || null
            };
        });

        await page.close();

        assert.equal(state.hasCanvas, true, 'Three.js WebGL canvas 必须挂载到 #canvas-container');
        assert.ok(state.canvasWidth > 0, 'Canvas 宽度应大于 0');
        assert.ok(state.canvasHeight > 0, 'Canvas 高度应大于 0');
        assert.equal(state.physicsLoaded, true, 'window.physics 必须已初始化');
        assert.equal(state.vfdLoaded, true, 'window.vfdController 必须已初始化');
        assert.equal(state.oscilloscopeLoaded, true, 'window.motorOscilloscope 必须已初始化');
        assert.equal(state.assemblyLoaded, true, 'window.assemblyManager 必须已初始化');
        assert.equal(state.versionBadgeText, 'v1.2.0', '页面标题版本徽章应显示为 v1.2.0');
        assert.equal(state.appVersionGlobal, '1.2.0', 'window.APP_VERSION 必须为 1.2.0');
        assert.ok(state.rotorRpm > 1000, `转子稳态转速 (${state.rotorRpm} RPM) 必须大于 1000 RPM`);
    });

    it('3. 响应式布局与爆炸分解按钮互斥联动：验证 applyResponsiveLayout 动态执行无崩溃', async (t) => {
        if (!browser) {
            t.skip('未检测到 Chrome，跳过浏览器 E2E 测试');
            return;
        }
        const page = await browser.newPage();
        await page.setViewport({ width: 375, height: 667 }); // 模拟 iPhone 手机窄屏
        await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
        await new Promise(r => setTimeout(r, 400));

        const res = await page.evaluate(() => {
            const btn = document.getElementById('btn-explode-toggle');
            const hud = document.getElementById('hud-panel');
            const btnToggleHud = document.getElementById('btn-toggle-hud');
            const initialCollapsed = hud.classList.contains('mobile-collapsed');
            const initialHeight = hud.offsetHeight;

            // 模拟点击展开 HUD
            if (btnToggleHud) btnToggleHud.click();
            const expanded = !hud.classList.contains('mobile-collapsed');
            const expandedHeight = hud.offsetHeight;

            // 模拟点击再次收起
            if (btnToggleHud) btnToggleHud.click();
            const closedAgain = hud.classList.contains('mobile-collapsed');

            const cameraPos = window.threeCamera ? {
                x: window.threeCamera.position.x,
                y: window.threeCamera.position.y,
                z: window.threeCamera.position.z
            } : null;

            return {
                explodeButtonText: btn ? btn.innerText.trim() : '',
                initialCollapsed,
                initialHeight,
                expanded,
                expandedHeight,
                closedAgain,
                cameraPos
            };
        });

        await page.close();

        assert.ok(
            res.explodeButtonText.includes('爆炸图') || res.explodeButtonText.includes('爆炸分解'),
            `手机端爆炸图按钮应为精简文案，实际为: "${res.explodeButtonText}"`
        );
        assert.equal(res.initialCollapsed, true, '手机端首屏进入时 HUD 面板应默认折叠为紧凑顶栏');
        assert.ok(res.initialHeight <= 50, `首屏折叠高度应 <= 50px，实际为: ${res.initialHeight}px`);
        assert.equal(res.expanded, true, '点击展开按钮后 HUD 面板应成功展开');
        assert.ok(res.expandedHeight > 200, `展开后高度应大于 200px，实际为: ${res.expandedHeight}px`);
        assert.equal(res.closedAgain, true, '再次点击后应能重新折叠');
        assert.ok(res.cameraPos, 'window.threeCamera 必须存在');
        assert.ok(res.cameraPos.z > 15.0, `手机端相机视距 Z 应后退拉远以容纳全貌 (当前: ${res.cameraPos.z})`);
    });

    it('4. iPad Mini 平板视口与横竖屏旋转适配：验证 3D 电机全貌呈现与双向旋转无遮挡', async (t) => {
        if (!browser) {
            t.skip('未检测到 Chrome，跳过浏览器 E2E 测试');
            return;
        }
        const page = await browser.newPage();
        // 1. 模拟 iPad Mini 竖屏启动 (768x1024)
        await page.setViewport({ width: 768, height: 1024, deviceScaleFactor: 2 });
        await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
        await new Promise(r => setTimeout(r, 400));

        const portraitState = await page.evaluate(() => {
            const hud = document.getElementById('hud-panel');
            const assembly = document.getElementById('assembly-panel');
            const scope = document.getElementById('oscilloscope-panel');
            const cameraZ = window.threeCamera ? window.threeCamera.position.z : 0;
            return {
                hudCollapsed: hud.classList.contains('mobile-collapsed'),
                assemblyCollapsed: assembly.classList.contains('collapsed'),
                scopeCollapsed: scope.classList.contains('collapsed'),
                cameraZ
            };
        });

        assert.equal(portraitState.hudCollapsed, true, 'iPad Mini 竖屏启动时 HUD 必须折叠，保障 3D 舞台居中');
        assert.equal(portraitState.assemblyCollapsed, true, 'iPad Mini 竖屏启动时装配面板必须折叠');
        assert.equal(portraitState.scopeCollapsed, true, 'iPad Mini 竖屏启动时示波器必须折叠');
        assert.ok(portraitState.cameraZ >= 15.0, `iPad Mini 竖屏相机视距 Z 应后退 (当前: ${portraitState.cameraZ})`);

        // 2. 模拟旋转至 iPad Mini 横屏 (1024x768)
        await page.setViewport({ width: 1024, height: 768, deviceScaleFactor: 2 });
        await new Promise(r => setTimeout(r, 400));

        const landscapeState = await page.evaluate(() => {
            const cameraZ = window.threeCamera ? window.threeCamera.position.z : 0;
            return {
                cameraZ
            };
        });

        assert.ok(landscapeState.cameraZ < portraitState.cameraZ, `横屏后相机视距 Z (${landscapeState.cameraZ}) 应比竖屏 (${portraitState.cameraZ}) 更靠近电机`);

        // 3. 再次旋转回竖屏 (768x1024)
        await page.setViewport({ width: 768, height: 1024, deviceScaleFactor: 2 });
        await new Promise(r => setTimeout(r, 400));

        const rotatedBackState = await page.evaluate(() => {
            return {
                cameraZ: window.threeCamera ? window.threeCamera.position.z : 0
            };
        });

        assert.ok(rotatedBackState.cameraZ >= 15.0, `旋转回竖屏后相机视距 Z 应重新拉远至全貌位置 (当前: ${rotatedBackState.cameraZ})`);

        await page.close();
    });
});
