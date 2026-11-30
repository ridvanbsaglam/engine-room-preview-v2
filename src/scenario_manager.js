/**
 * Sequential 6-Step Multi-Floor Marine Engine Startup Scenario Manager
 * - Zero remote click-to-teleport: player physically walks to within 2.35m across all 4 decks
 * - 3D Tactical Waypoint Diamond (◇ distance + floor direction hint, clamped cleanly to screen edges)
 * - Physical 720-degree 3D handwheel rotation animation + live telemetry bar ramp + SCORM 2004/1.2 reporting
 */
const SCENARIO_STEPS = [
    {
        id: 'FPS_Wheel_01',
        stepNum: '01',
        floorTag: '0.0M ALT KAT (İSKELE)',
        code: 'ADIM 01/06 // PNÖMATİK BAŞLATMA HATTI',
        title: '30 BAR İLK HAREKET HAVA TÜPÜ #2',
        prompt: 'HAVA TÜPÜ ANA VALFİNİ AÇ',
        pos: [-7.90, 1.30, -8.50],
        spinAxis: 'x',
        routeHint: 'Sağ ön merdivenlerden 5.4m ve 0.0m alt kata inip iskele tarafındaki hava tüplerine yürüyün.',
        desc: 'Ana makine ilk hareket (starting air) manifoldunu besleyen 30 bar basınçlı hava tüpünün çıkış kesme vanasını tam tur çevirerek hattı basınçlandırın.',
        stats: [
            { name: 'TÜP BASINCI', before: 30, after: 30, segBefore: 9, segAfter: 9 },
            { name: 'HAT BASINCI', before: 0,  after: 30, segBefore: 0, segAfter: 9 },
            { name: 'NEM DRENAJI', before: 85, after: 100, segBefore: 8, segAfter: 10 },
            { name: 'VALF AÇIKLIĞI', before: 0, after: 100, segBefore: 0, segAfter: 10 }
        ]
    },
    {
        id: 'FPS_Wheel_02',
        stepNum: '02',
        floorTag: '0.0M ALT KAT (SANCAK)',
        code: 'ADIM 02/06 // ELEKTRİK GÜÇ ÜRETİMİ',
        title: 'YARDIMCI DİZEL JENERATÖR #2 ŞALTERİ',
        prompt: 'JENERATÖR YÜK ŞALTERİNİ DEVREYE AL',
        pos: [6.38, 1.12, 0.50],
        spinAxis: 'x',
        routeHint: '0.0m alt tabanda makine karterinin etrafından sancak koridorundaki Jeneratör #2 önüne geçin.',
        desc: 'Yardımcı pompalar ve HCU hidrolik üniteleri için gerekli 440V gemi şebeke gücünü sağlamak üzere Dizel Jeneratör #2 yerel kontrol volanını devreye alın.',
        stats: [
            { name: 'GERİLİM (V)', before: 440, after: 440, segBefore: 9, segAfter: 9 },
            { name: 'FREKANS (HZ)', before: 60, after: 60, segBefore: 8, segAfter: 8 },
            { name: 'AKTİF YÜK (%)', before: 12, after: 68, segBefore: 1, segAfter: 7 },
            { name: 'YAĞ BASINCI', before: 45, after: 92, segBefore: 4, segAfter: 9 }
        ]
    },
    {
        id: 'FPS_Wheel_03',
        stepNum: '03',
        floorTag: '5.4M ORTA GALERİ (SANCAK)',
        code: 'ADIM 03/06 // YAKIT ŞARTLANDIRMA',
        title: 'HFO SANTRİFÜJ SEPARATÖR #2 VALFİ',
        prompt: 'SEPARATÖR BESLEME VALFİNİ AÇ',
        pos: [6.13, 6.55, -1.60],
        spinAxis: 'x',
        routeHint: 'Sancak ön merdiveninden 5.4m Orta Galeri katına çıkıp separatör sırasına yürüyün.',
        desc: 'Ana makine yakıt devresini besleyen santrifüj separatörün sıcak yakıt (98 °C) giriş vanasını açarak temiz yakıt sirkülasyonunu başlatın.',
        stats: [
            { name: 'DEVİR (RPM)', before: 95, after: 98, segBefore: 9, segAfter: 10 },
            { name: 'SICAKLIK (°C)', before: 62, after: 98, segBefore: 6, segAfter: 9 },
            { name: 'DEBİ (L/H)', before: 0, after: 88, segBefore: 0, segAfter: 9 },
            { name: 'SU AYRIŞIMI', before: 40, after: 100, segBefore: 4, segAfter: 10 }
        ]
    },
    {
        id: 'FPS_Wheel_04',
        stepNum: '04',
        floorTag: '14.0M ÜST BALKON (SANCAK)',
        code: 'ADIM 04/06 // YÜKSEK GERİLİM DAĞITIM',
        title: 'ANA DAĞITIM PANOSU POMPA KESİCİSİ',
        prompt: 'ANA SERVO POMPA KESİCİSİNİ KAPAT',
        pos: [8.99, 15.18, -3.95],
        spinAxis: 'x',
        routeHint: 'Merdivenlerle 10.8m üzerinden sancak duvarındaki balkon merdivenini kullanarak 14.0m Üst Balkona çıkın.',
        desc: '14.0m sancak balkonundaki ana elektrik dağıtım panosundan (Switchboard) ceket soğutma suyu ve HCU yüksek basınç servo pompalarına enerji verin.',
        stats: [
            { name: 'ŞEBEKE BARASI', before: 100, after: 100, segBefore: 10, segAfter: 10 },
            { name: 'SERVO POMPA', before: 0, after: 96, segBefore: 0, segAfter: 10 },
            { name: 'CEKET SUYU', before: 20, after: 94, segBefore: 2, segAfter: 9 },
            { name: 'İZOLASYON', before: 98, after: 98, segBefore: 10, segAfter: 10 }
        ]
    },
    {
        id: 'FPS_Wheel_05',
        stepNum: '05',
        floorTag: '10.8M ANA MAKİNE PLATFORMU',
        code: 'ADIM 05/06 // HCU & SİLİNDİR KONTROLÜ',
        title: 'SİLİNDİR #7 HCU & İNDİKATÖR VALFİ',
        prompt: 'SİLİNDİR #7 İZOLASYON VALFİNİ DOĞRULA',
        pos: [2.12, 11.95, 2.625],
        spinAxis: 'x',
        routeHint: '14.0m balkondan 10.8m Ana Makine Üst Platformuna inip Silindir #7 HCU bloğu önüne gelin.',
        desc: 'Silindir #7 Hidrolik Silindir Ünitesi (HCU) 215 bar akümülatör basıncını doğrulayın ve indikatör musluğunu seyir konumuna kilitleyin.',
        stats: [
            { name: 'SERVO (BAR)', before: 45, after: 215, segBefore: 2, segAfter: 9 },
            { name: 'AKÜMÜLATÖR', before: 92, after: 98, segBefore: 9, segAfter: 10 },
            { name: 'SIZDIRMAZLIK', before: 50, after: 100, segBefore: 5, segAfter: 10 },
            { name: 'ENJEKTÖR HAZIR', before: 0, after: 100, segBefore: 0, segAfter: 10 }
        ]
    },
    {
        id: 'FPS_Wheel_06',
        stepNum: '06',
        floorTag: '10.8M ECR KONTROL ÖNÜ',
        code: 'ADIM 06/06 // KÖPRÜÜSTÜ KONTROL DEVRİ',
        title: 'ECR SCADA & KÖPRÜÜSTÜ HAZIRLIK KONSOLU',
        prompt: 'KÖPRÜÜSTÜ KONTROLÜNE (BRIDGE READY) DEVRET',
        pos: [0.00, 11.82, -12.53],
        spinAxis: 'z',
        routeHint: '10.8m platformunda kıç taraftaki camlı Makine Kontrol Odası (ECR) önündeki konsola yürüyün.',
        desc: '4 kattaki tüm saha hazırlıkları tamamlandı! ECR önündeki telgraf/SCADA onay volanını çevirerek ana makine kontrolünü Köprüüstüne devredin.',
        stats: [
            { name: 'TÜM SİSTEMLER', before: 83, after: 100, segBefore: 8, segAfter: 10 },
            { name: 'AKTİF ALARM', before: 0, after: 0, segBefore: 0, segAfter: 0 },
            { name: 'SCADA SENK.', before: 60, after: 100, segBefore: 6, segAfter: 10 },
            { name: 'BRIDGE READY', before: 0, after: 100, segBefore: 0, segAfter: 10 }
        ]
    }
];

