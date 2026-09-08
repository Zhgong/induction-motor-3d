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

        // iPad Mini / iPad Air 竖屏 (768x1024 / 820x1180): 竖向窄屏下启用紧凑专注模式，防止侧边栏挤爆 3D 舞台
        const portraitTabletRes = MotorResponsive.classifyViewport(768, 1024);
        assert.equal(portraitTabletRes.mode, 'tablet', '768px 必须判定为 tablet 模式');
        assert.equal(portraitTabletRes.isCompact, true, '平板竖屏 isCompact 必须为 true');
        assert.equal(portraitTabletRes.isPortrait, true, '平板竖屏 isPortrait 必须为 true');

        // iPad Mini / iPad Air 横屏 (1024x768): 宽屏下允许展开侧边栏
        const landscapeTabletRes = MotorResponsive.classifyViewport(1024, 768);
        assert.equal(landscapeTabletRes.mode, 'tablet', '1024px 必须判定为 tablet 模式');
        assert.equal(landscapeTabletRes.isCompact, false, '平板横屏 isCompact 必须为 false');
        assert.equal(landscapeTabletRes.isPortrait, false, '平板横屏 isPortrait 必须为 false');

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

    it('5. 手机与平板 3D 摄像机视距自适应断言：窄屏自动后退拉远以展现全貌', () => {
        // 1. 窄屏手机 (iPhone 12 Pro: 390x844)
        const mobilePose = MotorResponsive.getOptimalCameraPose(390, 844);
        assert.ok(mobilePose.scaleFactor >= 1.35, `手机端缩放倍率应 >= 1.35，实际为: ${mobilePose.scaleFactor}`);
        assert.ok(mobilePose.position[1] > 11.0, `手机端相机 Y 轴应高于 11.0，实际为: ${mobilePose.position[1]}`);
        assert.ok(mobilePose.position[2] > 16.0, `手机端相机 Z 轴视距应后退拉远超过 16.0，实际为: ${mobilePose.position[2]}`);

        // 2. 平板竖屏 (iPad Mini: 768x1024 / iPad Air: 820x1180)
        const tabletPortraitPose = MotorResponsive.getOptimalCameraPose(768, 1024);
        assert.ok(tabletPortraitPose.scaleFactor >= 1.25, `iPad Mini 竖屏缩放倍率应 >= 1.25，实际为: ${tabletPortraitPose.scaleFactor}`);
        assert.ok(tabletPortraitPose.position[2] > 14.5, `iPad Mini 竖屏视距应后退拉远超过 14.5，实际为: ${tabletPortraitPose.position[2]}`);

        // 3. 平板横屏 (iPad Mini / Air 横屏: 1024x768)
        const tabletLandscapePose = MotorResponsive.getOptimalCameraPose(1024, 768);
        assert.ok(tabletLandscapePose.scaleFactor <= 1.10, `平板横屏缩放倍率应接近基准 <= 1.10，实际为: ${tabletLandscapePose.scaleFactor}`);
        assert.ok(tabletLandscapePose.position[2] < 13.5, `平板横屏视距应回缩靠近 < 13.5，实际为: ${tabletLandscapePose.position[2]}`);

        // 4. 桌面宽屏 (Desktop: 1440x900)
        const desktopPose = MotorResponsive.getOptimalCameraPose(1440, 900);
        assert.equal(desktopPose.scaleFactor, 1.0, '桌面端缩放倍率应为基准 1.0');
        assert.deepEqual(desktopPose.position, [0, 8.5, 12], '桌面端保持基准摄像机坐标 [0, 8.5, 12]');
    });

});
