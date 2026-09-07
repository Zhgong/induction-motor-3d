const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { MotorResponsive } = require('../responsive_manager.js');
const { MotorOscilloscope } = require('../oscilloscope.js');

describe('📱 移动端与平板响应式布局 TDD 单元测试套件', () => {

    it('1. 视口断点分类器断言：手机、平板、桌面端模式判定', () => {
        // iPhone SE / iPhone 14
        const mobileRes = MotorResponsive.classifyViewport(390, 844);
        assert.equal(mobileRes.mode, 'mobile', '390px 必须判定为 mobile 模式');
        assert.equal(mobileRes.isCompact, true, '手机端 isCompact 必须为 true');

        // iPad Air / iPad Mini
        const tabletRes = MotorResponsive.classifyViewport(820, 1180);
        assert.equal(tabletRes.mode, 'tablet', '820px 必须判定为 tablet 模式');
        assert.equal(tabletRes.isCompact, false, '平板端 isCompact 为 false');

        // Desktop
        const desktopRes = MotorResponsive.classifyViewport(1440, 900);
        assert.equal(desktopRes.mode, 'desktop', '1440px 必须判定为 desktop 模式');
        assert.equal(desktopRes.isCompact, false, '桌面端 isCompact 为 false');
    });

    it('2. 移动端按钮文案精简与状态语义映射断言', () => {
        // 桌面端（宽版文案）
        assert.equal(
            MotorResponsive.getButtonLabel('pause', { isPaused: false, isCompact: false }),
            '⏸️ 暂停动画 (定格观察瞬时物理矢量)'
        );
        assert.equal(
            MotorResponsive.getButtonLabel('speed', { timeScale: 1.0, isCompact: false }),
            '⏱️ 切换 0.2x 慢放观察 (细看磁力线切割)'
        );

        // 移动端（短小精炼文案，防止多行折叠遮挡 3D 舞台）
        assert.equal(
            MotorResponsive.getButtonLabel('pause', { isPaused: false, isCompact: true }),
            '⏸️ 暂停'
        );
        assert.equal(
            MotorResponsive.getButtonLabel('pause', { isPaused: true, isCompact: true }),
            '▶️ 继续'
        );
        assert.equal(
            MotorResponsive.getButtonLabel('speed', { timeScale: 1.0, isCompact: true }),
            '⏱️ 0.2x'
        );
        assert.equal(
            MotorResponsive.getButtonLabel('speed', { timeScale: 0.2, isCompact: true }),
            '⏱️ 1.0x'
        );
        assert.equal(
            MotorResponsive.getButtonLabel('explode', { isExploded: false, isCompact: true }),
            '💥 爆炸图'
        );
        assert.equal(
            MotorResponsive.getButtonLabel('assembly', { isVisible: true, isCompact: true }),
            '🧩 装配'
        );
        assert.equal(
            MotorResponsive.getButtonLabel('oscilloscope', { isVisible: true, isCompact: true }),
            '📈 示波器'
        );
    });

    it('3. 示波器流式任意容器宽度 (240px ~ 480px) 动态计算断言', () => {
        // 手机窄屏抽屉中示波器可能只有 280px
        const narrowLayout = MotorOscilloscope.calculateTrackLayout({
            width: 280,
            height: 150,
            mode: 'split'
        });
        assert.ok(narrowLayout.speedTrack, '必须有 speedTrack');
        assert.ok(narrowLayout.dynamicsTrack, '必须有 dynamicsTrack');
        assert.ok(
            narrowLayout.speedTrack.bottom < narrowLayout.dynamicsTrack.top,
            '窄屏分轨下两轨必须依然物理隔离'
        );

        // 窄屏 Kloss 模式自适应宽度断言
        const klossLayout = MotorOscilloscope.calculateTrackLayout({
            width: 280,
            height: 150,
            mode: 'kloss'
        });
        assert.equal(klossLayout.mode, 'kloss');
        assert.ok(klossLayout.width > 200, `Kloss 视窗在 280px 下宽度应 > 200px (当前: ${klossLayout.width})`);
        assert.ok(klossLayout.right <= 280, 'Kloss 曲线右边缘不得超出容器宽度');
    });

    it('4. 手机窄屏面板互斥抽屉开闭状态决断断言', () => {
        // 手机屏幕下如果打开了示波器，装配面板应自动折叠关闭，杜绝同屏挤爆
        const plan1 = MotorResponsive.resolveMobilePanelState({
            currentOpen: 'assembly',
            targetToToggle: 'oscilloscope',
            isCompact: true
        });
        assert.equal(plan1.assembly, false, '打开示波器时装配面板必须关闭');
        assert.equal(plan1.oscilloscope, true, '示波器必须开启');

        // 如果点击已经开启的面板，则执行收起
        const plan2 = MotorResponsive.resolveMobilePanelState({
            currentOpen: 'oscilloscope',
            targetToToggle: 'oscilloscope',
            isCompact: true
        });
        assert.equal(plan2.oscilloscope, false, '再次点击应收起示波器');
    });

});
