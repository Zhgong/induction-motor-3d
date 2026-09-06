const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { VFDController } = require('../vfd_controller.js');
const { OscilloscopeBuffer } = require('../oscilloscope.js');

describe('独立变频控制器 (VFDController) 单元测试套件', () => {

    it('1. 初始化默认参数完整性：出厂工频 50Hz，额定电压 220V，稳态状态', () => {
        const vfd = new VFDController({ initialFreq: 50.0 });
        assert.equal(vfd.getTargetFrequency(), 50.0);
        assert.equal(vfd.getCurrentFrequency(), 50.0);
        assert.equal(vfd.getSyncRpm(), 1500);
        assert.equal(vfd.getState(), 'steady');
        assert.equal(vfd.isRamping(), false);
        assert.ok(Math.abs(vfd.getVoltage() - 220.0) < 1e-3, '50Hz 额定相电压应为 220V');
    });

    it('2. 加速斜坡阶跃控制：设定 60Hz 后，状态转为 accelerating，并在约 0.83 秒平滑升频', () => {
        const vfd = new VFDController({ initialFreq: 50.0, accRate: 12.0 });
        vfd.setTargetFrequency(60.0);

        assert.equal(vfd.getTargetFrequency(), 60.0);
        assert.equal(vfd.getState(), 'accelerating');
        assert.equal(vfd.isRamping(), true);

        // 单步前进 0.25 秒 -> 应升频 3.0 Hz (50.0 + 3.0 = 53.0 Hz)
        vfd.step(0.25);
        assert.ok(Math.abs(vfd.getCurrentFrequency() - 53.0) < 0.1, `升频中途实际为 ${vfd.getCurrentFrequency()} Hz`);
        assert.equal(vfd.getSyncRpm(), 1590);

        // 持续步进直至达到 60Hz
        for (let i = 0; i < 40; i++) {
            vfd.step(0.05);
        }
        assert.equal(vfd.getCurrentFrequency(), 60.0);
        assert.equal(vfd.getSyncRpm(), 1800);
        assert.equal(vfd.getState(), 'steady');
        assert.equal(vfd.isRamping(), false);
    });

    it('3. 减速斜坡与 V/f 压频调制：60Hz 降至 15Hz 过程中输出电压与磁场同步转速平滑下降', () => {
        const vfd = new VFDController({ initialFreq: 60.0, decRate: 10.0 });
        vfd.setTargetFrequency(15.0);

        assert.equal(vfd.getState(), 'decelerating');

        // 持续步进至 15Hz 完成
        for (let i = 0; i < 100; i++) {
            vfd.step(0.05);
        }

        assert.equal(vfd.getCurrentFrequency(), 15.0);
        assert.equal(vfd.getSyncRpm(), 450);
        assert.equal(vfd.getState(), 'steady');
        
        // V/f 压频控制：15Hz 时电压应按 15/50 比例降压至约 66V
        const v15 = vfd.getVoltage();
        assert.ok(v15 >= 50.0 && v15 <= 80.0, `15Hz 调制电压 (${v15.toFixed(1)}V) 应在 V/f 范围`);
    });

    it('4. 状态变更事件订阅通知机制：step 触发回调', () => {
        const vfd = new VFDController({ initialFreq: 50.0 });
        let notifiedFreq = 0;
        vfd.onUpdate(data => {
            notifiedFreq = data.frequency;
        });

        vfd.setTargetFrequency(60.0);
        vfd.step(0.1);
        assert.ok(notifiedFreq > 50.0, 'step 必须触发 onUpdate 回调发布当前最新参数');
    });

});

describe('示波器环形数据缓冲区 (OscilloscopeBuffer) 单元测试套件', () => {

    it('1. 环形队列定长约束：达到容量上限 (如 100) 时新数据自动覆盖最旧数据，绝不溢出内存', () => {
        const buffer = new OscilloscopeBuffer(100);
        assert.equal(buffer.size(), 0);

        for (let i = 0; i < 150; i++) {
            buffer.push({ t: i * 0.02, syncRpm: 1500, rotorRpm: 1450 });
        }

        assert.equal(buffer.size(), 100, '缓冲区长度必须严格固定在最大容量 100');
        const latest = buffer.getLatest();
        assert.equal(latest.t, 149 * 0.02, '最新取出的数据应为最后推入的数据点');
    });

    it('2. 多通道数据遍历提取与归一化计算完整性', () => {
        const buffer = new OscilloscopeBuffer(50);
        buffer.push({ t: 0.1, syncRpm: 1500, rotorRpm: 1450, torque: 18.0, slip: 0.033 });
        buffer.push({ t: 0.2, syncRpm: 1500, rotorRpm: 1452, torque: 17.5, slip: 0.032 });

        const allData = buffer.getAll();
        assert.equal(allData.length, 2);
        assert.equal(allData[0].syncRpm, 1500);
        assert.equal(allData[1].torque, 17.5);
    });

});
