/**
 * 📱 异步电机 3D 仿真响应式布局与移动端交互管理器
 * 兼容 Node.js 自动化单元测试与浏览器运行环境
 */

class MotorResponsive {
    /**
     * 根据视口宽高分类设备模式与布局特性
     * @param {number} width 视口宽度
     * @param {number} height 视口高度
     * @returns {{ mode: 'mobile' | 'tablet' | 'desktop', isCompact: boolean, maxPanelWidth: number }}
     */
    static classifyViewport(width = 1200, height = 800) {
        const aspect = width / height;
        const isPortrait = aspect < 1.0;
        const isMobile = width < 768;
        // 竖屏平板 (如 iPad Mini 768x1024 / iPad Air 820x1180): 竖向窄屏下双侧面板并列会挤压 3D 舞台，故启用紧凑专注模式
        const isPortraitTablet = width <= 834 && isPortrait;

        if (isMobile || isPortraitTablet) {
            return {
                mode: isMobile ? 'mobile' : 'tablet',
                isCompact: true,
                isPortrait,
                maxPanelWidth: Math.min(360, Math.round(width * 0.92))
            };
        } else if (width <= 1024) {
            return {
                mode: 'tablet',
                isCompact: false,
                isPortrait,
                maxPanelWidth: Math.min(300, Math.round(width * 0.32))
            };
        }
        return {
            mode: 'desktop',
            isCompact: false,
            isPortrait,
            maxPanelWidth: 350
        };
    }

    /**
     * 响应式底部按钮文案映射
     * @param {string} actionKey 按钮动作关键字
     * @param {object} state 状态对象 (isPaused, timeScale, isExploded, isVisible, isCompact)
     * @returns {string} 渲染文案
     */
    static getButtonLabel(actionKey, { isPaused, timeScale, isExploded, isVisible, isCompact = false } = {}) {
        if (isCompact) {
            switch (actionKey) {
                case 'pause':
                    return isPaused ? '▶️ 继续' : '⏸️ 暂停';
                case 'speed':
                    return timeScale === 0.2 ? '⏱️ 1.0x' : '⏱️ 0.2x';
                case 'explode':
                    return isExploded ? '📦 还原' : '💥 爆炸图';
                case 'assembly':
                    return '🧩 装配';
                case 'oscilloscope':
                    return '📈 示波器';
                default:
                    return '';
            }
        } else {
            switch (actionKey) {
                case 'pause':
                    return isPaused ? '▶️ 恢复播放 (继续动态运转)' : '⏸️ 暂停动画 (定格观察瞬时物理矢量)';
                case 'speed':
                    return timeScale === 0.2 ? '⏱️ 正在 0.2x 慢放中 (点击恢复 1.0x 正常速度)' : '⏱️ 切换 0.2x 慢放观察 (细看磁力线切割)';
                case 'explode':
                    return isExploded ? '📦 还原装配状态 (聚合电机)' : '💥 爆炸分解视图 (展开内部)';
                case 'assembly':
                    return '🧩 装配面板 (显/隐)';
                case 'oscilloscope':
                    return '📈 示波器 (显/隐)';
                default:
                    return '';
            }
        }
    }

    /**
     * 手机窄屏抽屉互斥规则裁决
     * 当屏幕紧凑时，两个大面板互斥开启，避免双弹层叠加遮挡 3D 舞台
     * @param {{ currentOpen: string|null, targetToToggle: string, isCompact: boolean }} params
     * @returns {{ assembly: boolean, oscilloscope: boolean }}
     */
    static resolveMobilePanelState({ currentOpen = null, targetToToggle, isCompact = false }) {
        if (!isCompact) {
            // 桌面端保持原有独立开关
            return {
                assembly: targetToToggle === 'assembly' ? (currentOpen !== 'assembly') : true,
                oscilloscope: targetToToggle === 'oscilloscope' ? (currentOpen !== 'oscilloscope') : true
            };
        }

        // 移动端：互斥开闭
        const willOpen = currentOpen !== targetToToggle;
        return {
            assembly: targetToToggle === 'assembly' ? willOpen : false,
            oscilloscope: targetToToggle === 'oscilloscope' ? willOpen : false
        };
    }

    /**
     * 根据视口比例与设备类型计算最佳 3D 摄像机观察姿态与缩放尺度
     * 解决手机和平板竖屏下由于横向视口窄导致电机两侧贴边裁切的问题
     * @param {number} width 视口宽度
     * @param {number} height 视口高度
     * @returns {{ position: [number, number, number], target: [number, number, number], fov: number, scaleFactor: number }}
     */
    static getOptimalCameraPose(width = 1200, height = 800) {
        const vp = this.classifyViewport(width, height);
        const aspect = width / height;

        // 基础桌面视角基准 (position: [0, 8.5, 12], 视距约 14.7)
        let scaleFactor = 1.0;

        if (vp.mode === 'mobile') {
            // 窄屏竖屏手机，依据纵横比计算视距外推系数，保证水平与垂直包围盒完全可见
            scaleFactor = aspect < 0.55 ? 1.45 : 1.36;
        } else if (vp.mode === 'tablet') {
            // 平板模式：竖屏外推 1.28~1.32 倍，横屏保持舒适基准 1.02~1.05 倍
            scaleFactor = vp.isPortrait ? (aspect < 0.8 ? 1.30 : 1.25) : 1.05;
        } else {
            scaleFactor = 1.0;
        }

        return {
            position: [
                0,
                Number((8.5 * scaleFactor).toFixed(2)),
                Number((12.0 * scaleFactor).toFixed(2))
            ],
            target: [0, 0, 0],
            fov: 45,
            scaleFactor
        };
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MotorResponsive };
}
if (typeof window !== 'undefined') {
    window.MotorResponsive = MotorResponsive;
}
