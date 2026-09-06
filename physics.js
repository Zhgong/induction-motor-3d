/**
 * 鼠笼式异步电机物理运动学与电磁计算核心模块
 * 兼容 Node.js 测试与浏览器运行环境
 */

/**
 * 计算转差率 s = (ω_s - ω) / ω_s
 * @param {number} omegaS 同步磁场角速度
 * @param {number} omegaRotor 转子实际机械角速度
 * @returns {number} 转差率 (0.0 ~ 1.0)
 */
function calculateSlip(omegaS, omegaRotor) {
    if (omegaS <= 0) return 0.0;
    const s = (omegaS - omegaRotor) / omegaS;
    return Math.max(0.0, Math.min(1.0, s));
}

/**
 * 经典克罗斯 (Kloss) 实用转矩公式
 * T_e = 2 * T_max / (s/s_k + s_k/s)
 * @param {number} slip 转差率
 * @param {number} T_max 最大电磁转矩 (N·m), 默认 75
 * @param {number} s_k 临界转差率, 默认 0.16
 * @returns {number} 电磁转矩 (N·m)
 */
function calculateTorque(slip, T_max = 75, s_k = 0.16) {
    if (slip <= 0.00001) return 0.0;
    const denom = (slip / s_k) + (s_k / slip);
    return (2 * T_max) / denom;
}

/**
 * 导条相对切割感应电流计算
 * 转子感应电动势与电流与相对切割速度(即转差率)成正比
 * @param {number} slip 转差率
 * @returns {number} 感应电流强度 (A)
 */
function calculateCurrent(slip) {
    if (slip <= 0.00001) return 0.0;
    return Number((slip * 40).toFixed(1));
}

/**
 * 单步运动学与角位移步进计算 (统一全部旋转正负号)
 * @param {object} state 当前状态 { omegaS, slip, timeScale }
 * @param {number} rawDt 真实时间步长 (s)
 * @returns {object} 本步角位移增量与新角速度
 */
function stepKinematics(state, rawDt) {
    const isPaused = Boolean(state.isPaused);
    const timeScale = state.timeScale !== undefined ? state.timeScale : 1.0;
    const dt = isPaused ? 0 : rawDt * timeScale;

    const omegaS = state.omegaS;
    const omegaRotor = omegaS * (1.0 - state.slip);

    // 计算各组件在当前帧的角位移增量 dTheta
    // 在统一的坐标系中，磁场、转子、红针、黄针角速度方向必须绝对一致 (均为正向)
    const dFieldAngle = isPaused ? 0 : omegaS * dt;
    const dRotorAngle = isPaused ? 0 : omegaRotor * dt;
    const dRedNeedleAngle = dFieldAngle;      // 红针随磁场同步转动
    const dYellowNeedleAngle = dRotorAngle;   // 黄针随转子同步转动

    return {
        dt,
        omegaS,
        omegaRotor,
        dFieldAngle,
        dRotorAngle,
        dRedNeedleAngle,
        dYellowNeedleAngle
    };
}

/**
 * 旋转方向物理守恒断言校验
 * 磁场、转子、红针、黄针的角位移增量符号必须严格同向
 * @param {number} dField 磁场角位移增量
 * @param {number} dRotor 转子角位移增量
 * @param {number} dRed 红针角位移增量
 * @param {number} dYellow 黄针角位移增量
 * @returns {boolean}
 */
function verifyRotationConsistency(dField, dRotor, dRed, dYellow) {
    // 四者乘积必须严格大于零，且各分项两两乘积必须为正
    return (
        dField * dRotor > 0 &&
        dRotor * dYellow > 0 &&
        dField * dRed > 0 &&
        dRed * dYellow > 0
    );
}

/**
 * 计算两个 2D 向量 (x, z) 在 X-Z 旋转平面上的空间夹角 (单位: 度)
 * @param {Array<number>} v1 [x, z]
 * @param {Array<number>} v2 [x, z]
 * @returns {number} 夹角 (0° ~ 180°)
 */
