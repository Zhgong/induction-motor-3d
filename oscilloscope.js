/**
 * 示波器环形数据缓冲区 (OscilloscopeBuffer)
 * 采用定长环形存储，杜绝内存泄漏，保障时间序列波形平滑推进
 */
class OscilloscopeBuffer {
    /**
     * @param {number} capacity 最大数据点容量 (默认 300 点，约 5~6 秒历史数据)
     */
    constructor(capacity = 300) {
        this.capacity = capacity;
        this.data = [];
    }

    /**
     * 推入新的时间截面采样数据
     * @param {object} item { t, syncRpm, rotorRpm, torque, slip }
     */
    push(item) {
        this.data.push(item);
        if (this.data.length > this.capacity) {
            this.data.shift();
        }
    }

    /**
     * 当前存储的数据点数
     * @returns {number}
     */
    size() {
        return this.data.length;
    }

    /**
     * 获取最新推入的一个数据点
     * @returns {object | null}
     */
    getLatest() {
        return this.data.length > 0 ? this.data[this.data.length - 1] : null;
    }

    /**
     * 获取全部时间序列数据列表
     * @returns {Array<object>}
     */
    getAll() {
        return this.data;
    }

    /**
     * 清空缓冲区
     */
    clear() {
        this.data = [];
    }
}

/**
 * 原生 HTML5 Canvas 多通道工业示波器 (MotorOscilloscope)
 * 职责：
 * 1. 绘制带有刻度网格的时间序列背景
 * 2. 60 FPS 硬件加速实时绘制磁场转速 ns、转子转速 n 与电磁转矩 Te 动态曲线
 * 3. 动态光标浮标与通道显隐控制
 */
class MotorOscilloscope {
    /**
     * @param {HTMLCanvasElement | string} canvasOrId 渲染画布元素或DOM ID
     * @param {object} options 配置选项
     */
    constructor(canvasOrId, options = {}) {
        let canvas = canvasOrId;
        if (typeof canvasOrId === 'string' && typeof document !== 'undefined') {
            canvas = document.getElementById(canvasOrId);
        }
        this.canvas = canvas;
        this.ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
        this.buffer = new OscilloscopeBuffer(options.capacity || 280);

        // 示波器通道定义
        this.channels = {
            syncRpm: {
                id: 'syncRpm',
                name: '磁场 ns',
                color: '#ef4444',
                max: 2000,
                min: 0,
                unit: 'RPM',
                enabled: true
            },
            rotorRpm: {
                id: 'rotorRpm',
                name: '转子 n',
                color: '#eab308',
                max: 2000,
                min: 0,
                unit: 'RPM',
                enabled: true
            },
            torque: {
                id: 'torque',
                name: '转矩 Te',
                color: '#10b981',
                max: 40,
                min: -10,
                unit: 'N·m',
                enabled: true
            },
            slip: {
                id: 'slip',
                name: '转差 s',
                color: '#a855f7',
                max: 20,
                min: -10,
                unit: '%',
                enabled: true
            }
        };

        this.mode = options.mode || 'split';
        this.isPaused = false;
        this.setupDPI();
    }