class ScenarioManager {
    constructor(app, cameraEntity, player, audio, scormBridge = null, getRemSecFn = null) {
        this.app = app;
        this.cam = cameraEntity;
        this.player = player;
        this.audio = audio;
        this.scorm = scormBridge;
        this.getRemSecFn = getRemSecFn;

        this.wheelEntities = {};
        this.spinningWheels = [];

        this.currentIndex = 0;
        this.completedAll = false;
        this.failedTimeout = false;
        this.inRange = false;
        this.busySpinning = false;

        // Subtle glowing 3D beacon ring on the active valve so player spots it immediately up close
        this.beacon = new pc.Entity('ActiveTargetBeacon');
        this.beacon.addComponent('light', {
            type: 'omni',
            color: new pc.Color(1.0, 0.72, 0.12),
            intensity: 1.8,
            range: 2.8,
            falloffMode: pc.LIGHTFALLOFF_LINEAR
        });
        this.app.root.addChild(this.beacon);

        // DOM references
        this.elStepVal = document.getElementById('hud-step-val');
        this.elFloorVal = document.getElementById('hud-floor-val');
        this.elScoreVal = document.getElementById('hud-score-val');
        this.elObjTitle = document.getElementById('obj-title');
        this.elObjHint = document.getElementById('obj-hint');
        this.elWaypoint = document.getElementById('waypoint-marker');
        this.elWpDist = document.getElementById('wp-dist');
        this.elWpFloor = document.getElementById('wp-floor');
        this.elCrosshair = document.getElementById('crosshair');
        this.elReticlePrompt = document.getElementById('reticle-prompt');
        this.elTacCard = document.getElementById('tactical-card');
        this.elTacCode = document.getElementById('tac-code');
        this.elTacStatus = document.getElementById('tac-status');
        this.elTacTitle = document.getElementById('tac-title');
        this.elTacDesc = document.getElementById('tac-desc');
        this.elTacBars = document.getElementById('tac-bars');
        this.elProgNum = document.getElementById('hud-progress-num');
        this.elProgFill = document.getElementById('hud-progress-fill');

        window.addEventListener('keydown', (e) => {
            if (e.code === 'KeyE' && this.player.controlsActive) {
                this.tryInteract();
            }
        });
        this.elReticlePrompt?.addEventListener('click', () => {
            if (this.player.controlsActive) this.tryInteract();
        });
        this.elReticlePrompt?.addEventListener('touchend', (e) => {
            e.preventDefault();
            if (this.player.controlsActive) this.tryInteract();
        }, { passive: false });

        this._refreshMissionBanner();
    }