function calculatePhaseOffset(v1, v2) {
    const dot = v1[0] * v2[0] + v1[1] * v2[1];
    const mag1 = Math.sqrt(v1[0] * v1[0] + v1[1] * v1[1]);
    const mag2 = Math.sqrt(v2[0] * v2[0] + v2[1] * v2[1]);
    if (mag1 === 0 || mag2 === 0) return 0;
    const cosTheta = Math.max(-1, Math.min(1, dot / (mag1 * mag2)));
    const rad = Math.acos(cosTheta);
    return Math.round((rad * 180) / Math.PI);
}

// 电机基准几何配置 (所有向量严格归一化到 +X 轴 0° 基准)
const CURRENT_GEOMETRY_CONFIG = {
    // 磁场 N 极主轴在 +X 轴: (2.8, 0)
    northPoleVector: [2.8, 0],
    // 红色指针主轴在 +X 轴: (1, 0)
    redNeedleVector: [1, 0],
    // 鼠笼银白特征导条在 +X 轴: (2.05, 0)
    silverBarVector: [2.05, 0],
    // 黄色指针在 +X 轴: (1, 0)
    yellowNeedleVector: [1, 0]
};

// 计算转子逆时针旋转时导条在 X-Z 平面上的正向切向线速度单位矢量 (v = dr/dt)
function calculateRotorVelocityTangent(angle) {
    return [Math.sin(angle), -Math.cos(angle)];
}

// 生产环境所使用的安培力切向矢量定义 (严格同向向前驱动转子)
function calculateForceTangent(angle) {
    return [Math.sin(angle), -Math.cos(angle)];
}

// 检验安培力与旋转速度矢量是否同向驱动 (点积 Dot Product > 0)
function verifyForceDriveConsistency(angle, forceFunc = calculateForceTangent) {
    const v = calculateRotorVelocityTangent(angle);
    const f = forceFunc(angle);
    // 内积 dot = v_x * f_x + v_z * f_z
    return v[0] * f[0] + v[1] * f[1];
}

/**
 * 判断导条是否处于有效磁通切割区 (近 N 极或 S 极主通量区)
 * 仅在切割区导条产生显著安培力，中性区安培力归零并隐藏
 * @param {number} barAngle 导条在转子上的物理角位置
 * @param {number} fieldRelativeAngle 磁场相对于转子的角位置
 * @param {number} activeSpanRad 切割区角跨度 (默认 PI/4 即 ±45°)
 * @returns {boolean}
 */
function isBarInActiveFluxZone(barAngle, fieldRelativeAngle, activeSpanRad = Math.PI / 4) {
    // 计算相对角偏差并归一化到 [-PI, PI]
    let diff = (barAngle - fieldRelativeAngle) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;

    // N 极主轴位于 diff = 0，S 极主轴位于 diff = ±PI
    const nearNorth = Math.abs(diff) <= activeSpanRad;
    const nearSouth = Math.abs(Math.PI - Math.abs(diff)) <= activeSpanRad;
    return nearNorth || nearSouth;
}

/**
 * 计算导条上的安培力显示状态及长度
 * @param {number} barAngle 导条物理角位置
 * @param {number} fieldRelativeAngle 磁场相对于转子的角位置
 * @param {number} maxForceLength 矢量最大长度 (默认 0.9)
 * @param {number} activeSpanRad 切割区角跨度 (默认 PI/4 即 ±45°)
 * @returns {{ visible: boolean, length: number }}
 */
function calculateForceArrowDisplay(barAngle, fieldRelativeAngle, maxForceLength = 0.9, activeSpanRad = Math.PI / 4) {
    const inZone = isBarInActiveFluxZone(barAngle, fieldRelativeAngle, activeSpanRad);
    if (!inZone) {
        return { visible: false, length: 0 };
    }
    const diff = barAngle - fieldRelativeAngle;
    const cosVal = Math.abs(Math.cos(diff));
    return {
        visible: true,
        length: Number((cosVal * maxForceLength).toFixed(3))
    };
}

/**
 * 基于空间三维/二维点积判断导条是否处于磁束切割区 (三维欧氏空间不变量)
 * @param {Array<number>} barPos [x, z] 导条坐标
 * @param {Array<number>} fieldAxis [x, z] 磁场两极主轴坐标 (指向 N 极)
 * @param {number} thresholdCos 判定阈值 (默认 0.75，对应约 ±41° 极弧覆盖区)
 * @returns {boolean}
 */
