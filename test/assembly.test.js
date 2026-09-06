const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    MotorAssemblyManager,
    PRESET_MODES,
    PART_DEFINITIONS
} = require('../assembly_manager.js');

describe('异步电机零部件装配管理器与组合模式单元测试套件', () => {

    it('1. 基础零部件清单完整性：必须包含全部 7 项核心物理与虚拟部件定义', () => {
        const expectedParts = [
            'stator',
            'rotorCore',
            'squirrelCage',
            'magneticField',
            'inducedCurrent',
            'ampereForce',
            'slipDial'
        ];

        expectedParts.forEach(id => {
            assert.ok(
                PART_DEFINITIONS[id],
                `缺失核心部件定义: ${id}`
            );
            assert.ok(
                typeof PART_DEFINITIONS[id].name === 'string' && PART_DEFINITIONS[id].name.length > 0,
                `部件 ${id} 必须具有可读中文名称`
            );
        });
    });

    it('2. 部件注册与显隐状态控制：注册后的部件应能独立控制可见性并触发回调', () => {
        const manager = new MotorAssemblyManager();
        let notified = false;
        manager.onChange(() => { notified = true; });

        // 模拟一个伪 3D 对象
        const mockStator = { visible: true };
        manager.registerPart('stator', '定子总成', mockStator, true);

        assert.equal(manager.isVisible('stator'), true, '默认注册后应可见');
        assert.equal(mockStator.visible, true);

        // 设置为隐藏
        manager.setVisible('stator', false);
        assert.equal(manager.isVisible('stator'), false, '修改后应为隐藏');
        assert.equal(mockStator.visible, false, '底层 3D 对象的 visible 属性应同步修改');
        assert.equal(notified, true, '显隐改变时必须触发 onChange 监听器');
    });

    it('3. 预设模式覆盖完整性：必须支持 full、pure_physics、bare_rotor、slip_study 四种教学模式', () => {
        const requiredPresets = ['full', 'pure_physics', 'bare_rotor', 'slip_study'];
        requiredPresets.forEach(presetKey => {
            assert.ok(PRESET_MODES[presetKey], `缺失预设模式: ${presetKey}`);
            assert.ok(PRESET_MODES[presetKey].name, `预设模式 ${presetKey} 必须有名称`);
            assert.ok(PRESET_MODES[presetKey].visibility, `预设模式 ${presetKey} 必须包含可见性配置表`);
        });
    });

    it('4. 预设场景切换断言：pure_physics 模式应隐藏外壳铁芯，保留磁场、导条与安培力', () => {
        const manager = new MotorAssemblyManager();
        const mockObjects = {
            stator: { visible: true },
            rotorCore: { visible: true },
            squirrelCage: { visible: true },
            magneticField: { visible: true },
            inducedCurrent: { visible: true },
            ampereForce: { visible: true },
            slipDial: { visible: true }
        };

        Object.keys(mockObjects).forEach(id => {
            manager.registerPart(id, PART_DEFINITIONS[id].name, mockObjects[id], true);
        });

        // 切换到 pure_physics
        manager.applyPreset('pure_physics');
        assert.equal(manager.currentPreset, 'pure_physics');

        // 验证显隐状态
        assert.equal(manager.isVisible('stator'), false, '电磁模式下定子应隐藏');
        assert.equal(manager.isVisible('rotorCore'), false, '电磁模式下转子铁芯应隐藏');
        assert.equal(manager.isVisible('squirrelCage'), true, '电磁模式下鼠笼导电框架应显示');
        assert.equal(manager.isVisible('magneticField'), true, '电磁模式下旋转磁场应显示');
        assert.equal(manager.isVisible('inducedCurrent'), true, '电磁模式下感应电流微粒应显示');
        assert.equal(manager.isVisible('ampereForce'), true, '电磁模式下安培力矢量应显示');
        assert.equal(manager.isVisible('slipDial'), true, '电磁模式下转差罗盘应显示');
    });

    it('5. 预设场景切换断言：bare_rotor 纯机械模式应隐藏一切电磁与测量矢量', () => {
        const manager = new MotorAssemblyManager();
        const mockObjects = {
            stator: { visible: true },
            rotorCore: { visible: true },
            squirrelCage: { visible: true },
            magneticField: { visible: true },
            inducedCurrent: { visible: true },
            ampereForce: { visible: true },
            slipDial: { visible: true }
        };

        Object.keys(mockObjects).forEach(id => {
            manager.registerPart(id, PART_DEFINITIONS[id].name, mockObjects[id], true);
        });

        // 切换到 bare_rotor
        manager.applyPreset('bare_rotor');

        assert.equal(manager.isVisible('stator'), false, '纯机械模式定子应隐藏');
        assert.equal(manager.isVisible('rotorCore'), true, '纯机械模式转子铁芯转轴必须显示');
        assert.equal(manager.isVisible('squirrelCage'), true, '纯机械模式鼠笼导电框架必须显示');
        assert.equal(manager.isVisible('magneticField'), false, '纯机械模式旋转磁场应隐藏');
        assert.equal(manager.isVisible('inducedCurrent'), false, '纯机械模式电流微粒应隐藏');
        assert.equal(manager.isVisible('ampereForce'), false, '纯机械模式安培力应隐藏');
        assert.equal(manager.isVisible('slipDial'), false, '纯机械模式转差罗盘应隐藏');
    });

    it('6. 自定义装配模式判定：手动修改某个部件可见性后，当前预设应自动标记为 custom', () => {
        const manager = new MotorAssemblyManager();
        const mockObj = { visible: true };
        manager.registerPart('stator', '定子', mockObj, true);
        manager.applyPreset('full');
        assert.equal(manager.currentPreset, 'full');

        // 单独把定子关掉
        manager.setVisible('stator', false);
        assert.equal(manager.currentPreset, 'custom', '手动微调部件后预设应自动变为 custom 自定义模式');
    });
});
