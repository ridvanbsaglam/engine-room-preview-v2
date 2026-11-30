/**
 * Human Capsule Physics + Multi-Floor Stair Solver + Dual FPS / Jinx TPS Controller
 * - Walkable across all 4 decks: 14.0m Balcony <-> 10.8m Engine Top <-> 5.4m Mid Gallery <-> 0.0m Generator Floor
 * - Capsule wall-sliding collision against hull, guardrails, engine block, generators, separators, ECR
 * - Head-bob synced footsteps, Crouch [C], Jump [Space], Sprint [Shift], Flashlight [F], Camera Mode [V]
 * - PointerLock with automatic drag-look fallback for restricted LMS SCORM iframes
 */
class PlayerController {
    constructor(app, cameraEntity, collisionWorld, audio, triWorld = null) {
        this.app = app;
        this.cam = cameraEntity;
        this.world = collisionWorld;
        this.audio = audio;
        this.triWorld = triWorld;

        // Spawn on Main Engine Top Platform (10.80m) centered between HCU Engine Block (X=2.20) & White Gallery Guardrail (X=5.20)
        this.pos = new pc.Vec3(3.55, 10.80, -4.50);
        this.velY = 0;
        this.yaw = 180;   // facing +Z (along starboard walkway toward stairs)
        this.pitch = -6;
        this.charYaw = 180;

        // Physical human capsule dimensions (0.28m radius = 0.56m width: fits 0.78m stairs cleanly, stops against 100% of railings/pipes/machines)
        this.radius = 0.28;
        this.standEye = 1.62;
        this.crouchEye = 0.98;
        this.currentEye = this.standEye;

        // Movement & states
        this.walkSpeed = 3.8;
        this.sprintSpeed = 6.4;
        this.crouchSpeed = 2.1;
        this.gravity = -19.5;
        this.jumpSpeed = 6.2;

        this.grounded = true;
        this.crouching = false;
        this.sprinting = false;
        this.currentSurface = 'EPOXY';
        this.mode = 'FPS'; // 'FPS' | 'TPS'
        this.flashlightOn = false;
        this.controlsActive = false;

        // Head-bob & footstep phase
        this.bobPhase = 0;
        this.lastStepHalf = 0;
        this.bobOffset = new pc.Vec3();

        // Jinx character & Anim state
        this.jinxEntity = null;
        this.currentAnim = '';
        this.interactAnimTimer = 0;

        // Input tracking (Desktop Keyboard/Mouse + Dual-Thumb Mobile Touch)
        this.keys = {};
        this.pointerLocked = false;
        this.dragging = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;
        this.moveTouchId = null;
        this.moveTouchOrigin = { x: 0, y: 0 };
        this.touchMoveVec = { x: 0, y: 0 };
        this.lookTouchId = null;
        this.lastTouchLook = { x: 0, y: 0 };

        this._setupFlashlight();
        this._bindInputs();
    }

    _setupFlashlight() {
        this.flashlight = new pc.Entity('TacticalFlashlight');
        this.flashlight.addComponent('light', {
            type: 'spot',
            color: new pc.Color(0.96, 0.98, 1.0),
            intensity: 2.8,
            range: 26,
            innerConeAngle: 15,
            outerConeAngle: 36,
            falloffMode: pc.LIGHTFALLOFF_LINEAR,
            castShadows: false
        });
        // PlayCanvas spotlights shine down local -Y; rotate -90 X so it points down camera -Z
        this.flashlight.setLocalEulerAngles(-90, 0, 0);
        this.flashlight.setLocalPosition(0.12, -0.08, 0.0);
        // Keep enabled at intensity 0 when off so toggling [F] NEVER triggers a mid-frame WebGL shader recompile!
        this.flashlight.light.intensity = 0.0;
        this.flashlight.enabled = true;
        this.cam.addChild(this.flashlight);
    }

