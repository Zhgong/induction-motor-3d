const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    calculateMotorOperatingState,
    calculateVFDVisualOmega,
    calculateExplodedOffsets,
    stepMotorElectromechanicalDynamics
} = require('../physics.js');

describe('异步电机变频调速与同轴爆炸分解视图单元测试套件', () => {

    it('1. 同轴爆炸分解几何不变量断言：所有部件仅沿垂直回转 Y 轴展开，X 与 Z 绝对为 0 (杜绝旋转错位)', () => {
        // 在 t = 0 (装配态)、t = 0.5 (半展开)、t = 1.0 (完全展开) 下全面断言
        for (const t of [0.0, 0.5, 1.0]) {
            const offsets = calculateExplodedOffsets(t);
            for (const [partId, [dx, dy, dz]] of Object.entries(offsets)) {
                assert.equal(
                    dx, 0,
                    `部件 [${partId}] 在展开进度 t=${t} 时 X 轴偏移量必须严格为 0，防止偏心甩动！实际为 ${dx}`
                );
                assert.equal(
                    dz, 0,
                    `部件 [${partId}] 在展开进度 t=${t} 时 Z 轴偏移量必须严格为 0，防止偏心甩动！实际为 ${dz}`
                );
            }
        }
    });

    it('2. 沿 Y 轴同心分层展开空间隔离断言：定子下滑、鼠笼上滑、罗盘大幅抬升', () => {
        const full = calculateExplodedOffsets(1.0);

        // 罗盘位于最顶层 (+Y > 4.5)
        assert.ok(full.slipDial[1] > 4.5, '顶部转差罗盘抬升高度应大于 4.5');

        // 鼠笼结构向上滑出 (+Y 在 2.0 ~ 4.0 之间)
        assert.ok(
            full.squirrelCage[1] >= 2.0 && full.squirrelCage[1] <= 4.0,
            '鼠笼结构应向上滑出暴露气隙 (2.0 <= Y <= 4.0)'
        );

        // 定子外壳向下滑脱 (-Y < -2.5)
        assert.ok(full.stator[1] < -2.5, '定子机座应沿 -Y 向下滑脱');

        // 定子与鼠笼之间的轴向间距拉开大于 5.0
        const separationY = full.squirrelCage[1] - full.stator[1];
        assert.ok(
            separationY >= 5.0,
            `鼠笼与定子轴向分解净间隙 (${separationY.toFixed(2)}) 必须大于 5.0，彻底消除内部遮挡`
        );
    });

    it('3. 机电暂态加速动力学断言：频率从 25Hz 跃阶至 50Hz 瞬间，转差率与电流激增，转子平滑加速直至稳定', () => {
        // 初始稳态处于 25Hz (ns = 750 RPM, n = 725 RPM, s = 3.3%)
        let dynState = {
            frequency: 50.0, // 频率跃阶设定为 50Hz (ns 变为 1500 RPM)
            rotorRpm: 725.0  // 机械转子瞬间因惯性保持原速 725 RPM
        };

        // 1. 瞬态冲击判定 (dt = 0.001s 刚跃阶瞬间)
        const stepInit = stepMotorElectromechanicalDynamics(dynState, 0.001);
        
        // 瞬时转差率激增至约 51.7%
        assert.ok(
            stepInit.slip > 0.45 && stepInit.slip < 0.60,
            `频率跃阶瞬间转差率必须暴增 (约 50%)，实际为 ${(stepInit.slip * 100).toFixed(1)}%`
        );

        // 瞬时电流与电磁转矩产生剧烈加速推力 (远超额定 18.8 N·m)
        assert.ok(
            stepInit.torque > 30.0,
            `瞬时加速电磁转矩 (${stepInit.torque} N·m) 必须显著大于额定阻力矩 (18 N·m)`
        );
        assert.ok(
            stepInit.current > 15.0,
            `瞬时起动感应电流 (${stepInit.current} A) 必须产生物理浪涌大电流`
        );

        // 2. 模拟经过 1.5 秒机电动力学持续积分加速过程
        const totalSimTime = 1.8;
        const dt = 0.02;
        const steps = Math.round(totalSimTime / dt);
        let prevRpm = 725.0;

        for (let i = 0; i < steps; i++) {
            dynState = stepMotorElectromechanicalDynamics(dynState, dt);
            // 验证转子转速在加速过程中单调上升
            assert.ok(
                dynState.rotorRpm >= prevRpm,
                `转子转速在加速过程中应单调递增：prev=${prevRpm}, current=${dynState.rotorRpm}`
            );
            prevRpm = dynState.rotorRpm;
        }

        // 3. 最终收敛状态断言：转子顺利加速至额定 1450 RPM 附近，转差率平滑回落至稳态 3.3% 附近
        assert.ok(
            Math.abs(dynState.rotorRpm - 1450) <= 25,
            `经过加速追赶后转子速度 (${dynState.rotorRpm} RPM) 必须收敛在 50Hz 额定速度 (1450 RPM) 附近`
        );
        assert.ok(
            dynState.slip >= 0.02 && dynState.slip <= 0.05,
            `最终转差率 (${dynState.slipPercent}) 必须平滑回落至正常运转区间 (2% ~ 5%)`
        );
        assert.equal(dynState.isTransient, false, '转矩平衡后应退出暂态加速状态');
    });

    it('4. 机电暂态减速动力学断言：频率从 50Hz 突降至 25Hz 时，转子平缓减速收敛至 725 RPM', () => {
        let dynState = {
            frequency: 25.0, // 目标频率 25Hz (ns = 750 RPM)
            rotorRpm: 1450.0 // 初始转子处于高速 1450 RPM
        };

        // 积分减速过程
        for (let i = 0; i < 80; i++) {
            dynState = stepMotorElectromechanicalDynamics(dynState, 0.025);
        }

        // 最终必须平稳减速并收敛于 725 RPM 附近
        assert.ok(
            Math.abs(dynState.rotorRpm - 725) <= 25,
            `减速后转子速度 (${dynState.rotorRpm} RPM) 必须收敛至 25Hz 对应低速稳态 (725 RPM)`
        );
    });

});
