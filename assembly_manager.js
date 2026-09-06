/**
 * 异步电机零部件装配管理器与教学组合调度器
 * 兼容 Node.js 自动化单元测试与浏览器端运行环境
 */

// 7 大核心物理与虚拟部件标准定义表
const PART_DEFINITIONS = {
    stator: {
        id: 'stator',
        name: '定子机座与绕组',
        icon: '🏛️',
        description: '硅钢外壳机座、24开槽定子齿与双侧紫铜端绕组',
        defaultVisible: true
    },
    rotorCore: {
        id: 'rotorCore',
        name: '转子铁芯与转轴',
        icon: '⚙️',
        description: '45#精抛不锈钢轴与半透明叠片硅钢转子导磁铁芯',
        defaultVisible: true
    },
    squirrelCage: {
        id: 'squirrelCage',
        name: '鼠笼导电框架',
        icon: '⚡',
        description: '16根导电导条 (含银白参考标记) 与双侧黄铜短路端环',
        defaultVisible: true
    },
    magneticField: {
        id: 'magneticField',
        name: '气隙旋转磁场',
        icon: '🧲',
        description: '红蓝N/S极光晕标球与15束穿透气隙的平行蔚蓝磁感线',
        defaultVisible: true
    },
    inducedCurrent: {
        id: 'inducedCurrent',
        name: '导条感应电流',
        icon: '✨',
        description: '分布于导条内部的橙金载流子微粒 (流速正比于转差率)',
        defaultVisible: true
    },
    ampereForce: {
        id: 'ampereForce',
        name: '切向安培力矢量',
        icon: '🟢',
        description: '实体穿透磁束的导条上的鲜艳翠绿色切向驱动力箭头',
        defaultVisible: true
    },
    slipDial: {
        id: 'slipDial',
        name: '顶部转差罗盘',
        icon: '🧭',
        description: '磨砂亚克力圆盘、精密刻度圈与红黄同轴速度对比指针',
        defaultVisible: true
    }
};

// 预设教学组合方案表
const PRESET_MODES = {
    full: {
        id: 'full',
        name: '全景电机总成',
        icon: '🏆',
        description: '展示所有定子、转子、磁场、电流、安培力与罗盘',
        visibility: {
            stator: true,
            rotorCore: true,
            squirrelCage: true,
            magneticField: true,
            inducedCurrent: true,
            ampereForce: true,
            slipDial: true
        }
    },
    pure_physics: {
        id: 'pure_physics',
        name: '核心电磁感应',
        icon: '⚡',
        description: '隐藏外壳与铁芯，聚焦观察磁束穿透、感应电流流动与安培推力',
        visibility: {
            stator: false,
            rotorCore: false,
            squirrelCage: true,
            magneticField: true,
            inducedCurrent: true,
            ampereForce: true,
            slipDial: true
        }
    },
    bare_rotor: {
        id: 'bare_rotor',
        name: '纯机械转子结构',
        icon: '🔩',
        description: '隐藏一切电磁场与力学箭头，单纯观察转轴、硅钢冲片与黄铜鼠笼',
        visibility: {
            stator: false,
            rotorCore: true,
            squirrelCage: true,
            magneticField: false,
            inducedCurrent: false,
            ampereForce: false,
            slipDial: false
        }
    },
    slip_study: {
        id: 'slip_study',
        name: '转差罗盘测速',
        icon: '🧭',
        description: '俯视聚焦顶部罗盘双针与两极标球，观察 1500 RPM 与 1450 RPM 相对追赶',
        visibility: {
            stator: false,
            rotorCore: false,
            squirrelCage: false,
            magneticField: true,
            inducedCurrent: false,
            ampereForce: false,
            slipDial: true
        }
    }
};

/**
 * 零部件装配管理器
 */
class MotorAssemblyManager {
    constructor() {
        this.parts = new Map();
        this.currentPreset = 'full';
        this.listeners = [];
    }

    /**
     * 注册一个部件节点
     * @param {string} id 部件标识
     * @param {string} name 部件中文名称
     * @param {object} object3D 底层 Three.js Object3D / Group / Mesh
     * @param {boolean} defaultVisible 默认显隐状态
     */
    registerPart(id, name, object3D, defaultVisible = true) {
        const part = {
            id,
            name: name || (PART_DEFINITIONS[id] ? PART_DEFINITIONS[id].name : id),
            icon: PART_DEFINITIONS[id] ? PART_DEFINITIONS[id].icon : '📦',
            description: PART_DEFINITIONS[id] ? PART_DEFINITIONS[id].description : '',
            object3D,
            visible: defaultVisible
        };

        if (object3D && typeof object3D.visible === 'boolean') {
            object3D.visible = defaultVisible;
        }

        this.parts.set(id, part);
        this._notify();
        return this;
    }

    /**
     * 获取指定部件
     * @param {string} id
     */
    getPart(id) {
        return this.parts.get(id);
    }

    /**
     * 判断部件当前是否可见
     * @param {string} id
     */
    isVisible(id) {
        const part = this.parts.get(id);
        return part ? part.visible : false;
    }

    /**
     * 设置单个部件可见性
     * @param {string} id
     * @param {boolean} visible
     */
    setVisible(id, visible) {
        const part = this.parts.get(id);
        if (!part) return this;

        if (part.visible !== visible) {
            part.visible = Boolean(visible);
            if (part.object3D && typeof part.object3D.visible === 'boolean') {
                part.object3D.visible = part.visible;
            }

            // 手动单独微调部件时，将预设模式重设为 custom
            this.currentPreset = 'custom';
            this._notify();
        }
        return this;
    }

    /**
     * 应用预设组合方案
     * @param {string} presetKey
     */
    applyPreset(presetKey) {
        const preset = PRESET_MODES[presetKey];
        if (!preset) return this;

        this.currentPreset = presetKey;
        const config = preset.visibility;

        this.parts.forEach((part, id) => {
            const shouldBeVisible = config[id] !== undefined ? Boolean(config[id]) : part.visible;
            part.visible = shouldBeVisible;
            if (part.object3D && typeof part.object3D.visible === 'boolean') {
                part.object3D.visible = shouldBeVisible;
            }
        });

        this._notify();
        return this;
    }

    /**
     * 获取所有已注册部件列表
     */
    getAllParts() {
        return Array.from(this.parts.values());
    }

    /**
     * 获取全部可用预设方案列表
     */
    getAvailablePresets() {
        return Object.values(PRESET_MODES);
    }

    /**
     * 注册状态改变监听器
     * @param {Function} callback
     */
    onChange(callback) {
        if (typeof callback === 'function') {
            this.listeners.push(callback);
        }
        return this;
    }

    /**
     * 触发监听器更新
     */
    _notify() {
        const state = {
            preset: this.currentPreset,
            parts: this.getAllParts().map(p => ({
                id: p.id,
                name: p.name,
                visible: p.visible
            }))
        };
        this.listeners.forEach(fn => {
            try {
                fn(state);
            } catch (err) {
                console.error('[MotorAssemblyManager] listener error:', err);
            }
        });
    }
}

// 模块导出
if (typeof exports !== 'undefined') {
    module.exports = {
        PART_DEFINITIONS,
        PRESET_MODES,
        MotorAssemblyManager
    };
} else if (typeof window !== 'undefined') {
    window.PART_DEFINITIONS = PART_DEFINITIONS;
    window.PRESET_MODES = PRESET_MODES;
    window.MotorAssemblyManager = MotorAssemblyManager;
}
