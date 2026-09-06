const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const MotorPhysics = require('../physics.js');

describe('异步电机 Kloss 机械特性曲线与转子发热能效物理单元测试套件', () => {

    it('1. Kloss 机械特性极值断言：在临界转差率 s_k 处达到全局最大颠覆转矩 T_max，在 s=1.0 处转矩显著衰退', () => {
        const T_max = 52.0; // 最大颠覆转矩 N·m
        const s_k = 0.16;   // 临界转差率

        // 在 s_k 处必须取得全局最大值 T_max
        const torqueAtSk = MotorPhysics.calculateTorque(s_k, T_max, s_k);
        assert.ok(Math.abs(torqueAtSk - T_max) < 0.1, `在 s_k 处转矩必须等于 T_max(${T_max} N·m)，实际为 ${torqueAtSk} N·m`);

        // 在线性稳定区 s = 0.033 (额定点)
        const torqueAtRated = MotorPhysics.calculateTorque(0.033, T_max, s_k);
        assert.ok(torqueAtRated > 18.0 && torqueAtRated < 23.0, `额定点转矩应在 18~23 N·m，实际为 ${torqueAtRated.toFixed(1)} N·m`);

        // 在堵转点 s = 1.0 (起动点)，由于漏抗占主导，转矩衰退
        const torqueAtStall = MotorPhysics.calculateTorque(1.0, T_max, s_k);
        assert.ok(torqueAtStall < T_max * 0.65, `堵转起动转矩 (${torqueAtStall.toFixed(1)} N·m) 应远低于颠覆转矩 (${T_max} N·m) 的 65%`);
        assert.ok(torqueAtStall > torqueAtRated * 0.7, `堵转转矩应维持在额定转矩相近水平`);
    });

    it('2. 转子铜损发热守恒机理：P_cu2 = s * P_em，转差越大转子发热占比越高', () => {
        // 场景 A: 额定工况 (s = 0.033, Te = 18.5 N·m, ns = 1500 RPM)
        const ratedLosses = MotorPhysics.calculateRotorThermalLosses({
            torque: 18.5,
            syncRpm: 1500,
            slip: 0.033
        });
        assert.ok(ratedLosses.Pem > 2800 && ratedLosses.Pem < 3100, `额定电磁功率应在 2800~3100 W，实际为 ${ratedLosses.Pem} W`);
        // 转子铜损 P_cu2 = s * Pem ≈ 0.033 * 2900 ≈ 95.7 W
        assert.ok(ratedLosses.Pcu2 < 120, `额定工况转子铜损发热应很小 (<120 W)，实际为 ${ratedLosses.Pcu2} W`);
        assert.equal(ratedLosses.thermalStatus, 'normal');

        // 场景 B: 临界重载工况 (s = 0.16, Te = 50.0 N·m)
        const heavyLosses = MotorPhysics.calculateRotorThermalLosses({
            torque: 50.0,
            syncRpm: 1500,
            slip: 0.16
        });
        // P_cu2 = 0.16 * Pem ≈ 0.16 * 7853 ≈ 1256 W (发热猛增十几倍)
        assert.ok(heavyLosses.Pcu2 > 1000, `临界重载工况转子发热必须剧增 (>1000 W)，实际为 ${heavyLosses.Pcu2} W`);
        assert.equal(heavyLosses.thermalStatus, 'warning');

        // 场景 C: 堵转极端工况 (s = 1.0, n = 0, Te = 25.0 N·m)
        const stallLosses = MotorPhysics.calculateRotorThermalLosses({
            torque: 25.0,
            syncRpm: 1500,
            slip: 1.0
        });
        assert.equal(stallLosses.Pmech, 0.0); // 机械输出功率为 0
        assert.ok(Math.abs(stallLosses.Pcu2 - stallLosses.Pem) < 1.0, `堵转时电磁功率 100% 转化为转子焦耳发热铜损`);
        assert.equal(stallLosses.thermalStatus, 'danger_overheat');
    });

    it('3. Kloss 特性曲线数据发生器：生成全域 (0<=s<=1.0) 平滑采样点集，并严谨呈现单峰极大值', () => {
        const curve = MotorPhysics.generateKlossCurveData(52.0, 0.16, 51);
        assert.equal(curve.length, 51);

        // 验证起终点
        assert.equal(curve[0].slip, 0.0);
        assert.equal(curve[0].torque, 0.0);
        assert.equal(curve[curve.length - 1].slip, 1.0);

        // 寻找曲线数值最大值所在点
        let maxPoint = curve[0];
        for (const pt of curve) {
            if (pt.torque > maxPoint.torque) {
                maxPoint = pt;
            }
        }
        // 最大值点对应的 slip 必须极其接近 s_k (0.16)
        assert.ok(Math.abs(maxPoint.slip - 0.16) <= 0.02, `数值最大点对应的转差率 (${maxPoint.slip}) 必须吻合 s_k (0.16)`);
        assert.ok(Math.abs(maxPoint.torque - 52.0) <= 0.5, `数值最大点对应的转矩必须吻合 T_max (52.0 N·m)`);
    });

    it('4. 电机运行静稳定判据断言：s <= s_k 为稳定自平衡区，s > s_k 为不稳定颠覆失步区', () => {
        const s_k = 0.16;

        // 正常稳定点 (s = 0.03) -> stable
        const stNormal = MotorPhysics.checkMotorStability(0.03, s_k);
        assert.equal(stNormal.isStable, true);
        assert.equal(stNormal.zone, 'stable_linear');

        // 临界点 (s = 0.16) -> critical
        const stCrit = MotorPhysics.checkMotorStability(0.16, s_k);
        assert.equal(stCrit.isStable, true);
        assert.equal(stCrit.zone, 'critical_peak');

        // 颠覆失步区 (s = 0.35) -> unstable / pull-out
        const stUnstable = MotorPhysics.checkMotorStability(0.35, s_k);
        assert.equal(stUnstable.isStable, false);
        assert.equal(stUnstable.zone, 'unstable_pullout');
    });

    it('5. 示波器 Kloss 机械特性视窗布局与工作点投影断言：支持 kloss 模式并准确映射当前工况点坐标', () => {
        const { MotorOscilloscope } = require('../oscilloscope.js');
        const layout = MotorOscilloscope.calculateTrackLayout({
            width: 312,
            height: 168,
            mode: 'kloss'
        });

        assert.equal(layout.mode, 'kloss');
        assert.ok(layout.width > 200);
        assert.ok(layout.height > 100);

        // 测试把工作点 (s = 0.16, Te = 52.0) 映射为画布 (x, y) 坐标
        const pt = MotorOscilloscope.mapKlossPointToCanvas({
            slip: 0.16,
            torque: 52.0,
            layout
        });
        assert.ok(pt.x > layout.left && pt.x < layout.right, `X 坐标 (${pt.x}) 必须在画布内`);
        assert.ok(pt.y > layout.top && pt.y < layout.bottom, `Y 坐标 (${pt.y}) 必须在画布内`);
    });

});