    attachJinx(jinxRootEntity, glbAsset) {
        this.jinxEntity = jinxRootEntity;
        // Keep enabled at tiny scale in FPS mode so GPU skinning shaders pre-compile at startup (zero [V] stall!)
        this.jinxEntity.enabled = true;
        const s = (this.mode === 'TPS') ? 1.0 : 0.0001;
        this.jinxEntity.setLocalScale(s, s, s);
        this.app.root.addChild(this.jinxEntity);

        // Configure character submeshes (no shadow-casting pass to keep skinning 100% lightweight)
        this.jinxEntity.findComponents('render').forEach(rc => {
            const nm = rc.entity.name || '';
            if (nm.includes('Cube') || nm.includes('Icosphere') || nm.startsWith('WGT')) {
                rc.enabled = false;
                return;
            }
            rc.castShadows = false;
            rc.receiveShadows = true;
        });

        // Cache core DEF-* bones on Jinx for real-time procedural human locomotion (Idle, Walk, Run, Crouch, Jump, Valve Interact)
        this.jinxBones = {};
        const boneNames = [
            'DEF-spine', 'DEF-spine.003', 'DEF-spine.006',
            'DEF-thigh.L', 'DEF-shin.L', 'DEF-foot.L',
            'DEF-thigh.R', 'DEF-shin.R', 'DEF-foot.R',
            'DEF-upper_arm.L', 'DEF-forearm.L',
            'DEF-upper_arm.R', 'DEF-forearm.R'
        ];
        boneNames.forEach(bn => {
            const node = this.jinxEntity.findByName(bn);
            if (node) {
                this.jinxBones[bn] = {
                    node,
                    restPos: node.getLocalPosition().clone(),
                    restRot: node.getLocalRotation().clone()
                };
            }
        });
        this.locoBlend = 0;
        this.animTime = 0;
    }

    _applyBonePreRot(name, ex, ey, ez) {
        const b = this.jinxBones?.[name];
        if (!b) return;
        const dq = new pc.Quat().setFromEulerAngles(ex, ey, ez);
        const out = new pc.Quat().mul2(dq, b.restRot);
        b.node.setLocalRotation(out);
    }

    _applyBonePostRot(name, ex, ey, ez) {
        const b = this.jinxBones?.[name];
        if (!b) return;
        const dq = new pc.Quat().setFromEulerAngles(ex, ey, ez);
        const out = new pc.Quat().mul2(b.restRot, dq);
        b.node.setLocalRotation(out);
    }

    _updateJinxProceduralPose(dt, isMoving) {
        if (!this.jinxBones || !this.jinxBones['DEF-spine']) return;

        const targetBlend = isMoving ? (this.sprinting ? 1.65 : 1.0) : 0.0;
        this.locoBlend += (targetBlend - this.locoBlend) * Math.min(1, dt * 10);

        const cycleRate = this.sprinting ? 11.5 : 7.8;
        this.animTime += dt * (isMoving ? cycleRate : 2.2);
        const p = this.animTime;

        const w = Math.min(1.0, this.locoBlend);
        const runExtra = Math.max(0.0, this.locoBlend - 1.0);

        // Idle subtle breathing
        const breath = Math.sin(p) * (1.0 - w * 0.7);
        const sL = Math.sin(p) * w;
        const sR = Math.sin(p + Math.PI) * w;

        // Crouch offset
        const crouchAmt = this.crouching ? 1.0 : 0.0;
        const airAmt = this.grounded ? 0.0 : 1.0;

        // 1. Spine / Pelvis bounce & crouch drop
        const spine = this.jinxBones['DEF-spine'];
        const bobY = -Math.abs(Math.cos(p)) * 0.035 * w - crouchAmt * 0.34 + breath * 0.008;
        const swayX = sL * 0.022;
        spine.node.setLocalPosition(spine.restPos.x + swayX, spine.restPos.y + bobY, spine.restPos.z);
        this._applyBonePreRot('DEF-spine', 6 * w + 12 * runExtra + 18 * crouchAmt, sL * 5, 0);
        this._applyBonePostRot('DEF-spine.003', 3 * breath + 6 * runExtra, -sL * 7, 0);
        this._applyBonePostRot('DEF-spine.006', -4 * w - 10 * crouchAmt, 0, 2.5 * breath);

        // 2. Legs (Rig-space -X swings thigh forward toward +Z; local +X bends shin backward!)
        const strideDeg = 28 + 18 * runExtra;
        const thighL = -sL * strideDeg - crouchAmt * 38 - airAmt * 22;
        const thighR = -sR * strideDeg - crouchAmt * 38 + airAmt * 12;
        this._applyBonePreRot('DEF-thigh.L', thighL, 0, 0);
        this._applyBonePreRot('DEF-thigh.R', thighR, 0, 0);

        const kneeL = Math.max(0, Math.sin(p - 0.8)) * (42 + 26 * runExtra) * w + 5 + crouchAmt * 68 + airAmt * 40;
        const kneeR = Math.max(0, Math.sin(p + Math.PI - 0.8)) * (42 + 26 * runExtra) * w + 5 + crouchAmt * 68 + airAmt * 25;
        this._applyBonePostRot('DEF-shin.L', kneeL, 0, 0);
        this._applyBonePostRot('DEF-shin.R', kneeR, 0, 0);

        // 3. Arms (Drop 34 deg from 45-deg A-pose down beside waist + opposite arm swing + [E] valve reach!)
        const reach = this.interactAnimTimer > 0 ? Math.sin(Math.min(1, this.interactAnimTimer) * Math.PI) : 0;
        const turnOsc = reach > 0 ? Math.sin(performance.now() * 0.018) * 18 * reach : 0;

        const armSwingDeg = 22 + 20 * runExtra;
        const armPitchL = -sR * armSwingDeg + breath * 2 - reach * 48 + turnOsc;
        const armPitchR = -sL * armSwingDeg - breath * 2 - reach * 68 - turnOsc;
        const armDropL = -34 * (1 - reach * 0.5);
        const armDropR =  34 * (1 - reach * 0.6);

        this._applyBonePreRot('DEF-upper_arm.L', armPitchL, 0, armDropL);
        this._applyBonePreRot('DEF-upper_arm.R', armPitchR, 0, armDropR);

        const elbowL = 10 + 28 * runExtra + Math.max(0, sR) * 14 + reach * 32;
        const elbowR = 10 + 28 * runExtra + Math.max(0, sL) * 14 + reach * 42;
        this._applyBonePostRot('DEF-forearm.L', elbowL, 0, 0);
        this._applyBonePostRot('DEF-forearm.R', elbowR, 0, 0);
    }

