/**
 * ADL SCORM 2004 (4th Edition) & SCORM 1.2 Dual-Standard Runtime Bridge (Goldfish-Hardened)
 * - Full ADL FindAPI traversal: walks window.parent chain AND topWin.opener / window.opener chains (shared <= 500 hop budget, cycle-safe, cross-origin safe)
 * - Read-Only / Review / Browse / Already-Passed Grade Protection: never downgrades a passed/completed 100/100 record
 * - Exact integer-centisecond ISO-8601 (PTxHxMx.xxS) & 4-digit CMITimespan (HHHH:MM:SS.SS) formatting (zero 60.00S rollover)
 * - Periodic & visibilitychange checkpoints + isolated idempotent Terminate("") / LMSFinish("")
 */
class ScormBridge {
    constructor() {
        this.version = null;           // '2004' | '1.2' | null
        this.api = null;
        this.initialized = false;
        this.terminated = false;
        this.isReadOnlySession = false; // true in review/browse/no-credit or after prior pass
        this.lessonMode = 'normal';
        this.creditMode = 'credit';
        this.entryMode = '';

        this.sessionStartMs = Date.now();
        this.stepStartMs = Date.now();
        this.lastError = '0';
        this._fallbackInteractionIndex = 0;
        this._interactionsSupported = true;
        this.diagnosticsLog = [];
        this.stateProvider = null;
    }

    _log(msg, isError = false) {
        const entry = `[SCORM ${this.version || 'LOCAL'}] ${msg}`;
        this.diagnosticsLog.push({ ts: Date.now(), msg: entry, isError });
        if (this.diagnosticsLog.length > 120) this.diagnosticsLog.shift();
        if (isError) console.warn(entry);
    }

    discoverAPI() {
        let forcedVer = null;
        try {
            const params = new URLSearchParams(window.location.search);
            const q = params.get('scorm');
            if (q === '1.2' || q === '2004') forcedVer = q;
        } catch (e) {}

        const order = forcedVer ? [forcedVer] : ['2004', '1.2'];

        for (const ver of order) {
            let hops = 0;
            const maxHops = 500;
            const visited = new Set();

            const searchFromWindow = (startWin) => {
                let win = startWin;
                let topAccessible = startWin;

                while (win && hops < maxHops) {
                    if (visited.has(win)) break;
                    visited.add(win);
                    hops++;

                    try {
                        if (ver === '2004' && win.API_1484_11 && typeof win.API_1484_11.Initialize === 'function') {
                            return { version: '2004', api: win.API_1484_11 };
                        }
                        if (ver === '1.2' && win.API && typeof win.API.LMSInitialize === 'function') {
                            return { version: '1.2', api: win.API };
                        }
                        topAccessible = win;
                        if (!win.parent || win.parent === win) break;
                        win = win.parent;
                    } catch (secErr) {
                        break;
                    }
                }

                // Follow both startWin.opener and topAccessible.opener (covers SCO inside frameset/iframe inside LMS popup!)
                const candidateOpeners = [];
                try { if (startWin && startWin.opener && !startWin.opener.closed) candidateOpeners.push(startWin.opener); } catch (e) {}
                try { if (topAccessible && topAccessible.opener && !topAccessible.opener.closed) candidateOpeners.push(topAccessible.opener); } catch (e) {}

                for (const op of candidateOpeners) {
                    if (hops >= maxHops || visited.has(op)) continue;
                    const res = searchFromWindow(op);
                    if (res) return res;
                }
                return null;
            };

            const found = searchFromWindow(window);
            if (found) return found;
        }
        return null;
    }