    /**
     * 计算示波器多轨空间布局与安全隔离边界
     * @param {object} params { width, height, mode }
     * @returns {object} 布局元数据
     */
    static calculateTrackLayout({ width = 312, height = 168, mode = 'split' } = {}) {
        if (mode === 'split') {
            const dividerY = Math.round(height * 0.48);
            const speedTrack = {
                id: 'speedTrack',
                title: '⚡ 磁场与转子转速 (RPM)',
                unit: 'RPM',
                channels: ['syncRpm', 'rotorRpm'],
                top: 8,
                bottom: dividerY - 6,
                height: (dividerY - 6) - 8,
                min: 0,
                max: 2000
            };
            const dynamicsTrack = {
                id: 'dynamicsTrack',
                title: '⚙️ 转矩 Te (N·m) 与 转差 s (%)',
                unit: 'N·m / %',
                channels: ['torque', 'slip'],
                top: dividerY + 6,
                bottom: height - 12,
                height: (height - 12) - (dividerY + 6),
                min: -5,
                max: 35,
                torqueScale: { min: -5, max: 35, unit: 'N·m' },
                slipScale: { min: -5, max: 15, unit: '%' }
            };
            return {
                mode: 'split',
                speedTrack,
                dynamicsTrack,
                dividerY
            };
        } else if (mode === 'speed') {
            return {
                mode: 'speed',
                speedTrack: {
                    id: 'speedTrack',
                    title: '⚡ 独占转速轨 (ns, n)',
                    unit: 'RPM',
                    channels: ['syncRpm', 'rotorRpm'],
                    top: 10,
                    bottom: height - 14,
                    height: height - 24,
                    min: 0,
                    max: 2000
                },
                dynamicsTrack: null
            };
        } else if (mode === 'torque') {
            return {
                mode: 'torque',
                torqueTrack: {
                    id: 'torqueTrack',
                    title: '⚙️ 独占电磁转矩轨 (Te)',
                    unit: 'N·m',
                    channels: ['torque'],
                    top: 10,
                    bottom: height - 14,
                    height: height - 24,
                    min: -5,
                    max: 35
                },
                dynamicsTrack: null
            };
        } else if (mode === 'slip') {
            return {
                mode: 'slip',
                slipTrack: {
                    id: 'slipTrack',
                    title: '🧭 独占转差率轨 (s)',
                    unit: '%',
                    channels: ['slip'],
                    top: 10,
                    bottom: height - 14,
                    height: height - 24,
                    min: -5,
                    max: 20
                },
                dynamicsTrack: null
            };
        } else if (mode === 'kloss') {
            const left = 32;
            const right = width - 14;
            const top = 16;
            const bottom = height - 22;
            return {
                mode: 'kloss',
                title: '⚡ 机械特性 Kloss 曲线 (Te - s)',
                left,
                right,
                top,
                bottom,
                width: right - left,
                height: bottom - top,
                minSlip: 0.0,
                maxSlip: 1.0,
                minTorque: 0.0,
                maxTorque: 75.0
            };
        }
        return MotorOscilloscope.calculateTrackLayout({ width, height, mode: 'split' });
    }

    /**
     * 将转差率与转矩物理工作点映射至 Kloss 画布像素坐标 (x, y)
     * @param {object} params { slip, torque, layout }
     * @returns {{ x: number, y: number }}
     */
    static mapKlossPointToCanvas({ slip, torque, layout }) {
        if (!layout) return { x: 0, y: 0 };
        const sClamped = Math.max(0.0, Math.min(1.0, Number(slip) || 0.0));
        const maxT = layout.maxTorque || 75.0;
        const tClamped = Math.max(0.0, Math.min(maxT, Number(torque) || 0.0));

        const x = layout.left + sClamped * layout.width;
        const y = layout.bottom - (tClamped / maxT) * layout.height;
        return {
            x: Math.round(x * 10) / 10,
            y: Math.round(y * 10) / 10
        };
    }

    /**
     * 将物理值严格映射至指定轨的纵向像素 Y 坐标 (杜绝物理越界碰撞)
     * @param {object} params { value, channelKey, track }
     * @returns {number} 映射后的 Y 像素坐标
     */
    static mapValueToY({ value, channelKey, track }) {
        if (!track) return 0;
        let min = track.min !== undefined ? track.min : 0;
        let max = track.max !== undefined ? track.max : 2000;

        if (channelKey === 'torque' && track.torqueScale) {
            min = track.torqueScale.min;
            max = track.torqueScale.max;
        } else if (channelKey === 'slip' && track.slipScale) {
            min = track.slipScale.min;
            max = track.slipScale.max;
        }

        const clamped = Math.max(min, Math.min(max, value));
        const norm = (clamped - min) / (max - min);
        const y = track.bottom - norm * (track.bottom - track.top);
        return Math.round(y * 10) / 10;
    }

