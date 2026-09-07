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
        if (width < 768) {
            return {
                mode: 'mobile',
                isCompact: true,
                maxPanelWidth: Math.min(350, Math.round(width * 0.92))
            };
        } else if (width <= 1024) {
            return {
                mode: 'tablet',
                isCompact: false,
                maxPanelWidth: Math.min(300, Math.round(width * 0.35))
            };
        }
        return {
            mode: 'desktop',
            isCompact: false,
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
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MotorResponsive };
}
if (typeof window !== 'undefined') {
    window.MotorResponsive = MotorResponsive;
}