    _setJinxAnim(stateName) {
        if (!this.jinxEntity || !this.jinxEntity.anim || !this.jinxEntity.anim.baseLayer) return;
        if (this.currentAnim === stateName) return;
        this.currentAnim = stateName;
        try {
            this.jinxEntity.anim.baseLayer.transition(stateName, 0.16);
        } catch (e) {}
    }

    triggerInteractAnim() {
        this.interactAnimTimer = 1.0;
        this._setJinxAnim('Interact');
    }

    setCameraMode(mode) {
        if (mode !== 'FPS' && mode !== 'TPS') return this.mode;
        this.mode = mode;
        if (this.jinxEntity) {
            const s = (this.mode === 'TPS') ? 1.0 : 0.0001;
            this.jinxEntity.setLocalScale(s, s, s);
        }
        return this.mode;
    }

    toggleCameraMode() {
        const next = (this.mode === 'FPS') ? 'TPS' : 'FPS';
        this.setCameraMode(next);
        this.audio?.playClick();
        return this.mode;
    }

    toggleFlashlight() {
        this.flashlightOn = !this.flashlightOn;
        this.flashlight.light.intensity = this.flashlightOn ? 2.8 : 0.0;
        this.audio?.playClick();
        return this.flashlightOn;
    }

    _canUsePointerLock() {
        if (this.pointerLockBlocked) return false;
        try {
            const fe = window.frameElement;
            if (fe && fe.hasAttribute('sandbox') && (!fe.sandbox || !fe.sandbox.contains('allow-pointer-lock'))) {
                this.pointerLockBlocked = true;
                return false;
            }
        } catch (e) {}
        return true;
    }

    requestGameFocus(canvas) {
        this.controlsActive = true;
        this.audio?.init();
        try {
            window.focus();
            canvas.focus?.({ preventScroll: true });
        } catch (e) {}
        if (this._canUsePointerLock()) {
            try {
                const p = canvas.requestPointerLock?.();
                if (p && typeof p.catch === 'function') p.catch(() => { this.pointerLockBlocked = true; });
            } catch (e) {
                this.pointerLockBlocked = true;
            }
        }
    }