function isBarCuttingFieldVector(barPos, fieldAxis, thresholdCos = 0.75) {
    const barMag = Math.hypot(barPos[0], barPos[1]);
    const fieldMag = Math.hypot(fieldAxis[0], fieldAxis[1]);
    if (barMag === 0 || fieldMag === 0) return false;
    const dot = (barPos[0] * fieldAxis[0] + barPos[1] * fieldAxis[1]) / (barMag * fieldMag);
    return Math.abs(dot) >= thresholdCos;
}

/**
 * 基于空间矢量点积计算导条安培力箭头显示状态与长度
 * @param {Array<number>} barPos [x, z]
 * @param {Array<number>} fieldAxis [x, z]
 * @param {number} maxForceLength 矢量最大长度 (默认 0.95)
 * @param {number} thresholdCos 判定阈值 (默认 0.75)
 * @returns {{ visible: boolean, length: number }}
 */
function calculateForceArrowDisplayByVector(barPos, fieldAxis, maxForceLength = 0.95, thresholdCos = 0.75) {
    const barMag = Math.hypot(barPos[0], barPos[1]);
    const fieldMag = Math.hypot(fieldAxis[0], fieldAxis[1]);
    if (barMag === 0 || fieldMag === 0) return { visible: false, length: 0 };
    const dot = (barPos[0] * fieldAxis[0] + barPos[1] * fieldAxis[1]) / (barMag * fieldMag);
    const absDot = Math.abs(dot);
    if (absDot < thresholdCos) {
        return { visible: false, length: 0 };
    }
    return {
        visible: true,
        length: Number((absDot * maxForceLength).toFixed(3))
    };
}

/**
 * 基于空间三维磁束物理截面垂直距离判定导条是否处于磁束内部
 * @param {Array<number>} barPos [x, z] 导条坐标
 * @param {Array<number>} fieldAxis [x, z] 磁场两极主轴坐标 (指向 N 极)
 * @param {number} beamHalfWidth 磁束实际物理半宽度 (默认 0.85)
 * @returns {boolean}
 */
function isBarInsideFluxBeam(barPos, fieldAxis, beamHalfWidth = 0.85) {
    const fieldMag = Math.hypot(fieldAxis[0], fieldAxis[1]);
    if (fieldMag === 0) return false;
    const dPerp = Math.abs(barPos[1] * fieldAxis[0] - barPos[0] * fieldAxis[1]) / fieldMag;
    return dPerp <= beamHalfWidth;
}

/**
 * 基于空间磁束实体碰撞截面与平滑边缘衰减计算安培力箭头
 * @param {Array<number>} barPos [x, z]
 * @param {Array<number>} fieldAxis [x, z]
 * @param {number} beamHalfWidth 磁束实际物理半宽度 (默认 0.85)
 * @param {number} maxForceLength 矢量最大长度 (默认 0.95)
 * @returns {{ visible: boolean, length: number }}
 */
function calculateBeamCrossSectionCutting(barPos, fieldAxis, beamHalfWidth = 0.85, maxForceLength = 0.95) {
    const fieldMag = Math.hypot(fieldAxis[0], fieldAxis[1]);
    if (fieldMag === 0) return { visible: false, length: 0 };
    const dPerp = Math.abs(barPos[1] * fieldAxis[0] - barPos[0] * fieldAxis[1]) / fieldMag;
    if (dPerp > beamHalfWidth) {
        return { visible: false, length: 0 };
    }
    // 余弦平滑衰减：中心线 dPerp = 0 处受力最大，边缘 dPerp = beamHalfWidth 处平滑过渡到 0
    const factor = Math.cos((Math.PI / 2) * (dPerp / beamHalfWidth));
    const forceLen = Number((factor * maxForceLength).toFixed(3));
    return {
        visible: true,
        length: Math.max(0.18, forceLen)
    };
}

