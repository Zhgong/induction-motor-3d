const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    calculateMotorOperatingState,
    MOTOR_SPECS
} = require('../physics.js');

describe('异步电机等效电路与电磁参数物理计算单元测试套件', () => {

    it('1. 铭牌与同步转速物理计算断言：50Hz 4极电机 ns 必须严谨等于 1500 RPM', () => {
        const state50Hz = calculateMotorOperatingState({ frequency: 50, polePairs: 2 });
        assert.equal(state50Hz.syncRpm, 1500, '50Hz 4极电机同步转速必须为 1500 RPM');
        assert.ok(Math.abs(state50Hz.omegaS_phys - 157.08) < 0.1, '物理同步角速度应为约 157.08 rad/s');

        // 测试不同电网工频 (如 60Hz 美标电网)
        const state60Hz = calculateMotorOperatingState({ frequency: 60, polePairs: 2 });
        assert.equal(state60Hz.syncRpm, 1800, '60Hz 4极电机同步转速必须为 1800 RPM');

        // 测试 2极电机 (3000 RPM)
        const state2Pole = calculateMotorOperatingState({ frequency: 50, polePairs: 1 });
        assert.equal(state2Pole.syncRpm, 3000, '50Hz 2极电机同步转速必须为 3000 RPM');
    });

    it('2. 真实转差率物理计算：转子转速与转差率的双向换算一致性', () => {
        // 给定转子转速 1450 RPM，推导转差率
        const stateByRpm = calculateMotorOperatingState({ rotorRpm: 1450 });
        assert.ok(Math.abs(stateByRpm.slip - (1500 - 1450) / 1500) < 1e-5, '1450 RPM 对应转差率约为 0.0333 (3.3%)');
        assert.equal(stateByRpm.rotorRpm, 1450);

        // 给定转差率 0.05 (5%)，推导转子转速
        const stateBySlip = calculateMotorOperatingState({ slip: 0.05 });
        assert.equal(stateBySlip.rotorRpm, 1425, '转差率 5% 对应转速必须为 1425 RPM');
    });

    it('3. 强制同步状态 (s = 0, n = 1500 RPM)：转子感应电流、电磁功率与转矩必须归零', () => {
        const stateSync = calculateMotorOperatingState({ slip: 0.0 });
        assert.equal(stateSync.slip, 0.0);
        assert.equal(stateSync.rotorRpm, 1500);
        assert.equal(stateSync.current, 0.0, '同步状态下无相对切割，感应电流必须为 0');
        assert.equal(stateSync.torque, 0.0, '同步状态下电磁转矩必须为 0');
        assert.equal(stateSync.Pem, 0, '同步状态下电磁功率必须为 0');
    });

    it('4. 额定工作点物理参数验证：正常负载下感应电流与转矩符合 1.5kW-2.2kW 工业电机特征', () => {
        const stateRated = calculateMotorOperatingState({ slip: 0.0333 });
        
        // 额定电流约为 3.2 A 左右 (相电流)
        assert.ok(
            stateRated.current >= 2.0 && stateRated.current <= 5.0,
            `额定电流 (${stateRated.current} A) 必须在合理相电流区间 (2.0 ~ 5.0 A)`
        );

        // 额定转矩约为 10 ~ 25 N·m
        assert.ok(
            stateRated.torque >= 10.0 && stateRated.torque <= 25.0,
            `额定电磁转矩 (${stateRated.torque} N·m) 必须在合理范围 (10 ~ 25 N·m)`
        );

        // 电磁功率约为 1.5 kW ~ 3.5 kW
        assert.ok(
            stateRated.Pem >= 1500 && stateRated.Pem <= 3500,
            `电磁功率 (${stateRated.Pem} W) 必须在工业额定功率合理范围`
        );
    });

    it('5. 堵转极端工况物理守恒：起动大电流倍数必须达到 5~12 倍额定电流', () => {
        const stateRated = calculateMotorOperatingState({ slip: 0.0333 });
        const stateLocked = calculateMotorOperatingState({ slip: 1.0 });

        assert.equal(stateLocked.rotorRpm, 0, '堵转时机械转速为 0');
        assert.equal(stateLocked.slip, 1.0, '堵转时转差率为 100%');

        const currentRatio = stateLocked.current / stateRated.current;
        assert.ok(
            currentRatio >= 5.0 && currentRatio <= 12.0,
            `堵转电流倍数 (${currentRatio.toFixed(1)} 倍) 必须符合鼠笼电机 5~12 倍起动电流物理定律`
        );

        // 堵转转矩必须大于 0 (具备自起动能力)
        assert.ok(stateLocked.torque > 0, '鼠笼转子必须具备正向自起动转矩');
    });

    it('6. 临界转差率与颠覆转矩：在 s = s_k 处电磁转矩达到全局最大峰值 T_max', () => {
        const stateSample = calculateMotorOperatingState({ slip: 0.0333 });
        const sk = stateSample.criticalSlip;
        
        // 验证临界转差率一般在 0.15 ~ 0.5 区间
        assert.ok(sk >= 0.15 && sk <= 0.5, `临界转差率 sk (${sk}) 应在典型范围 0.15 ~ 0.5`);

        const statePeak = calculateMotorOperatingState({ slip: sk });
        const stateBefore = calculateMotorOperatingState({ slip: sk * 0.7 });
        const stateAfter = calculateMotorOperatingState({ slip: Math.min(1.0, sk * 1.4) });

        // 峰值转矩必须大于邻近转差率下的转矩
        assert.ok(
            statePeak.torque >= stateBefore.torque,
            `峰值转矩 (${statePeak.torque}) 必须大于前一点转矩 (${stateBefore.torque})`
        );
        assert.ok(
            statePeak.torque >= stateAfter.torque,
            `峰值转矩 (${statePeak.torque}) 必须大于后一点转矩 (${stateAfter.torque})`
        );

        // 过载倍数 T_max / T_N 必须处于 1.5 ~ 3.5 之间 (符合标准工业电机特性)
        const overloadCapacity = statePeak.torque / stateSample.torque;
        assert.ok(
            overloadCapacity >= 1.5 && overloadCapacity <= 3.5,
            `过载能力倍数 (${overloadCapacity.toFixed(2)}) 必须符合国家标准 (1.5 ~ 3.5)`
        );
    });

});
