/**
 * Main Bootstrapper — PlayCanvas 2.7 First-Person / Jinx TPS Serious Game (Port 8081)
 */
const canvas = document.getElementById('application-canvas');
const loadingBanner = document.getElementById('loading-banner');

const app = new pc.Application(canvas, {
    mouse: new pc.Mouse(canvas),
    keyboard: new pc.Keyboard(window),
    graphicsDeviceOptions: {
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
    }
});

app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
window.addEventListener('resize', () => app.resizeCanvas());
window.addEventListener('beforeunload', () => { try { app.destroy(); } catch (e) {} });

// ============================================================================
// 1. HIGH-CONTRAST INDUSTRIAL ENVIRONMENT ATLAS (IBL FOR METALS & JINX PBR)
// ============================================================================
function buildIndustrialEnvAtlas() {
    const size = 256;
    const faceConfigs = [
        { top: '#182028', mid: '#0d1217', bot: '#091f11', strip: '#e8f4ff' },
        { top: '#1a1e24', mid: '#0e1115', bot: '#0a2012', strip: '#fff0d4' },
        { top: '#2c2b27', mid: '#3a3832', bot: '#1e1d1a', strip: '#ffffff' },
        { top: '#0c2614', mid: '#081b0e', bot: '#051109', strip: null },
        { top: '#1a2026', mid: '#0e1217', bot: '#091e11', strip: '#eaf6ff' },
        { top: '#2e2214', mid: '#1f160c', bot: '#0a1f11', strip: '#ffd27d' }
    ];

    const canvases = faceConfigs.map((cfg, idx) => {
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, 0, size);
        grad.addColorStop(0.0, cfg.top);
        grad.addColorStop(0.50, cfg.mid);
        grad.addColorStop(1.0, cfg.bot);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);

        if (cfg.strip) {
            if (idx === 2) {
                for (let y = 24; y < size; y += 52) {
                    ctx.fillStyle = 'rgba(255, 250, 238, 0.95)';
                    ctx.fillRect(28, y, size - 56, 12);
                    ctx.fillStyle = '#0a0c0f';
                    ctx.fillRect(0, y + 22, size, 8);
                }
            } else {
                ctx.fillStyle = cfg.strip;
                ctx.globalAlpha = 0.95;
                ctx.fillRect(18, 30, size - 36, 12);
                ctx.globalAlpha = 0.65;
                ctx.fillRect(36, 88, size - 72, 7);
                ctx.globalAlpha = 1.0;
            }
        }
        return c;
    });

    try {
        const cubemap = new pc.Texture(app.graphicsDevice, {
            cubemap: true, width: size, height: size,
            format: pc.PIXELFORMAT_RGBA8, srgb: true, mipmaps: true,
            minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
            addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE
        });
        cubemap.setSource(canvases);
        if (pc.EnvLighting && pc.EnvLighting.generateAtlas) {
            app.scene.envAtlas = pc.EnvLighting.generateAtlas(cubemap);
            app.scene.skyboxIntensity = 0.85;
            app.scene.ambientLight = new pc.Color(0.06, 0.07, 0.08);
        }
    } catch (e) {
        app.scene.ambientLight = new pc.Color(0.18, 0.20, 0.22);
    }
}

buildIndustrialEnvAtlas();
app.scene.exposure = 1.15;
if (app.scene.fog && typeof app.scene.fog === 'object') {
    app.scene.fog.type = pc.FOG_NONE;
}

// ============================================================================
// 2. 4-FLOOR MULTI-LEVEL LIGHTING RIG (14m, 10.8m, 5.4m, and 0.0m Floors!)
// ============================================================================
function addOmni(name, pos, color, intensity, range) {
    const e = new pc.Entity(name);
    e.addComponent('light', {
        type: 'omni',
        color: new pc.Color(color[0], color[1], color[2]),
        intensity, range,
        falloffMode: pc.LIGHTFALLOFF_LINEAR,
        castShadows: false
    });
    e.setPosition(pos[0], pos[1], pos[2]);
    app.root.addChild(e);
    return e;
}

function addShadowSpot(name, pos, target, color, intensity, range, outerCone = 76) {
    const e = new pc.Entity(name);
    e.addComponent('light', {
        type: 'spot',
        color: new pc.Color(color[0], color[1], color[2]),
        intensity, range,
        innerConeAngle: 34, outerConeAngle: outerCone,
        falloffMode: pc.LIGHTFALLOFF_LINEAR,
        castShadows: true,
        shadowResolution: 1024,
        shadowType: pc.SHADOW_PCF3,
        shadowBias: 0.12,
        normalOffsetBias: 0.08
    });
    e.setPosition(pos[0], pos[1], pos[2]);
    e.lookAt(target[0], target[1], target[2]);
    e.rotateLocal(-90, 0, 0);
    app.root.addChild(e);
    return e;
}

