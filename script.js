const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const menuScreen = document.getElementById('menu-screen');
const scoreEl = document.getElementById('score');
const livesEl = document.getElementById('lives');
const levelEl = document.getElementById('level-display');
const highScoreEl = document.getElementById('high-score-display');

let GAME_WIDTH = 800;
let GAME_HEIGHT = 450;
let isRunning = false;
let score = 0;
let cameraX = 0;
let level = 1;
let highScore = localStorage.getItem('haunted_high_score') || 0;
highScoreEl.innerText = "Best Run: " + highScore;

const keys = { left: false, right: false, up: false, shoot: false };

// --- HORROR AUDIO SYSTEM ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playSound(type) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    const now = audioCtx.currentTime;

    if (type === 'jump') {
        // Breath / Cloth sound
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(100, now);
        osc.frequency.exponentialRampToValueAtTime(50, now + 0.1);
        gainNode.gain.setValueAtTime(0.05, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
    } else if (type === 'shoot') {
        // Gunshot / Blast
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(100, now);
        osc.frequency.exponentialRampToValueAtTime(0.01, now + 0.1);
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
    } else if (type === 'coin') {
        // Creepy Whisper Chime
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.setValueAtTime(500, now + 0.2);
        gainNode.gain.setValueAtTime(0.05, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.3);
    } else if (type === 'explosion') {
        // Screech
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.exponentialRampToValueAtTime(10, now + 0.3);
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.3);
    } else if (type === 'win') {
        // Eerie Drone
        osc.type = 'square';
        osc.frequency.setValueAtTime(100, now);
        osc.frequency.linearRampToValueAtTime(150, now + 1);
        gainNode.gain.setValueAtTime(0.05, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 1);
        osc.start(now);
        osc.stop(now + 1);
    }
}

function resize() {
    const container = document.getElementById('game-container');
    canvas.width = container.clientWidth;
    canvas.height = container.clientHeight;
    GAME_WIDTH = canvas.width;
    GAME_HEIGHT = canvas.height;
}
window.addEventListener('resize', resize);
resize();

// --- ENTITIES ---

class Particle {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.vx = (Math.random() - 0.5) * 8;
        this.vy = (Math.random() - 0.5) * 8;
        this.life = 1.0;
        this.color = color;
    }
    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.life -= 0.05;
        this.vy += 0.3; // Heavy gravity for blood
    }
    draw(ctx) {
        ctx.globalAlpha = Math.max(0, this.life);
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x - cameraX, this.y, 3, 3);
        ctx.globalAlpha = 1;
    }
}

class Projectile {
    constructor(x, y, dir) {
        this.x = x; y = y;
        this.y = y;
        this.w = 10; this.h = 4;
        this.vx = dir * 15;
        this.active = true;
    }
    update() {
        this.x += this.vx;
        if (this.x > cameraX + GAME_WIDTH + 100 || this.x < cameraX - 100) this.active = false;
    }
    draw(ctx) {
        ctx.fillStyle = '#ffffaa'; // Muzzle flash color
        ctx.fillRect(this.x - cameraX, this.y, this.w, this.h);
    }
}

class Player {
    constructor() {
        this.w = 25; this.h = 45;
        this.x = 50; this.y = 100;
        this.vx = 0; this.vy = 0;
        this.speed = 5;
        this.jumpPower = -12;
        this.gravity = 0.6;
        this.grounded = false;
        this.facing = 1;
        this.lives = 3;
        this.invulnerable = 0;
        this.canDoubleJump = false;
    }

    update(platforms) {
        if (keys.left) { this.vx = -this.speed; this.facing = -1; }
        else if (keys.right) { this.vx = this.speed; this.facing = 1; }
        else { this.vx *= 0.8; }
        this.x += this.vx;

        platforms.forEach(p => {
            if (this.checkRect(this, p)) {
                if (this.vx > 0) this.x = p.x - this.w;
                else if (this.vx < 0) this.x = p.x + p.w;
                this.vx = 0;
            }
        });

        this.vy += this.gravity;
        this.y += this.vy;
        this.grounded = false;

        platforms.forEach(p => {
            if (this.checkRect(this, p)) {
                if (this.vy > 0) {
                    this.y = p.y - this.h;
                    this.grounded = true;
                    this.vy = 0;
                    this.canDoubleJump = true;
                } else if (this.vy < 0) {
                    this.y = p.y + p.h;
                    this.vy = 0;
                }
            }
        });

        if (this.y > GAME_HEIGHT + 100) this.die();
        if (this.invulnerable > 0) this.invulnerable--;
    }