    /**
     * 获取当前示波器视图模式
     * @returns {string} 'split' | 'speed' | 'torque' | 'slip'
     */
    getMode() {
        return this.mode || 'split';
    }

    /**
     * 设置示波器视图模式并自动联动通道过滤
     * @param {string} mode 'split' | 'speed' | 'torque' | 'slip'
     */
    setMode(mode) {
        this.mode = mode || 'split';
        if (this.mode === 'speed') {
            this.channels.syncRpm.enabled = true;
            this.channels.rotorRpm.enabled = true;
            this.channels.torque.enabled = false;
            this.channels.slip.enabled = false;
        } else if (this.mode === 'torque') {
            this.channels.syncRpm.enabled = false;
            this.channels.rotorRpm.enabled = false;
            this.channels.torque.enabled = true;
            this.channels.slip.enabled = false;
        } else if (this.mode === 'slip') {
            this.channels.syncRpm.enabled = false;
            this.channels.rotorRpm.enabled = false;
            this.channels.torque.enabled = false;
            this.channels.slip.enabled = true;
        } else {
            this.channels.syncRpm.enabled = true;
            this.channels.rotorRpm.enabled = true;
            this.channels.torque.enabled = true;
            this.channels.slip.enabled = true;
        }
        if (typeof this.onModeChange === 'function') {
            this.onModeChange(this.mode);
        }
    }