// 电机典型铭牌与 T 型等效电路参数基准 (2.2kW 4极标准工业异步电机)
const MOTOR_SPECS = {
    frequency: 50.0,            // 电网工频 f (Hz)
    polePairs: 2,               // 极对数 p (4极电机)
    ratedVoltage: 380,          // 额定线电压 (V)
    phaseVoltage: 220,          // 额定相电压 (V)
    R1: 1.8,                    // 定子相电阻 (Ω)
    X1: 2.8,                    // 定子漏抗 (Ω)
    R2_prime: 1.5,              // 转子折算电阻 (Ω)
    X2_prime: 2.5,              // 转子折算漏抗 (Ω)
    ratedSlip: 0.0333           // 额定转差率 (3.33%)
};

/**
 * 严谨异步电机等效电路与电磁参数解算器
 * @param {object} params 配置与工况参数
 * @returns {object} 完整电磁计算物理状态
 */
function calculateMotorOperatingState(params = {}) {
    const f = params.frequency !== undefined ? params.frequency : (MOTOR_SPECS.frequency || 50.0);
    const p = params.polePairs !== undefined ? params.polePairs : (MOTOR_SPECS.polePairs || 2);
    const U1 = params.phaseVoltage !== undefined 
        ? params.phaseVoltage 
        : (params.ratedVoltage ? params.ratedVoltage / Math.sqrt(3) : 220);

    const R1 = params.R1 !== undefined ? params.R1 : MOTOR_SPECS.R1;
    const X1 = params.X1 !== undefined ? params.X1 : MOTOR_SPECS.X1;
    const R2_prime = params.R2_prime !== undefined ? params.R2_prime : MOTOR_SPECS.R2_prime;
    const X2_prime = params.X2_prime !== undefined ? params.X2_prime : MOTOR_SPECS.X2_prime;

    // 1. 同步转速与物理角速度
    const syncRpm = Math.round((60 * f) / p);
    const omegaS_phys = (2 * Math.PI * syncRpm) / 60;

    // 2. 转差率与转子机械转速判定
    let s, rotorRpm;
    if (params.slip !== undefined) {
        s = Math.max(0.0, Math.min(1.0, params.slip));
        rotorRpm = Math.round(syncRpm * (1.0 - s));
    } else if (params.rotorRpm !== undefined) {
        rotorRpm = Math.max(0.0, Math.min(syncRpm, params.rotorRpm));
        s = syncRpm > 0 ? (syncRpm - rotorRpm) / syncRpm : 0.0;
    } else {
        s = MOTOR_SPECS.ratedSlip || 0.0333;
        rotorRpm = Math.round(syncRpm * (1.0 - s));
    }

    // 3. 临界转差率与颠覆转矩 (由等效电路戴维宁定理推导，omegaS_phys 已为机械同步角速度)
    const Z_thev = Math.sqrt(R1 * R1 + (X1 + X2_prime) * (X1 + X2_prime));
    const criticalSlip = R2_prime / Z_thev;
    const T_max = (3 * U1 * U1) / (2 * omegaS_phys * (R1 + Z_thev));

    // 4. 等效电路转子相电流与电磁功率
    let I2_prime = 0.0;
    let torque = 0.0;
    let Pem = 0.0;

    if (s > 1e-5) {
        const R2_eff = R2_prime / s;
        const R_total = R1 + R2_eff;
        const X_total = X1 + X2_prime;
        const Z_total = Math.sqrt(R_total * R_total + X_total * X_total);

        I2_prime = U1 / Z_total;
        Pem = 3 * I2_prime * I2_prime * R2_eff;
        torque = Pem / omegaS_phys;
    }

    return {
        frequency: f,
        polePairs: p,
        syncRpm,
        omegaS_phys,
        rotorRpm,
        slip: s,
        slipPercent: (s * 100).toFixed(1) + '%',
        current: Number(I2_prime.toFixed(1)),
        torque: Number(torque.toFixed(1)),
        Pem: Math.round(Pem),
        criticalSlip: Number(criticalSlip.toFixed(3)),
        T_max: Number(T_max.toFixed(1))
    };
}

/**
 * 变频调速视觉旋转角速度缩放器
 * @param {number} frequency 当前电网/变频器频率 (Hz)
 * @param {number} baseOmegaS 50Hz 时的基准渲染角速度 (rad/s)
 * @param {number} baseFreq 基准频率 (Hz, 默认 50.0)
 * @returns {number} 缩放后的视觉角速度
 */
