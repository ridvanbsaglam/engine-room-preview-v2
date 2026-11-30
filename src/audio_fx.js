/**
 * Procedural Industrial Marine Engine Room Audio Synthesizer (Web Audio API)
 * Zero external MP3/WAV dependencies — works offline & inside any SCORM LMS zip package!
 * - Deep 2-stroke diesel ambient drone (scales subtly with lower deck depth)
 * - Surface-aware footsteps: heavy rubber boot thud on EPOXY vs metallic clink/ring on GRATING & STAIRS
 * - Mechanical valve wheel creak/ratchet, breaker clack, flashlight click, and task completion chime
 */
class EngineRoomAudio {
    constructor() {
        this.ctx = null;
        this.droneGain = null;
        this.droneFilter = null;
        this.muted = false;
        this.initialized = false;
    }

    init() {
        if (this.initialized) {
            if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
            return;
        }
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;

        this.ctx = new AudioCtx();
        this.initialized = true;

        // Low-frequency marine diesel machinery room hum (55 Hz + 110 Hz + filtered ventilation hiss)
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        osc1.type = 'sawtooth';
        osc2.type = 'triangle';
        osc1.frequency.value = 46;
        osc2.frequency.value = 92;

        this.droneFilter = this.ctx.createBiquadFilter();
        this.droneFilter.type = 'lowpass';
        this.droneFilter.frequency.value = 140;

        this.droneGain = this.ctx.createGain();
        this.droneGain.gain.value = 0.045;

        osc1.connect(this.droneFilter);
        osc2.connect(this.droneFilter);
        this.droneFilter.connect(this.droneGain);
        this.droneGain.connect(this.ctx.destination);

        this.osc1 = osc1;
        this.osc2 = osc2;
        osc1.start();
        osc2.start();
    }

    dispose() {
        if (!this.initialized) return;
        this.initialized = false;
        try { this.osc1?.stop(); } catch (e) {}
        try { this.osc2?.stop(); } catch (e) {}
        try {
            if (this.ctx && this.ctx.state !== 'closed') {
                this.ctx.close()?.catch?.(() => {});
            }
        } catch (e) {}
        this.ctx = null;
    }

    setMute(m) {
        this.muted = m;
        if (this.droneGain && this.ctx) {
            this.droneGain.gain.setTargetAtTime(m ? 0.0 : 0.045, this.ctx.currentTime, 0.1);
        }
    }

    updateDepth(playerY) {
        if (!this.initialized || this.muted || !this.droneFilter) return;
        // Deeper rumble down on 0.0m generator floor, airier hum up on 14.0m balcony
        const norm = Math.max(0, Math.min(1, playerY / 14.0));
        const cutoff = 185 - norm * 65;
        this.droneFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.2);
    }

    playFootstep(surface = 'EPOXY', sprinting = false) {
        if (!this.initialized || this.muted) return;
        const now = this.ctx.currentTime;
        const vol = sprinting ? 0.16 : 0.10;

        if (surface === 'GRATING') {
            // Metallic steel catwalk / stair step: crisp high-mid ring + short impact noise
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'triangle';
            const pitch = 520 + Math.random() * 140;
            osc.frequency.setValueAtTime(pitch, now);
            osc.frequency.exponentialRampToValueAtTime(170, now + 0.075);
            g.gain.setValueAtTime(vol * 0.85, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
            osc.connect(g);
            g.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + 0.09);
        } else {
            // Solid painted steel/epoxy deck boot thud
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'sine';
            const pitch = 115 + Math.random() * 22;
            osc.frequency.setValueAtTime(pitch, now);
            osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
            g.gain.setValueAtTime(vol * 1.15, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
            osc.connect(g);
            g.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + 0.10);
        }
    }

    playClick() {
        if (!this.initialized || this.muted) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1100, now);
        osc.frequency.exponentialRampToValueAtTime(320, now + 0.03);
        g.gain.setValueAtTime(0.08, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.04);
    }

    playValveTurn() {
        if (!this.initialized || this.muted) return;
        const now = this.ctx.currentTime;
        // 3 mechanical ratchet/valve turns + completion chime
        [0.0, 0.22, 0.44].forEach((offset, idx) => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(240 + idx * 35, now + offset);
            osc.frequency.linearRampToValueAtTime(360 + idx * 40, now + offset + 0.16);
            g.gain.setValueAtTime(0.07, now + offset);
            g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
            osc.connect(g);
            g.connect(this.ctx.destination);
            osc.start(now + offset);
            osc.stop(now + offset + 0.19);
        });

        // Subtle confirmation tone at 0.72s
        const chime = this.ctx.createOscillator();
        const cg = this.ctx.createGain();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(660, now + 0.70);
        chime.frequency.setValueAtTime(880, now + 0.82);
        cg.gain.setValueAtTime(0.08, now + 0.70);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
        chime.connect(cg);
        cg.connect(this.ctx.destination);
        chime.start(now + 0.70);
        chime.stop(now + 1.06);
    }
}

window.EngineRoomAudio = EngineRoomAudio;
