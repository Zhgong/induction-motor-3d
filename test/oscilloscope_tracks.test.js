const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { MotorOscilloscope } = require('../oscilloscope.js');

describe('示波器多物理量分轨隔离与坐标映射单元测试套件', () => {

    it('1. 分轨模式几何无重叠断言：上轨(转速)与下轨(转矩/转差)之间具有绝对空间隔离', () => {
        const layout = MotorOscilloscope.calculateTrackLayout({
            width: 312,
            height: 168,
            mode: 'split'
        });

        assert.ok(layout.speedTrack, '必须包含 speedTrack 布局定义');
        assert.ok(layout.dynamicsTrack, '必须包含 dynamicsTrack 布局定义');
        assert.ok(
            layout.speedTrack.bottom < layout.dynamicsTrack.top,
            `上轨底部 (${layout.speedTrack.bottom}px) 必须严格小于下轨顶部 (${layout.dynamicsTrack.top}px)，杜绝重叠`
        );
        assert.ok(layout.dividerY >= layout.speedTrack.bottom, '分界线必须位于两轨之间');
        assert.ok(layout.dividerY <= layout.dynamicsTrack.top, '分界线必须位于两轨之间');
    });

    it('2. 转速曲线极值坐标封印：无论速度升至 2000 RPM 还是暴跌至 0 RPM，Y坐标永远锁定在上轨内部', () => {
        const layout = MotorOscilloscope.calculateTrackLayout({
            width: 312,
            height: 168,
            mode: 'split'
        });

        // 测试最高速 2000 RPM
        const yMax = MotorOscilloscope.mapValueToY({
            value: 2000,
            channelKey: 'syncRpm',
            track: layout.speedTrack
        });

        // 测试暴跌至 0 RPM
        const yMin = MotorOscilloscope.mapValueToY({
            value: 0,
            channelKey: 'rotorRpm',
            track: layout.speedTrack
        });

        // 验证 Y 坐标严格限定在上轨区间内
        assert.ok(
            yMax >= layout.speedTrack.top && yMax <= layout.speedTrack.bottom,
            `最高转速点 Y=${yMax} 应在上轨 [${layout.speedTrack.top}, ${layout.speedTrack.bottom}] 内部`
        );
        assert.ok(
            yMin >= layout.speedTrack.top && yMin <= layout.speedTrack.bottom,
            `零转速点 Y=${yMin} 应在上轨 [${layout.speedTrack.top}, ${layout.speedTrack.bottom}] 内部`
        );
        // 关键物理断言：零转速绝对不能穿入下轨
        assert.ok(
            yMin < layout.dynamicsTrack.top,
            `零转速点 Y=${yMin} 绝对不能穿入下方的动力学轨 (${layout.dynamicsTrack.top}px)`
        );
    });

    it('3. 动力学转矩曲线极值坐标封印：无论转矩飙升至 35 N·m 还是制动跌至 -5 N·m，Y坐标永远锁定在下轨内部', () => {
        const layout = MotorOscilloscope.calculateTrackLayout({
            width: 312,
            height: 168,
            mode: 'split'
        });

        // 峰值加速转矩 35 N·m
        const yTorqueMax = MotorOscilloscope.mapValueToY({
            value: 35,
            channelKey: 'torque',
            track: layout.dynamicsTrack
        });

        // 发电制动负转矩 -5 N·m
        const yTorqueMin = MotorOscilloscope.mapValueToY({
            value: -5,
            channelKey: 'torque',
            track: layout.dynamicsTrack
        });

        // 零位基准线 0 N·m
        const yZero = MotorOscilloscope.mapValueToY({
            value: 0,
            channelKey: 'torque',
            track: layout.dynamicsTrack
        });

        assert.ok(
            yTorqueMax >= layout.dynamicsTrack.top && yTorqueMax <= layout.dynamicsTrack.bottom,
            `峰值转矩 Y=${yTorqueMax} 应在下轨 [${layout.dynamicsTrack.top}, ${layout.dynamicsTrack.bottom}] 内部`
        );
        assert.ok(
            yTorqueMin >= layout.dynamicsTrack.top && yTorqueMin <= layout.dynamicsTrack.bottom,
            `制动转矩 Y=${yTorqueMin} 应在下轨 [${layout.dynamicsTrack.top}, ${layout.dynamicsTrack.bottom}] 内部`
        );
        // 关键断言：峰值转矩绝不能向上穿入转速轨
        assert.ok(
            yTorqueMax > layout.speedTrack.bottom,
            `峰值转矩 Y=${yTorqueMax} 绝对不能上穿至转速轨底部 (${layout.speedTrack.bottom}px)`
        );
        // 零位基准线应在负转矩与正转矩之间
        assert.ok(yZero > yTorqueMax && yZero < yTorqueMin, '零位线应当位于正负转矩之间');
    });

    it('4. 独占单轨视图模式：切换至 speed/torque/slip 模式时独占全幅画布高度', () => {
        const layoutSpeedSolo = MotorOscilloscope.calculateTrackLayout({
            width: 312,
            height: 168,
            mode: 'speed'
        });

        assert.equal(layoutSpeedSolo.mode, 'speed');
        assert.ok(layoutSpeedSolo.speedTrack.height > 140, '单轨模式下转速轨高度应占据全幅主要空间');
        assert.equal(layoutSpeedSolo.dynamicsTrack, null, '单轨转速模式下应无动力学轨');

        const layoutTorqueSolo = MotorOscilloscope.calculateTrackLayout({
            width: 312,
            height: 168,
            mode: 'torque'
        });
        assert.equal(layoutTorqueSolo.mode, 'torque');
        assert.ok(layoutTorqueSolo.torqueTrack.height > 140, '单轨模式下转矩轨高度应占据全幅主要空间');
    });

    it('5. 示波器实例 setMode API 与通道过滤状态联动', () => {
        const scope = new MotorOscilloscope(null, { capacity: 100 });
        assert.equal(scope.getMode(), 'split');

        scope.setMode('speed');
        assert.equal(scope.getMode(), 'speed');
        assert.equal(scope.channels.syncRpm.enabled, true);
        assert.equal(scope.channels.rotorRpm.enabled, true);

        scope.setMode('torque');
        assert.equal(scope.getMode(), 'torque');
        assert.equal(scope.channels.torque.enabled, true);

        scope.setMode('split');
        assert.equal(scope.getMode(), 'split');
    });

});