const keyDir = new pc.Entity('KeyDirectional');
keyDir.addComponent('light', { type: 'directional', color: new pc.Color(1.0, 0.95, 0.86), intensity: 0.36, castShadows: false });
keyDir.setEulerAngles(55, 132, 0);
app.root.addChild(keyDir);

const bounceDir = new pc.Entity('BounceDirectional');
bounceDir.addComponent('light', { type: 'directional', color: new pc.Color(0.86, 0.92, 0.88), intensity: 0.28, castShadows: false });
bounceDir.setEulerAngles(-65, -35, 0);
app.root.addChild(bounceDir);

// Streamlined 2 Shadow Spotlights + 6 Wide-Range Multi-Floor Omnis (baked once on load for zero per-frame shadow overhead!)
const shadowSpotFwd = addShadowSpot('ShadowBay_Fwd', [ 0.8, 17.8,  5.0], [-0.4, 10.8,  2.5], [1.0, 0.96, 0.88], 1.85, 32, 82);
const shadowSpotAft = addShadowSpot('ShadowBay_Aft', [-0.6, 16.8, -8.5], [-1.0, 11.0,-12.5], [1.0, 0.84, 0.54], 2.05, 30, 78);

addOmni('GalleryUpper',  [ 6.6, 13.6,  0.0], [0.84, 0.96, 1.00], 1.15, 22);
addOmni('GalleryMid',    [ 6.6,  8.8,  2.0], [0.86, 0.95, 1.00], 1.15, 22);
addOmni('PortSideUpper', [-6.8, 15.2,  1.0], [0.98, 0.95, 0.88], 1.15, 22);
addOmni('LowerStbdGen',  [ 5.4,  4.4,  1.5], [1.00, 0.90, 0.74], 1.25, 24);
addOmni('LowerPortAir',  [-6.6,  4.4, -5.5], [0.88, 0.94, 1.00], 1.20, 24);
addOmni('ECR_Glow',      [ 0.0, 12.3,-14.0], [0.80, 0.95, 1.00], 1.25, 12);

// ============================================================================
// 3. CAMERA & PBR MATERIAL BUILDER
// ============================================================================
const cameraEntity = new pc.Entity('PlayerCamera');
cameraEntity.addComponent('camera', {
    clearColor: new pc.Color(0.05, 0.06, 0.08),
    fov: 68,
    nearClip: 0.08,
    farClip: 120,
    toneMapping: pc.TONEMAP_ACES
});
app.root.addChild(cameraEntity);

const TEX_LIST = [
    { key: 'deck_diff', url: 'assets/textures/deck_green_diffuse.png', srgb: true },
    { key: 'deck_norm', url: 'assets/textures/deck_green_normal.png', srgb: false },
    { key: 'grat_diff', url: 'assets/textures/grating_steel_diffuse.png', srgb: true },
    { key: 'grat_norm', url: 'assets/textures/grating_steel_normal.png', srgb: false },
    { key: 'alum_diff', url: 'assets/textures/aluminum_cladding_diffuse.png', srgb: true },
    { key: 'alum_norm', url: 'assets/textures/aluminum_cladding_normal.png', srgb: false },
    { key: 'hull_diff', url: 'assets/textures/hull_bulkhead_diffuse.png', srgb: true },
    { key: 'hull_norm', url: 'assets/textures/hull_bulkhead_normal.png', srgb: false },
    { key: 'cast_diff', url: 'assets/textures/engine_cast_iron_diffuse.png', srgb: true },
    { key: 'cast_norm', url: 'assets/textures/engine_cast_iron_normal.png', srgb: false },
    { key: 'mach_diff', url: 'assets/textures/machined_steel_diffuse.png', srgb: true },
    { key: 'mach_norm', url: 'assets/textures/machined_steel_normal.png', srgb: false },
    { key: 'gauge_diff', url: 'assets/textures/gauge_dial_diffuse.png', srgb: true }
];

const T = {};