function calculateVFDVisualOmega(frequency, baseOmegaS = 1.6, baseFreq = 50.0) {
    if (baseFreq <= 0) return baseOmegaS;
    const ratio = Math.max(0.0, frequency) / baseFreq;
    return Number((baseOmegaS * ratio).toFixed(5));
}

/**
 * 爆炸分解视图空间偏移向量解算器 (严格沿唯一旋转中心 Y 轴同心展开)
 * 彻底消除非轴向偏心位移，确保各部件自转时保持绝对同轴、绝不错位
 * @param {number} progress 展开进度 (0.0 装配态 ~ 1.0 完全展开)
 * @returns {Record<string, [number, number, number]>} 各组件 [x, y, z] 空间偏移增量
 */
function calculateExplodedOffsets(progress) {
    const t = Math.max(0.0, Math.min(1.0, progress));
    return {
        // 1. 顶部同轴双针转差罗盘：垂直沿 +Y 轴大幅抬升，居高俯瞰全景 (+Y)
        slipDial: [0, Number((t * 5.2).toFixed(4)), 0],
        // 2. 气隙旋转磁场：两极标球与磁束向上微升 (+Y)
        magneticField: [0, Number((t * 1.5).toFixed(4)), 0],
        // 3. 鼠笼导电框架 (16导条与短路端环)：沿 +Y 轴向上滑脱抽出，暴露气隙与铁芯 (+Y)
        squirrelCage: [0, Number((t * 2.8).toFixed(4)), 0],
        // 4. 感应电流微粒系统：附着于导条，同心同轴同步上升 (+Y)
        inducedCurrent: [0, Number((t * 2.8).toFixed(4)), 0],
        // 5. 切向安培力矢量组：附着于导条，同心同轴同步上升 (+Y)
        ampereForce: [0, Number((t * 2.8).toFixed(4)), 0],
        // 6. 转子硅钢叠片铁芯与 45# 不锈钢转轴：保持中心基准不动 (0)
        rotorCore: [0, 0, 0],
        // 7. 定子机座与紫铜绕组：沿 -Y 轴向下滑脱 (-Y)，与鼠笼双向拉开净间隙
        stator: [0, Number((-t * 3.6).toFixed(4)), 0]
    };
}

/**
 * 真实异步电机机电动力学微分方程数值步进解算器
 * 基于转子转动惯量 J 与净转矩平衡: J * d(omega)/dt = Te(s) - TL
 * 真实呈现变频阶跃时: 转速差激增 -> 转差率暴增 -> 电流与转矩突增 -> 转子加速追赶 -> 稳定回落至额定转差率
 * @param {object} state 当前物理状态 { frequency, rotorRpm, ... }
 * @param {number} dt 仿真时间步长 (s)
 * @param {number} TL 负载阻力矩 (N·m, 默认 18.0)
 * @param {number} J 等效转动惯量 (kg·m², 默认 0.08)
 * @returns {object} 更新后的瞬态与稳态物理参数
 */
