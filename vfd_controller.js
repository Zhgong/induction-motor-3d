/**
 * 独立变频驱动控制器模块 (VFDController)
 * 职责：
 * 1. 维护变频器电气设定参数（目标频率、当前频率、加减速时间常数、输出电压）
 * 2. 依据工业安全规范执行加减速斜坡积分 (Ramp Generator)，杜绝母线过压与机械冲击
 * 3. 实现 V/f 恒压频比调制计算
 * 4. 向上解耦用户交互，向下输出纯净的电气物理驱动参量 (f, U1, ns)
 */
class VFDController {
    /**
     * @param {object} options
     * @param {number} options.initialFreq 初始电网供电频率 (Hz, 默认 50.0)
     * @param {number} options.accRate 加速斜率 (Hz/s, 默认 12.0)
     * @param {number} options.decRate 减速斜率 (Hz/s, 默认 10.0)
     * @param {number} options.ratedVoltage 额定相电压 (V, 默认 220.0)
     * @param {number} options.polePairs 电机极对数 (默认 2)
     */
    constructor(options = {}) {
        this.initialFreq = options.initialFreq !== undefined ? Number(options.initialFreq) : 50.0;
        this.currentFrequency = this.initialFreq;
        this.targetFrequency = options.targetFreq !== undefined ? Number(options.targetFreq) : this.initialFreq;
        this.accRate = options.accRate !== undefined ? Number(options.accRate) : 12.0;
        this.decRate = options.decRate !== undefined ? Number(options.decRate) : 10.0;
        this.ratedVoltage = options.ratedVoltage !== undefined ? Number(options.ratedVoltage) : 220.0;
        this.vBoost = options.vBoost !== undefined ? Number(options.vBoost) : 22.0;
        this.polePairs = options.polePairs !== undefined ? Number(options.polePairs) : 2;

        // 转差补偿 (Slip Compensation) 参数
        this.slipCompEnabled = Boolean(options.slipCompEnabled);
        this.ratedTorque = options.ratedTorque !== undefined ? Number(options.ratedTorque) : 18.0;
        this.nominalSlipFreq = options.nominalSlipFreq !== undefined ? Number(options.nominalSlipFreq) : 1.8;
        this.loadTorque = 0.0;
        // 工业级转差补偿一阶惯性低通滤波时间常数 (默认 250ms)
        this.compFilterTau = options.compFilterTau !== undefined ? Number(options.compFilterTau) : 0.25;
        this.filteredDeltaFreq = 0.0;
        this.hasStepped = false;

        this.listeners = [];
    }

    /**
     * 设定用户目标频率 (Hz)
     * @param {number} freq 
     */
    setTargetFrequency(freq) {
        this.targetFrequency = Number(freq);
    }

    /**
     * 获取目标设定频率 (Hz)
     * @returns {number}
     */
    getTargetFrequency() {
        return this.targetFrequency;
    }

    /**
     * 获取当前实际输出供电基准频率 (Hz)
     * @returns {number}
     */
    getCurrentFrequency() {
        return this.currentFrequency;
    }

    /**
     * 一键从 0Hz 软启动加速至目标频率 (Hz)
     * @param {number} targetFreq 
     */
    start(targetFreq = 50.0) {
        this.setTargetFrequency(targetFreq);
    }

    /**
     * 受控平滑减速停机归零
     */
    stop() {
        this.setTargetFrequency(0.0);
    }

    /**
     * 开启或关闭转差补偿
     * @param {boolean} enabled 
     */
    setSlipCompensation(enabled) {
        this.slipCompEnabled = Boolean(enabled);
        if (!this.slipCompEnabled) {
            this.filteredDeltaFreq = 0.0;
        }
    }

    /**
     * 查询当前转差补偿使能状态
     * @returns {boolean}
     */
    isSlipCompensationEnabled() {
        return this.slipCompEnabled;
    }

    /**
     * 动态更新负载/电磁阻力矩反馈 (N·m)
     * @param {number} torque 
     */
    updateLoadTorque(torque) {
        this.loadTorque = Math.max(0.0, Number(torque) || 0.0);
    }

    /**
     * 计算工业级转差补偿目标前馈频率增量 Δf_target (Hz)
     * Δf = f_slip_nominal * (Te / TN)
     * @returns {number}
     */
    getTargetSlipCompensationDelta() {
        if (!this.slipCompEnabled || this.currentFrequency <= 0.5) {
            return 0.0;
        }
        const delta = this.nominalSlipFreq * (this.loadTorque / this.ratedTorque);
        return Number(Math.min(3.5, Math.max(0.0, delta)).toFixed(2));
    }