function buildPBRMaterial(matName) {
    const m = new pc.StandardMaterial();
    m.name = matName;
    m.useMetalness = true;
    const tile = (u, v) => new pc.Vec2(u, v);

    // Map interactive handwheels to vivid safety paints
    if (matName === 'FPS_Wheel_02' || matName === 'FPS_Wheel_06') matName = 'M_Safety_Yellow';
    else if (matName.startsWith('FPS_Wheel_')) matName = 'M_Valve_Red';

    switch (matName) {
        case 'M_Floor_GreenEpoxy':
            m.diffuseMap = T.deck_diff; m.diffuseMapTiling = tile(1.5, 1.5);
            m.normalMap = T.deck_norm;  m.normalMapTiling = tile(1.5, 1.5);
            m.bumpiness = 0.55; m.metalness = 0.04; m.gloss = 0.72;
            m.clearCoat = 0.36; m.clearCoatGloss = 0.82;
            break;
        case 'M_Grating_Steel':
            m.diffuseMap = T.grat_diff; m.diffuseMapTiling = tile(4.0, 4.0);
            m.normalMap = T.grat_norm;  m.normalMapTiling = tile(4.0, 4.0);
            m.bumpiness = 0.95; m.metalness = 0.72; m.gloss = 0.58;
            break;
        case 'M_Paint_HullWhite':
            m.diffuseMap = T.hull_diff; m.diffuseMapTiling = tile(0.8, 0.8);
            m.normalMap = T.hull_norm;  m.normalMapTiling = tile(0.8, 0.8);
            m.bumpiness = 0.40; m.metalness = 0.04; m.gloss = 0.52;
            break;
        case 'M_Cladding_Aluminum':
            m.diffuseMap = T.alum_diff; m.diffuseMapTiling = tile(1.5, 1.5);
            m.normalMap = T.alum_norm;  m.normalMapTiling = tile(1.5, 1.5);
            m.bumpiness = 0.50; m.metalness = 0.88; m.gloss = 0.74;
            break;
        case 'M_Cladding_Band':
            m.diffuseMap = T.alum_diff; m.diffuseMapTiling = tile(2.0, 2.0);
            m.diffuse = new pc.Color(0.95, 0.95, 0.93); m.metalness = 0.94; m.gloss = 0.84;
            break;
        case 'M_Engine_CastCream':
            m.diffuseMap = T.cast_diff; m.diffuseMapTiling = tile(1.8, 1.8);
            m.normalMap = T.cast_norm;  m.normalMapTiling = tile(1.8, 1.8);
            m.bumpiness = 0.65; m.metalness = 0.16; m.gloss = 0.58;
            break;
        case 'M_Engine_ValveGrey':
            m.diffuseMap = T.mach_diff; m.diffuseMapTiling = tile(2.2, 2.2);
            m.normalMap = T.mach_norm;  m.normalMapTiling = tile(2.2, 2.2);
            m.diffuse = new pc.Color(0.72, 0.70, 0.66); m.bumpiness = 0.55; m.metalness = 0.55; m.gloss = 0.62;
            break;
        case 'M_Steel_DarkMachined':
            m.diffuseMap = T.mach_diff; m.diffuseMapTiling = tile(3.0, 3.0);
            m.normalMap = T.mach_norm;  m.normalMapTiling = tile(3.0, 3.0);
            m.diffuse = new pc.Color(0.58, 0.60, 0.64); m.bumpiness = 0.45; m.metalness = 0.86; m.gloss = 0.72;
            break;
        case 'M_Pipe_GalvSteel':
            m.diffuseMap = T.alum_diff; m.diffuseMapTiling = tile(2.4, 2.4);
            m.normalMap = T.mach_norm;  m.normalMapTiling = tile(2.4, 2.4);
            m.diffuse = new pc.Color(0.84, 0.86, 0.88); m.metalness = 0.80; m.gloss = 0.70;
            break;
        case 'M_Pipe_InsulatedWhite':
            m.diffuseMap = T.hull_diff; m.diffuseMapTiling = tile(2.5, 2.5);
            m.normalMap = T.hull_norm;  m.normalMapTiling = tile(2.5, 2.5);
            m.diffuse = new pc.Color(0.94, 0.93, 0.89); m.metalness = 0.06; m.gloss = 0.64;
            break;
        case 'M_Rail_White':
            m.diffuse = new pc.Color(0.88, 0.90, 0.87); m.metalness = 0.10; m.gloss = 0.74;
            break;
        case 'M_Panel_LightGrey':
            m.diffuseMap = T.hull_diff; m.diffuseMapTiling = tile(2.0, 2.0);
            m.diffuse = new pc.Color(0.74, 0.78, 0.77); m.metalness = 0.22; m.gloss = 0.62;
            break;
        case 'M_Pipe_Green':
            m.normalMap = T.hull_norm; m.normalMapTiling = tile(3.0, 3.0); m.bumpiness = 0.25;
            m.diffuse = new pc.Color(0.12, 0.42, 0.19); m.metalness = 0.15; m.gloss = 0.68;
            break;
        case 'M_Pipe_Blue':
            m.normalMap = T.hull_norm; m.normalMapTiling = tile(3.0, 3.0); m.bumpiness = 0.25;
            m.diffuse = new pc.Color(0.12, 0.34, 0.64); m.metalness = 0.15; m.gloss = 0.68;
            break;
        case 'M_Valve_Red':
            m.diffuse = new pc.Color(0.80, 0.09, 0.07); m.metalness = 0.18; m.gloss = 0.74;
            break;
        case 'M_Safety_Yellow':
            m.diffuse = new pc.Color(0.90, 0.66, 0.06); m.metalness = 0.14; m.gloss = 0.72;
            break;
        case 'M_Accent_Orange':
            m.diffuse = new pc.Color(0.88, 0.30, 0.04); m.metalness = 0.14; m.gloss = 0.66;
            break;
        case 'M_Brass_Copper':
            m.normalMap = T.mach_norm; m.normalMapTiling = tile(4.0, 4.0); m.bumpiness = 0.25;
            m.diffuse = new pc.Color(0.86, 0.62, 0.28); m.metalness = 0.92; m.gloss = 0.78;
            break;
        case 'M_Rubber_Black':
            m.diffuse = new pc.Color(0.07, 0.07, 0.08); m.metalness = 0.02; m.gloss = 0.42;
            break;
        case 'M_Gauge_Dial':
            m.diffuseMap = T.gauge_diff; m.metalness = 0.05; m.gloss = 0.80;
            m.emissiveMap = T.gauge_diff; m.emissiveIntensity = 0.18;
            break;
        case 'M_Glass_ECR':
            m.diffuse = new pc.Color(0.55, 0.78, 0.86); m.opacity = 0.32;
            m.blendType = pc.BLEND_NORMAL; m.metalness = 0.15; m.gloss = 0.94; m.cull = pc.CULLFACE_NONE;
            break;
        case 'M_Lamp_CoolWhite':
            m.diffuse = new pc.Color(0.90, 0.98, 1.0); m.emissive = new pc.Color(0.82, 0.96, 1.0); m.emissiveIntensity = 2.6;
            break;
        case 'M_Lamp_WarmFlood':
            m.diffuse = new pc.Color(1.0, 0.88, 0.62); m.emissive = new pc.Color(1.0, 0.82, 0.48); m.emissiveIntensity = 3.2;
            break;
        default:
            m.diffuse = new pc.Color(0.65, 0.67, 0.70); m.metalness = 0.5; m.gloss = 0.6;
    }
    m.update();
    return m;
}