function stepMotorElectromechanicalDynamics(state, dt, TL = 18.0, J = 0.10) {
    const f = state.frequency !== undefined ? Number(state.frequency) : 50.0;
    const p = 2;
    const syncRpm = Math.round((60 * f) / p);

    if (f <= 0.05) {
        let rRpm = state.rotorRpm !== undefined ? state.rotorRpm : 0.0;
        rRpm = Math.max(0.0, rRpm - Math.max(80.0, rRpm * 4.0) * dt);
        return {
            frequency: 0.0,
            syncRpm: 0,
            omegaS_phys: 0,
            rotorRpm: Math.round(rRpm * 10) / 10,
            slip: 0.0,
            slipPercent: '0.0%',
            current: 0.0,
            torque: 0.0,
            isTransient: rRpm > 1.0
        };
    }

    const omegaS_phys = (2 * Math.PI * syncRpm) / 60;

    // 1. 工业级变频器 V/f 恒压频比特性 (电压随频率线性调节，并保留 22V 低频转矩提升压降补偿)
    const fRatio = Math.max(0.1, f / 50.0);
    const U1 = Math.min(220.0, 22.0 + (220.0 - 22.0) * Math.min(1.0, f / 50.0));
    const R1 = MOTOR_SPECS.R1;
    const X1 = MOTOR_SPECS.X1 * fRatio;
    const R2_prime = MOTOR_SPECS.R2_prime;
    const X2_prime = MOTOR_SPECS.X2_prime * fRatio;

    // 工业负载力矩平滑自适应 (兼顾恒转矩与流体阻力，保证低频启动不过载；基频段完全承载设定负载)
    const maxLowFreqCap = 8.0 + Math.max(10.0, TL - 8.0) * fRatio;
    const effectiveTL = Math.min(TL, maxLowFreqCap);

    let rRpm = state.rotorRpm !== undefined ? state.rotorRpm : syncRpm * 0.967;

    // 2. 细分子步阻尼数值积分 (Sub-stepping 5步，彻底消除显式欧拉刚性超调震荡)
    const subSteps = 5;
    const subDt = dt / subSteps;
    let finalTe = 0.0;
    let finalCurrent = 0.0;
    let finalSlip = 0.0;

    for (let step = 0; step < subSteps; step++) {
        const s = syncRpm > 0 ? (syncRpm - rRpm) / syncRpm : 0.0;
        finalSlip = s;
        const absS = Math.max(0.001, Math.min(1.0, Math.abs(s)));

        const R2_eff = R2_prime / absS;
        const R_tot = R1 + R2_eff;
        const X_tot = X1 + X2_prime;
        const Z_tot = Math.sqrt(R_tot * R_tot + X_tot * X_tot);
        const I2 = U1 / Z_tot;
        const Pem = 3 * I2 * I2 * R2_eff;
        const TeRaw = Pem / omegaS_phys;
        const Te = s >= 0 ? TeRaw : -TeRaw * 0.8;

        finalTe = Te;
        finalCurrent = I2;

        const netTorque = Te - effectiveTL;
        // 半隐式数值阻尼项: 吸收多余动能，避免离散时间步长超调反弹
        const damping = 0.6;
        const dRpmPerSec = (netTorque / (J + damping * subDt)) * (60 / (2 * Math.PI));
        rRpm += dRpmPerSec * subDt;

        // 自然物理转速上限保护 (不设刚性硬截断墙)
        if (rRpm > syncRpm * 0.995 && Te >= effectiveTL) {
            rRpm = syncRpm * 0.995;
        }
        if (rRpm < 0) rRpm = 0;
    }

    // 稳态判定：净转矩进入死区则稳定收敛于平衡点
    const isTransient = Math.abs(finalTe - effectiveTL) > 0.6;

    return {
        frequency: f,
        syncRpm,
        omegaS_phys,
        rotorRpm: Math.round(rRpm * 10) / 10,
        slip: finalSlip,
        slipPercent: formatSlipDisplay(finalSlip),
        current: Number(finalCurrent.toFixed(1)),
        torque: Number(finalTe.toFixed(1)),
        isTransient
    };
}

/**
 * 工业级变频器 (VFD) 加减速斜坡发生器 (Ramp Generator)
 * 工业安全规范：严禁供电频率阶跃突跳，避免直流母线过压炸机与轴系扭转冲击
 * @param {number} currentFreq 当前实时输出频率 (Hz)
 * @param {number} targetFreq 用户设定目标频率 (Hz)
 * @param {number} dt 仿真时间步长 (s)
 * @param {number} accRate 加速度斜率 (Hz/s, 默认 12.0)
 * @param {number} decRate 减速度斜率 (Hz/s, 默认 10.0)
 * @returns {number} 步进后的实时供电频率 (Hz)
 */
function stepVFDRamp(currentFreq, targetFreq, dt, accRate = 12.0, decRate = 10.0) {
    if (Math.abs(currentFreq - targetFreq) < 1e-4) {
        return targetFreq;
    }
    if (currentFreq < targetFreq) {
        const next = currentFreq + accRate * dt;
        return next >= targetFreq ? targetFreq : Number(next.toFixed(4));
    } else {
        const next = currentFreq - decRate * dt;
        return next <= targetFreq ? targetFreq : Number(next.toFixed(4));
    }
}

/**
 * 转差率显示自适应格式化 (紧凑、防排版挤压与重叠)
 * @param {number} slip 转差率浮点数
 * @returns {string} 紧凑格式化文本
 */