    _resetActiveInputs() {
        this.keys = {};
        this.dragging = false;
        this.activePointerId = null;
        this.moveTouchId = null;
        this.lookTouchId = null;
        this.touchMoveVec = { x: 0, y: 0 };
        const stickRing = document.getElementById('touch-stick-ring');
        if (stickRing) stickRing.style.display = 'none';
    }

    _bindInputs() {
        const canvas = this.app.graphicsDevice.canvas;
        this.pointerLockBlocked = false;
        this.activePointerId = null;

        document.addEventListener('pointerlockchange', () => {
            this.pointerLocked = (document.pointerLockElement === canvas);
        });
        document.addEventListener('pointerlockerror', () => {
            this.pointerLockBlocked = true;
        });

        // Clear held keys & drag state on iframe blur or tab hide so player NEVER walks unattended
        window.addEventListener('blur', () => this._resetActiveInputs());
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') this._resetActiveInputs();
        });

        // Pointer Events with setPointerCapture prevent sticky drag when cursor crosses LMS iframe borders!
        canvas.addEventListener('pointerdown', (e) => {
            if (!this.controlsActive || e.pointerType === 'touch') return;
            try {
                window.focus();
                canvas.focus?.({ preventScroll: true });
            } catch (err) {}
            if (e.button === 0) {
                if (!this.pointerLocked && this._canUsePointerLock()) {
                    try {
                        const p = canvas.requestPointerLock?.();
                        if (p && typeof p.catch === 'function') p.catch(() => { this.pointerLockBlocked = true; });
                    } catch (err) {
                        this.pointerLockBlocked = true;
                    }
                }
                this.dragging = true;
                this.activePointerId = e.pointerId;
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;
                try { canvas.setPointerCapture?.(e.pointerId); } catch (err) {}
            }
        });

        const endPointerDrag = (e) => {
            if (this.activePointerId === null || e.pointerId === this.activePointerId) {
                this.dragging = false;
                this.activePointerId = null;
            }
        };
        canvas.addEventListener('pointerup', endPointerDrag);
        canvas.addEventListener('pointercancel', endPointerDrag);
        canvas.addEventListener('lostpointercapture', endPointerDrag);
        window.addEventListener('mouseup', () => { this.dragging = false; this.activePointerId = null; });

        window.addEventListener('mousemove', (e) => {
            if (!this.controlsActive) return;
            if (this.pointerLocked) {
                this.yaw -= e.movementX * 0.15;
                this.pitch = Math.max(-82, Math.min(82, this.pitch - e.movementY * 0.15));
            } else if (this.dragging) {
                const dx = e.clientX - this.lastMouseX;
                const dy = e.clientY - this.lastMouseY;
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;
                this.yaw -= dx * 0.20;
                this.pitch = Math.max(-82, Math.min(82, this.pitch - dy * 0.20));
            }
        });

        const NAV_KEYS = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
        window.addEventListener('keydown', (e) => {
            this.keys[e.code] = true;
            // Auto-activate controls if user presses movement/camera keys while briefing is open
            if (!this.controlsActive && ['KeyW','KeyA','KeyS','KeyD','KeyV','KeyF','Enter'].includes(e.code)) {
                window.dispatchEvent(new CustomEvent('auto-start-game'));
            }
            if (!this.controlsActive) return;

            // Always suppress host LMS page scrolling when gameplay keys are pressed inside iframe!
            if (NAV_KEYS.includes(e.code)) {
                e.preventDefault();
            }

            if (e.code === 'KeyC') {
                this.crouching = !this.crouching;
            } else if (e.code === 'Space' && this.grounded) {
                this.crouching = false;
                this.velY = this.jumpSpeed;
                this.grounded = false;
            } else if (e.code === 'KeyF') {
                this.toggleFlashlight();
                window.dispatchEvent(new CustomEvent('hud-flashlight', { detail: this.flashlightOn }));
            } else if (e.code === 'KeyV') {
                const m = this.toggleCameraMode();
                window.dispatchEvent(new CustomEvent('hud-cammode', { detail: m }));
            }
        });

        window.addEventListener('keyup', (e) => {
            this.keys[e.code] = false;
        });

        // Dual-Zone Mobile & Tablet Touch Support (Left half: Virtual Thumbstick Walk, Right half: 360 Camera Look)
        const stickRing = document.getElementById('touch-stick-ring');
        const stickNub = document.getElementById('touch-stick-nub');

        canvas.addEventListener('touchstart', (e) => {
            if (!this.controlsActive) return;
            this.audio?.init();
            for (let i = 0; i < e.changedTouches.length; i++) {
                const t = e.changedTouches[i];
                if (t.clientX < window.innerWidth * 0.45 && this.moveTouchId === null) {
                    this.moveTouchId = t.identifier;
                    this.moveTouchOrigin = { x: t.clientX, y: t.clientY };
                    this.touchMoveVec = { x: 0, y: 0 };
                    if (stickRing && stickNub) {
                        stickRing.style.display = 'block';
                        stickRing.style.left = `${t.clientX}px`;
                        stickRing.style.top = `${t.clientY}px`;
                        stickNub.style.transform = 'translate(0px, 0px)';
                    }
                } else if (this.lookTouchId === null) {
                    this.lookTouchId = t.identifier;
                    this.lastTouchLook = { x: t.clientX, y: t.clientY };
                }
            }
        }, { passive: true });

        canvas.addEventListener('touchmove', (e) => {
            if (!this.controlsActive) return;
            if (e.cancelable) e.preventDefault();
            for (let i = 0; i < e.changedTouches.length; i++) {
                const t = e.changedTouches[i];
                if (t.identifier === this.moveTouchId) {
                    const maxR = 40;
                    const dx = t.clientX - this.moveTouchOrigin.x;
                    const dy = t.clientY - this.moveTouchOrigin.y;
                    const dist = Math.hypot(dx, dy) || 1;
                    const clamped = Math.min(maxR, dist);
                    const nx = (dx / dist) * (clamped / maxR);
                    const ny = (dy / dist) * (clamped / maxR);
                    this.touchMoveVec = { x: nx, y: ny };
                    if (stickNub) {
                        stickNub.style.transform = `translate(${nx * 28}px, ${ny * 28}px)`;
                    }
                } else if (t.identifier === this.lookTouchId) {
                    const dx = t.clientX - this.lastTouchLook.x;
                    const dy = t.clientY - this.lastTouchLook.y;
                    this.lastTouchLook = { x: t.clientX, y: t.clientY };
                    this.yaw -= dx * 0.26;
                    this.pitch = Math.max(-82, Math.min(82, this.pitch - dy * 0.24));
                }
            }
        }, { passive: false });

        const endTouches = (e) => {
            for (let i = 0; i < e.changedTouches.length; i++) {
                const t = e.changedTouches[i];
                if (t.identifier === this.moveTouchId) {
                    this.moveTouchId = null;
                    this.touchMoveVec = { x: 0, y: 0 };
                    if (stickRing) stickRing.style.display = 'none';
                } else if (t.identifier === this.lookTouchId) {
                    this.lookTouchId = null;
                }
            }
        };
        window.addEventListener('touchend', endTouches, { passive: true });
        window.addEventListener('touchcancel', endTouches, { passive: true });
    }

    getDeckLabel() {
        const y = this.pos.y;
        if (y >= 12.6) return '14.0M ÜST BALKON';
        if (y >= 8.2)  return '10.8M ANA PLATFORM';
        if (y >= 2.8)  return '5.4M ORTA GALERİ';
        return '0.0M ALT JENERATÖR KATI';
    }

    _findSupportSurface(x, y, z) {
        const stepUp = 0.68;
        let bestY = -999;
        let bestSurface = 'EPOXY';
        let onStair = null;

        // 1. Check inclined stairs first
        for (const s of this.world.stairs) {
            if (x >= s.x0 - 0.10 && x <= s.x1 + 0.10 && z >= s.z0 - 0.18 && z <= s.z1 + 0.18) {
                const t = Math.max(0, Math.min(1, (z - s.z0) / (s.z1 - s.z0)));
                const sy = s.yAtZ0 + (s.yAtZ1 - s.yAtZ0) * t;
                if (sy <= y + stepUp && sy > bestY) {
                    bestY = sy;
                    bestSurface = s.surface || 'GRATING';
                    onStair = s;
                }
            }
        }

        // 2. Check flat deck slabs
        for (const d of this.world.decks) {
            if (x >= d.x0 - 0.06 && x <= d.x1 + 0.06 && z >= d.z0 - 0.06 && z <= d.z1 + 0.06) {
                if (d.y <= y + stepUp && d.y > bestY) {
                    bestY = d.y;
                    bestSurface = d.surface || 'EPOXY';
                    onStair = null;
                }
            }
        }

        if (bestY < -100) bestY = 0.0;
        return { y: bestY, surface: bestSurface, stair: onStair };
    }

    _resolveHorizontal(height) {
        const hb = this.world.hullBounds;
        const r = this.radius;

        this.pos.x = Math.max(hb.xMin + r, Math.min(hb.xMax - r, this.pos.x));
        this.pos.z = Math.max(hb.zMin + r, Math.min(hb.zMax - r, this.pos.z));

        // Keep inside stair handrails when mid-staircase
        for (const s of this.world.stairs) {
            if (this.pos.z > s.z0 + 0.22 && this.pos.z < s.z1 - 0.22 &&
                this.pos.x > s.x0 - 0.25 && this.pos.x < s.x1 + 0.25) {
                const t = (this.pos.z - s.z0) / (s.z1 - s.z0);
                const sy = s.yAtZ0 + (s.yAtZ1 - s.yAtZ0) * t;
                if (Math.abs(this.pos.y - sy) < 0.85) {
                    this.pos.x = Math.max(s.x0 + 0.16, Math.min(s.x1 - 0.16, this.pos.x));
                }
            }
        }

        // 2-pass capsule vs AABB wall-sliding
        const pMinY = this.pos.y + 0.28;
        const pMaxY = this.pos.y + height;

        for (let iter = 0; iter < 2; iter++) {
            for (const b of this.world.boxes) {
                if (pMaxY <= b.y0 || pMinY >= b.y1) continue;

                const cx = Math.max(b.x0, Math.min(b.x1, this.pos.x));
                const cz = Math.max(b.z0, Math.min(b.z1, this.pos.z));
                const dx = this.pos.x - cx;
                const dz = this.pos.z - cz;
                const d2 = dx * dx + dz * dz;

                if (d2 < r * r) {
                    if (d2 > 1e-6) {
                        const d = Math.sqrt(d2);
                        const push = r - d;
                        this.pos.x += (dx / d) * push;
                        this.pos.z += (dz / d) * push;
                    } else {
                        // Inside box fallback: push out nearest face
                        const penLeft = Math.abs(this.pos.x - b.x0);
                        const penRight = Math.abs(b.x1 - this.pos.x);
                        const penBack = Math.abs(this.pos.z - b.z0);
                        const penFront = Math.abs(b.z1 - this.pos.z);
                        const m = Math.min(penLeft, penRight, penBack, penFront);
                        if (m === penLeft) this.pos.x = b.x0 - r;
                        else if (m === penRight) this.pos.x = b.x1 + r;
                        else if (m === penBack) this.pos.z = b.z0 - r;
                        else this.pos.z = b.z1 + r;
                    }
                }
            }
        }
    }

    _pointBlocked(px, py, pz) {
        const hb = this.world.hullBounds;
        if (px < hb.xMin + 0.15 || px > hb.xMax - 0.15 || pz < hb.zMin + 0.15 || pz > hb.zMax - 0.15) return true;
        if (py < 0.15 || py > 18.5) return true;
        for (const b of this.world.boxes) {
            // Ignore waist-high thin railings for TPS camera spring-arm so railings don't cause camera zoom-jitter
            const isThinRail = (b.x1 - b.x0 < 0.25 || b.z1 - b.z0 < 0.25) && (b.y1 - b.y0 < 1.35);
            if (isThinRail) continue;
            if (px >= b.x0 - 0.12 && px <= b.x1 + 0.12 &&
                py >= b.y0 - 0.12 && py <= b.y1 + 0.12 &&
                pz >= b.z0 - 0.12 && pz <= b.z1 + 0.12) {
                return true;
            }
        }
        return false;
    }

    update(dt) {
        const targetEye = this.crouching ? this.crouchEye : this.standEye;
        this.currentEye += (targetEye - this.currentEye) * Math.min(1, dt * 12);
        const capsuleH = this.crouching ? 1.15 : 1.72;

        // Keyboard yaw look support (Q / R) for laptop trackpad users inside non-PointerLock LMS sandboxes
        if (this.controlsActive) {
            if (this.keys['KeyQ']) this.yaw += 95 * dt;
            if (this.keys['KeyR']) this.yaw -= 95 * dt;
        }

        // Forward/Right vectors from camera yaw
        const rad = this.yaw * (Math.PI / 180);
        const fwdX = -Math.sin(rad);
        const fwdZ = -Math.cos(rad);
        const rgtX = Math.cos(rad);
        const rgtZ = -Math.sin(rad);

        let mx = 0, mz = 0;
        if (this.controlsActive) {
            if (this.keys['KeyW'] || this.keys['ArrowUp'])    { mx += fwdX; mz += fwdZ; }
            if (this.keys['KeyS'] || this.keys['ArrowDown'])  { mx -= fwdX; mz -= fwdZ; }
            if (this.keys['KeyD'] || this.keys['ArrowRight']) { mx += rgtX; mz += rgtZ; }
            if (this.keys['KeyA'] || this.keys['ArrowLeft'])  { mx -= rgtX; mz -= rgtZ; }
            if (Math.hypot(this.touchMoveVec.x, this.touchMoveVec.y) > 0.08) {
                mx += (-this.touchMoveVec.y) * fwdX + this.touchMoveVec.x * rgtX;
                mz += (-this.touchMoveVec.y) * fwdZ + this.touchMoveVec.x * rgtZ;
            }
        }

        const mLen = Math.hypot(mx, mz);
        const isMoving = mLen > 0.01;
        this.sprinting = isMoving && !this.crouching && (this.keys['ShiftLeft'] || this.keys['ShiftRight']);
        const speed = this.crouching ? this.crouchSpeed : (this.sprinting ? this.sprintSpeed : this.walkSpeed);

        if (isMoving) {
            mx = (mx / mLen) * speed * dt;
            mz = (mz / mLen) * speed * dt;
        }

        // 4x Sub-Stepped Real 3D Triangle Mesh Capsule Collision (77,862 triangles: railings, pipes, columns, walls, machinery)
        const hb = this.world.hullBounds;
        const r = this.radius;
        if (this.triWorld) {
            const subSteps = isMoving ? 4 : 1;
            const stepMx = mx / subSteps;
            const stepMz = mz / subSteps;
            for (let s = 0; s < subSteps; s++) {
                this.pos.x = Math.max(hb.xMin + r, Math.min(hb.xMax - r, this.pos.x + stepMx));
                this.pos.z = Math.max(hb.zMin + r, Math.min(hb.zMax - r, this.pos.z + stepMz));
                const res = this.triWorld.resolveCapsule(this.pos, r, capsuleH, this.crouching);
                if (res.hitCeiling && this.velY > 0) {
                    this.velY = 0;
                }
            }
        } else {
            this.pos.x += mx;
            this.pos.z += mz;
            this._resolveHorizontal(capsuleH);
        }

        // Vertical gravity, real 3D mesh deck/grating/stair ground solver & step-down snap
        const sup = this.triWorld
            ? this.triWorld.findGround(this.pos.x, this.pos.y, this.pos.z, 0.38)
            : this._findSupportSurface(this.pos.x, this.pos.y, this.pos.z);
        this.currentSurface = sup.surface;

        if (this.grounded) {
            if (this.pos.y - sup.y <= 0.55) {
                // Smooth stair/slope follow
                this.pos.y += (sup.y - this.pos.y) * Math.min(1, dt * 24);
                this.velY = 0;
            } else {
                // Stepped off a high ledge
                this.grounded = false;
            }
        }

        if (!this.grounded) {
            this.velY += this.gravity * dt;
            this.pos.y += this.velY * dt;
            if (this.triWorld) {
                const airRes = this.triWorld.resolveCapsule(this.pos, r, capsuleH, this.crouching);
                if (airRes.hitCeiling && this.velY > 0) this.velY = 0;
            }
            if (this.pos.y <= sup.y) {
                this.pos.y = sup.y;
                this.velY = 0;
                this.grounded = true;
                this.audio?.playFootstep(this.currentSurface, true);
            }
        }

        this.audio?.updateDepth(this.pos.y);

        // Head-bob & synced footsteps
        if (isMoving && this.grounded) {
            const freq = this.sprinting ? 13.5 : (this.crouching ? 6.8 : 9.2);
            this.bobPhase += dt * freq;
            const halfCount = Math.floor(this.bobPhase / Math.PI);
            if (halfCount !== this.lastStepHalf) {
                this.lastStepHalf = halfCount;
                this.audio?.playFootstep(this.currentSurface, this.sprinting);
            }
            const ampY = this.sprinting ? 0.045 : 0.026;
            const ampX = this.sprinting ? 0.024 : 0.014;
            this.bobOffset.set(Math.cos(this.bobPhase) * ampX, Math.sin(this.bobPhase * 2) * ampY, 0);
        } else {
            this.bobOffset.scale(Math.max(0, 1 - dt * 10));
        }

        // Update Jinx real-time procedural skeletal pose & world transform
        if (this.interactAnimTimer > 0) {
            this.interactAnimTimer = Math.max(0, this.interactAnimTimer - dt);
        }
        this._updateJinxProceduralPose(dt, isMoving);

        if (this.jinxEntity) {
            this.jinxEntity.setPosition(this.pos.x, this.pos.y, this.pos.z);
            if (isMoving) {
                // Face movement vector smoothly (glTF +Z forward => +180 deg offset from PlayCanvas -Z yaw)
                const targetYaw = Math.atan2(mx, mz) * (180 / Math.PI);
                let diff = ((targetYaw - this.charYaw + 540) % 360) - 180;
                this.charYaw += diff * Math.min(1, dt * 12);
            } else if (this.interactAnimTimer > 0) {
                const aimYaw = this.yaw + 180;
                let diff = ((aimYaw - this.charYaw + 540) % 360) - 180;
                this.charYaw += diff * Math.min(1, dt * 12);
            }
            this.jinxEntity.setEulerAngles(0, this.charYaw, 0);
        }

        // Apply Camera Transform (FPS vs Over-the-Shoulder TPS)
        if (this.mode === 'FPS') {
            this.cam.setEulerAngles(this.pitch, this.yaw, 0);
            const rgt = this.cam.right;
            this.cam.setPosition(
                this.pos.x + rgt.x * this.bobOffset.x,
                this.pos.y + this.currentEye + this.bobOffset.y,
                this.pos.z + rgt.z * this.bobOffset.x
            );
        } else {
            // Over-the-shoulder TPS camera with two-stage Möller-Trumbore 3D raycast (shoulder-offset + spring-arm)
            this.cam.setEulerAngles(this.pitch, this.yaw, 0);
            const camFwd = this.cam.forward;
            const camRgt = this.cam.right;

            const pivotY = this.pos.y + (this.crouching ? 1.08 : 1.48);
            const sideOffset = this.triWorld
                ? this.triWorld.raycastCamera(this.pos.x, pivotY, this.pos.z, camRgt.x, 0, camRgt.z, 0.36, 0.0)
                : 0.36;

            const pivotX = this.pos.x + camRgt.x * sideOffset;
            const pivotZ = this.pos.z + camRgt.z * sideOffset;

            const maxDist = 2.45;
            let safeDist = maxDist;
            if (this.triWorld) {
                safeDist = this.triWorld.raycastCamera(
                    pivotX, pivotY, pivotZ,
                    -camFwd.x, -camFwd.y, -camFwd.z,
                    maxDist,
                    0.42
                );
            } else {
                for (let s = 1; s <= 12; s++) {
                    const d = (s / 12) * maxDist;
                    if (this._pointBlocked(pivotX - camFwd.x * d, pivotY - camFwd.y * d, pivotZ - camFwd.z * d)) {
                        safeDist = Math.max(0.45, ((s - 1) / 12) * maxDist);
                        break;
                    }
                }
            }

            this.cam.setPosition(
                pivotX - camFwd.x * safeDist,
                pivotY - camFwd.y * safeDist,
                pivotZ - camFwd.z * safeDist
            );
        }
    }
}

window.PlayerController = PlayerController;