    jump() {
        if (this.grounded) {
            this.vy = this.jumpPower;
            playSound('jump');
        } else if (this.canDoubleJump) {
            this.vy = this.jumpPower * 0.9;
            this.canDoubleJump = false;
            playSound('jump');
        }
    }

    shoot() {
        projectiles.push(new Projectile(this.x + this.w/2, this.y + 15, this.facing));
        playSound('shoot');
    }

    takeDamage() {
        if (this.invulnerable > 0) return;
        this.lives--;
        this.invulnerable = 60;
        this.vy = -5;
        this.vx = -this.facing * 5;
        updateHUD();
        // Screen Flash Red
        document.getElementById('game-container').style.background = '#300';
        setTimeout(() => document.getElementById('game-container').style.background = '#111', 100);
        
        if (this.lives <= 0) gameOver();
    }

    die() {
        this.lives = 0;
        updateHUD();
        gameOver();
    }

    checkRect(r1, r2) {
        return (r1.x < r2.x + r2.w && r1.x + r1.w > r2.x && r1.y < r2.y + r2.h && r1.y + r1.h > r2.y);
    }

    draw(ctx) {
        if (this.invulnerable > 0 && Math.floor(Date.now() / 50) % 2 === 0) return;
        const dx = this.x - cameraX;

        // Flashlight Beam
        ctx.fillStyle = 'rgba(255, 255, 200, 0.1)';
        ctx.beginPath();
        ctx.moveTo(dx + this.w/2, this.y + 15);
        if(this.facing === 1) {
            ctx.lineTo(dx + 200, this.y - 40);
            ctx.lineTo(dx + 200, this.y + 70);
        } else {
            ctx.lineTo(dx - 170, this.y - 40);
            ctx.lineTo(dx - 170, this.y + 70);
        }
        ctx.fill();

        // Player Body (Survivor)
        ctx.fillStyle = '#2c3e50'; // Dark Blue Coat
        ctx.fillRect(dx, this.y, this.w, this.h);
        
        // Head
        ctx.fillStyle = '#ffccaa'; // Skin
        ctx.fillRect(dx + 5, this.y - 10, 20, 20);

        // Weapon
        ctx.fillStyle = '#111';
        if(this.facing === 1) ctx.fillRect(dx + 20, this.y + 15, 15, 5);
        else ctx.fillRect(dx - 5, this.y + 15, 15, 5);
    }
}

class Enemy {
    constructor(x, y, distance) {
        this.x = x; this.y = y;
        this.startX = x;
        this.w = 30; this.h = 40;
        this.distance = distance;
        this.speed = 1.5 + (level * 0.2); 
        this.dir = 1;
        this.dead = false;
        this.floatOffset = Math.random() * 100;
    }
    update() {
        if (this.dead) return;
        this.x += this.speed * this.dir;
        if (Math.abs(this.x - this.startX) > this.distance) this.dir *= -1;
    }
    draw(ctx) {
        if (this.dead) return;
        const dx = this.x - cameraX;
        const bob = Math.sin((Date.now() + this.floatOffset) / 200) * 5;
        
        // Ghost Body
        ctx.fillStyle = 'rgba(200, 255, 255, 0.7)'; // Translucent White
        ctx.beginPath();
        ctx.arc(dx + 15, this.y + 10 + bob, 15, Math.PI, 0); // Head
        ctx.lineTo(dx + 30, this.y + 40 + bob);
        // Jagged bottom
        ctx.lineTo(dx + 20, this.y + 30 + bob);
        ctx.lineTo(dx + 10, this.y + 40 + bob);
        ctx.lineTo(dx, this.y + 30 + bob);
        ctx.lineTo(dx, this.y + 10 + bob);
        ctx.fill();

        // Glowing Red Eyes
        ctx.fillStyle = '#ff0000';
        ctx.shadowBlur = 10;
        ctx.shadowColor = 'red';
        if (this.dir > 0) {
            ctx.fillRect(dx + 18, this.y + 5 + bob, 3, 3);
            ctx.fillRect(dx + 24, this.y + 5 + bob, 3, 3);
        } else {
            ctx.fillRect(dx + 4, this.y + 5 + bob, 3, 3);
            ctx.fillRect(dx + 10, this.y + 5 + bob, 3, 3);
        }
        ctx.shadowBlur = 0;
    }
}