function formatSlipDisplay(slip) {
    if (slip < -0.0005) {
        return `制动 ${(slip * 100).toFixed(1)}%`;
    }
    return `${(Math.max(0.0, slip) * 100).toFixed(1)}%`;
}

/**
 * 导条内部感应电流微粒轴向位移与流速物理积分
 * @param {object} params
 * @param {number} params.currentProgress 当前沿导条轴向位置 progress (0.0 ~ 1.0)
 * @param {number} params.relativePhase 导条相对磁场主轴夹角 (rad)
 * @param {number} params.current 转子感应电流强度 (A)
 * @param {number} params.dt 仿真步长 (s)
 * @param {number} [params.timeScale=1.0] 时间缩放 (如 0.2x 慢放)
 * @param {boolean} [params.isPaused=false] 动画是否暂停
 * @param {number} [params.baseSpeed=0.53] 1.0x 额定工况基准穿越速度 (progress/s, 约 1.8s 穿行全长)
 * @returns {object} { nextProgress, deltaProgress, currentDir, speed, intensity }
 */
function calculateParticleFlowProgress({
    currentProgress = 0,
    relativePhase = 0,
    current = 4.5,
    dt = 0.016,
    timeScale = 1.0,
    isPaused = false,
    baseSpeed = 0.53
} = {}) {
    if (isPaused || dt <= 0) {
        return {
            nextProgress: currentProgress,
            deltaProgress: 0,
            currentDir: Math.cos(relativePhase) >= 0 ? 1 : -1,
            speed: 0,
            intensity: 0
        };
    }

    const cosVal = Math.cos(relativePhase);
    const currentDir = cosVal >= 0 ? 1 : -1;
    const intensity = Math.abs(cosVal);

    // 速度与电流强度成正比，按余弦磁通密度加权，严格响应时间缩放 timeScale
    const currentNorm = Math.max(0.1, current / 4.5);
    const speed = baseSpeed * currentNorm * intensity * currentDir * timeScale;
    const deltaProgress = speed * dt;

    let nextProgress = (currentProgress + deltaProgress) % 1.0;
    if (nextProgress < 0) nextProgress += 1.0;

    return {
        nextProgress,
        deltaProgress,
        currentDir,
        speed,
        intensity
    };
}

/**
 * 转子焦耳发热铜损与机电功率守恒计算
 * 物理定律：P_em = P_mech + P_cu2，其中转子铜损 P_cu2 = s * P_em 严格与转差率成正比！
 * @param {object} params
 * @param {number} params.torque 电磁转矩 Te (N·m)
 * @param {number} params.syncRpm 同步磁场转速 ns (RPM)
 * @param {number} params.slip 转差率 s (0.0 ~ 1.0)
 * @returns {object} { Pem, Pcu2, Pmech, thermalStatus }
 */
function calculateRotorThermalLosses(params = {}) {
    const Te = Math.max(0.0, Number(params.torque) || 0.0);
    const ns = Math.max(0.0, Number(params.syncRpm) || 0.0);
    const s = Math.max(0.0, Math.min(1.0, Number(params.slip) || 0.0));

    const omegaS = (2 * Math.PI * ns) / 60.0;
    const Pem = Number((omegaS * Te).toFixed(1));

    let Pcu2 = 0.0;
    let Pmech = 0.0;

    if (s >= 1.0 || ns <= 0) {
        // 堵转/静止状态：机械轴功率绝对为 0，电磁功率 100% 转化为转子导条发热
        Pmech = 0.0;
        Pcu2 = Pem;
    } else if (s <= 0.0001) {
        Pcu2 = 0.0;
        Pmech = Pem;
    } else {
        Pcu2 = Number((s * Pem).toFixed(1));
        Pmech = Number(((1.0 - s) * Pem).toFixed(1));
    }

    let thermalStatus = 'normal';
    if (s >= 0.8 || (s > 0.4 && Pcu2 > 1500)) {
        thermalStatus = 'danger_overheat'; // 堵转严重过热，数秒即熔毁绝缘
    } else if (s > 0.12 || Pcu2 > 600) {
        thermalStatus = 'warning';         // 临界过载发热，不可持久运行
    }

    return {
        Pem,
        Pcu2,
        Pmech,
        copperLossW: Pcu2,
        copperLossFraction: s,
        slipRatio: s,
        heatPercent: Number((s * 100).toFixed(1)),
        thermalStatus,
        isSevereOverheating: thermalStatus === 'danger_overheat'
    };
}

