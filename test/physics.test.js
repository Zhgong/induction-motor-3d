const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    calculateSlip,
    calculateTorque,
    calculateCurrent,
    stepKinematics,
    verifyRotationConsistency,
    calculatePhaseOffset,
    CURRENT_GEOMETRY_CONFIG,
    verifyForceDriveConsistency,
    calculateForceTangent,
    isBarInActiveFluxZone,
    calculateForceArrowDisplay,
    isBarCuttingFieldVector,
    calculateForceArrowDisplayByVector,
    isBarInsideFluxBeam,
    calculateBeamCrossSectionCutting
} = require('../physics.js');

describe('异步电机核心物理与运动学单元测试套件', () => {

    it('1. 旋转方向一致性校验：磁场、转子、红针、黄针角位移必须严格同向', () => {
        const step = stepKinematics({
            omegaS: 1.6,
            slip: 0.033,
            timeScale: 1.0
        }, 0.016);

        // 验证四者的位移量皆大于 0 (正向逆时针)
        assert.ok(step.dFieldAngle > 0, '定子磁场角位移应为正值');
        assert.ok(step.dRotorAngle > 0, '鼠笼转子角位移应为正值');
        assert.ok(step.dRedNeedleAngle > 0, '红色磁场指针角位移应为正值');
        assert.ok(step.dYellowNeedleAngle > 0, '黄色转子指针角位移应为正值');

        // 严格一致性校验函数必须返回 true
        const isConsistent = verifyRotationConsistency(
            step.dFieldAngle,
            step.dRotorAngle,
            step.dRedNeedleAngle,
            step.dYellowNeedleAngle
        );
        assert.equal(isConsistent, true, '四项旋转角位移必须严格同向！');
    });

    it('2. 转差滞后性物理验证：磁场必须匀速超前于转子 (ω_s > ω)', () => {
        const step = stepKinematics({
            omegaS: 1.6,
            slip: 0.033,
            timeScale: 1.0
        }, 1.0);

        // 磁场位移必须大于转子位移
        assert.ok(
            step.dFieldAngle > step.dRotorAngle,
            `定子磁场每秒角位移 (${step.dFieldAngle}) 必须大于转子角位移 (${step.dRotorAngle})`
        );

        // 红色指针必须与磁场位移完全相等
        assert.equal(step.dFieldAngle, step.dRedNeedleAngle, '红针必须与磁场速度精确同步');

        // 黄色指针必须与转子位移完全相等
        assert.equal(step.dRotorAngle, step.dYellowNeedleAngle, '黄针必须与转子速度精确同步');

        // 计算转差率验证
        const slip = calculateSlip(step.omegaS, step.omegaRotor);
        assert.ok(Math.abs(slip - 0.033) < 1e-6, '转差率计算值应精准为 3.3%');
    });

    it('3. 强制同步状态下的物理守恒断言：当 ω = ω_s (s = 0) 时，电流与转矩必须归零', () => {
        const omegaS = 1.6;
        const omegaRotor = 1.6; // 强制同步

        const slip = calculateSlip(omegaS, omegaRotor);
        assert.equal(slip, 0.0, '同步时转差率必须为 0');

        const current = calculateCurrent(slip);
        assert.equal(current, 0.0, '相对切割为 0 时感应电流必须为 0');

        const torque = calculateTorque(slip);
        assert.equal(torque, 0.0, '相对切割为 0 时电磁转矩必须为 0');
    });

    it('4. 堵转状态极端工况断言：转子停转 (s = 1.0) 时产生最大起动电流', () => {
        const omegaS = 1.6;
        const omegaRotor = 0.0; // 堵转

        const slip = calculateSlip(omegaS, omegaRotor);
        assert.equal(slip, 1.0, '转子堵转时转差率必须为 100%');

        const currentStall = calculateCurrent(1.0);
        const currentRated = calculateCurrent(0.033);
        assert.ok(
            currentStall > currentRated * 10,
            `堵转电流 (${currentStall} A) 必须远超额定电流 (${currentRated} A)`
        );

        const torqueStall = calculateTorque(1.0);
        assert.ok(torqueStall > 0, '堵转时应具备正向启动转矩');
    });

    it('5. 慢动作模式缩放验证：0.2x 模式下时间步长缩减为 1/5 且旋转方向保持一致', () => {
        const stepNormal = stepKinematics({ omegaS: 1.6, slip: 0.033, timeScale: 1.0 }, 0.05);
        const stepSlow = stepKinematics({ omegaS: 1.6, slip: 0.033, timeScale: 0.2 }, 0.05);

        assert.ok(Math.abs(stepSlow.dt - stepNormal.dt * 0.2) < 1e-6, '时间步长应精准缩减为 0.2 倍');
        assert.ok(stepSlow.dFieldAngle > 0, '慢动作模式下磁场方向应保持正向');
        assert.ok(stepSlow.dRotorAngle > 0, '慢动作模式下转子方向应保持正向');
    });

    it('6. [TDD 关键断言] 几何相位对齐：旋转磁场 N 极主轴与顶部红色指针必须共线零夹角 (0°)', () => {
        const offsetAngle = calculatePhaseOffset(
            CURRENT_GEOMETRY_CONFIG.northPoleVector,
            CURRENT_GEOMETRY_CONFIG.redNeedleVector
        );

        // 严正断言：相位偏差必须严格为 0°，不可有 90° 夹角
        assert.equal(
            offsetAngle,
            0,
            `磁场 N 极主轴与顶部红针存在几何夹角: ${offsetAngle}° (必须为 0°！)`
        );
    });

    it('7. [TDD 关键断言] 安培力切向推力方向校验：绿色箭头必须与转子旋转方向同向 (F · v > 0)', () => {
        // 校验 16 根导条位置上的安培推力与转子速度内积
        for (let b = 0; b < 16; b++) {
            const angle = (b / 16) * Math.PI * 2;
            const dot = verifyForceDriveConsistency(angle, calculateForceTangent);
            assert.ok(
                dot > 0,
                `导条 #${b} 处安培力与转动方向反向！点积 dot = ${dot} < 0 (必须大于 0)`
            );
        }
    });

    it('8. [TDD 关键断言] 空间磁束实体截面切割判定：严格杜绝磁场未追上导条时提前出现受力判定', () => {
        // 磁场沿 X 轴方向 [2.8, 0]，磁束物理半宽度为 0.85
        const fieldAxis = [2.8, 0];
        const beamHalfWidth = 0.85;

        // 1. 处于磁束正中心 (d_perp = 0) 的导条必须判定为在切割中
        assert.equal(isBarInsideFluxBeam([2.05, 0], fieldAxis, beamHalfWidth), true, '处于磁轴正中心的导条必须处于切割中');

        // 2. 处于磁束内部 (d_perp = 0.4 <= 0.85) 的导条必须判定为在切割中
        assert.equal(isBarInsideFluxBeam([2.01, 0.4], fieldAxis, beamHalfWidth), true, '处于磁束内部的导条必须处于切割中');

        // 3. [用户反馈关键 BUG 检验] 处于磁场前方、磁场尚未追上的导条 (d_perp = 1.10 > 0.85)，绝不能被判定为切割中
        assert.equal(
            isBarInsideFluxBeam([1.73, 1.10], fieldAxis, beamHalfWidth),
            false,
            '磁场尚未追上的前端导条 (d_perp > 0.85) 绝不能判定为切割中！'
        );

        // 4. 处于磁场后方、已经脱离磁场的导条 (d_perp = 1.10 > 0.85)，也绝不能被判定为切割中
        assert.equal(
            isBarInsideFluxBeam([1.73, -1.10], fieldAxis, beamHalfWidth),
            false,
            '已经离开磁场的后端导条 (d_perp > 0.85) 绝不能判定为切割中！'
        );

        // 5. 处于正交中性线区域 (d_perp = 2.05) 的导条必须判定为不在切割区
        assert.equal(isBarInsideFluxBeam([0, 2.05], fieldAxis, beamHalfWidth), false, '正交中性区导条绝不在切割中');

        // 6. 旋转坐标不变性校验：磁场旋转到 [0, 2.8] (沿 Z 轴) 时
        const rotatedFieldAxis = [0, 2.8];
        assert.equal(isBarInsideFluxBeam([0, 2.05], rotatedFieldAxis, beamHalfWidth), true, '旋转后处于磁轴上的导条应在切割中');
        assert.equal(isBarInsideFluxBeam([1.10, 1.73], rotatedFieldAxis, beamHalfWidth), false, '旋转后磁场未追上的导条绝不能在切割中');
    });

    it('9. [TDD 关键断言] 安培力光束实体对齐：仅真实穿透磁束的导条显现绿箭，前端导条箭头严格隐藏', () => {
        const fieldAxis = [1, 0];
        const beamHalfWidth = 0.85;

        // 1. 验证磁场尚未追上的前端导条 ([1.73, 1.10])，显示状态必须为 visible = false，长度为 0
        const leadingBarDisplay = calculateBeamCrossSectionCutting([1.73, 1.10], fieldAxis, beamHalfWidth, 1.0);
        assert.equal(leadingBarDisplay.visible, false, '磁场尚未追上的前端导条安培力箭头必须严格隐藏');
        assert.equal(leadingBarDisplay.length, 0, '隐藏箭头的长度必须为 0');

        // 2. 验证磁束内部导条 ([2.01, 0.4])，显示状态必须为 visible = true，长度大于 0
        const insideBarDisplay = calculateBeamCrossSectionCutting([2.01, 0.4], fieldAxis, beamHalfWidth, 1.0);
        assert.equal(insideBarDisplay.visible, true, '真实处于磁束内部的导条必须显示安培力箭头');
        assert.ok(insideBarDisplay.length > 0, '内部受力箭头的长度必须大于 0');

        // 3. 验证平滑过渡特性：中心线受力大于边缘受力
        const centerDisplay = calculateBeamCrossSectionCutting([2.05, 0], fieldAxis, beamHalfWidth, 1.0);
        assert.ok(
            centerDisplay.length > insideBarDisplay.length,
            '磁束中心线处的安培力应当大于磁束边缘处的安培力'
        );

        // 4. 遍历 16 根导条在任意状态下的可见数量，严格限制在 4 根（两极各 2 根），完全排除未进入磁场的导条
        // 导条取实际运行中的位置分布 (例如磁场旋转 30° 时)
        const angleRot = Math.PI / 6;
        const fieldAxisRot = [Math.cos(angleRot), Math.sin(angleRot)];
        let visibleCount = 0;
        for (let b = 0; b < 16; b++) {
            const angle = (b / 16) * Math.PI * 2;
            const barPos = [Math.cos(angle) * 2.05, Math.sin(angle) * 2.05];
            const display = calculateBeamCrossSectionCutting(barPos, fieldAxisRot, beamHalfWidth, 1.0);
            if (display.visible) visibleCount++;
        }
        assert.equal(
            visibleCount,
            4,
            `穿透实体磁束的导条数量应严格为 4 根 (两极各 2 根)，实际为 ${visibleCount} 根`
        );
    });

    it('10. [TDD 关键断言] 动画暂停模式物理守恒断言：暂停时所有旋转角位移增量归零，但物理参数保持', () => {
        const stateRunning = { omegaS: 1.6, slip: 0.033, isPaused: false };
        const statePaused = { omegaS: 1.6, slip: 0.033, isPaused: true };

        const stepRun = stepKinematics(stateRunning, 0.016);
        const stepPause = stepKinematics(statePaused, 0.016);

        // 运行状态角位移大于 0
        assert.ok(stepRun.dFieldAngle > 0, '运行状态下磁场角位移应大于 0');
        assert.ok(stepRun.dRotorAngle > 0, '运行状态下转子角位移应大于 0');

        // 暂停状态下角位移必须严格为 0
        assert.equal(stepPause.dFieldAngle, 0, '暂停时磁场角位移增量必须为 0');
        assert.equal(stepPause.dRotorAngle, 0, '暂停时转子角位移增量必须为 0');
        assert.equal(stepPause.dRedNeedleAngle, 0, '暂停时红针角位移增量必须为 0');
        assert.equal(stepPause.dYellowNeedleAngle, 0, '暂停时黄针角位移增量必须为 0');
        assert.equal(stepPause.dt, 0, '暂停时有效时间步长必须为 0');

        // 物理常数必须保留
        assert.equal(stepPause.omegaS, 1.6, '暂停时同步速度参数必须保留');
    });
});