    init(stateProviderFn = null) {
        if (this.initialized) return true;
        this.stateProvider = stateProviderFn;
        this.sessionStartMs = Date.now();
        this.stepStartMs = Date.now();

        const found = this.discoverAPI();
        if (!found) {
            this.version = null;
            this.api = null;
            this._log('No LMS API detected; running in standalone offline mode.');
            this._bindLifecycleHandlers();
            return false;
        }

        this.version = found.version;
        this.api = found.api;

        try {
            const res = (this.version === '2004')
                ? this.api.Initialize('')
                : this.api.LMSInitialize('');

            if (String(res).toLowerCase() !== 'true') {
                this._captureApiError('Initialize');
                this.api = null;
                this.version = null;
                return false;
            }
            this.initialized = true;
            this._log(`Initialized successfully (${this.version}).`);

            if (this.version === '2004') {
                this.lessonMode = this._get('cmi.mode') || 'normal';
                this.creditMode = this._get('cmi.credit') || 'credit';
                this.entryMode  = this._get('cmi.entry') || '';
                const comp = this._get('cmi.completion_status');
                const succ = this._get('cmi.success_status');
                const alreadyPassed = (comp === 'completed' && succ === 'passed');

                this.isReadOnlySession = (
                    this.lessonMode === 'review' ||
                    this.lessonMode === 'browse' ||
                    this.creditMode === 'no-credit' ||
                    alreadyPassed
                );

                if (this.isReadOnlySession) {
                    this._set('cmi.exit', 'normal');
                    this._log(`Grade-protection active (mode=${this.lessonMode}, credit=${this.creditMode}, alreadyPassed=${alreadyPassed}).`);
                } else {
                    if (!comp || comp === 'unknown' || comp === 'not attempted') {
                        this._set('cmi.completion_status', 'incomplete');
                    }
                    this._set('cmi.score.min', '0');
                    this._set('cmi.score.max', '100');
                    this._set('cmi.exit', 'suspend');
                }
            } else {
                this.lessonMode = this._get('cmi.core.lesson_mode') || 'normal';
                this.creditMode = this._get('cmi.core.credit') || 'credit';
                this.entryMode  = this._get('cmi.core.entry') || '';
                const status = this._get('cmi.core.lesson_status');
                const alreadyPassed = (status === 'passed' || status === 'completed');

                this.isReadOnlySession = (
                    this.lessonMode === 'review' ||
                    this.lessonMode === 'browse' ||
                    this.creditMode === 'no-credit' ||
                    alreadyPassed
                );

                if (this.lessonMode === 'browse' && (!status || status === 'not attempted')) {
                    this._set('cmi.core.lesson_status', 'browsed');
                }

                if (this.isReadOnlySession) {
                    this._set('cmi.core.exit', '');
                    this._log(`Grade-protection active (mode=${this.lessonMode}, credit=${this.creditMode}, alreadyPassed=${alreadyPassed}).`);
                } else {
                    if (!status || status === 'not attempted' || status === 'unknown') {
                        this._set('cmi.core.lesson_status', 'incomplete');
                    }
                    this._set('cmi.core.score.min', '0');
                    this._set('cmi.core.score.max', '100');
                    this._set('cmi.core.exit', 'suspend');
                }
            }

            this._writeSessionTime();
            this.commit();
        } catch (err) {
            this._log(`Exception during Initialize: ${err.message || err}`, true);
            this.initialized = false;
            return false;
        }

        this._bindLifecycleHandlers();
        return true;
    }

    markStepStart() {
        this.stepStartMs = Date.now();
    }

