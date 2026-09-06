const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const MotorPhysics = require('../physics.js');

describe('导条感应电流微粒流速与方向物理计算单元测试套件', () => {

    it('1. 极性对流判定：N极与S极切割区必须产生严格相反的轴向流动方向', () => {
        // N 极正对导条 (相对相位角 0 rad -> cos(0) = 1.0 > 0)
        const flowN = MotorPhysics.calculateParticleFlowProgress({
            currentProgress: 0.5,
            relativePhase: 0.0,
            current: 4.5,
            dt: 0.05,
            timeScale: 1.0,
            isPaused: false
        });

        // S 极正对导条 (相对相位角 Math.PI rad -> cos(PI) = -1.0 < 0)
        const flowS = MotorPhysics.calculateParticleFlowProgress({
            currentProgress: 0.5,
            relativePhase: Math.PI,
            current: 4.5,
            dt: 0.05,
            timeScale: 1.0,
            isPaused: false
        });

        assert.equal(flowN.currentDir, 1, 'N极切割区电流方向应为正向 (+1)');
        assert.equal(flowS.currentDir, -1, 'S极切割区电流方向应为反向 (-1)');
        assert.ok(flowN.deltaProgress > 0, 'N极区域微粒应向上位移');
        assert.ok(flowS.deltaProgress < 0, 'S极区域微粒应向下位移');
    });

    it('2. 磁密余弦强度调制：强切割中心流速最大，磁场中性面处流动近乎停滞', () => {
        // 峰值切割区 (相对相位 0)
        const peakFlow = MotorPhysics.calculateParticleFlowProgress({
            currentProgress: 0.5,
            relativePhase: 0.0,
            current: 4.5,
            dt: 0.05,
            timeScale: 1.0
        });

        // 磁场中性面 (相对相位 PI / 2 -> cos = 0)
        const neutralFlow = MotorPhysics.calculateParticleFlowProgress({
            currentProgress: 0.5,
            relativePhase: Math.PI / 2,
            current: 4.5,
            dt: 0.05,
            timeScale: 1.0
        });

        assert.ok(
            Math.abs(peakFlow.speed) > Math.abs(neutralFlow.speed) * 8,
            `峰值区速度 (${peakFlow.speed}) 必须显著大于中性区速度 (${neutralFlow.speed})`
        );
        assert.ok(
            Math.abs(neutralFlow.speed) < 0.05,
            `中性面处速度 (${neutralFlow.speed}) 应接近零静止`
        );
    });

    it('3. 时间缩放系数严格响应：0.2x 慢放模式下位移增量必须严格为 1.0x 正常模式的 1/5', () => {
        const normalStep = MotorPhysics.calculateParticleFlowProgress({
            currentProgress: 0.3,
            relativePhase: 0.0,
            current: 4.5,
            dt: 0.02,
            timeScale: 1.0
        });

        const slowStep = MotorPhysics.calculateParticleFlowProgress({
            currentProgress: 0.3,
            relativePhase: 0.0,
            current: 4.5,
            dt: 0.02,
            timeScale: 0.2
        });

        const ratio = slowStep.deltaProgress / normalStep.deltaProgress;
        assert.ok(
            Math.abs(ratio - 0.2) < 1e-4,
            `0.2x 慢放模式比例 (${ratio}) 必须精准为 0.2`
        );
    });

    it('4. 视觉穿行周期标定：1.0x 正常工况下微粒全行程穿行时间应在 1.5s ~ 2.5s 人眼舒适区', () => {
        let progress = 0.0;
        const dt = 0.016; // 60 FPS
        let steps = 0;

        // 模拟峰值导条上穿行一个全周期 (progress 从 0 到 1.0)
        while (progress < 1.0 && steps < 300) {
            const res = MotorPhysics.calculateParticleFlowProgress({
                currentProgress: progress,
                relativePhase: 0.0,
                current: 4.5,
                dt: dt,
                timeScale: 1.0
            });
            progress += res.deltaProgress;
            steps++;
        }

        const totalTime = steps * dt;
        assert.ok(
            totalTime >= 1.4 && totalTime <= 2.6,
            `单次全行程穿行时间应在 1.5s~2.5s 区间以保证人眼能分辨流动，实际为: ${totalTime.toFixed(2)}s`
        );
    });

    it('5. 动画暂停守恒：isPaused 为 true 时微粒位移增量严格为 0', () => {
        const pausedStep = MotorPhysics.calculateParticleFlowProgress({
            currentProgress: 0.42,
            relativePhase: 0.0,
            current: 4.5,
            dt: 0.05,
            timeScale: 1.0,
            isPaused: true
        });

        assert.equal(pausedStep.deltaProgress, 0);
        assert.equal(pausedStep.nextProgress, 0.42);
    });
});