    /**
     * 处理 Retina 高清视网膜屏幕清晰度
     */
    setupDPI() {
        if (!this.canvas) return;
        const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            this.canvas.width = rect.width * dpr;
            this.canvas.height = rect.height * dpr;
            if (this.ctx) {
                this.ctx.scale(dpr, dpr);
            }
        }
    }

    /**
     * 压入物理采样点
     * @param {object} sample { syncRpm, rotorRpm, torque, slip }
     */
    addSample(sample) {
        if (this.isPaused) return;
        this.buffer.push(sample);
    }

    /**
     * 切换指定通道的绘制可见性
     * @param {string} channelKey 
     */
    toggleChannel(channelKey) {
        if (this.channels[channelKey]) {
            this.channels[channelKey].enabled = !this.channels[channelKey].enabled;
        }
    }

    /**
     * 单帧绘制方法 (支持双轨隔离与独占单轨渲染)
     */
    render() {
        if (!this.ctx || !this.canvas) return;
        const width = this.canvas.clientWidth || 312;
        const height = this.canvas.clientHeight || 168;

        const ctx = this.ctx;
        ctx.clearRect(0, 0, width, height);

        if (this.mode === 'kloss') {
            this.renderKlossCurve(width, height);
            return;
        }

        const layout = MotorOscilloscope.calculateTrackLayout({
            width,
            height,
            mode: this.mode
        });

        // 1. 绘制工业网格背景与物理量分轨
        ctx.font = '9px "SF Mono", Consolas, monospace';
        ctx.textBaseline = 'middle';

        if (layout.mode === 'split') {
            const { speedTrack, dynamicsTrack, dividerY } = layout;

            // 1.1 上轨 (转速轨网格与标签)
            ctx.strokeStyle = 'rgba(71, 85, 105, 0.2)';
            ctx.lineWidth = 1;
            const xStep = width / 6;
            for (let x = xStep; x < width; x += xStep) {
                ctx.beginPath();
                ctx.moveTo(x, speedTrack.top);
                ctx.lineTo(x, speedTrack.bottom);
                ctx.stroke();
            }
            const speedMidY = (speedTrack.top + speedTrack.bottom) / 2;
            ctx.beginPath();
            ctx.moveTo(0, speedMidY);
            ctx.lineTo(width, speedMidY);
            ctx.stroke();

            // 上轨文字标识
            ctx.fillStyle = 'rgba(148, 163, 184, 0.6)';
            ctx.fillText('2000', 4, speedTrack.top + 5);
            ctx.fillText('0 RPM', 4, speedTrack.bottom - 4);
            ctx.textAlign = 'right';
            ctx.fillText(speedTrack.title, width - 6, speedTrack.top + 5);
            ctx.textAlign = 'left';

            // 1.2 中间隔离分界线
            ctx.strokeStyle = 'rgba(71, 85, 105, 0.45)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(0, dividerY);
            ctx.lineTo(width, dividerY);
            ctx.stroke();

            // 1.3 下轨 (动力学转矩与转差轨网格与零位参考线)
            for (let x = xStep; x < width; x += xStep) {
                ctx.strokeStyle = 'rgba(71, 85, 105, 0.2)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x, dynamicsTrack.top);
                ctx.lineTo(x, dynamicsTrack.bottom);
                ctx.stroke();
            }

            // 鲜明 0 位基准参考虚线 (Zero Baseline: 0 N·m / 0%)
            const yZero = MotorOscilloscope.mapValueToY({ value: 0, channelKey: 'torque', track: dynamicsTrack });
            ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(0, yZero);
            ctx.lineTo(width, yZero);
            ctx.stroke();
            ctx.setLineDash([]); // 恢复实线

            // 下轨文字标识
            ctx.fillStyle = 'rgba(148, 163, 184, 0.6)';
            ctx.fillText('35 N·m', 4, dynamicsTrack.top + 5);
            ctx.fillText('0 Ref', 4, yZero);
            ctx.textAlign = 'right';
            ctx.fillText(dynamicsTrack.title, width - 6, dynamicsTrack.top + 5);
            ctx.textAlign = 'left';

            // 2. 绘制各通道波形 (严格绑定归属轨道)
            const data = this.buffer.getAll();
            if (data.length < 2) return;
            const n = data.length;

            const channelTrackMap = {
                syncRpm: speedTrack,
                rotorRpm: speedTrack,
                torque: dynamicsTrack,
                slip: dynamicsTrack
            };

            for (const [key, ch] of Object.entries(this.channels)) {
                if (!ch.enabled) continue;
                const trk = channelTrackMap[key];
                if (!trk) continue;

                ctx.strokeStyle = ch.color;
                ctx.lineWidth = 2;
                ctx.lineJoin = 'round';
                ctx.beginPath();

                for (let i = 0; i < n; i++) {
                    const val = data[i][key] !== undefined ? data[i][key] : (key === 'torque' ? 0 : ch.min);
                    const px = (i / (this.buffer.capacity - 1)) * (width - 12) + 6;
                    const py = MotorOscilloscope.mapValueToY({ value: val, channelKey: key, track: trk });

                    if (i === 0) {
                        ctx.moveTo(px, py);
                    } else {
                        ctx.lineTo(px, py);
                    }
                }
                ctx.stroke();

                // 绘制最新值指示光标点 (Glowing head)
                const lastVal = data[n - 1][key] !== undefined ? data[n - 1][key] : (key === 'torque' ? 0 : ch.min);
                const headX = ((n - 1) / (this.buffer.capacity - 1)) * (width - 12) + 6;
                const headY = MotorOscilloscope.mapValueToY({ value: lastVal, channelKey: key, track: trk });

                ctx.fillStyle = ch.color;
                ctx.beginPath();
                ctx.arc(headX, headY, 3.5, 0, Math.PI * 2);
                ctx.fill();
            }

        } else {
            // 单轨独占模式 (speed | torque | slip)
            const currentTrack = layout.speedTrack || layout.torqueTrack || layout.slipTrack;
            if (!currentTrack) return;

            ctx.strokeStyle = 'rgba(71, 85, 105, 0.25)';
            ctx.lineWidth = 1;
            const xStep = width / 6;
            const yStep = height / 5;
            for (let x = xStep; x < width; x += xStep) {
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x, height);
                ctx.stroke();
            }
            for (let y = yStep; y < height; y += yStep) {
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(width, y);
                ctx.stroke();
            }

            // 单轨文字标识
            ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
            ctx.fillText(`${currentTrack.max} ${currentTrack.unit}`, 4, currentTrack.top + 4);
            ctx.fillText(`${currentTrack.min}`, 4, currentTrack.bottom - 4);
            ctx.textAlign = 'right';
            ctx.fillText(currentTrack.title, width - 6, currentTrack.top + 4);
            ctx.textAlign = 'left';

            const data = this.buffer.getAll();
            if (data.length < 2) return;
            const n = data.length;

            for (const [key, ch] of Object.entries(this.channels)) {
                if (!ch.enabled) continue;

                ctx.strokeStyle = ch.color;
                ctx.lineWidth = 2;
                ctx.lineJoin = 'round';
                ctx.beginPath();

                for (let i = 0; i < n; i++) {
                    const val = data[i][key] !== undefined ? data[i][key] : ch.min;
                    const px = (i / (this.buffer.capacity - 1)) * (width - 12) + 6;
                    const py = MotorOscilloscope.mapValueToY({ value: val, channelKey: key, track: currentTrack });

                    if (i === 0) {
                        ctx.moveTo(px, py);
                    } else {
                        ctx.lineTo(px, py);
                    }
                }
                ctx.stroke();

                const lastVal = data[n - 1][key] !== undefined ? data[n - 1][key] : ch.min;
                const headX = ((n - 1) / (this.buffer.capacity - 1)) * (width - 12) + 6;
                const headY = MotorOscilloscope.mapValueToY({ value: lastVal, channelKey: key, track: currentTrack });

                ctx.fillStyle = ch.color;
                ctx.beginPath();
                ctx.arc(headX, headY, 4, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    /**
     * 绘制 Kloss 理论机械特性曲线与当前工作点实时轨迹
     * @param {number} width 
     * @param {number} height 
     */
    renderKlossCurve(width, height) {
        const ctx = this.ctx;
        const layout = MotorOscilloscope.calculateTrackLayout({ width, height, mode: 'kloss' });
        const { left, right, top, bottom, width: plotW, height: plotH } = layout;

        let T_max = 62.5;
        let s_k = 0.268;
        if (typeof MotorPhysics !== 'undefined' && typeof MotorPhysics.calculateMotorOperatingState === 'function') {
            const st = MotorPhysics.calculateMotorOperatingState({ frequency: 50.0 });
            if (st.T_max) T_max = st.T_max;
            if (st.criticalSlip) s_k = st.criticalSlip;
        }

        // 1. 三大物理区间背景微光着色
        // 1.1 稳定线性区 (0 <= s <= 0.05)
        const xLinearEnd = left + 0.05 * plotW;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
        ctx.fillRect(left, top, xLinearEnd - left, plotH);

        // 1.2 临界颠覆过渡区 (0.05 < s <= s_k)
        const xCritEnd = left + s_k * plotW;
        ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
        ctx.fillRect(xLinearEnd, top, xCritEnd - xLinearEnd, plotH);

        // 1.3 颠覆失步堵转区 (s_k < s <= 1.0)
        ctx.fillStyle = 'rgba(239, 68, 68, 0.06)';
        ctx.fillRect(xCritEnd, top, right - xCritEnd, plotH);

        // 2. 坐标刻度网格
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.25)';
        ctx.lineWidth = 1;

        // X 轴转差率主刻度 (0, 0.2, 0.4, 0.6, 0.8, 1.0)
        ctx.font = '9px "SF Mono", Consolas, monospace';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';

        for (let sVal = 0.0; sVal <= 1.01; sVal += 0.2) {
            const x = left + sVal * plotW;
            ctx.beginPath();
            ctx.moveTo(x, top);
            ctx.lineTo(x, bottom);
            ctx.stroke();
            ctx.fillText(sVal.toFixed(1), x, bottom + 4);
        }

        // Y 轴转矩刻度 (0, 25, 50, 75 N·m)
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const maxT = layout.maxTorque || 75.0;
        for (let tVal = 0; tVal <= maxT; tVal += 25) {
            const y = bottom - (tVal / maxT) * plotH;
            ctx.beginPath();
            ctx.moveTo(left, y);
            ctx.lineTo(right, y);
            ctx.stroke();
            ctx.fillText(tVal.toString(), left - 4, y);
        }

        // 轴线与区间标签
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(left, bottom);
        ctx.lineTo(right, bottom);
        ctx.moveTo(left, top);
        ctx.lineTo(left, bottom);
        ctx.stroke();

        ctx.font = '8.5px "SF Mono", Consolas, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#10b981';
        ctx.fillText('①稳定线性区', left + 3, top + 4);
        ctx.fillStyle = '#f59e0b';
        ctx.fillText('②临界区', xLinearEnd + 4, top + 4);
        ctx.fillStyle = '#ef4444';
        ctx.fillText('③颠覆堵转区', xCritEnd + 4, top + 4);

        // 3. 绘制理论 Kloss 特性曲线
        let curvePoints = [];
        if (typeof MotorPhysics !== 'undefined' && typeof MotorPhysics.generateKlossCurveData === 'function') {
            curvePoints = MotorPhysics.generateKlossCurveData(T_max, s_k, 75);
        } else {
            for (let i = 0; i <= 50; i++) {
                const s = i / 50;
                const te = (2 * T_max) / (s / s_k + s_k / Math.max(1e-4, s));
                curvePoints.push({ slip: s, torque: te });
            }
        }

        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 2.2;
        ctx.shadowColor = 'rgba(6, 182, 212, 0.6)';
        ctx.shadowBlur = 6;
        ctx.beginPath();

        curvePoints.forEach((pt, i) => {
            const pos = MotorOscilloscope.mapKlossPointToCanvas({ slip: pt.slip, torque: pt.torque, layout });
            if (i === 0) ctx.moveTo(pos.x, pos.y);
            else ctx.lineTo(pos.x, pos.y);
        });
        ctx.stroke();
        ctx.shadowBlur = 0;

        // 标出颠覆点 T_max (s=s_k, T_max)
        const peakPos = MotorOscilloscope.mapKlossPointToCanvas({ slip: s_k, torque: T_max, layout });
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(peakPos.x, peakPos.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f59e0b';
        ctx.fillText(`Tmax=${Math.round(T_max)}N·m`, peakPos.x - 24, peakPos.y - 8);

        // 4. 实时绘制当前电机工作点脉动光斑 (Current Operating Point)
        const latest = this.buffer.getLatest();
        if (latest) {
            const curSlip = Math.max(0.0, Math.min(1.0, latest.slip / 100.0));
            const curTorque = Math.max(0.0, latest.torque);
            const curPos = MotorOscilloscope.mapKlossPointToCanvas({ slip: curSlip, torque: curTorque, layout });

            // 外围脉动光晕
            ctx.fillStyle = 'rgba(250, 204, 21, 0.3)';
            ctx.beginPath();
            ctx.arc(curPos.x, curPos.y, 7, 0, Math.PI * 2);
            ctx.fill();

            // 核心高亮点
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(curPos.x, curPos.y, 3.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#eab308';
            ctx.lineWidth = 2;
            ctx.stroke();

            // 当前工况数据指示泡
            ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
            ctx.fillRect(right - 126, bottom - 22, 122, 18);
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 1;
            ctx.strokeRect(right - 126, bottom - 22, 122, 18);
            ctx.fillStyle = '#f8fafc';
            ctx.font = '8.5px "SF Mono", monospace';
            ctx.textAlign = 'left';
            ctx.fillText(`s:${(curSlip * 100).toFixed(1)}% Te:${curTorque.toFixed(1)}N·m`, right - 122, bottom - 10);
        }
    }
}

// 模块导出支持
if (typeof exports !== 'undefined') {
    module.exports = { OscilloscopeBuffer, MotorOscilloscope };
} else if (typeof window !== 'undefined') {
    window.OscilloscopeBuffer = OscilloscopeBuffer;
    window.MotorOscilloscope = MotorOscilloscope;
}
