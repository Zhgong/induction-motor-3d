# ⚡ 3D 鼠笼式异步电动机核心物理交互仿真 (Induction Motor 3D)

[![CI & Deploy](https://github.com/Zhgong/induction-motor-3d/actions/workflows/deploy.yml/badge.svg)](https://github.com/Zhgong/induction-motor-3d/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Tests](https://img.shields.io/badge/Tests-61%20Passed-brightgreen.svg)](#)

这是一个基于 **Three.js** 与真实机电动力学微分方程构建的交互式 3D 鼠笼式感应电机（Induction Motor）物理仿真教学与工程实验平台。

> 🌐 **在线体验入口**: [https://zhgong.github.io/induction-motor-3d/](https://zhgong.github.io/induction-motor-3d/)

---

## 🌟 核心物理与仿真特性

1. **真实机电旋转磁场与相对切割**：
   - 气隙空间动态逆时针旋转磁场矢量束（$\omega_s = 2\pi f/p$）；
   - 导条内感应电流微粒双极对流动态渲染（$N$ 极正向，$S$ 极反向）；
   - 仅对穿过磁束截面的受力导条实时投射绿色切向安培力驱动箭头（$\vec{F} = I \times \vec{B}$）。

2. **变频调速驱动系统 (VFD Controller)**：
   - 支持 **0~75 Hz** 连续频率调节；
   - **0Hz 平滑软启动**：施加低频转矩提升电压（Torque Boost $V_{boost}=22\text{V}$）克服相阻压降，杜绝直接合闸 5~7 倍启动冲击；
   - **加减速斜坡积分发生器 (Ramp Generator)**：消除直流母线过压冲击与反向机械顿挫。

3. **突加重载抗扰与转差频率自动补偿 (Slip Compensation)**：
   - 真实机电转动惯量一阶数值积分：$J \frac{\mathrm{d}\omega}{\mathrm{d}t} = T_e(s) - T_L$；
   - 支持动态切换空载（0 N·m）、额定负载（18 N·m）与极限重载；
   - 突加重载时转子经历 50~200ms 失速跌落，转差补偿前馈算法自动按比例提升供电频率消除稳态静差。

4. **Kloss 机械特性曲线与分轨示波器 (Oscilloscope)**：
   - **分轨隔离**：转速在上轨，转矩与转差在下轨，杜绝波形交叉混淆；
   - **Kloss 特性视窗 (Te - s)**：直观展现稳定线性区（绿色）、临界颠覆过渡区（黄色）与颠覆堵转失步区（红色）；
   - 实时工作点高亮脉动光斑随实际机电积分轨迹动态游走。

5. **极限颠覆堵转与转子铜损热应力模拟**：
   - 严格遵循转子能量守恒：$P_{cu2} = s \cdot P_{em}$；
   - 提供 `💥 颠覆 68N·m` 破坏性实验，观察转矩坠入负斜率失稳区并彻底堵转，实时发出 $5592\text{W}$ 极度过热烧毁警报。

6. **装配分解与 3D 零件检视**：
   - 支持沿唯一轴线空间同轴展开的 3D 爆炸分解视图；
   - 支持定子、鼠笼、转轴、端盖、磁场、电流粒子等零部件的自由独立显隐。

7. **移动端与平板响应式深度适配**：
   - 移动端自动转为抽屉式收拢，3D 电机舞台视口占用率提升至 80% 以上；
   - 示波器与操作按钮流式缩放，杜绝文字挤压与重叠。

---

## 🛠️ 本地运行与自动化测试

本项目为纯前端静态 Web 应用，无需配置复杂环境。

### 1. 运行 61 项物理与响应式单元测试
```bash
npm test
# 或直接运行
node --test test/*.test.js
```

### 2. 本地启动 HTTP 预览服务器
```bash
npm start
# 浏览器打开 http://localhost:8085/
```

---

## 📜 开源协议

本项目采用 [MIT License](LICENSE) 协议开源。