    registerWheelEntity(name, entity) {
        this.wheelEntities[name] = entity;
    }

    buildSuspendPayload() {
        return {
            stepIndex: this.currentIndex,
            remSec: typeof this.getRemSecFn === 'function' ? this.getRemSecFn() : 480,
            pos: [this.player.pos.x, this.player.pos.y, this.player.pos.z],
            yaw: this.player.yaw,
            camMode: this.player.mode,
            completedAll: this.completedAll,
            failedTimeout: this.failedTimeout
        };
    }

    restoreFromSuspend(saved) {
        if (!saved || typeof saved.stepIndex !== 'number') return;
        const total = SCENARIO_STEPS.length;
        this.currentIndex = Math.max(0, Math.min(total, Math.floor(saved.stepIndex)));
        this.completedAll = (this.currentIndex >= total);
        this.failedTimeout = false;

        const score = Math.round((this.currentIndex / total) * 100);
        this.elScoreVal.textContent = `${score}/100`;
        this.elProgNum.textContent = `${this.currentIndex}/${total}`;
        this.elProgFill.style.width = `${score}%`;
        this._refreshMissionBanner();
    }

    handleTimeExpired() {
        if (this.completedAll || this.failedTimeout) return;
        if (this.scorm && this.scorm.isReadOnlySession) return;

        this.failedTimeout = true;
        this.elObjTitle.textContent = 'SÜRE DOLDU — OPERASYON BAŞARISIZ (SCORM FAILED)';
        this.elObjHint.textContent = '8 dakikalık değerlendirme süresi doldu. Yeni deneme başlatmak için oturumu kapatıp LMS üzerinden tekrar başlatın.';
        this.elWaypoint.style.display = 'none';
        this.elCrosshair.classList.remove('active');
        this.elReticlePrompt.style.display = 'none';
        this.beacon.enabled = false;

        this.scorm?.reportProgress({
            doneCount: this.currentIndex,
            totalCount: SCENARIO_STEPS.length,
            failedTimeout: true,
            state: null
        });
    }