/**
 * 生成全域标准 Kloss 机械特性曲线离散采样点集
 * @param {number} T_max 最大颠覆转矩 (N·m, 默认 52.0)
 * @param {number} s_k 临界转差率 (默认 0.16)
 * @param {number} points 采样点数量 (默认 51)
 * @returns {Array<{ slip: number, torque: number }>}
 */
function generateKlossCurveData(T_max = 52.0, s_k = 0.16, points = 51) {
    const curve = [];
    const count = Math.max(10, points);
    for (let i = 0; i < count; i++) {
        const s = Number((i / (count - 1)).toFixed(4));
        const te = calculateTorque(s, T_max, s_k);
        curve.push({
            slip: Number(s.toFixed(3)),
            torque: Number(te.toFixed(2))
        });
    }
    return curve;
}

/**
 * 校验电机运行静稳定性判据与工作区判定
 * 静稳定判据：dTe/ds > 0 为稳定区，dTe/ds < 0 为失步堵转区
 * @param {number} slip 当前转差率
 * @param {number} s_k 临界转差率
 * @returns {{ isStable: boolean, zone: string, label: string }}
 */
function checkMotorStability(slip, s_k = 0.16) {
    const s = Math.max(0.0, Number(slip) || 0.0);
    if (s <= 0.06) {
        return {
            isStable: true,
            zone: 'stable_linear',
            label: '稳定线性区 (高效率/极低发热/转矩随转差正比增大)'
        };
    } else if (s <= s_k + 0.02) {
        return {
            isStable: true,
            zone: 'critical_peak',
            label: '临界颠覆过渡区 (达最大颠覆转矩峰值 T_max)'
        };
    } else {
        return {
            isStable: false,
            zone: 'unstable_pullout',
            label: '颠覆失步堵转区 (转矩骤降/剧烈发热/随时失步停转)'
        };
    }
}

// 模块导出 (支持 ESM、CommonJS 和 浏览器)
if (typeof exports !== 'undefined') {
    module.exports = {
        calculateSlip,
        calculateTorque,
        calculateCurrent,
        stepKinematics,
        verifyRotationConsistency,
        calculatePhaseOffset,
        CURRENT_GEOMETRY_CONFIG,
        calculateRotorVelocityTangent,
        calculateForceTangent,
        verifyForceDriveConsistency,
        isBarInActiveFluxZone,
        calculateForceArrowDisplay,
        isBarCuttingFieldVector,
        calculateForceArrowDisplayByVector,
        isBarInsideFluxBeam,
        calculateBeamCrossSectionCutting,
        MOTOR_SPECS,
        calculateMotorOperatingState,
        calculateVFDVisualOmega,
        calculateExplodedOffsets,
        stepMotorElectromechanicalDynamics,
        stepVFDRamp,
        formatSlipDisplay,
        calculateParticleFlowProgress,
        calculateRotorThermalLosses,
        generateKlossCurveData,
        checkMotorStability
    };
} else if (typeof window !== 'undefined') {
    window.MotorPhysics = {
        calculateSlip,
        calculateTorque,
        calculateCurrent,
        stepKinematics,
        verifyRotationConsistency,
        calculatePhaseOffset,
        CURRENT_GEOMETRY_CONFIG,
        calculateRotorVelocityTangent,
        calculateForceTangent,
        verifyForceDriveConsistency,
        isBarInActiveFluxZone,
        calculateForceArrowDisplay,
        isBarCuttingFieldVector,
        calculateForceArrowDisplayByVector,
        isBarInsideFluxBeam,
        calculateBeamCrossSectionCutting,
        MOTOR_SPECS,
        calculateMotorOperatingState,
        calculateVFDVisualOmega,
        calculateExplodedOffsets,
        stepMotorElectromechanicalDynamics,
        stepVFDRamp,
        formatSlipDisplay,
        calculateParticleFlowProgress,
        calculateRotorThermalLosses,
        generateKlossCurveData,
        checkMotorStability
    };
}

