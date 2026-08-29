'use strict';

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const W = 800;
const H = 600;

// ── Input ─────────────────────────────────────────────────────────────────────
const keys = {};
const justPressed = {};

window.addEventListener('keydown', e => {
  justPressed[e.code] = !keys[e.code];
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
    e.preventDefault();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

function pressed(code) {
  const val = justPressed[code];
  justPressed[code] = false;
  return val;
}

// ── Utils ─────────────────────────────────────────────────────────────────────
const wrap  = (v, max) => ((v % max) + max) % max;
const dist  = (a, b)   => Math.hypot(a.x - b.x, a.y - b.y);
const rand  = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));

// ── Skins de la nave ──────────────────────────────────────────────────────────
// Cada skin: { name, stroke, flame, shape, detail? }
//   shape  → contorno en coords locales (nariz ~x=20, cuerpo dentro del radio 12)
//   detail → sub-trazas opcionales (cabina, etc.) dibujadas con el mismo trazo
const SKINS = [
  {
    name:  'CLÁSICA',
    stroke: '#fff',
    flame:  'rgba(255, 130, 0, 0.85)',
    shape: [[20, 0], [-12, -9], [-7, 0], [-12, 9]],
  },
  {
    name:  'CAZA',
    stroke: '#5affd4',
    flame:  'rgba(90, 255, 212, 0.85)',
    shape: [[18, 0], [-8, -7], [-14, -11], [-10, 0], [-14, 11], [-8, 7]],
  },
  {
    name:  'ANCHA',
    stroke: '#ffd24a',
    flame:  'rgba(255, 180, 40, 0.85)',
    shape: [[18, 0], [-6, -12], [-12, -10], [-8, 0], [-12, 10], [-6, 12]],
  },
  {
    name:  'DARDO',
    stroke: '#ff5a8a',
    flame:  'rgba(255, 90, 138, 0.85)',
    shape: [[24, 0], [-10, -4], [-14, 0], [-10, 4]],
  },
  {
    name:  'ÉLITE',
    stroke: '#a78bfa',
    flame:  'rgba(167, 139, 250, 0.85)',
    shape: [[12, -6], [16, 0], [12, 6], [-12, 9], [-7, 0], [-12, -9]],
    detail: [[[2, -4], [10, 0], [2, 4]]],
  },
  {
    name:  'MORADA',
    stroke: '#a020f0',
    flame:  'rgba(160, 32, 240, 0.85)',
    shape: [[20, 0], [-12, -9], [-7, 0], [-12, 9]],
    scale: 2,
    pointsMult: 2,
  },
];

let skinIndex = 0;
let skinMsgTimer = 0;

(function loadSkin() {
  try {
    const v = +(localStorage.getItem('asteroids-skin') ?? 0);
    if (Number.isInteger(v) && v >= 0 && v < SKINS.length) skinIndex = v;
  } catch (_) { /* localStorage bloqueado */ }
})();

function cycleSkin() {
  skinIndex = (skinIndex + 1) % SKINS.length;
  skinMsgTimer = 2;
  try { localStorage.setItem('asteroids-skin', String(skinIndex)); } catch (_) {}
}

// Dibuja el contorno (+ detalle) de un skin en coords locales ya transformadas
function drawShipPath(skin) {
  ctx.beginPath();
  ctx.moveTo(skin.shape[0][0], skin.shape[0][1]);
  for (let i = 1; i < skin.shape.length; i++)
    ctx.lineTo(skin.shape[i][0], skin.shape[i][1]);
  ctx.closePath();
  ctx.stroke();
  if (skin.detail) {
    for (const path of skin.detail) {
      ctx.beginPath();
      ctx.moveTo(path[0][0], path[0][1]);
      for (let i = 1; i < path.length; i++)
        ctx.lineTo(path[i][0], path[i][1]);
      ctx.stroke();
    }
  }
}