    _refreshMissionBanner() {
        const total = SCENARIO_STEPS.length;
        if (this.completedAll) {
            this.elStepVal.textContent = `${total}/${total}`;
            this.elObjTitle.textContent = 'TÜM SİSTEMLER DEVREDE — SEYİR HAZIRLIĞI TAMAMLANDI';
            this.elObjHint.textContent = 'SCORM Raporu: 100/100 Başarılı (PASSED). Makine dairesinde serbestçe gezmeye devam edebilirsiniz.';
            this.elWaypoint.style.display = 'none';
            this.beacon.enabled = false;
            return;
        }
        if (this.failedTimeout) return;

        const step = SCENARIO_STEPS[this.currentIndex];
        this.elStepVal.textContent = `${this.currentIndex}/${total}`;
        this.elObjTitle.textContent = `${step.stepNum}. ${step.title}`;
        this.elObjHint.textContent = step.routeHint;
        this.beacon.enabled = true;
        this.beacon.setPosition(step.pos[0], step.pos[1], step.pos[2]);
    }

    _renderTacticalCard(step, verified) {
        this.elTacCode.textContent = step.code;
        this.elTacTitle.textContent = step.title;
        this.elTacDesc.textContent = step.desc;

        if (verified) {
            this.elTacStatus.textContent = 'DOĞRULANDI ✓';
            this.elTacStatus.classList.add('verified');
        } else {
            this.elTacStatus.textContent = 'YAKIN MESAFE — [E] BEKLİYOR';
            this.elTacStatus.classList.remove('verified');
        }

        this.elTacBars.innerHTML = '';
        step.stats.forEach(s => {
            const val = verified ? s.after : s.before;
            const segCount = verified ? s.segAfter : s.segBefore;
            let segHtml = '';
            for (let i = 0; i < 10; i++) {
                const cls = i < segCount ? (verified ? 'tac-seg ok' : 'tac-seg on') : 'tac-seg';
                segHtml += `<div class="${cls}"></div>`;
            }
            const row = document.createElement('div');
            row.className = 'tac-bar-row';
            row.innerHTML = `
                <span>${s.name}</span>
                <span class="tac-bar-val">${val}</span>
                <div class="tac-segments">${segHtml}</div>
            `;
            this.elTacBars.appendChild(row);
        });
    }

    tryInteract() {
        if (this.completedAll || this.failedTimeout || !this.inRange || this.busySpinning) return;

        const stepOrder = this.currentIndex;
        const step = SCENARIO_STEPS[stepOrder];
        this.busySpinning = true;
        this.player.triggerInteractAnim();
        this.audio?.playValveTurn();

        // Physically spin the 3D valve handwheel 720 degrees over 1.05s!
        const wheelEnt = this.wheelEntities[step.id];
        if (wheelEnt) {
            this.spinningWheels.push({
                entity: wheelEnt,
                axis: step.spinAxis,
                elapsed: 0,
                duration: 1.05,
                lastDeg: 0
            });
        }

        this._renderTacticalCard(step, true);
        this.elTacCard.classList.add('visible');

        // Commit state & SCORM telemetry SYNCHRONOUSLY at t=0ms (eliminates 1050ms exit/buzzer-beater race!)
        this.currentIndex++;
        const doneCount = this.currentIndex;
        const total = SCENARIO_STEPS.length;
        const score = Math.round((doneCount / total) * 100);

        this.elScoreVal.textContent = `${score}/100`;
        this.elProgNum.textContent = `${doneCount}/${total}`;
        this.elProgFill.style.width = `${score}%`;

        if (this.currentIndex >= total) {
            this.completedAll = true;
        }

        this.scorm?.recordStepInteraction({
            stepOrder,
            stepId: step.id,
            description: step.title,
            isCorrect: true
        });
        this.scorm?.reportProgress({
            doneCount,
            totalCount: total,
            failedTimeout: false,
            state: this.buildSuspendPayload()
        });

        const elScormInd = document.getElementById('ind-scorm');
        if (elScormInd && this.scorm) elScormInd.textContent = this.scorm.getBadgeLabel();

        // Timers strictly control visual handwheel cooldown (1.05s) & card auto-hide (+0.9s)
        clearTimeout(this._spinTimer);
        clearTimeout(this._hideCardTimer);
        this._spinTimer = setTimeout(() => {
            this.busySpinning = false;
            this._refreshMissionBanner();
            this._hideCardTimer = setTimeout(() => {
                if (!this.inRange) this.elTacCard.classList.remove('visible');
            }, 900);
        }, 1050);
    }

