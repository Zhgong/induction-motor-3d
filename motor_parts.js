/**
 * 异步电机独立零部件 3D 几何与材质工厂模块
 * 负责各组件的材质创建、几何细分与结构装配
 */

(function (global) {
    const MotorParts = {
        // ==========================================
        // 1. 定子总成 (Stator Assembly)
        // ==========================================
        createStator(options = {}) {
            const statorGroup = new THREE.Group();
            statorGroup.name = 'StatorAssembly';

            // 1.1 定子外轭铁与机座 (硅钢机壳)
            const casingGeom = new THREE.CylinderGeometry(4.2, 4.2, 5.0, 32, 1, true);
            const casingMat = new THREE.MeshStandardMaterial({
                color: 0x475569,
                metalness: 0.85,
                roughness: 0.35,
                side: THREE.DoubleSide
            });
            const statorCasing = new THREE.Mesh(casingGeom, casingMat);
            statorGroup.add(statorCasing);

            // 1.2 定子 24 槽硅钢槽齿
            const toothGeom = new THREE.BoxGeometry(0.32, 4.8, 0.95);
            const toothMat = new THREE.MeshStandardMaterial({
                color: 0x334155,
                metalness: 0.8,
                roughness: 0.4
            });
            const STATOR_TEETH = 24;
            for (let i = 0; i < STATOR_TEETH; i++) {
                const angle = (i / STATOR_TEETH) * Math.PI * 2;
                const tooth = new THREE.Mesh(toothGeom, toothMat);
                tooth.position.set(Math.cos(angle) * 3.35, 0, Math.sin(angle) * 3.35);
                tooth.rotation.y = -angle;
                statorGroup.add(tooth);
            }

            // 1.3 定子三相交流铜绕组端部 (Top & Bottom End Windings)
            const windingRingGeom = new THREE.TorusGeometry(3.38, 0.18, 16, 48);
            windingRingGeom.rotateX(Math.PI / 2);
            const windingMat = new THREE.MeshStandardMaterial({
                color: 0xb45309,
                metalness: 0.85,
                roughness: 0.3
            });
            const topWinding = new THREE.Mesh(windingRingGeom, windingMat);
            topWinding.position.y = 2.5;
            statorGroup.add(topWinding);

            const bottomWinding = new THREE.Mesh(windingRingGeom, windingMat);
            bottomWinding.position.y = -2.5;
            statorGroup.add(bottomWinding);

            return statorGroup;
        },

        // ==========================================
        // 2. 转子铁芯与中心主轴 (Rotor Core & Shaft)
        // ==========================================
        createRotorCore(options = {}) {
            const coreGroup = new THREE.Group();
            coreGroup.name = 'RotorCoreAndShaft';

            // 2.1 中心精抛不锈钢轴
            const shaftGeom = new THREE.CylinderGeometry(0.32, 0.32, 8.2, 32);
            const shaftMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.95, roughness: 0.15 });
            const shaft = new THREE.Mesh(shaftGeom, shaftMat);
            coreGroup.add(shaft);

            // 2.2 半透明硅钢冲片内铁芯
            const rotorCoreGeom = new THREE.CylinderGeometry(2.0, 2.0, 3.8, 32);
            const rotorCoreMat = new THREE.MeshStandardMaterial({
                color: 0x94a3b8,
                metalness: 0.7,
                roughness: 0.4,
                transparent: true,
                opacity: 0.35
            });
            const rotorCore = new THREE.Mesh(rotorCoreGeom, rotorCoreMat);
            coreGroup.add(rotorCore);

            return coreGroup;
        },

        // ==========================================
        // 3. 鼠笼导电框架 (Squirrel Cage)
        // ==========================================
        createSquirrelCage(options = {}) {
            const cageGroup = new THREE.Group();
            cageGroup.name = 'SquirrelCage';

            const BAR_COUNT = options.barCount || 16;
            const BAR_RADIUS = options.barRadius || 2.05;
            const BAR_HEIGHT = options.barHeight || 4.0;

            // 3.1 鼠笼黄铜端环 (Top & Bottom End Rings)
            const cageRingGeom = new THREE.TorusGeometry(BAR_RADIUS, 0.12, 16, 48);
            cageRingGeom.rotateX(Math.PI / 2);
            const copperMat = new THREE.MeshStandardMaterial({
                color: 0xd97706,
                metalness: 0.85,
                roughness: 0.22,
                transparent: true,
                opacity: 0.86
            });

            const topRing = new THREE.Mesh(cageRingGeom, copperMat);
            topRing.position.y = 1.9;
            cageGroup.add(topRing);

            const bottomRing = new THREE.Mesh(cageRingGeom, copperMat);
            bottomRing.position.y = -1.9;
            cageGroup.add(bottomRing);

            // 3.2 16 根导条与特制 0 号银白参考条
            const barGeom = new THREE.CylinderGeometry(0.085, 0.085, BAR_HEIGHT, 16);
            const silverRefMat = new THREE.MeshStandardMaterial({
                color: 0xf8fafc,
                metalness: 0.98,
                roughness: 0.1,
                emissive: 0x38bdf8,
                emissiveIntensity: 0.4
            });

            const barMeshes = [];
            for (let i = 0; i < BAR_COUNT; i++) {
                const angle = (i / BAR_COUNT) * Math.PI * 2;
                const x = Math.cos(angle) * BAR_RADIUS;
                const z = Math.sin(angle) * BAR_RADIUS;

                const isRefBar = (i === 0);
                const bar = new THREE.Mesh(barGeom, isRefBar ? silverRefMat : copperMat);
                bar.position.set(x, 0, z);
                cageGroup.add(bar);
                barMeshes.push({ mesh: bar, angle, isRefBar });

                // 特征条顶端标记小球
                if (isRefBar) {
                    const markerGeom = new THREE.SphereGeometry(0.18, 16, 16);
                    const markerMesh = new THREE.Mesh(markerGeom, silverRefMat);
                    markerMesh.position.set(x, 2.05, z);
                    cageGroup.add(markerMesh);
                }
            }

            return { cageGroup, barMeshes, BAR_COUNT, BAR_RADIUS, BAR_HEIGHT };
        },

        // ==========================================
        // 4. 气隙旋转磁场总成 (Rotating Magnetic Field)
        // ==========================================
        createMagneticField(options = {}) {
            const fieldGroup = new THREE.Group();
            fieldGroup.name = 'RotatingMagneticField';

            // 4.1 穿透转子气隙的 15 根密集平行蔚蓝磁感应线网格束 (5x3 网格)
            const fluxArrows = [];
            const yLevels = [-1.2, 0, 1.2];
            const zLevels = [-0.8, -0.4, 0, 0.4, 0.8];
            for (let iy = 0; iy < yLevels.length; iy++) {
                for (let iz = 0; iz < zLevels.length; iz++) {
                    const dir = new THREE.Vector3(-1, 0, 0); // 由 +X(红端) 指向 -X(蓝端)
                    const origin = new THREE.Vector3(2.7, yLevels[iy], zLevels[iz]);
                    const arrow = new THREE.ArrowHelper(dir, origin, 5.4, 0x0284c7, 0.45, 0.22);
                    fieldGroup.add(arrow);
                    fluxArrows.push(arrow);
                }
            }

            // 4.2 气隙两极指示端点 (位于 X 轴，与红色指针 0° 严格共线)
            const poleMarkerGeom = new THREE.SphereGeometry(0.24, 16, 16);

            // 红色 N 极 (+X 轴)
            const northGlow = new THREE.PointLight(0xe11d48, 2.2, 5.0);
            northGlow.position.set(2.8, 0, 0);
            fieldGroup.add(northGlow);

            const northMarker = new THREE.Mesh(
                poleMarkerGeom,
                new THREE.MeshStandardMaterial({ color: 0xe11d48, emissive: 0xbe123c, emissiveIntensity: 0.85 })
            );
            northMarker.position.set(2.8, 0, 0);
            fieldGroup.add(northMarker);

            // 蓝色 S 极 (-X 轴)
            const southGlow = new THREE.PointLight(0x0284c7, 2.2, 5.0);
            southGlow.position.set(-2.8, 0, 0);
            fieldGroup.add(southGlow);

            const southMarker = new THREE.Mesh(
                poleMarkerGeom,
                new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.85 })
            );
            southMarker.position.set(-2.8, 0, 0);
            fieldGroup.add(southMarker);

            return { fieldGroup, northMarker, southMarker, fluxArrows };
        },

        // ==========================================
        // 5. 导条内部感应电流微粒系统 (Induced Current Particles)
        // ==========================================
        createCurrentParticles(options = {}) {
            const BAR_COUNT = options.barCount || 16;
            const PARTICLES_PER_BAR = options.particlesPerBar || 12;
            const totalParticles = BAR_COUNT * PARTICLES_PER_BAR;

            const particleGeom = new THREE.BufferGeometry();
            const particlePositions = new Float32Array(totalParticles * 3);
            const particleBaseOffsets = [];

            for (let b = 0; b < BAR_COUNT; b++) {
                for (let p = 0; p < PARTICLES_PER_BAR; p++) {
                    const idx = (b * PARTICLES_PER_BAR + p);
                    // 采用均匀等距分布 (p / PARTICLES_PER_BAR)，形成规整电荷流动队列，极便于肉眼追踪流动方向
                    particleBaseOffsets.push({
                        barIndex: b,
                        progress: p / PARTICLES_PER_BAR
                    });
                    particlePositions[idx * 3 + 0] = 0;
                    particlePositions[idx * 3 + 1] = 0;
                    particlePositions[idx * 3 + 2] = 0;
                }
            }
            particleGeom.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));

            // 创建径向柔光发光粒子贴图 (消除方形粗糙点，呈现高能电弧光晕)
            let glowTexture = null;
            if (typeof document !== 'undefined') {
                const canvas = document.createElement('canvas');
                canvas.width = 64;
                canvas.height = 64;
                const ctx = canvas.getContext('2d');
                const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
                grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
                grad.addColorStop(0.2, 'rgba(0, 245, 255, 0.95)');
                grad.addColorStop(0.6, 'rgba(0, 180, 255, 0.4)');
                grad.addColorStop(1, 'rgba(0, 100, 255, 0)');
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, 64, 64);
                glowTexture = new THREE.CanvasTexture(canvas);
            }

            // 高对比度冷光电弧蓝 (Electric Neon Cyan: 0x00f5ff)，与黄铜 (0xd97706) 形成强烈的 180° 互补色反差
            const currentParticleMat = new THREE.PointsMaterial({
                color: 0x00f5ff,
                size: 0.38,
                map: glowTexture,
                blending: THREE.AdditiveBlending,
                transparent: true,
                opacity: 0.95,
                depthWrite: false
            });
            const currentParticles = new THREE.Points(particleGeom, currentParticleMat);
            currentParticles.name = 'InducedCurrentParticles';

            return { currentParticles, particleBaseOffsets, PARTICLES_PER_BAR };
        },

        // ==========================================
        // 6. 切向安培力驱动矢量组 (Ampere Force Arrows)
        // ==========================================
        createAmpereForceArrows(options = {}) {
            const forceGroup = new THREE.Group();
            forceGroup.name = 'AmpereForceVectors';

            const BAR_COUNT = options.barCount || 16;
            const BAR_RADIUS = options.barRadius || 2.05;
            const forceArrows = [];

            for (let i = 0; i < BAR_COUNT; i++) {
                const angle = (i / BAR_COUNT) * Math.PI * 2;
                const x = Math.cos(angle) * BAR_RADIUS;
                const z = Math.sin(angle) * BAR_RADIUS;

                // 切向安培力矢量 (纯粹鲜艳翠绿 0x00d020, 绝不偏蓝, 始终向前驱动转子)
                const tangentDir = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle)).normalize();
                const arrowOrigin = new THREE.Vector3(x, 0, z);
                const forceArrow = new THREE.ArrowHelper(tangentDir, arrowOrigin, 0.9, 0x00d020, 0.28, 0.18);
                forceGroup.add(forceArrow);
                forceArrows.push({ arrow: forceArrow, baseAngle: angle });
            }

            return { forceGroup, forceArrows };
        },

        // ==========================================
        // 7. 顶部同轴双针转差罗盘 (Slip Measurement Dial)
        // ==========================================
        createSlipDial(options = {}) {
            const dialGroup = new THREE.Group();
            dialGroup.name = 'SlipMeasurementDial';
            dialGroup.position.y = 4.2;

            // 7.1 半透明磨砂底盘
            const dialPlateGeom = new THREE.CylinderGeometry(2.3, 2.3, 0.04, 48);
            const dialPlateMat = new THREE.MeshStandardMaterial({
                color: 0xffffff,
                metalness: 0.1,
                roughness: 0.2,
                transparent: true,
                opacity: 0.65
            });
            const dialPlate = new THREE.Mesh(dialPlateGeom, dialPlateMat);
            dialGroup.add(dialPlate);

            // 7.2 精密刻度圈
            const dialRingGeom = new THREE.RingGeometry(2.1, 2.22, 48);
            dialRingGeom.rotateX(-Math.PI / 2);
            const dialRingMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide });
            const dialRing = new THREE.Mesh(dialRingGeom, dialRingMat);
            dialRing.position.y = 0.025;
            dialGroup.add(dialRing);

            // 7.3 红色同步磁场指针 (1500 RPM)
            const redNeedleGroup = new THREE.Group();
            dialGroup.add(redNeedleGroup);

            const redArrow = new THREE.ArrowHelper(
                new THREE.Vector3(1, 0, 0),
                new THREE.Vector3(0, 0.08, 0),
                2.0,
                0xe11d48,
                0.4,
                0.22
            );
            redNeedleGroup.add(redArrow);

            // 7.4 黄色转子机械转速指针 (1450 RPM)
            const yellowNeedleGroup = new THREE.Group();
            dialGroup.add(yellowNeedleGroup);

            const yellowArrow = new THREE.ArrowHelper(
                new THREE.Vector3(1, 0, 0),
                new THREE.Vector3(0, 0.12, 0),
                1.6,
                0xd97706,
                0.35,
                0.2
            );
            yellowNeedleGroup.add(yellowArrow);

            return { dialGroup, redNeedleGroup, yellowNeedleGroup };
        }
    };

    if (typeof exports !== 'undefined') {
        module.exports = MotorParts;
    } else {
        global.MotorParts = MotorParts;
    }
})(typeof window !== 'undefined' ? window : this);