    _bindLifecycleHandlers() {
        if (this._lifecycleBound) return;
        this._lifecycleBound = true;

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                this.checkpoint();
            }
        });
    }

    _captureApiError(context) {
        if (!this.api) return '0';
        try {
            const code = String(this.version === '2004' ? this.api.GetLastError() : this.api.LMSGetLastError());
            this.lastError = code;
            if (code !== '0' && code !== '') {
                const msg = this.version === '2004' ? this.api.GetErrorString(code) : this.api.LMSGetErrorString(code);
                const diag = this.version === '2004' ? this.api.GetDiagnostic(code) : this.api.LMSGetDiagnostic(code);
                this._log(`${context} -> Error ${code}: ${msg} (${diag})`, true);
            }
            return code;
        } catch (e) {
            return '0';
        }
    }

    _get(element) {
        if (!this.initialized || this.terminated || !this.api) return '';
        try {
            this.lastError = '0';
            const val = (this.version === '2004')
                ? this.api.GetValue(element)
                : this.api.LMSGetValue(element);
            this._captureApiError(`GetValue(${element})`);
            return val != null ? String(val) : '';
        } catch (err) {
            this._log(`GetValue(${element}) threw: ${err.message || err}`, true);
            return '';
        }
    }

    _set(element, value) {
        if (!this.initialized || this.terminated || !this.api) return false;
        try {
            this.lastError = '0';
            const strVal = String(value);
            const res = (this.version === '2004')
                ? this.api.SetValue(element, strVal)
                : this.api.LMSSetValue(element, strVal);
            const ok = String(res).toLowerCase() === 'true';
            if (!ok) this._captureApiError(`SetValue(${element}, ${strVal})`);
            return ok;
        } catch (err) {
            this._log(`SetValue(${element}) threw: ${err.message || err}`, true);
            return false;
        }
    }

    commit() {
        if (!this.initialized || this.terminated || !this.api) return false;
        try {
            const res = (this.version === '2004')
                ? this.api.Commit('')
                : this.api.LMSCommit('');
            const ok = String(res).toLowerCase() === 'true';
            if (!ok) this._captureApiError('Commit');
            return ok;
        } catch (err) {
            this._log(`Commit threw: ${err.message || err}`, true);
            return false;
        }
    }

    /**
     * Integer-centisecond duration converter — guarantees 0..59 secs and 0..99 cs (never emits 60.00S!)
     */
    static _splitCentiseconds(totalSeconds) {
        const clamped = Math.max(0, Math.min(35999999, Number.isFinite(totalSeconds) ? totalSeconds : 0));
        const totalCs = Math.round(clamped * 100);
        const hours = Math.floor(totalCs / 360000);
        const mins = Math.floor((totalCs % 360000) / 6000);
        const secs = Math.floor((totalCs % 6000) / 100);
        const cs = totalCs % 100;
        return { hours, mins, secs, cs };
    }

    static formatISO8601Duration(totalSeconds) {
        const { hours, mins, secs, cs } = ScormBridge._splitCentiseconds(totalSeconds);
        const csStr = String(cs).padStart(2, '0');
        return `PT${hours}H${mins}M${secs}.${csStr}S`;
    }

    static formatCMITimespan(totalSeconds) {
        const { hours, mins, secs, cs } = ScormBridge._splitCentiseconds(totalSeconds);
        const hStr = String(hours).padStart(4, '0');
        const mStr = String(mins).padStart(2, '0');
        const sStr = String(secs).padStart(2, '0');
        const cStr = String(cs).padStart(2, '0');
        return `${hStr}:${mStr}:${sStr}.${cStr}`;
    }

    static formatCMITimeNow() {
        const d = new Date();
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        const ss = String(d.getSeconds()).padStart(2, '0');
        return `${hh}:${mm}:${ss}`;
    }

    static formatISO8601TimestampNow() {
        return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    }

    _writeSessionTime() {
        if (!this.initialized || this.terminated) return;
        const elapsedSec = Math.max(0, (Date.now() - this.sessionStartMs) / 1000);
        if (this.version === '2004') {
            this._set('cmi.session_time', ScormBridge.formatISO8601Duration(elapsedSec));
        } else if (this.version === '1.2') {
            this._set('cmi.core.session_time', ScormBridge.formatCMITimespan(elapsedSec));
        }
    }

    loadSuspendState() {
        if (!this.initialized || !this.api || this.isReadOnlySession) return null;
        if (this.entryMode === 'ab-initio') return null;

        const raw = this._get('cmi.suspend_data');
        if (!raw || !raw.trim()) return null;
        try {
            const parsed = JSON.parse(raw);
            if (!parsed || parsed.v !== 1 || typeof parsed.idx !== 'number') return null;
            if (!Number.isFinite(parsed.idx) || parsed.idx < 0 || parsed.idx >= 6) return null;
            if (typeof parsed.rem === 'number' && parsed.rem <= 0) return null;

            return {
                stepIndex: Math.floor(parsed.idx),
                remSec: (typeof parsed.rem === 'number' && Number.isFinite(parsed.rem)) ? Math.max(5, Math.min(480, Math.floor(parsed.rem))) : 480,
                pos: (Array.isArray(parsed.pos) && parsed.pos.length === 3 && parsed.pos.every(Number.isFinite)) ? parsed.pos : null,
                yaw: (typeof parsed.yaw === 'number' && Number.isFinite(parsed.yaw)) ? parsed.yaw : null,
                camMode: (parsed.cam === 'TPS' || parsed.cam === 'FPS') ? parsed.cam : 'FPS'
            };
        } catch (e) {
            this._log('Invalid cmi.suspend_data JSON ignored safely.', true);
            return null;
        }
    }

    saveSuspendState(state) {
        if (!this.initialized || this.terminated || !this.api || this.isReadOnlySession || !state) return false;
        if (state.completedAll || state.failedTimeout) return false;

        const payload = {
            v: 1,
            idx: Math.max(0, Math.min(6, Math.floor(state.stepIndex || 0))),
            rem: Math.max(0, Math.min(480, Math.floor(state.remSec ?? 480)))
        };
        if (Array.isArray(state.pos) && state.pos.length === 3 && state.pos.every(Number.isFinite)) {
            payload.pos = state.pos.map(n => Math.round(n * 100) / 100);
        }
        if (typeof state.yaw === 'number' && Number.isFinite(state.yaw)) {
            payload.yaw = Math.round(state.yaw * 10) / 10;
        }
        if (state.camMode === 'TPS' || state.camMode === 'FPS') {
            payload.cam = state.camMode;
        }

        const json = JSON.stringify(payload);
        if (json.length > 4000) {
            this._log(`suspend_data length (${json.length}) exceeded 4000-byte safety budget!`, true);
            return false;
        }

        const locStr = payload.idx >= 6 ? 'COMPLETED' : `STEP_0${payload.idx + 1}`;
        if (this.version === '2004') {
            this._set('cmi.location', locStr);
        } else {
            this._set('cmi.core.lesson_location', locStr);
        }
        return this._set('cmi.suspend_data', json);
    }

    checkpoint() {
        if (!this.initialized || this.terminated || !this.api) return false;
        if (!this.isReadOnlySession && typeof this.stateProvider === 'function') {
            try {
                const st = this.stateProvider();
                if (st && !st.completedAll && !st.failedTimeout) {
                    this.saveSuspendState(st);
                }
            } catch (e) {}
        }
        this._writeSessionTime();
        return this.commit();
    }

    recordStepInteraction({ stepOrder, stepId, description, isCorrect = true }) {
        if (!this.initialized || this.terminated || !this.api || this.isReadOnlySession || !this._interactionsSupported) return;

        const now = Date.now();
        const latencySec = Math.max(0.1, (now - this.stepStartMs) / 1000);
        this.stepStartMs = now;

        const countRaw = this._get('cmi.interactions._count');
        if (this.lastError !== '0') {
            // Minimal SCORM 1.2 LMS without optional cmi.interactions support -> skip cleanly
            this._interactionsSupported = false;
            return;
        }
        const parsedCount = parseInt(countRaw, 10);
        const n = (Number.isFinite(parsedCount) && parsedCount >= 0)
            ? parsedCount
            : this._fallbackInteractionIndex++;

        const cleanId = String(stepId || `STEP_${stepOrder + 1}`).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);

        // Always write .id FIRST (SCORM 2004 Error 408 dependency requirement)
        if (!this._set(`cmi.interactions.${n}.id`, cleanId)) return;
        this._set(`cmi.interactions.${n}.type`, 'performance');

        if (this.version === '2004') {
            this._set(`cmi.interactions.${n}.timestamp`, ScormBridge.formatISO8601TimestampNow());
            this._set(`cmi.interactions.${n}.latency`, ScormBridge.formatISO8601Duration(latencySec));
            this._set(`cmi.interactions.${n}.result`, isCorrect ? 'correct' : 'incorrect');
            if (description) {
                this._set(`cmi.interactions.${n}.description`, String(description).slice(0, 240));
            }
        } else {
            this._set(`cmi.interactions.${n}.time`, ScormBridge.formatCMITimeNow());
            this._set(`cmi.interactions.${n}.latency`, ScormBridge.formatCMITimespan(latencySec));
            this._set(`cmi.interactions.${n}.result`, isCorrect ? 'correct' : 'wrong');
        }
    }

    reportProgress({ doneCount, totalCount = 6, failedTimeout = false, state = null }) {
        if (!this.initialized || this.terminated || !this.api) return;
        if (this.isReadOnlySession) {
            this._writeSessionTime();
            this.commit();
            return;
        }

        const clampedDone = Math.max(0, Math.min(totalCount, doneCount));
        const ratio = totalCount > 0 ? (clampedDone / totalCount) : 0;
        const rawScore = Math.round(ratio * 100);
        const scaledStr = ratio.toFixed(4);
        const isCompletedAll = clampedDone >= totalCount;

        if (this.version === '2004') {
            this._set('cmi.score.min', '0');
            this._set('cmi.score.max', '100');
            this._set('cmi.score.raw', String(rawScore));
            this._set('cmi.score.scaled', scaledStr);
            this._set('cmi.progress_measure', scaledStr);

            if (isCompletedAll) {
                this._set('cmi.location', 'COMPLETED');
                this._set('cmi.suspend_data', '');
                this._set('cmi.completion_status', 'completed');
                this._set('cmi.success_status', 'passed');
                this._set('cmi.exit', 'normal');
                // Lock grade against accidental subsequent timeout/downgrade in same session
                this.isReadOnlySession = true;
            } else if (failedTimeout) {
                this._set('cmi.suspend_data', '');
                this._set('cmi.completion_status', 'completed');
                this._set('cmi.success_status', 'failed');
                this._set('cmi.exit', 'time-out');
            } else {
                this._set('cmi.completion_status', 'incomplete');
                this._set('cmi.exit', 'suspend');
                if (state) this.saveSuspendState(state);
            }
        } else {
            this._set('cmi.core.score.min', '0');
            this._set('cmi.core.score.max', '100');
            this._set('cmi.core.score.raw', String(rawScore));

            if (isCompletedAll) {
                this._set('cmi.core.lesson_location', 'COMPLETED');
                this._set('cmi.suspend_data', '');
                this._set('cmi.core.lesson_status', 'passed');
                this._set('cmi.core.exit', '');
                this.isReadOnlySession = true;
            } else if (failedTimeout) {
                this._set('cmi.suspend_data', '');
                this._set('cmi.core.lesson_status', 'failed');
                this._set('cmi.core.exit', 'time-out');
            } else {
                this._set('cmi.core.lesson_status', 'incomplete');
                this._set('cmi.core.exit', 'suspend');
                if (state) this.saveSuspendState(state);
            }
        }

        this._writeSessionTime();
        this.commit();
    }

    terminate() {
        if (!this.initialized || this.terminated || !this.api) return false;

        // 1. Isolated state snapshot (any error in stateProvider NEVER skips Terminate/LMSFinish!)
        if (!this.isReadOnlySession && typeof this.stateProvider === 'function') {
            try {
                const liveState = this.stateProvider();
                if (liveState && !liveState.completedAll && !liveState.failedTimeout) {
                    this.saveSuspendState(liveState);
                }
            } catch (stateErr) {
                this._log(`stateProvider warning on terminate: ${stateErr.message || stateErr}`, true);
            }
        }

        // 2. Final session_time, commit, and Terminate/LMSFinish
        try {
            this._writeSessionTime();
            this.commit();

            const res = (this.version === '2004')
                ? this.api.Terminate('')
                : this.api.LMSFinish('');
            this.terminated = true;
            const ok = String(res).toLowerCase() === 'true';
            if (!ok) this._captureApiError('Terminate');
            else this._log('Session terminated cleanly.');
            return ok;
        } catch (err) {
            this.terminated = true;
            this._log(`Terminate threw: ${err.message || err}`, true);
            return false;
        }
    }

    getBadgeLabel() {
        if (!this.initialized || !this.version) return 'ÇEVRİMDIŞI / YEREL';
        const suffix = this.isReadOnlySession ? 'İNCELEME / KORUMALI' : 'AKTİF';
        return this.version === '2004' ? `SCORM 2004 (${suffix})` : `SCORM 1.2 (${suffix})`;
    }
}

window.ScormBridge = ScormBridge;
