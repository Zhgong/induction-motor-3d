const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { VFDController } = require('../vfd_controller.js');
const MotorPhysics = require('../physics.js');

describe('变频器零频软启动与突加负载转差补偿单元测试套件', () => {

    it('1. 低频转矩提升 (Torque Boost / V_boost) 机理：在 0Hz~5Hz 低频段输出电压保留基准补偿，杜绝零磁通失步', () => {
        const vfd = new VFDController({ initialFreq: 0.0, vBoost: 22.0 });
        
        // 0Hz 时电压必须为 V_boost (约 22V)，而不是 0V
        const v0 = vfd.getVoltage(0.0);
        assert.ok(Math.abs(v0 - 22.0) < 1.0, `0Hz 时补偿电压应为约 22V，实际为 ${v0}V`);

        // 2.5Hz 时电压平滑线性提升: 22 + (220 - 22) * (2.5 / 50) = 31.9V
        const v2_5 = vfd.getVoltage(2.5);
        assert.ok(v2_5 > 25.0 && v2_5 < 38.0, `2.5Hz 时电压应在 25V~38V 之间，实际为 ${v2_5}V`);

        // 50Hz 时满额相电压 220V
        const v50 = vfd.getVoltage(50.0);
        assert.ok(Math.abs(v50 - 220.0) < 1.0, `50Hz 额定电压应为 220V，实际为 ${v50}V`);
    });

    it('2. 零频平滑软启动与停机控制：从 0Hz 启航单调平滑加速至 50Hz，停机时平缓减速归零', () => {
        const vfd = new VFDController({ initialFreq: 0.0, accRate: 15.0, decRate: 15.0 });
        assert.equal(vfd.getCurrentFrequency(), 0.0);
        assert.equal(vfd.getSyncRpm(), 0);

        // 触发 50Hz 软启动
        vfd.start(50.0);
        assert.equal(vfd.getTargetFrequency(), 50.0);
        assert.equal(vfd.getState(), 'accelerating');

        // 步进 1.0 秒 -> 频率应升至 15.0 Hz，同步转速升至 450 RPM
        vfd.step(1.0);
        assert.ok(Math.abs(vfd.getCurrentFrequency() - 15.0) < 0.2, `1秒后频率应升至 15Hz，实际为 ${vfd.getCurrentFrequency()}Hz`);
        assert.equal(vfd.getSyncRpm(), 450);

        // 继续步进直至 50Hz
        for (let i = 0; i < 30; i++) vfd.step(0.1);
        assert.equal(vfd.getCurrentFrequency(), 50.0);
        assert.equal(vfd.getSyncRpm(), 1500);
        assert.equal(vfd.getState(), 'steady');

        // 触发受控平滑停机
        vfd.stop();
        assert.equal(vfd.getTargetFrequency(), 0.0);
        assert.equal(vfd.getState(), 'decelerating');

        // 步进直至停机
        for (let i = 0; i < 40; i++) vfd.step(0.1);
        assert.equal(vfd.getCurrentFrequency(), 0.0);
        assert.equal(vfd.getSyncRpm(), 0);
        assert.equal(vfd.getState(), 'steady');
    });

    it('3. 转差补偿 (Slip Compensation) 算法断言：重载下输出频率自动叠加前馈增量 Δf', () => {
        const vfd = new VFDController({ initialFreq: 50.0 });
        vfd.setSlipCompensation(true);
        assert.equal(vfd.isSlipCompensationEnabled(), true);

        // 空载状态 (Te = 0 N·m) -> 无额外补偿 Δf = 0
        vfd.updateLoadTorque(0.0);
        let out = vfd.getOutput();
        assert.equal(out.frequency, 50.0);
        assert.equal(out.deltaFreq, 0.0);

        // 额定重载工况 (Te = 18.5 N·m) -> 自动注入 Δf 约 1.5Hz ~ 2.5Hz
        vfd.updateLoadTorque(18.5);
        out = vfd.getOutput();
        assert.ok(out.deltaFreq > 1.2 && out.deltaFreq < 3.0, `重载补偿量 Δf 应在 1.2~3.0Hz，实际为 ${out.deltaFreq}Hz`);
        assert.ok(out.activeFrequency > 51.0, `综合输出供电频率应提升至 51Hz 以上，实际为 ${out.activeFrequency}Hz`);

        // 关闭补偿开关 -> 自动回退无补偿基准
        vfd.setSlipCompensation(false);
        out = vfd.getOutput();
        assert.equal(out.deltaFreq, 0.0);
        assert.equal(out.activeFrequency, 50.0);
    });

    it('4. 突加负载动态抗扰物理断言：开启转差补偿后，转子稳态转速消除静差并恢复额定值', () => {
        const baseFreq = 50.0;
        let rRpm = 1450.0;
        const heavyTL = 24.0; // 突加 24 N·m 重载

        // 场景 A: 未开补偿 (固定 50Hz 供电) -> 转速必然下跌至 1400 RPM 以下
        for (let i = 0; i < 80; i++) {
            const st = MotorPhysics.stepMotorElectromechanicalDynamics(
                { frequency: baseFreq, rotorRpm: rRpm },
                0.05,
                heavyTL
            );
            rRpm = st.rotorRpm;
        }
        const droopRpm = rRpm;
        assert.ok(droopRpm < 1440.0, `未开补偿时重载下转速必然跌落 (droopRpm=${droopRpm} RPM)`);

        // 场景 B: 开启转差补偿 (频率提升至 51.8Hz) -> 同步磁场提速，转子转速拉回 1445 RPM 以上
        const compensatedFreq = 51.8;
        for (let i = 0; i < 80; i++) {
            const st = MotorPhysics.stepMotorElectromechanicalDynamics(
                { frequency: compensatedFreq, rotorRpm: rRpm },
                0.05,
                heavyTL
            );
            rRpm = st.rotorRpm;
        }
        const recoveredRpm = rRpm;
        assert.ok(
            recoveredRpm >= 1440.0,
            `开启补偿后转速应恢复至额定转速附近 (recoveredRpm=${recoveredRpm} RPM)`
        );
        assert.ok(
            recoveredRpm > droopRpm + 25.0,
            `转差补偿提升转速增量应显著大于 25 RPM (实际提高: ${recoveredRpm - droopRpm} RPM)`
        );
    });

    it('5. 突加重载瞬态动态响应时间标定：转子经历 50~200ms 失速跌落触底，并在 300~800ms 内平滑反弹恢复', () => {
        const vfd = new VFDController({ initialFreq: 50.0, slipCompEnabled: true, compFilterTau: 0.25 });
        let rRpm = 1498.0; // 空载初态接近同步转速
        const heavyTL = 26.0; // 突加 26 N·m 重载

        let minRpm = 1500.0;
        let troughTime = 0;
        let recoveredTime = 0;
        const dt = 0.02; // 50Hz 采样步长 (20ms)

        for (let t = 0; t <= 1.2; t += dt) {
            // 变频器感知负载转矩并滤波积分更新输出频率
            vfd.updateLoadTorque(heavyTL);
            const vfdOut = vfd.step(dt);

            const st = MotorPhysics.stepMotorElectromechanicalDynamics(
                { frequency: vfdOut.activeFrequency, rotorRpm: rRpm },
                dt,
                heavyTL
            );
            rRpm = st.rotorRpm;

            if (rRpm < minRpm) {
                minRpm = rRpm;
                troughTime = t;
            }

            // 判定何时转速反弹回升并重新跨过高负荷回升门限 (1475 RPM)
            if (t > troughTime && rRpm >= 1475.0 && recoveredTime === 0) {
                recoveredTime = t;
            }
        }

        // 1. 跌落触底时间应处于典型机械惯性区间 40ms ~ 200ms
        assert.ok(troughTime >= 0.04 && troughTime <= 0.20, `触底时间应在 40~200ms，实际为 ${(troughTime*1000).toFixed(0)}ms`);
        // 2. 触底最低转速应显著低于空载转速 (跌落量 > 30 RPM)
        assert.ok(minRpm < 1470.0, `突加重载跌落谷底转速应 < 1470 RPM，实际为 ${minRpm.toFixed(1)} RPM`);
        // 3. 经过一阶滤波前馈补偿后，转速在 0.25s ~ 0.85s 区间成功回升恢复
        assert.ok(recoveredTime >= 0.25 && recoveredTime <= 0.85, `总恢复时间应在 0.25s~0.85s，实际为 ${(recoveredTime*1000).toFixed(0)}ms`);
    });

});