    dispose() {
        clearTimeout(this._spinTimer);
        clearTimeout(this._hideCardTimer);
    }

    update(dt) {
        // Update current player floor label
        this.elFloorVal.textContent = this.player.getDeckLabel();

        // Update any spinning 3D valve handwheels
        for (let i = this.spinningWheels.length - 1; i >= 0; i--) {
            const sw = this.spinningWheels[i];
            sw.elapsed = Math.min(sw.duration, sw.elapsed + dt);
            const u = sw.elapsed / sw.duration;
            const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
            const curDeg = ease * 720;
            const dDeg = curDeg - sw.lastDeg;
            sw.lastDeg = curDeg;

            if (sw.axis === 'x') sw.entity.rotateLocal(dDeg, 0, 0);
            else if (sw.axis === 'z') sw.entity.rotateLocal(0, 0, dDeg);
            else sw.entity.rotateLocal(0, dDeg, 0);

            if (sw.elapsed >= sw.duration) {
                this.spinningWheels.splice(i, 1);
            }
        }

        if (this.completedAll || this.failedTimeout) {
            this.elCrosshair.classList.remove('active');
            this.elReticlePrompt.style.display = 'none';
            return;
        }

        const step = SCENARIO_STEPS[this.currentIndex];
        const targetVec = new pc.Vec3(step.pos[0], step.pos[1], step.pos[2]);

        // Eye position for distance & aim check
        const eyePos = new pc.Vec3(
            this.player.pos.x,
            this.player.pos.y + this.player.currentEye,
            this.player.pos.z
        );
        const toTarget = targetVec.clone().sub(eyePos);
        const dist = toTarget.length();

        // Pulsing beacon intensity
        this.beacon.light.intensity = 1.4 + 0.7 * Math.sin(performance.now() * 0.006);

        // Project 3D Waypoint Diamond onto 2D HUD (clamped cleanly inside screen margins if behind/offscreen!)
        const camFwd = this.cam.forward;
        const dotFwd = toTarget.clone().normalize().dot(camFwd);
        const scr = new pc.Vec3();
        this.cam.camera.worldToScreen(targetVec, scr);

        let wx = scr.x;
        let wy = scr.y;
        const padX = 154, padTop = 112, padBot = 164;
        const W = window.innerWidth, H = window.innerHeight;

        if (dotFwd < 0) {
            // Target is behind camera: project to left/right edge toward shortest turn direction
            const dotRight = toTarget.dot(this.cam.right);
            wx = dotRight >= 0 ? W - padX : padX;
            wy = Math.min(H * 0.5, H - padBot);
        } else {
            wx = Math.max(padX, Math.min(W - padX, wx));
            wy = Math.max(padTop, Math.min(H - padBot, wy));
        }

        this.elWaypoint.style.display = (dist < 1.8) ? 'none' : 'flex';
        this.elWaypoint.style.left = `${wx}px`;
        this.elWaypoint.style.top = `${wy}px`;
        this.elWpDist.textContent = `${dist.toFixed(1)}M`;

        // Vertical arrow indicator (▲ ÜST KAT / ▼ ALT KAT / ◆ AYNI KAT)
        const dy = step.pos[1] - (this.player.pos.y + 1.1);
        const vArrow = dy > 2.2 ? '▲ ' : (dy < -2.2 ? '▼ ' : '');
        this.elWpFloor.textContent = `${vArrow}${step.floorTag}`;

        // Physical Proximity + Aim Check (within 2.45m and looking broadly toward equipment)
        const canInteract = (dist <= 2.45 && dotFwd > 0.55);
        if (canInteract !== this.inRange) {
            this.inRange = canInteract;
            if (canInteract && !this.busySpinning) {
                this._renderTacticalCard(step, false);
                this.elTacCard.classList.add('visible');
            } else if (!canInteract && !this.busySpinning) {
                this.elTacCard.classList.remove('visible');
            }
        }

        if (this.inRange && !this.busySpinning) {
            this.elCrosshair.classList.add('active');
            this.elReticlePrompt.style.display = 'flex';
            this.elReticlePrompt.querySelector('.prompt-txt').textContent = step.prompt;
        } else {
            this.elCrosshair.classList.remove('active');
            this.elReticlePrompt.style.display = 'none';
        }
    }
}

window.ScenarioManager = ScenarioManager;