class Pickup {
    constructor(x, y) {
        this.x = x; this.y = y;
        this.w = 15; this.h = 15;
        this.collected = false;
    }
    draw(ctx) {
        if (this.collected) return;
        const dx = this.x - cameraX;
        const bob = Math.sin(Date.now() / 300) * 3;
        
        // Skull Shape
        ctx.fillStyle = '#e0e0e0';
        ctx.beginPath();
        ctx.arc(dx + 7, this.y + bob, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#000';
        ctx.fillRect(dx + 4, this.y + bob - 2, 2, 2); // Eye
        ctx.fillRect(dx + 9, this.y + bob - 2, 2, 2); // Eye
        ctx.fillRect(dx + 6, this.y + bob + 3, 3, 2); // Mouth
    }
}

let player;
let platforms = [];
let enemies = [];
let particles = [];
let projectiles = [];
let crystals = [];
let door = { x: 0, y: 0, w: 50, h: 70 };

function generateLevel(levelNum) {
    platforms = []; enemies = []; crystals = [];
    
    platforms.push({x: 0, y: 350, w: 600, h: 100}); // Start Floor

    let currentX = 600;
    const length = 2000 + (levelNum * 600); 

    while(currentX < length) {
        let gap = 50 + Math.random() * 120;
        let width = 100 + Math.random() * 300;
        let height = 200 + Math.random() * 150;
        
        platforms.push({x: currentX + gap, y: height, w: width, h: 450 - height});
        
        if (Math.random() > 0.4) {
            enemies.push(new Enemy(currentX + gap + width/2, height - 50, 60));
        }
        if (Math.random() > 0.3) {
            crystals.push(new Pickup(currentX + gap + width/2, height - 80));
        }
        currentX += gap + width;
    }

    platforms.push({x: currentX + 100, y: 300, w: 300, h: 150});
    door = { x: currentX + 220, y: 230, w: 40, h: 70 };
}

function initGame() {
    player = new Player();
    score = 0;
    level = 1;
    generateLevel(level);
    updateHUD();
}

function nextLevel() {
    playSound('win');
    level++;
    score += 500;
    generateLevel(level);
    player.x = 50; player.y = 100; player.vx = 0;
    updateHUD();
}

function startGame() {
    menuScreen.style.display = 'none';
    if (audioCtx.state === 'suspended') audioCtx.resume();
    initGame();
    isRunning = true;
    loop();
}

function gameOver() {
    isRunning = false;
    if (score > highScore) {
        highScore = score;
        localStorage.setItem('haunted_high_score', highScore);
    }
    highScoreEl.innerText = "Best Run: " + highScore;
    menuScreen.style.display = 'flex';
    menuScreen.querySelector('h1').innerText = (player.lives > 0) ? "ESCAPED!" : "YOU DIED";
    menuScreen.querySelector('.start-btn').innerText = "TRY AGAIN";
}

function updateHUD() {
    scoreEl.innerText = "SOULS: " + score;
    levelEl.innerText = "DEPTH: " + level;
    let hearts = "";
    for(let i=0; i<player.lives; i++) hearts += "❤";
    livesEl.innerHTML = `<span class="heart">${hearts}</span>`;
}

function update() {
    cameraX = player.x - GAME_WIDTH / 3;
    if (cameraX < 0) cameraX = 0;

    player.update(platforms);

    projectiles.forEach((proj, index) => {
        proj.update();
        if (!proj.active) projectiles.splice(index, 1);
        enemies.forEach(en => {
            if (!en.dead && player.checkRect(proj, en)) {
                en.dead = true;
                proj.active = false;
                score += 50;
                playSound('explosion');
                updateHUD();
                // Blood particles
                for(let i=0; i<15; i++) particles.push(new Particle(en.x, en.y, '#8b0000'));
            }
        });
    });

    enemies.forEach(en => {
        en.update();
        if (!en.dead && player.checkRect(player, en)) {
            player.takeDamage();
        }
    });

    crystals.forEach(c => {
        if (!c.collected && player.checkRect(player, c)) {
            c.collected = true;
            score += 100;
            playSound('coin');
            updateHUD();
        }
    });

    particles.forEach((p, index) => {
        p.update();
        if (p.life <= 0) particles.splice(index, 1);
    });

    if (player.checkRect(player, door)) nextLevel();
}

function draw() {
    // Clear Background
    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw Fog / Moon
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(GAME_WIDTH - 100, 100, 50, 0, Math.PI*2);
    ctx.fill();

    // Platforms (Dark Stone/Wood)
    ctx.fillStyle = '#262626'; // Dark Grey
    platforms.forEach(p => {
        if (p.x - cameraX < canvas.width && p.x + p.w - cameraX > 0) {
            ctx.fillRect(p.x - cameraX, p.y, p.w, p.h);
            // Moss/Blood top
            ctx.fillStyle = '#3e2723'; 
            ctx.fillRect(p.x - cameraX, p.y, p.w, 10);
            ctx.fillStyle = '#262626';
        }
    });

    // Door (Crypt entrance)
    const dx = door.x - cameraX;
    ctx.fillStyle = '#333';
    ctx.fillRect(dx, door.y, door.w, door.h);
    ctx.beginPath();
    ctx.arc(dx + door.w/2, door.y, door.w/2, 0, Math.PI, true);
    ctx.fill();
    ctx.fillStyle = '#000'; // Void inside door
    ctx.fillRect(dx + 10, door.y + 10, door.w - 20, door.h - 10);

    crystals.forEach(c => c.draw(ctx));
    enemies.forEach(en => en.draw(ctx));
    player.draw(ctx);
    projectiles.forEach(p => p.draw(ctx));
    particles.forEach(p => p.draw(ctx));
}

function loop() {
    if (isRunning) {
        update();
        draw();
        requestAnimationFrame(loop);
    }
}

window.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') keys.left = true;
    if (e.key === 'ArrowRight') keys.right = true;
    if (e.key === 'ArrowUp' || e.key === 'z') { if(isRunning) player.jump(); }
    if (e.key === 'x') { if(isRunning && !keys.shoot) { player.shoot(); keys.shoot = true; } }
});
window.addEventListener('keyup', e => {
    if (e.key === 'ArrowLeft') keys.left = false;
    if (e.key === 'ArrowRight') keys.right = false;
    if (e.key === 'x') keys.shoot = false;
});

// Touch
const btnLeft = document.getElementById('btn-left');
const btnRight = document.getElementById('btn-right');
const btnJump = document.getElementById('btn-jump');
const btnShoot = document.getElementById('btn-shoot');
const addTouch = (elem, startFn, endFn) => {
    if(!elem) return;
    elem.addEventListener('touchstart', (e) => { e.preventDefault(); startFn(); });
    elem.addEventListener('touchend', (e) => { e.preventDefault(); endFn(); });
    elem.addEventListener('mousedown', (e) => { e.preventDefault(); startFn(); });
    elem.addEventListener('mouseup', (e) => { e.preventDefault(); endFn(); });
};
addTouch(btnLeft, () => keys.left = true, () => keys.left = false);
addTouch(btnRight, () => keys.right = true, () => keys.right = false);
addTouch(btnJump, () => { if(isRunning) player.jump(); }, () => {});
addTouch(btnShoot, () => { if(isRunning) player.shoot(); }, () => {});