// ── Bullet ────────────────────────────────────────────────────────────────────
class Bullet {
  constructor(x, y, angle) {
    this.x = x;
    this.y = y;
    const SPEED = 520;
    this.vx = Math.cos(angle) * SPEED;
    this.vy = Math.sin(angle) * SPEED;
    this.ttl  = 1.1;
    this.radius = 2;
    this.dead = false;
  }

  update(dt) {
    this.x = wrap(this.x + this.vx * dt, W);
    this.y = wrap(this.y + this.vy * dt, H);
    this.ttl -= dt;
    if (this.ttl <= 0) this.dead = true;
  }

  draw() {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ── Asteroid ──────────────────────────────────────────────────────────────────
const RADII  = [0, 16, 30, 50];   // por tamaño 1, 2, 3
const SPEEDS = [0, 85, 55, 32];   // velocidad base por tamaño
const POINTS = [0, 100, 50, 20];  // puntos por tamaño

// ── Shooting Star (asteroide especial) ────────────────────────────────────────
const SHOOTINGSTAR_SPEED  = 280;    // px/s, ~3x el asteroide más rápido
const SHOOTINGSTAR_TTL    = 6;      // s, fallback si no sale de pantalla
const SHOOTINGSTAR_POINTS = 200;    // bonus
const SHOOTINGSTAR_RADIUS = 12;
const SS_SPAWN_INTERVAL   = 10;     // s entre intentos de spawn
const SS_SPAWN_CHANCE     = 0.25;   // probabilidad por intento
const SS_MAX_ALIVE        = 1;
const SS_COLOR            = '#5affd4';   // turquesa

// ── Power-ups ──────────────────────────────────────────────────────────────────
const POWERUP_DROP_CHANCE = 0.10;  // probabilidad de drop al destruir un asteroide
const POWERUP_TTL         = 8;     // lifetime del pickup sin recoger (s)
const VELOCITY_DURATION   = 5;     // duración del efecto al recoger (s)
const VELOCITY_THRUST_MULT = 2;    // multiplicador de empuje
const SHIELD_MAX_HITS     = 3;     // cargas que otorga el pickup de escudo
const SHIELD_COLOR        = '#5dff7a';   // verde; el cian ya lo usa Velocity
const TRIPLE_DURATION     = 5;     // duración del triple shot al recoger (s)
const TRIPLE_COLOR        = '#ffdd44';   // amarillo
const TRIPLE_GAP          = 12;    // separación entre balas del tren (px)

class Asteroid {
  constructor(x, y, size = 3) {
    this.x    = x;
    this.y    = y;
    this.size = size;
    this.radius = RADII[size];
    this.dead = false;

    const angle = rand(0, Math.PI * 2);
    const speed = SPEEDS[size] + rand(-15, 15);
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.rotSpeed = rand(-1.2, 1.2);
    this.rot = rand(0, Math.PI * 2);

    // Polígono irregular
    this.buildVerts();
  }

  buildVerts() {
    const n = randInt(8, 13);
    this.verts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = this.radius * rand(0.6, 1.0);
      this.verts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }

  update(dt) {
    this.x   = wrap(this.x + this.vx * dt, W);
    this.y   = wrap(this.y + this.vy * dt, H);
    this.rot += this.rotSpeed * dt;
  }

  split() {
    if (this.size <= 1) return [];
    return [
      new Asteroid(this.x, this.y, this.size - 1),
      new Asteroid(this.x, this.y, this.size - 1),
    ];
  }

  draw() {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rot);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth   = 1.5;
    ctx.lineJoin    = 'round';
    ctx.beginPath();
    ctx.moveTo(this.verts[0][0], this.verts[0][1]);
    for (let i = 1; i < this.verts.length; i++)
      ctx.lineTo(this.verts[i][0], this.verts[i][1]);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

// ── Shooting Star (asteroide especial) ────────────────────────────────────────
class ShootingStar extends Asteroid {
  constructor() {
    // Borde de entrada aleatorio + ángulo hacia el centro ±60°
    const side  = randInt(0, 3);            // 0=izq 1=der 2=arriba 3=abajo
    const m     = 30;
    let x, y, base;
    if      (side === 0) { x = -m;     y = rand(0, H); base = 0; }
    else if (side === 1) { x = W + m;  y = rand(0, H); base = Math.PI; }
    else if (side === 2) { x = rand(0, W); y = -m;     base = Math.PI / 2; }
    else                 { x = rand(0, W); y = H + m;  base = -Math.PI / 2; }

    super(x, y, 1);

    const angle = base + rand(-Math.PI / 3, Math.PI / 3);
    const speed = SHOOTINGSTAR_SPEED + rand(-20, 20);
    this.vx        = Math.cos(angle) * speed;
    this.vy        = Math.sin(angle) * speed;
    this.radius    = SHOOTINGSTAR_RADIUS;
    this.rotSpeed  = rand(-3, 3);
    this.ttl       = SHOOTINGSTAR_TTL;
    this.points    = SHOOTINGSTAR_POINTS;
    this.buildVerts();   // reconstruye el polígono al radio correcto
  }

  update(dt) {
    // Sin wrap: atraviesa la pantalla una sola vez
    this.x   += this.vx * dt;
    this.y   += this.vy * dt;
    this.rot += this.rotSpeed * dt;
    this.ttl -= dt;
    const m = 60;
    if (this.ttl <= 0 ||
        this.x < -m || this.x > W + m || this.y < -m || this.y > H + m)
      this.dead = true;
  }

  split() { return []; }   // no se divide al morir

  draw() {
    // Estela: gradiente desde el núcleo hacia atrás según la velocidad
    const len = 34;
    const ang = Math.atan2(this.vy, this.vx);
    const bx  = this.x - Math.cos(ang) * len;
    const by  = this.y - Math.sin(ang) * len;
    const grad = ctx.createLinearGradient(this.x, this.y, bx, by);
    grad.addColorStop(0, SS_COLOR);
    grad.addColorStop(1, 'rgba(90, 255, 212, 0)');

    ctx.save();
    ctx.strokeStyle = grad;
    ctx.lineWidth   = 3;
    ctx.lineCap     = 'round';
    ctx.beginPath();
    ctx.moveTo(this.x, this.y);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();

    // Núcleo poligonal turquesa
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rot);
    ctx.strokeStyle = SS_COLOR;
    ctx.lineWidth   = 1.5;
    ctx.lineJoin    = 'round';
    ctx.beginPath();
    ctx.moveTo(this.verts[0][0], this.verts[0][1]);
    for (let i = 1; i < this.verts.length; i++)
      ctx.lineTo(this.verts[i][0], this.verts[i][1]);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

// ── PowerUp (Velocity / Shield / Triple) ──────────────────────────────────────
class PowerUp {
  constructor(x, y, type = 'velocity') {
    this.x      = x;
    this.y      = y;
    this.radius = 14;
    this.ttl    = POWERUP_TTL;
    this.dead   = false;
    this.type   = type;
    this.color  = type === 'shield' ? SHIELD_COLOR : type === 'triple' ? TRIPLE_COLOR : '#0ff';

    const angle = rand(0, Math.PI * 2);
    const speed = rand(20, 50);
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
  }

  update(dt) {
    this.x = wrap(this.x + this.vx * dt, W);
    this.y = wrap(this.y + this.vy * dt, H);
    this.ttl -= dt;
    if (this.ttl <= 0) this.dead = true;
  }

  draw() {
    // Parpadeo en el último segundo de vida
    if (this.ttl < 2 && Math.floor(this.ttl * 8) % 2 === 0) return;

    ctx.save();
    ctx.translate(this.x, this.y);

    // Halo del color del tipo
    ctx.strokeStyle = this.color;
    ctx.lineWidth   = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Marca según tipo
    ctx.strokeStyle = this.color;
    ctx.lineWidth   = 2;
    ctx.lineJoin    = 'round';
    if (this.type === 'shield') {
      // Silueta de escudo
      ctx.beginPath();
      ctx.moveTo( 0, -8);
      ctx.lineTo( 7, -5);
      ctx.lineTo( 7,  3);
      ctx.lineTo( 0,  8);
      ctx.lineTo(-7,  3);
      ctx.lineTo(-7, -5);
      ctx.closePath();
      ctx.stroke();
    } else if (this.type === 'triple') {
      // Marca de triple shot: tres líneas verticales paralelas
      [-6, 0, 6].forEach(dx => {
        ctx.beginPath();
        ctx.moveTo(dx, -7);
        ctx.lineTo(dx,  7);
        ctx.stroke();
      });
    } else {
      // Rayo estilizado (velocity)
      ctx.beginPath();
      ctx.beginPath();
      ctx.moveTo( 3, -8);
      ctx.lineTo(-3,  1);
      ctx.lineTo( 1,  1);
      ctx.lineTo(-3,  8);
      ctx.stroke();
    }

    ctx.restore();
  }
}

// ── Ship ──────────────────────────────────────────────────────────────────────
class Ship {
  constructor() { this.reset(); }

  get hitRadius() {
    return this.radius * (SKINS[skinIndex].scale || 1);
  }

  reset() {
    this.x      = W / 2;
    this.y      = H / 2;
    this.angle  = -Math.PI / 2;
    this.vx     = 0;
    this.vy     = 0;
    this.radius = 12;
    this.thrusting     = false;
    this.invincible    = 3;
    this.shootCooldown = 0;
    this.dead          = false;
    this.velocityTimer = 0;
    this.shieldHits    = 0;
    this.tripleTimer   = 0;
  }

  update(dt) {
    if (this.dead) return;
    if (this.invincible    > 0) this.invincible    -= dt;
    if (this.shootCooldown > 0) this.shootCooldown -= dt;
    if (this.velocityTimer > 0) this.velocityTimer -= dt;
    if (this.tripleTimer   > 0) this.tripleTimer   -= dt;

    const ROT   = 3.5;   // rad/s
    const THRUST = 260;  // px/s²
    const DRAG   = 0.987;

    if (keys['ArrowLeft'])  this.angle -= ROT * dt;
    if (keys['ArrowRight']) this.angle += ROT * dt;

    this.thrusting = !!keys['ArrowUp'];
    if (this.thrusting) {
      const thrust = THRUST * (this.velocityTimer > 0 ? VELOCITY_THRUST_MULT : 1);
      this.vx += Math.cos(this.angle) * thrust * dt;
      this.vy += Math.sin(this.angle) * thrust * dt;
    }

    this.vx *= DRAG;
    this.vy *= DRAG;
    this.x = wrap(this.x + this.vx * dt, W);
    this.y = wrap(this.y + this.vy * dt, H);
  }

  tryShoot() {
    if (this.shootCooldown > 0 || this.dead) return [];
    this.shootCooldown = 0.2;
    const NOSE = 21 * (SKINS[skinIndex].scale || 1);
    if (this.tripleTimer <= 0) {
      const ox = this.x + Math.cos(this.angle) * NOSE;
      const oy = this.y + Math.sin(this.angle) * NOSE;
      return [new Bullet(ox, oy, this.angle)];
    }
    // Triple shot: tres balas en tren, una detrás de otra sobre el eje de disparo
    const shots = [];
    for (let i = 0; i < 3; i++) {
      const d = NOSE - i * TRIPLE_GAP;
      const ox = this.x + Math.cos(this.angle) * d;
      const oy = this.y + Math.sin(this.angle) * d;
      shots.push(new Bullet(ox, oy, this.angle));
    }
    return shots;
  }

  draw() {
    if (this.dead) return;
    // Parpadeo durante invencibilidad de reaparición
    if (this.invincible > 0 && Math.floor(this.invincible * 8) % 2 === 0) return;

    const skin = SKINS[skinIndex];

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);
    const sc = skin.scale || 1;
    if (sc !== 1) ctx.scale(sc, sc);
    ctx.strokeStyle = skin.stroke;
    ctx.lineWidth   = 1.5;
    ctx.lineJoin    = 'round';

    // Aura cian mientras Velocity está activo
    if (this.velocityTimer > 0) {
      const pulse = 1 + Math.sin(performance.now() / 90) * 0.18;
      ctx.strokeStyle = 'rgba(0, 255, 255, 0.55)';
      ctx.lineWidth   = 2;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 6 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = skin.stroke;
      ctx.lineWidth   = 1.5;
    }

    // Anillo de escudo: se atenúa conforme se agotan las cargas
    if (this.shieldHits > 0) {
      const pulse = 1 + Math.sin(performance.now() / 110) * 0.12;
      const alpha = 0.30 + 0.50 * (this.shieldHits / SHIELD_MAX_HITS);
      ctx.strokeStyle = `rgba(93, 255, 122, ${alpha.toFixed(2)})`;
      ctx.lineWidth   = 2;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 8 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = skin.stroke;
      ctx.lineWidth   = 1.5;
    }

    // Aura amarilla mientras Triple Shot está activo
    if (this.tripleTimer > 0) {
      const pulse = 1 + Math.sin(performance.now() / 90) * 0.18;
      ctx.strokeStyle = 'rgba(255, 221, 68, 0.55)';
      ctx.lineWidth   = 2;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 12 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = skin.stroke;
      ctx.lineWidth   = 1.5;
    }

    // Silueta según el skin activo
    drawShipPath(skin);

    // Llama del propulsor (anclada al punto más rear de la silueta)
    if (this.thrusting && Math.random() > 0.35) {
      const rear = Math.min(...skin.shape.map(p => p[0]));
      const span = rand(6, 14);
      ctx.beginPath();
      ctx.moveTo(rear, -4);
      ctx.lineTo(rear - span, 0);
      ctx.lineTo(rear,  4);
      ctx.strokeStyle = skin.flame;
      ctx.stroke();
    }

    ctx.restore();
  }
}

// ── Partículas (explosión) ────────────────────────────────────────────────────
class Particle {
  constructor(x, y) {
    this.x  = x;
    this.y  = y;
    const angle = rand(0, Math.PI * 2);
    const speed = rand(30, 130);
    this.vx   = Math.cos(angle) * speed;
    this.vy   = Math.sin(angle) * speed;
    this.life = rand(0.4, 1.1);
    this.ttl  = this.life;
    this.dead = false;
  }

  update(dt) {
    this.x  += this.vx * dt;
    this.y  += this.vy * dt;
    this.ttl -= dt;
    if (this.ttl <= 0) this.dead = true;
  }

  draw() {
    const alpha = this.ttl / this.life;
    ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(this.x, this.y);
    ctx.lineTo(this.x - this.vx * 0.05, this.y - this.vy * 0.05);
    ctx.stroke();
  }
}

// ── Estado del juego ──────────────────────────────────────────────────────────
let ship, bullets, asteroids, particles, powerups;
let score, lives, level;
let ssTimer;
let state;      // 'playing' | 'dead' | 'gameover'
let deadTimer;

function spawnAsteroids(count) {
  const SAFE_DIST = 130;
  for (let i = 0; i < count; i++) {
    let x, y;
    do {
      x = rand(0, W);
      y = rand(0, H);
    } while (Math.hypot(x - W / 2, y - H / 2) < SAFE_DIST);
    asteroids.push(new Asteroid(x, y, 3));
  }
}

function initGame() {
  ship          = new Ship();
  bullets   = [];
  asteroids = [];
  particles = [];
  powerups  = [];
  score  = 0;
  lives  = 3;
  level  = 1;
  state  = 'playing';
  ssTimer = 0;
  spawnAsteroids(4);
}

function nextLevel() {
  level++;
  bullets   = [];
  particles = [];
  powerups  = [];
  ssTimer   = 0;
  ship.reset();
  spawnAsteroids(3 + level);
}

function explode(x, y, count = 8) {
  for (let i = 0; i < count; i++) particles.push(new Particle(x, y));
}

function spawnRandomPowerUp(x, y) {
  if (powerups.length > 0) return;
  if (Math.random() >= POWERUP_DROP_CHANCE) return;
  const types = ['velocity', 'shield', 'triple'];
  const type = types[randInt(0, types.length - 1)];
  powerups.push(new PowerUp(x, y, type));
}

function destroyAsteroid(a, outSplits) {
  a.dead = true;
  score += (a.points ?? POINTS[a.size]) * (SKINS[skinIndex].pointsMult || 1);
  explode(a.x, a.y, a.size * 5);
  spawnRandomPowerUp(a.x, a.y);
  if (outSplits) outSplits.push(...a.split());
}

function killShip() {
  explode(ship.x, ship.y, 14);
  ship.dead = true;
  ship.shieldHits = 0;
  lives--;
  if (lives <= 0) {
    state = 'gameover';
  } else {
    state     = 'dead';
    deadTimer = 2;
  }
}

// ── Update ────────────────────────────────────────────────────────────────────
function update(dt) {
  if (skinMsgTimer > 0) skinMsgTimer -= dt;
  if (pressed('KeyS')) cycleSkin();

  if (state === 'gameover') {
    if (pressed('Space')) initGame();
    particles.forEach(p => p.update(dt));
    particles = particles.filter(p => !p.dead);
    return;
  }

  if (state === 'dead') {
    deadTimer -= dt;
    particles.forEach(p => p.update(dt));
    particles = particles.filter(p => !p.dead);
    asteroids.forEach(a => a.update(dt));
    if (deadTimer <= 0) { state = 'playing'; ship.reset(); }
    return;
  }

  // Disparar
  if (pressed('Space')) {
    bullets.push(...ship.tryShoot());
  }

  ship.update(dt);
  bullets.forEach(b => b.update(dt));
  asteroids.forEach(a => a.update(dt));
  particles.forEach(p => p.update(dt));
  powerups.forEach(p => p.update(dt));

  bullets   = bullets.filter(b => !b.dead);
  particles = particles.filter(p => !p.dead);
  powerups  = powerups.filter(p => !p.dead);

  // Bala vs asteroide
  const newAsteroids = [];
  for (const b of bullets) {
    for (const a of asteroids) {
      if (!a.dead && !b.dead && dist(b, a) < a.radius) {
        b.dead = true;
        destroyAsteroid(a, newAsteroids);
      }
    }
  }
  asteroids = asteroids.filter(a => !a.dead).concat(newAsteroids);
  bullets   = bullets.filter(b => !b.dead);

  // Nave vs asteroide
  if (ship.invincible <= 0) {
    const shieldSplits = [];
    for (const a of asteroids) {
        if (dist(ship, a) < ship.hitRadius + a.radius * 0.82) {
        if (ship.shieldHits > 0) {
          ship.shieldHits--;
          destroyAsteroid(a, shieldSplits);
        } else {
          killShip();
        }
        break;
      }
    }
    asteroids = asteroids.filter(a => !a.dead).concat(shieldSplits);
  }

  // Nave vs power-up
  for (const p of powerups) {
    if (!p.dead && dist(ship, p) < ship.hitRadius + p.radius) {
      p.dead = true;
      if      (p.type === 'shield') ship.shieldHits    = SHIELD_MAX_HITS;
      else if (p.type === 'triple') ship.tripleTimer   = TRIPLE_DURATION;
      else                          ship.velocityTimer = VELOCITY_DURATION;
      explode(p.x, p.y, 10);
    }
  }

  // Spawn ocasional de Shooting Star
  ssTimer += dt;
  if (ssTimer >= SS_SPAWN_INTERVAL) {
    ssTimer = 0;
    const alive = asteroids.filter(a => a instanceof ShootingStar).length;
    if (alive < SS_MAX_ALIVE && Math.random() < SS_SPAWN_CHANCE)
      asteroids.push(new ShootingStar());
  }

  // Nivel completado
  if (asteroids.length === 0) nextLevel();
}

// ── Draw ──────────────────────────────────────────────────────────────────────
function drawLifeIcon(x, y) {
  const s = 0.45;   // 20px de nariz → ~9px del icono
  const skin = SKINS[skinIndex];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-Math.PI / 2);
  ctx.scale(s, s);
  ctx.strokeStyle = skin.stroke;
  ctx.lineWidth   = 1.2 / s;
  ctx.lineJoin    = 'round';
  drawShipPath(skin);
  ctx.restore();
}

function drawHUD() {
  ctx.fillStyle = '#fff';
  ctx.font = '15px monospace';

  ctx.textAlign = 'left';
  const scoreText = `SCORE  ${score}`;
  ctx.fillText(scoreText, 14, 26);
  const pMult = SKINS[skinIndex].pointsMult || 1;
  if (pMult > 1) {
    ctx.fillStyle = SKINS[skinIndex].stroke;
    ctx.fillText(`  ×${pMult}`, 14 + ctx.measureText(scoreText).width, 26);
    ctx.fillStyle = '#fff';
  }

  ctx.textAlign = 'center';
  ctx.fillText(`NIVEL ${level}`, W / 2, 26);

  for (let i = 0; i < lives; i++)
    drawLifeIcon(W - 16 - i * 22, 18);

  let py = 46;
  if (ship.velocityTimer > 0) {
    ctx.fillStyle = '#0ff';
    ctx.font      = '15px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`VELOCITY ${ship.velocityTimer.toFixed(1)}s`, 14, py);
    py += 20;
  }
  if (ship.shieldHits > 0) {
    ctx.fillStyle = SHIELD_COLOR;
    ctx.font      = '15px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`ESCUDO ${ship.shieldHits}/${SHIELD_MAX_HITS}`, 14, py);
    py += 20;
  }
  if (ship.tripleTimer > 0) {
    ctx.fillStyle = TRIPLE_COLOR;
    ctx.font      = '15px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`TRIPLE ${ship.tripleTimer.toFixed(1)}s`, 14, py);
  }

  // Notificación efímera al cambiar de skin
  if (skinMsgTimer > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, skinMsgTimer);
    ctx.fillStyle   = SKINS[skinIndex].stroke;
    ctx.font        = '15px monospace';
    ctx.textAlign   = 'center';
    ctx.fillText(`SKIN: ${SKINS[skinIndex].name}`, W / 2, 48);
    ctx.restore();
  }
}

function drawOverlay(title, sub) {
  ctx.textAlign   = 'center';
  ctx.fillStyle   = '#fff';
  ctx.font        = 'bold 46px monospace';
  ctx.fillText(title, W / 2, H / 2 - 18);
  ctx.font        = '18px monospace';
  ctx.fillStyle   = 'rgba(255,255,255,0.65)';
  ctx.fillText(sub, W / 2, H / 2 + 22);
}

function draw() {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  particles.forEach(p => p.draw());
  asteroids.forEach(a => a.draw());
  powerups.forEach(p => p.draw());
  bullets.forEach(b => b.draw());
  ship.draw();

  drawHUD();

  if (state === 'gameover')
    drawOverlay('GAME OVER', `PUNTAJE: ${score}   —   ESPACIO PARA REINICIAR`);
}

// ── Loop principal ────────────────────────────────────────────────────────────
let lastTime = null;

function loop(ts) {
  const dt = lastTime === null ? 0 : Math.min((ts - lastTime) / 1000, 0.05);
  lastTime = ts;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

initGame();
requestAnimationFrame(loop);
