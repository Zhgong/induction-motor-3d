const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    calculateMotorOperatingState,
    calculateVFDVisualOmega,
    calculateExplodedOffsets,
    stepMotorElectromechanicalDynamics,
    stepVFDRamp,
    formatSlipDisplay
} = require('../physics.js');

describe('变频器加减速斜坡与防排版重叠物理单元测试套件', () => {

    it('1. VFD 加速斜坡发生器：频率从 15Hz 升至 60Hz 必须单调平滑递增，并在约 3.75 秒内准确到达', () => {
        let f = 15.0;
        const target = 60.0;
        const accRate = 12.0; // 12 Hz/s
        const dt = 0.05; // 50ms 一帧
        const expectedSeconds = (60.0 - 15.0) / accRate; // 3.75s

        let prevF = f;
        let stepsTaken = 0;

        for (let i = 0; i < 200; i++) {
            f = stepVFDRamp(f, target, dt, accRate, 10.0);
            if (f < target) {
                assert.ok(f > prevF, `加速过程中频率必须单调递增：prev=${prevF}, current=${f}`);
                stepsTaken++;
            } else {
                assert.equal(f, target, '达到目标频率后应严格恒定为目标值');
                break;
            }
            prevF = f;
        }

        const actualSeconds = stepsTaken * dt;
        assert.ok(
            Math.abs(actualSeconds - expectedSeconds) <= 0.1,
            `加速时间实际为 ${actualSeconds.toFixed(2)}s，应接近理论值 ${expectedSeconds.toFixed(2)}s`
        );
    });

    it('2. VFD 减速斜坡发生器：频率从 60Hz 降至 15Hz 必须单调平滑递减，并在约 4.5 秒内平稳收敛', () => {
        let f = 60.0;
        const target = 15.0;
        const decRate = 10.0; // 10 Hz/s
        const dt = 0.05;
        const expectedSeconds = (60.0 - 15.0) / decRate; // 4.5s
        let prevF = f;
        let stepsTaken = 0;

        for (let i = 0; i < 200; i++) {
            f = stepVFDRamp(f, target, dt, 12.0, decRate);
            if (f > target) {
                assert.ok(f < prevF, `减速过程中频率必须单调递减：prev=${prevF}, current=${f}`);
                stepsTaken++;
            } else {
                assert.equal(f, target, '减速到目标频率后应严格保持');
                break;
            }
            prevF = f;
        }

        const actualSeconds = stepsTaken * dt;
        assert.ok(
            Math.abs(actualSeconds - expectedSeconds) <= 0.1,
            `减速时间实际为 ${actualSeconds.toFixed(2)}s，应接近理论值 ${expectedSeconds.toFixed(2)}s`
        );
    });

    it('3. 斜坡闭环减速动力学：在 60Hz 到 15Hz 减速全周期内，转差率必须被约束在温和物理区间 (|s| <= 8%)，严禁出现 -280% 冲击', () => {
        let f = 60.0;
        const targetFreq = 15.0;
        let rotorRpm = 1730.0; // 60Hz 稳态转速
        const dt = 0.04;
        const steps = 140; // 约 5.6 秒持续仿真

        let minSlip = 1.0;
        let maxSlip = -1.0;

        for (let i = 0; i < steps; i++) {
            // 1. 变频器斜坡步进
            f = stepVFDRamp(f, targetFreq, dt, 12.0, 10.0);
            // 2. 机电动力学步进
            const dyn = stepMotorElectromechanicalDynamics({ frequency: f, rotorRpm }, dt);
            rotorRpm = dyn.rotorRpm;

            if (dyn.slip < minSlip) minSlip = dyn.slip;
            if (dyn.slip > maxSlip) maxSlip = dyn.slip;

            // 严禁出现极端负数转差率
            assert.ok(
                dyn.slip > -0.08,
                `减速过程中转差率 (${(dyn.slip * 100).toFixed(1)}%) 不得低于 -8.0%，防止再生过压冲击与排版溢出！`
            );
        }

        // 减速完成后应顺利收敛至 15Hz 稳态 (ns = 450, n ≈ 435 RPM)
        assert.ok(
            Math.abs(rotorRpm - 435) <= 20,
            `减速完成后转子最终转速 (${rotorRpm} RPM) 应收敛至 15Hz 稳态额定转速 (约 435 RPM)`
        );
    });

    it('4. 转差率 UI 格式化自适应断言：无论正反向均产生紧凑、防排版溢出的字符串', () => {
        // 正常电动工况
        assert.equal(formatSlipDisplay(0.0333), '3.3%');
        assert.equal(formatSlipDisplay(0.05), '5.0%');

        // 减速回馈制动工况 (负转差率)
        assert.equal(formatSlipDisplay(-0.018), '制动 -1.8%');
        assert.equal(formatSlipDisplay(-0.035), '制动 -3.5%');

        // 边界保护 (极小值)
        assert.equal(formatSlipDisplay(0.0), '0.0%');
    });

    it('5. 低速 15Hz 稳态数值稳定性断言：严禁产生极限环高频闪跳，参数必须 100% 平滑锁定在平衡点', () => {
        let state = { frequency: 15.0, rotorRpm: 446.0 };
        const dt = 0.02; // 50 FPS
        
        // 允许前 15 步平滑收敛到平衡点
        for (let i = 0; i < 15; i++) {
            state = stepMotorElectromechanicalDynamics(state, dt);
        }

        // 后续 30 步（持续稳定运行），相邻帧之间的转速变动量必须小于 0.1 RPM，严禁反复在 441 与 446 间弹跳
        let prevRpm = state.rotorRpm;
        for (let i = 0; i < 30; i++) {
            state = stepMotorElectromechanicalDynamics(state, dt);
            const deltaRpm = Math.abs(state.rotorRpm - prevRpm);
            assert.ok(
                deltaRpm <= 0.1,
                `稳态下第 ${i} 帧产生非物理数值闪跳！deltaRpm=${deltaRpm.toFixed(2)}, current=${state.rotorRpm}, prev=${prevRpm}`
            );
            assert.equal(state.isTransient, false, '稳定运行后必须退出瞬态标志');
            prevRpm = state.rotorRpm;
        }
    });

});