    /**
     * 获取经过一阶惯性低通滤波后的实时转差补偿频率增量 Δf (Hz)
     * @returns {number}
     */
    getSlipCompensationDelta() {
        if (!this.slipCompEnabled || this.currentFrequency <= 0.5) {
            return 0.0;
        }
        // 若未进入数值积分 step 循环，返回静态代数目标值以兼容即时查询
        if (!this.hasStepped || this.compFilterTau <= 0) {
            return this.getTargetSlipCompensationDelta();
        }
        return Number(this.filteredDeltaFreq.toFixed(2));
    }

    /**
     * 获取叠加转差补偿后的实际驱动输出频率 (Hz)
     * @returns {number}
     */
    getActiveFrequency() {
        return Number((this.currentFrequency + this.getSlipCompensationDelta()).toFixed(2));
    }

    /**
     * 获取当前旋转磁场同步转速 (RPM)
     * @returns {number}
     */
    getSyncRpm() {
        return Math.round((60.0 * this.currentFrequency) / this.polePairs);
    }

    /**
     * V/f 压频控制计算实时相电压 (V)
     * 保持主磁通恒定：
     * 1. 低频段 (0~10Hz) 施加转矩提升补偿 (V_boost)，克服定子相电阻压降 I1*R1
     * 2. 正常段 (10~50Hz) 严格维持恒压频比 4.4 V/Hz
     * 3. 弱磁段 (>50Hz) 保持额定相电压 220V 不变
     * @param {number} [freq] 可选指定频率，缺省为当前频率
     * @returns {number}
     */
    getVoltage(freq = undefined) {
        const f = freq !== undefined ? Number(freq) : this.currentFrequency;
        if (f <= 0) return this.vBoost;
        if (f < 10.0) {
            const boostRemain = this.vBoost * (1.0 - f / 10.0);
            return Number((boostRemain + this.ratedVoltage * (f / 50.0)).toFixed(1));
        }
        return Number(Math.min(this.ratedVoltage, this.ratedVoltage * (f / 50.0)).toFixed(1));
    }

    /**
     * 获取变频器当前状态
     * @returns {'accelerating' | 'decelerating' | 'steady'}
     */
    getState() {
        const diff = this.targetFrequency - this.currentFrequency;
        if (diff > 0.1) return 'accelerating';
        if (diff < -0.1) return 'decelerating';
        return 'steady';
    }

    /**
     * 是否正处于加减速斜坡过程中
     * @returns {boolean}
     */
    isRamping() {
        return Math.abs(this.targetFrequency - this.currentFrequency) > 0.05;
    }

    /**
     * 注册变频状态变化监听回调
     * @param {(data: object) => void} cb 
     */
    onUpdate(cb) {
        if (typeof cb === 'function') {
            this.listeners.push(cb);
        }
    }

    /**
     * 单步积分加减速斜坡发生器
     * @param {number} dt 仿真步长 (s)
     * @returns {number} 更新后的当前频率 (Hz)
     */
    step(dt) {
        this.hasStepped = true;

        if (Math.abs(this.currentFrequency - this.targetFrequency) < 1e-4) {
            this.currentFrequency = this.targetFrequency;
        } else if (this.currentFrequency < this.targetFrequency) {
            const next = this.currentFrequency + this.accRate * dt;
            this.currentFrequency = next >= this.targetFrequency ? this.targetFrequency : Number(next.toFixed(4));
        } else {
            const next = this.currentFrequency - this.decRate * dt;
            this.currentFrequency = next <= this.targetFrequency ? this.targetFrequency : Number(next.toFixed(4));
        }

        // 工业级转差补偿一阶低通惯性滤波积分: tau * d(Δf)/dt + Δf = Δf_target
        const targetDelta = this.getTargetSlipCompensationDelta();
        if (this.compFilterTau > 0 && dt > 0) {
            const alpha = Math.min(1.0, dt / (this.compFilterTau + dt));
            this.filteredDeltaFreq += (targetDelta - this.filteredDeltaFreq) * alpha;
        } else {
            this.filteredDeltaFreq = targetDelta;
        }

        const output = this.getOutput();
        for (const cb of this.listeners) {
            cb(output);
        }

        return output;
    }

    /**
     * 获取完整电气驱动参量快照
     * @returns {object}
     */
    getOutput() {
        const deltaFreq = this.getSlipCompensationDelta();
        const activeFreq = Number((this.currentFrequency + deltaFreq).toFixed(2));
        return {
            frequency: this.currentFrequency,
            deltaFreq,
            activeFrequency: activeFreq,
            targetFrequency: this.targetFrequency,
            syncRpm: this.getSyncRpm(),
            activeSyncRpm: Math.round((60.0 * activeFreq) / this.polePairs),
            voltage: Number(this.getVoltage().toFixed(1)),
            state: this.getState(),
            isRamping: this.isRamping(),
            slipCompEnabled: this.slipCompEnabled,
            loadTorque: this.loadTorque
        };
    }
}

// 模块导出支持
if (typeof exports !== 'undefined') {
    module.exports = { VFDController };
} else if (typeof window !== 'undefined') {
    window.VFDController = VFDController;
}