// ============================================================================
// 4. ASYNC ASSET PIPELINE & GAME INITIALIZATION
// ============================================================================
const audio = new EngineRoomAudio();
let player = null;
let scenario = null;

function loadTexturePromise(item) {
    return new Promise((resolve) => {
        const a = new pc.Asset(item.key, 'texture', { url: item.url }, { srgb: item.srgb });
        a.on('load', () => {
            a.resource.addressU = pc.ADDRESS_REPEAT;
            a.resource.addressV = pc.ADDRESS_REPEAT;
            a.resource.anisotropy = 8;
            T[item.key] = a.resource;
            resolve();
        });
        a.on('error', () => resolve());
        app.assets.add(a);
        app.assets.load(a);
    });
}

function loadContainerPromise(name, url) {
    return new Promise((resolve, reject) => {
        const a = new pc.Asset(name, 'container', { url });
        a.on('load', () => resolve(a));
        a.on('error', (err) => reject(err));
        app.assets.add(a);
        app.assets.load(a);
    });
}

async function bootGame() {
    try {
        const [colRes, trisBuf] = await Promise.all([
            fetch('assets/collision_world.json?v=11').then(r => r.json()),
            fetch('assets/collider_tris.bin?v=11').then(r => r.arrayBuffer()),
            ...TEX_LIST.map(loadTexturePromise)
        ]);

        const triWorld = new SpatialTriangleWorld(trisBuf, colRes.stairs);
        player = new PlayerController(app, cameraEntity, colRes, audio, triWorld);
        scenario = new ScenarioManager(app, cameraEntity, player, audio);

        const [roomAsset, jinxAsset] = await Promise.all([
            loadContainerPromise('EngineRoomFPS', 'assets/ship_engine_room_fps.glb?v=11'),
            loadContainerPromise('JinxCharacter', 'assets/jinx_character.glb?v=2')
        ]);

        // Instantiate Engine Room & bind 6 interactive handwheels
        const roomRoot = roomAsset.resource.instantiateRenderEntity();
        app.root.addChild(roomRoot);

        const matCache = {};
        roomRoot.findComponents('render').forEach(rc => {
            const nodeName = rc.entity.name;
            rc.castShadows = (nodeName !== 'M_Glass_ECR' && !nodeName.startsWith('M_Lamp_'));
            rc.receiveShadows = true;

            if (!matCache[nodeName]) {
                matCache[nodeName] = buildPBRMaterial(nodeName);
            }
            (rc.meshInstances || []).forEach(mi => { mi.material = matCache[nodeName]; });

            if (nodeName.startsWith('FPS_Wheel_')) {
                scenario.registerWheelEntity(nodeName, rc.entity);
            }
        });

        // Instantiate Jinx Character & bind Rigify baked clips
        const jinxRoot = jinxAsset.resource.instantiateRenderEntity();
        player.attachJinx(jinxRoot, jinxAsset);

        // Bake static ceiling spotlight shadow maps once now that all 3,385 room meshes are in the scene (saves ~450k tris/frame!)
        if (pc.SHADOWUPDATE_THISFRAME !== undefined) {
            shadowSpotFwd.light.shadowUpdateMode = pc.SHADOWUPDATE_THISFRAME;
            shadowSpotAft.light.shadowUpdateMode = pc.SHADOWUPDATE_THISFRAME;
        }

        loadingBanner.style.display = 'none';
        window.__GAME__ = { app, player, scenario, audio, triWorld };
        console.log(`FPS + Jinx TPS Serious Game Ready. 3D Collider: ${triWorld.numFloor} floor tris, ${triWorld.numWall} wall tris.`);
    } catch (err) {
        loadingBanner.textContent = 'YÜKLEME HATASI: ' + err;
        console.error(err);
    }
}

