# 📝 Induction Motor 3D - 路线图与待办事项 (Roadmap & TODOs)

本文档系统记录本项目后续版本迭代的技术优化需求、物理动效增强与国际化路线。

---

## ⚡ 核心物理与动效优化 (Physics & Visual Dynamics)

### [ ] 1. 加速与减速（制动）切向安培力矩矢量动效重构
- **物理机理背景**：
  - 切向安培力 $\vec{F} = I \times \vec{B}$ 与电磁转矩 $T_e$ 的方向严格取决于相对切割速度 $\Delta\omega = \omega_s - \omega$ 与转差率 $s = \frac{\omega_s - \omega}{\omega_s}$。
- **待改进特性**：
  1. **加速工况（Acc Ramp, $\omega_s \gg \omega, s \uparrow$）**：
     - 瞬时相对切割剧烈，感应电流暴增数倍；
     - 绿色驱动力箭头数量应自适应增多（放宽受力截面判定角窗口，覆盖更多受力导条）；
     - 矢量长度与粗细随瞬态转矩峰值自适应放大，呈现强劲推背力。
  2. **减速与受控停机工况（Dec Ramp / 制动, $\omega_s < \omega, s < 0$）**：
     - 转子因机械惯性反超定子旋转磁场速度，转差率变为负值，电机进入**回馈发电机工况（Regenerative Braking）**；
     - 相对切割方向反转导致导条感应电流反相；
     - **切向安培力箭头方向必须翻转 180° 指向后方**（阻碍转子旋转，产生电磁减速阻力矩）；
     - 配合视觉色彩切换（如从翡翠绿切换为琥珀橙/制动红），直观呈现动能回馈制动物理过程。

---

## 🌐 国际化与全球化支持 (Internationalization & Localization)

### [ ] 2. 多语言界面与术语字典系统 (i18n)
- **待支持语种**：
  - 🇨🇳 **简体中文 (zh-CN)**：默认语言；
  - 🇺🇸 **English (en-US)**：全球开源通用；
  - 🇩🇪 **Deutsch (de-DE)**：电机驱动与工业自动化先驱语系（如 Siemens、SEW Eurodrive 经典电机电磁术语，如 Drehstrom-Asynchronmotor、Schlupf、Kippmoment 等）。
- **待支持模块**：
  - 顶部标题栏与装配检视气泡；
  - 变频控制器面板（VFD 面板、软启软停、转差补偿）；
  - HUD 物理量仪表盘（同步转速、转差率、转子铜损发热等）；
  - 分轨示波器与 Kloss 特性视窗坐标系与图例；
  - 运行工况实时物理状态解说词。
- **架构方案**：
  - 采用轻量前端字典 `i18n.js`，HTML 节点声明 `data-i18n="vfd.title"`；
  - 顶部右上角添加简洁优雅的语言切换胶囊按钮；
  - 自动读取 `navigator.language`，并结合 `localStorage` 记忆用户语言偏好。