if (window.__INVITE_OK__ !== false) { bootGame(); } else { window.addEventListener('invite-unlocked', () => bootGame(), { once: true }); }

// ============================================================================
// 5. UI BUTTONS & HUD EVENT SYNC
// ============================================================================
const briefingBackdrop = document.getElementById('briefing-backdrop');
function startGameplay() {
    briefingBackdrop.style.display = 'none';
    if (player) player.requestGameFocus(canvas);
}

document.getElementById('briefing-start-btn').addEventListener('click', startGameplay);
document.getElementById('briefing-close-x').addEventListener('click', startGameplay);
briefingBackdrop.addEventListener('click', startGameplay);
window.addEventListener('auto-start-game', startGameplay);
document.getElementById('btn-briefing').addEventListener('click', () => {
    briefingBackdrop.style.display = 'flex';
    document.exitPointerLock?.();
});

const indCamMode = document.getElementById('ind-cammode');
const btnCamMode = document.getElementById('btn-cam-mode');
function syncCamModeUI(mode) {
    indCamMode.textContent = (mode === 'TPS') ? 'ÜÇÜNCÜ ŞAHIS (JINX TPS)' : 'BİRİNCİ ŞAHIS (FPS)';
    btnCamMode.classList.toggle('active', mode === 'TPS');
}
btnCamMode.addEventListener('click', () => {
    if (!player) return;
    syncCamModeUI(player.toggleCameraMode());
});
window.addEventListener('hud-cammode', (e) => syncCamModeUI(e.detail));

const indFlash = document.getElementById('ind-flashlight');
const btnFlash = document.getElementById('btn-flashlight');
function syncFlashUI(on) {
    indFlash.textContent = on ? 'AÇIK (TAKTİK SPOT)' : 'KAPALI';
    btnFlash.classList.toggle('active', on);
}
btnFlash.addEventListener('click', () => {
    if (!player) return;
    syncFlashUI(player.toggleFlashlight());
});
window.addEventListener('hud-flashlight', (e) => syncFlashUI(e.detail));

let audioMuted = false;
document.getElementById('btn-audio').addEventListener('click', (e) => {
    audioMuted = !audioMuted;
    audio.setMute(audioMuted);
    e.currentTarget.classList.toggle('active', !audioMuted);
});

document.getElementById('btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
});

// 08:00 Assessment Countdown
let remSec = 480;
setInterval(() => {
    if (briefingBackdrop.style.display !== 'none') return;
    if (remSec > 0 && !(scenario && scenario.completedAll)) remSec--;
    const m = String(Math.floor(remSec / 60)).padStart(2, '0');
    const s = String(remSec % 60).padStart(2, '0');
    document.getElementById('hud-timer').textContent = `${m}:${s}`;
}, 1000);

// Main Frame Update
app.on('update', (dt) => {
    const safeDt = Math.min(dt, 0.05);
    if (player) player.update(safeDt);
    if (scenario) scenario.update(safeDt);
});

app.start();
