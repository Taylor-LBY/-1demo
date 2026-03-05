// ============================================================
// 星之契约 v2 - 魔法少女RTS
// game.js
// ============================================================

// ============================================================
// 全局配置
// ============================================================
const CONFIG = {
  // 魔力上限等级表 [上限, 每秒回复, 升级费用]
  MAGIC_LEVELS: [
    { max: 100,  regen: 8,  cost: 0   },
    { max: 180,  regen: 10, cost: 8   },
    { max: 280,  regen: 13, cost: 12  },
    { max: 400,  regen: 16, cost: 18  },
    { max: 540,  regen: 20, cost: 25  },
    { max: 600,  regen: 24, cost: 35  },
    { max: 700,  regen: 28, cost: 45  },
    { max: 800,  regen: 33, cost: 60  },
    { max: 900,  regen: 38, cost: 80  },
    { max: 1000, regen: 45, cost: 100 },
  ],

  // 英雄
  HERO_BASE_HP: 200,
  HERO_BASE_ATK: 25,
  HERO_BASE_RANGE: 100,
  HERO_SPEED: 2.5,
  HERO_ATK_INTERVAL: 600,
  HERO_LEVEL_UP_ATK: 5,
  HERO_LEVEL_UP_HP: 20,
  HERO_LEVEL_UP_RANGE: 5,
  // 经验需求（累计）
  HERO_EXP_TABLE: [0, 50, 120, 220, 350, 500, 680, 880, 1100, 1350],
  HERO_REGEN_DELAY: 3000,   // 脱战3秒回血
  HERO_REGEN_RATE: 0.03,    // 每秒回最大HP的3%

  // 兵种
  MINIONS: {
    shield: { name: '盾精灵', cost: 20, hp: 200, atk: 10, speed: 0.8, range: 50,  atkInterval: 1200, color: '#4fa8ff', ranged: false },
    sword:  { name: '剑精灵', cost: 25, hp: 100, atk: 25, speed: 1.4, range: 55,  atkInterval: 800,  color: '#4eff91', ranged: false },
    archer: { name: '弓精灵', cost: 30, hp: 70,  atk: 18, speed: 1.0, range: 160, atkInterval: 1100, color: '#c77dff', ranged: true  },
  },

  // 基地
  BASE_HP: 800,

  // 防御塔
  TOWER_COST: 15,
  TOWER_UPGRADE_COST: 10,
  TOWER_HP: 300,
  TOWER_ATK: 20,
  TOWER_RANGE: 120,
  TOWER_ATK_INTERVAL: 900,
  TOWER_MAX_COUNT: 5,

  // 魔物波次
  WAVE_INTERVAL: 20000,
  WAVES: [
    { count: 4, hp: 35,  atk: 5,  speed: 0.7,  debris: 3 },
    { count: 6, hp: 55,  atk: 8,  speed: 0.85, debris: 4 },
    { count: 8, hp: 70,  atk: 10, speed: 0.95, debris: 5 },
  ],

  // 魔王
  BOSS_HP_PER_LIFE: 350,
  BOSS_ATK: 18,
  BOSS_SPEED: 0.4,
  BOSS_DEBRIS: 30,

  // 装备升级
  EQUIP_COSTS: [3, 6, 12],
  WAND_BONUS_ATK: [0, 10, 25],
  ROBE_BONUS_HP:  [0, 30, 70],
  GEM_BONUS_SPD:  [0, 200, 400],
};

// ============================================================
// 游戏状态
// ============================================================
const state = {
  running: false,
  phase: 'wave',
  currentWave: 0,
  waveStarted: false,
  waveTimer: 0,
  bossSpawned: false,
  gameOver: false,
  victory: false,

  magic: 50,
  magicLevel: 0,          // 0-indexed，对应 CONFIG.MAGIC_LEVELS
  debris: 0,
  baseHP: CONFIG.BASE_HP,

  equip: { wand: 1, robe: 1, gem: 1 },

  hero: null,
  minions: [],
  monsters: [],
  towers: [],
  projectiles: [],
  floatTexts: [],

  placingTower: false,    // 是否处于放塔模式

  lastTime: 0,
  magicTimer: 0,
  boss: null,
};

// ============================================================
// Canvas
// ============================================================
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

function resizeCanvas() {
  const hud = document.getElementById('hud');
  const bar = document.getElementById('action-bar');
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight - hud.offsetHeight - bar.offsetHeight;
}

function getLayout() {
  const W = canvas.width, H = canvas.height;
  return {
    W, H,
    groundY:      H * 0.72,
    baseX:        80,
    castleX:      W - 80,
    spawnX:       W - 60,
    minionSpawnX: 130,
    heroStartX:   200,
    heroStartY:   H * 0.65,
    midX:         W / 2,
  };
}

// ============================================================
// 工具
// ============================================================
function addFloatText(x, y, text, color) {
  state.floatTexts.push({ x, y, text, color, life: 900, maxLife: 900 });
}

function spawnProjectile(x, y, target, dmg, color) {
  state.projectiles.push(new Projectile(x, y, target, dmg, color));
}

function getMagicCfg() { return CONFIG.MAGIC_LEVELS[state.magicLevel]; }

// ============================================================
// 实体基类
// ============================================================
class Entity {
  constructor(x, y, hp, atk, atkRange, atkInterval, speed, size) {
    this.x = x; this.y = y;
    this.hp = hp; this.maxHp = hp;
    this.atk = atk;
    this.atkRange = atkRange;
    this.atkInterval = atkInterval;
    this.atkTimer = 0;
    this.speed = speed;
    this.size = size;
    this.alive = true;
  }

  isDead()         { return this.hp <= 0; }
  distanceTo(o)    { return Math.hypot(this.x - o.x, this.y - o.y); }

  takeDamage(dmg) {
    this.hp = Math.max(0, this.hp - dmg);
    if (this.hp <= 0) this.alive = false;
    return dmg;
  }

  findNearest(list) {
    let best = null, minD = Infinity;
    for (const e of list) {
      if (!e.alive) continue;
      const d = this.distanceTo(e);
      if (d < minD) { minD = d; best = e; }
    }
    return best && minD <= this.atkRange ? best : null;
  }

  drawHpBar(ctx, yOff = -10) {
    const bw = this.size * 2.2, bh = 4;
    const bx = this.x - bw / 2, by = this.y - this.size + yOff;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(bx, by, bw, bh);
    const p = this.hp / this.maxHp;
    ctx.fillStyle = p > 0.5 ? '#4eff91' : p > 0.25 ? '#ffd700' : '#ff4444';
    ctx.fillRect(bx, by, bw * p, bh);
  }
}

// ============================================================
// 英雄
// ============================================================
class Hero extends Entity {
  constructor(x, y) {
    const cfg = CONFIG;
    super(x, y, cfg.HERO_BASE_HP, cfg.HERO_BASE_ATK, cfg.HERO_BASE_RANGE,
          cfg.HERO_ATK_INTERVAL, cfg.HERO_SPEED, 18);
    this.targetX = x; this.targetY = y;
    this.facingRight = true;
    this.animFrame = 0; this.animTimer = 0;
    this.level = 1; this.exp = 0;
    this.dead = false;
    this.reviveTimer = 0;
    this.regenDelayTimer = 0;
    this.inCombat = false;
  }

  get reviveTime() { return (5 + this.level * 5) * 1000; }  // ms
  get expToNext()  {
    if (this.level >= 10) return Infinity;
    return CONFIG.HERO_EXP_TABLE[this.level] - this.exp;
  }

  gainExp(amount) {
    if (this.level >= 10) return;
    this.exp += amount;
    while (this.level < 10 && this.exp >= CONFIG.HERO_EXP_TABLE[this.level]) {
      this.levelUp();
    }
  }

  levelUp() {
    this.level++;
    this.atk     += CONFIG.HERO_LEVEL_UP_ATK;
    this.atkRange += CONFIG.HERO_LEVEL_UP_RANGE;
    const hpInc   = CONFIG.HERO_LEVEL_UP_HP + CONFIG.ROBE_BONUS_HP[state.equip.robe - 1] / 10;
    this.maxHp   += Math.floor(hpInc);
    this.hp       = Math.min(this.hp + 30, this.maxHp);
    addFloatText(this.x, this.y - 40, `⬆ Lv.${this.level}！`, '#ffd700');
  }

  effAtk()      { return this.atk + CONFIG.WAND_BONUS_ATK[state.equip.wand - 1]; }
  effMaxHp()    { return this.maxHp + CONFIG.ROBE_BONUS_HP[state.equip.robe - 1]; }
  effInterval() { return this.atkInterval - CONFIG.GEM_BONUS_SPD[state.equip.gem - 1]; }

  moveTo(x, y) {
    this.targetX = x;
    this.targetY = Math.min(y, getLayout().groundY + 10);
  }

  update(dt, enemies) {
    if (this.dead) {
      this.reviveTimer += dt;
      if (this.reviveTimer >= this.reviveTime) {
        // 复活
        this.dead    = false;
        this.alive   = true;
        this.hp      = Math.floor(this.effMaxHp() * 0.5);
        this.reviveTimer = 0;
        const layout = getLayout();
        this.x = layout.heroStartX;
        this.y = layout.heroStartY;
        this.targetX = this.x; this.targetY = this.y;
        addFloatText(this.x, this.y - 40, '✨ 星奈复活！', '#f9d4ff');
      }
      return;
    }

    // 移动
    const dx = this.targetX - this.x, dy = this.targetY - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 2) {
      this.x += (dx / dist) * this.speed * dt * 0.06;
      this.y += (dy / dist) * this.speed * dt * 0.06;
      this.facingRight = dx > 0;
    }

    // 战斗检测
    const target = this.findNearest(enemies);
    this.inCombat = !!target;

    // 攻击
    this.atkTimer += dt;
    if (target && this.atkTimer >= this.effInterval()) {
      this.atkTimer = 0;
      spawnProjectile(this.x, this.y - 16, target, this.effAtk(), '#f9d4ff');
    }

    // 回血（脱战）
    if (!this.inCombat) {
      this.regenDelayTimer += dt;
      if (this.regenDelayTimer >= CONFIG.HERO_REGEN_DELAY) {
        const regen = this.effMaxHp() * CONFIG.HERO_REGEN_RATE * (dt / 1000);
        this.hp = Math.min(this.effMaxHp(), this.hp + regen);
      }
    } else {
      this.regenDelayTimer = 0;
    }

    // 死亡判断
    if (this.hp <= 0 && !this.dead) {
      this.dead  = true;
      this.alive = false;
      this.reviveTimer = 0;
      addFloatText(this.x, this.y - 40, '💀 星奈倒下...', '#ff6b9d');
    }

    // 动画
    this.animTimer += dt;
    if (this.animTimer > 300) { this.animFrame ^= 1; this.animTimer = 0; }
  }

  draw(ctx) {
    if (this.dead) { this.drawReviveTimer(ctx); return; }
    const { x, y } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(this.facingRight ? 1 : -1, 1);

    // 裙子
    ctx.fillStyle = '#e0aaff';
    ctx.beginPath();
    ctx.moveTo(-12, 6); ctx.lineTo(12, 6);
    ctx.lineTo(9, 18);  ctx.lineTo(-9, 18);
    ctx.closePath(); ctx.fill();

    // 身体
    ctx.fillStyle = '#f9d4ff';
    ctx.beginPath(); ctx.ellipse(0, -2, 8, 12, 0, 0, Math.PI*2); ctx.fill();

    // 头
    ctx.fillStyle = '#fff8ff';
    ctx.beginPath(); ctx.arc(0, -16, 10, 0, Math.PI*2); ctx.fill();

    // 白发
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, -22, 8, Math.PI, 0); ctx.fill();
    ctx.fillRect(-8, -26, 4, 8); ctx.fillRect(4, -26, 4, 8);

    // 眼睛
    ctx.fillStyle = '#7b2fff';
    ctx.beginPath();
    ctx.arc(-3, -16, 2, 0, Math.PI*2);
    ctx.arc( 3, -16, 2, 0, Math.PI*2);
    ctx.fill();

    // 魔法杖
    ctx.strokeStyle = '#c77dff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(10, -10); ctx.lineTo(18, -24); ctx.stroke();
    ctx.fillStyle = '#ffd700';
    ctx.beginPath(); ctx.arc(18, -26, 4, 0, Math.PI*2); ctx.fill();
    if (this.animFrame) {
      ctx.fillStyle = 'rgba(199,125,255,0.3)';
      ctx.beginPath(); ctx.arc(18, -26, 7, 0, Math.PI*2); ctx.fill();
    }

    ctx.restore();
    this.drawHpBar(ctx, -28);

    // 等级标签
    ctx.fillStyle = '#ffd700';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Lv.${this.level}`, x, y - this.size - 16);
  }

  drawReviveTimer(ctx) {
    const layout = getLayout();
    const rx = layout.heroStartX, ry = layout.groundY - 10;
    const remain = Math.max(0, Math.ceil((this.reviveTime - this.reviveTimer) / 1000));
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = '#f9d4ff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`✨ 复活中 ${remain}s`, rx, ry - 20);
    // 进度圆
    ctx.strokeStyle = '#c77dff'; ctx.lineWidth = 3;
    ctx.globalAlpha = 0.8;
    const pct = this.reviveTimer / this.reviveTime;
    ctx.beginPath();
    ctx.arc(rx, ry - 45, 16, -Math.PI/2, -Math.PI/2 + pct*Math.PI*2);
    ctx.stroke();
    ctx.restore();
  }
}

// ============================================================
// 小兵基类
// ============================================================
class Minion extends Entity {
  constructor(x, y, type) {
    const cfg = CONFIG.MINIONS[type];
    super(x, y, cfg.hp, cfg.atk, cfg.range, cfg.atkInterval, cfg.speed, 12);
    this.type    = type;
    this.color   = cfg.color;
    this.ranged  = cfg.ranged;
    this.targetX = getLayout().castleX;
    this.animFrame = 0; this.animTimer = 0;
  }

  update(dt, enemies) {
    const target = this.findNearest(enemies);
    if (target) {
      this.atkTimer += dt;
      if (this.atkTimer >= this.atkInterval) {
        this.atkTimer = 0;
        if (this.ranged) {
          spawnProjectile(this.x, this.y, target, this.atk, this.color);
        } else {
          const dmg = target.takeDamage(this.atk);
          addFloatText(target.x, target.y - 18, `-${dmg}`, this.color);
          if (!target.alive && target.debrisReward) {
            state.debris += target.debrisReward;
            // 英雄获取经验
            if (state.hero) state.hero.gainExp(target.debrisReward * 2);
          }
        }
      }
    } else {
      const dx = this.targetX - this.x;
      if (Math.abs(dx) > 5) this.x += Math.sign(dx) * this.speed * dt * 0.06;
    }
    this.animTimer += dt;
    if (this.animTimer > 280) { this.animFrame ^= 1; this.animTimer = 0; }
  }

  draw(ctx) {
    switch (this.type) {
      case 'shield': this.drawShield(ctx); break;
      case 'sword':  this.drawSword(ctx);  break;
      case 'archer': this.drawArcher(ctx); break;
    }
    this.drawHpBar(ctx, -14);
  }

  drawShield(ctx) {
    const { x, y } = this;
    ctx.save();
    ctx.shadowColor = '#4fa8ff'; ctx.shadowBlur = 8;
    // 身体（圆胖蓝精灵）
    ctx.fillStyle = '#2a6aaa';
    ctx.beginPath(); ctx.ellipse(x, y - 4, 10, 13, 0, 0, Math.PI*2); ctx.fill();
    // 盾牌
    ctx.fillStyle = '#4fa8ff';
    ctx.beginPath();
    ctx.moveTo(x - 14, y - 12);
    ctx.lineTo(x - 6,  y - 16);
    ctx.lineTo(x - 6,  y + 6);
    ctx.lineTo(x - 14, y + 2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#a8d8ff'; ctx.lineWidth = 1;
    ctx.stroke();
    // 眼睛
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x+2, y-5, 3, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#004488';
    ctx.beginPath(); ctx.arc(x+3, y-5, 1.5, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }

  drawSword(ctx) {
    const { x, y } = this;
    ctx.save();
    ctx.shadowColor = '#4eff91'; ctx.shadowBlur = 8;
    // 身体（纤细绿精灵）
    ctx.fillStyle = '#1a8844';
    ctx.beginPath(); ctx.ellipse(x, y - 3, 7, 11, 0, 0, Math.PI*2); ctx.fill();
    // 头
    ctx.fillStyle = '#2acc66';
    ctx.beginPath(); ctx.arc(x, y - 14, 7, 0, Math.PI*2); ctx.fill();
    // 剑
    ctx.strokeStyle = '#c0c0c0'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x + 8, y - 18);
    ctx.lineTo(x + 8, y + 5);
    ctx.stroke();
    ctx.strokeStyle = '#888'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 4, y - 8); ctx.lineTo(x + 12, y - 8);
    ctx.stroke();
    // 眼睛
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x - 2, y - 14, 2.5, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 3, y - 14, 2.5, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#003322';
    ctx.beginPath(); ctx.arc(x - 1, y - 14, 1.2, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 4, y - 14, 1.2, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }

  drawArcher(ctx) {
    const { x, y } = this;
    ctx.save();
    ctx.shadowColor = '#c77dff'; ctx.shadowBlur = 8;
    // 身体（紫色修长精灵）
    ctx.fillStyle = '#6a1aaa';
    ctx.beginPath(); ctx.ellipse(x, y - 3, 7, 12, 0, 0, Math.PI*2); ctx.fill();
    // 头
    ctx.fillStyle = '#9b2aee';
    ctx.beginPath(); ctx.arc(x, y - 15, 7, 0, Math.PI*2); ctx.fill();
    // 弓
    ctx.strokeStyle = '#c77dff'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x - 9, y - 8, 12, -Math.PI*0.4, Math.PI*0.4);
    ctx.stroke();
    // 弦
    ctx.strokeStyle = '#e0c0ff'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 9 + 12*Math.cos(-Math.PI*0.4), y - 8 + 12*Math.sin(-Math.PI*0.4));
    ctx.lineTo(x - 9 + 12*Math.cos( Math.PI*0.4), y - 8 + 12*Math.sin( Math.PI*0.4));
    ctx.stroke();
    // 箭（动画帧）
    if (this.animFrame) {
      ctx.strokeStyle = '#ffd700'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x - 5, y - 8); ctx.lineTo(x + 10, y - 8); ctx.stroke();
    }
    // 眼睛
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x - 2, y - 15, 2.5, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 3, y - 15, 2.5, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#220044';
    ctx.beginPath(); ctx.arc(x - 1, y - 15, 1.2, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 4, y - 15, 1.2, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }
}

// ============================================================
// 防御塔
// ============================================================
class Tower extends Entity {
  constructor(x, y) {
    super(x, y, CONFIG.TOWER_HP, CONFIG.TOWER_ATK,
          CONFIG.TOWER_RANGE, CONFIG.TOWER_ATK_INTERVAL, 0, 20);
    this.level = 1;
    this.animAngle = 0;
  }

  upgrade() {
    if (this.level >= 2) return false;
    if (state.debris < CONFIG.TOWER_UPGRADE_COST) return false;
    state.debris -= CONFIG.TOWER_UPGRADE_COST;
    this.level++;
    this.atk      += 10;
    this.maxHp    += 100;
    this.hp        = Math.min(this.hp + 100, this.maxHp);
    this.atkRange += 20;
    return true;
  }

  update(dt, enemies) {
    const target = this.findNearest(enemies);
    this.atkTimer += dt;
    if (target && this.atkTimer >= this.atkInterval) {
      this.atkTimer = 0;
      spawnProjectile(this.x, this.y - 20, target, this.atk, '#ffd700');
    }
    this.animAngle += dt * 0.002;
  }

  draw(ctx) {
    const { x, y } = this;
    ctx.save();
    ctx.shadowColor = '#ffd700'; ctx.shadowBlur = 10;

    // 底座
    ctx.fillStyle = '#3a2a0a';
    ctx.beginPath();
    ctx.moveTo(x - 16, y); ctx.lineTo(x + 16, y);
    ctx.lineTo(x + 12, y - 30); ctx.lineTo(x - 12, y - 30);
    ctx.closePath(); ctx.fill();

    // 塔身
    ctx.fillStyle = this.level >= 2 ? '#b8860b' : '#8b6914';
    ctx.fillRect(x - 10, y - 50, 20, 22);

    // 射击口
    ctx.fillStyle = '#ffd700';
    ctx.beginPath(); ctx.arc(x, y - 40, 8, 0, Math.PI*2); ctx.fill();

    // 旋转炮管
    ctx.save();
    ctx.translate(x, y - 40);
    ctx.rotate(this.animAngle);
    ctx.fillStyle = '#ffec6e';
    ctx.fillRect(-2, -14, 4, 14);
    ctx.restore();

    // 等级标识
    if (this.level >= 2) {
      ctx.fillStyle = '#ffd700';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MAX', x, y - 54);
    }

    ctx.restore();
    this.drawHpBar(ctx, -58);
  }
}

// ============================================================
// 魔物
// ============================================================
class Monster extends Entity {
  constructor(x, y, cfg) {
    super(x, y, cfg.hp, cfg.atk, 55, 1000, cfg.speed, 14);
    this.debrisReward = cfg.debris;
    this.expReward    = cfg.debris * 2;
    this.animFrame = 0; this.animTimer = 0;
  }

  update(dt, friends) {
    const target = this.findNearest(friends);
    if (target) {
      this.atkTimer += dt;
      if (this.atkTimer >= this.atkInterval) {
        this.atkTimer = 0;
        const dmg = target.takeDamage(this.atk);
        addFloatText(target.x, target.y - 20, `-${dmg}`, '#ff6b9d');
        // 基地不是Entity，特殊处理
      }
    } else {
      this.x -= this.speed * dt * 0.06;
      const layout = getLayout();
      if (this.x <= layout.baseX + 30) {
        state.baseHP = Math.max(0, state.baseHP - this.atk * 2);
        this.alive = false;
        addFloatText(layout.baseX + 30, layout.groundY - 30, `-${this.atk*2}`, '#ff4444');
      }
    }
    this.animTimer += dt;
    if (this.animTimer > 250) { this.animFrame ^= 1; this.animTimer = 0; }
  }

  onKilled() {
    state.debris += this.debrisReward;
    if (state.hero) state.hero.gainExp(this.expReward);
  }

  draw(ctx) {
    const { x, y } = this;
    ctx.save();
    ctx.shadowColor = '#ff2d55'; ctx.shadowBlur = 8;
    ctx.fillStyle = '#cc2255';
    ctx.beginPath(); ctx.arc(x, y - 4, 10, 0, Math.PI*2); ctx.fill();
    // 角
    ctx.fillStyle = '#ff6b9d';
    [[x-6,y-12,x-10,y-22,x-2,y-13],[x+6,y-12,x+10,y-22,x+2,y-13]].forEach(([x1,y1,x2,y2,x3,y3])=>{
      ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.lineTo(x3,y3); ctx.fill();
    });
    // 腿
    ctx.fillStyle = '#990033';
    ctx.fillRect(x-8,y+6,6,10); ctx.fillRect(x+2,y+6,6,10);
    // 眼睛
    ctx.fillStyle = '#ff0';
    ctx.beginPath();
    ctx.arc(x-3,y-4,2,0,Math.PI*2);
    ctx.arc(x+3,y-4,2,0,Math.PI*2);
    ctx.fill();
    if (this.animFrame) {
      ctx.fillStyle = 'rgba(255,45,85,0.15)';
      ctx.beginPath(); ctx.arc(x,y,16,0,Math.PI*2); ctx.fill();
    }
    ctx.restore();
    this.drawHpBar(ctx);
  }
}

// ============================================================
// 魔王
// ============================================================
class Boss extends Entity {
  constructor(x, y) {
    super(x, y, CONFIG.BOSS_HP_PER_LIFE, CONFIG.BOSS_ATK, 80, 1500, CONFIG.BOSS_SPEED, 30);
    this.life = 3;
    this.invincible = false; this.invTimer = 0;
    this.orbAngle = 0; this.animFrame = 0; this.animTimer = 0;
    this.debrisReward = CONFIG.BOSS_DEBRIS;
    this.expReward = 200;
  }

  get phaseColor() { return ['#8b0000','#6600cc','#000066'][3 - this.life] || '#8b0000'; }

  takeDamage(dmg) {
    if (this.invincible) return 0;
    this.hp = Math.max(0, this.hp - dmg);
    if (this.hp <= 0) {
      this.life--;
      if (this.life <= 0) { this.alive = false; return dmg; }
      this.hp = CONFIG.BOSS_HP_PER_LIFE;
      this.invincible = true; this.invTimer = 0;
      this.atk   = Math.floor(this.atk * 1.3);
      this.speed += 0.15;
      addFloatText(this.x, this.y - 60, '❗ 狂暴化！', '#ff0');
    }
    return dmg;
  }

  onKilled() {
    state.debris += this.debrisReward;
    if (state.hero) state.hero.gainExp(this.expReward);
  }

  update(dt, friends) {
    if (this.invincible) {
      this.invTimer += dt;
      if (this.invTimer >= 2000) { this.invincible = false; this.invTimer = 0; }
      return;
    }
    const target = this.findNearest(friends);
    if (target) {
      this.atkTimer += dt;
      if (this.atkTimer >= this.atkInterval) {
        this.atkTimer = 0;
        const dmg = target.takeDamage(this.atk);
        addFloatText(target.x, target.y - 30, `-${dmg}`, '#ff2d55');
      }
    } else {
      this.x -= this.speed * dt * 0.06;
      const layout = getLayout();
      if (this.x <= layout.baseX + 50) {
        state.baseHP = Math.max(0, state.baseHP - this.atk * 3);
        addFloatText(layout.baseX+50, layout.groundY-30, `-${this.atk*3}`, '#f00');
      }
    }
    this.orbAngle += dt * 0.003;
    this.animTimer += dt;
    if (this.animTimer > 200) { this.animFrame = (this.animFrame+1)%4; this.animTimer = 0; }
  }

  draw(ctx) {
    const { x, y } = this;
    ctx.save();
    if (this.invincible) ctx.globalAlpha = 0.5 + 0.5*Math.sin(Date.now()*0.01);

    // 光晕
    const grd = ctx.createRadialGradient(x,y,5,x,y,55);
    grd.addColorStop(0,'rgba(139,0,0,0.4)'); grd.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(x,y,55,0,Math.PI*2); ctx.fill();

    // 主体
    ctx.fillStyle = this.phaseColor; ctx.shadowColor = this.phaseColor; ctx.shadowBlur = 20;
    ctx.beginPath(); ctx.arc(x,y-10,22,0,Math.PI*2); ctx.fill();

    // 披风
    ctx.fillStyle = '#1a001a';
    ctx.beginPath();
    ctx.moveTo(x-20,y-5); ctx.lineTo(x+20,y-5);
    ctx.lineTo(x+16,y+30); ctx.lineTo(x-16,y+30);
    ctx.closePath(); ctx.fill();

    // 王冠
    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.moveTo(x-16,y-28); ctx.lineTo(x-16,y-38);
    ctx.lineTo(x-8,y-32);  ctx.lineTo(x,y-42);
    ctx.lineTo(x+8,y-32);  ctx.lineTo(x+16,y-38);
    ctx.lineTo(x+16,y-28); ctx.closePath(); ctx.fill();

    // 眼睛
    ctx.fillStyle='#ff0000'; ctx.shadowColor='#ff0000'; ctx.shadowBlur=15;
    ctx.beginPath();
    ctx.arc(x-8,y-10,4,0,Math.PI*2);
    ctx.arc(x+8,y-10,4,0,Math.PI*2);
    ctx.fill();

    // 旋转魔法球
    ['#ff2d55','#9b59b6','#3498db'].forEach((c,i)=>{
      const a = this.orbAngle + i/3*Math.PI*2;
      ctx.fillStyle=c; ctx.shadowColor=c; ctx.shadowBlur=10;
      ctx.beginPath();
      ctx.arc(x+Math.cos(a)*40, (y-10)+Math.sin(a)*20, 6, 0, Math.PI*2);
      ctx.fill();
    });

    ctx.restore();
    // Boss专属HP条
    const bw=80,bh=9,bx=x-bw/2,by=y-68;
    ctx.fillStyle='rgba(0,0,0,0.7)'; ctx.fillRect(bx,by,bw,bh);
    const pct=this.hp/CONFIG.BOSS_HP_PER_LIFE;
    ctx.fillStyle=['#ff2d55','#9b59b6','#3498db'][3-this.life]||'#ff2d55';
    ctx.fillRect(bx,by,bw*pct,bh);
  }
}

// ============================================================
// 弹丸
// ============================================================
class Projectile {
  constructor(x, y, target, dmg, color) {
    this.x=x; this.y=y; this.target=target;
    this.dmg=dmg; this.color=color;
    this.speed=5; this.alive=true;
  }

  update(dt) {
    if (!this.target.alive) { this.alive=false; return; }
    const dx=this.target.x-this.x, dy=this.target.y-this.y;
    const d=Math.hypot(dx,dy);
    if (d < 8) {
      const dmg = this.target.takeDamage(this.dmg);
      addFloatText(this.target.x, this.target.y-20, `-${dmg}`, this.color);
      if (!this.target.alive && this.target.onKilled) this.target.onKilled();
      this.alive=false;
    } else {
      this.x += dx/d*this.speed*dt*0.06;
      this.y += dy/d*this.speed*dt*0.06;
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.fillStyle=this.color; ctx.shadowColor=this.color; ctx.shadowBlur=8;
    ctx.beginPath(); ctx.arc(this.x,this.y,5,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }
}

// ============================================================
// 地图绘制
// ============================================================
let stars = null;
function drawStars(W, H) {
  if (!stars) {
    stars = Array.from({length:80},()=>({
      x:Math.random()*W, y:Math.random()*H*0.7,
      r:Math.random()*1.5+0.3, t:Math.random()*Math.PI*2
    }));
  }
  const t = Date.now()*0.001;
  for (const s of stars) {
    ctx.fillStyle=`rgba(255,255,255,${0.4+0.4*Math.sin(t+s.t)})`;
    ctx.beginPath(); ctx.arc(s.x,s.y,s.r,0,Math.PI*2); ctx.fill();
  }
}

function drawMap() {
  const {W,H,groundY,baseX,castleX} = getLayout();

  // 天空
  const sky=ctx.createLinearGradient(0,0,0,groundY);
  sky.addColorStop(0,'#0a0015'); sky.addColorStop(1,'#1a0030');
  ctx.fillStyle=sky; ctx.fillRect(0,0,W,groundY);

  // 地面
  const ground=ctx.createLinearGradient(0,groundY,0,H);
  ground.addColorStop(0,'#1a0a2e'); ground.addColorStop(1,'#0d0020');
  ctx.fillStyle=ground; ctx.fillRect(0,groundY,W,H-groundY);

  // 分界线
  ctx.strokeStyle='rgba(199,125,255,0.4)'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(0,groundY); ctx.lineTo(W,groundY); ctx.stroke();

  // 我方半场提示线
  ctx.strokeStyle='rgba(79,168,255,0.12)'; ctx.lineWidth=1;
  ctx.setLineDash([8,8]);
  ctx.beginPath(); ctx.moveTo(W/2,groundY-60); ctx.lineTo(W/2,groundY+20); ctx.stroke();
  ctx.setLineDash([]);

  drawStars(W,H);
  drawBase(baseX, groundY);
  drawCastle(castleX, groundY);

  // 基地HP条
  const bpct=state.baseHP/CONFIG.BASE_HP;
  ctx.fillStyle='rgba(0,0,0,0.5)';
  ctx.fillRect(baseX-30,groundY-84,60,7);
  ctx.fillStyle=bpct>0.5?'#4fa8ff':bpct>0.25?'#ffd700':'#ff4444';
  ctx.fillRect(baseX-30,groundY-84,60*bpct,7);
}

function drawBase(x, groundY) {
  ctx.save();
  ctx.shadowColor='#4fa8ff'; ctx.shadowBlur=15;
  ctx.fillStyle='#1a3a6e'; ctx.fillRect(x-30,groundY-60,60,60);
  ctx.fillStyle='#2a5aaa'; ctx.fillRect(x-20,groundY-90,40,35);
  ctx.fillStyle='#4fa8ff'; ctx.font='22px serif'; ctx.textAlign='center';
  ctx.fillText('⭐',x,groundY-64);
  const grd=ctx.createLinearGradient(x,groundY-100,x,groundY-180);
  grd.addColorStop(0,'rgba(79,168,255,0.3)'); grd.addColorStop(1,'rgba(79,168,255,0)');
  ctx.fillStyle=grd; ctx.fillRect(x-5,groundY-180,10,80);
  ctx.restore();
}

function drawCastle(x, groundY) {
  ctx.save();
  ctx.shadowColor='#ff2d55'; ctx.shadowBlur=20;
  ctx.fillStyle='#2a0a0a'; ctx.fillRect(x-35,groundY-90,70,90);
  ctx.fillStyle='#1a0505';
  ctx.beginPath();
  ctx.moveTo(x-35,groundY-90); ctx.lineTo(x,groundY-140); ctx.lineTo(x+35,groundY-90);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle='#ff2d55'; ctx.shadowColor='#ff2d55'; ctx.shadowBlur=10;
  ctx.beginPath();
  ctx.arc(x-12,groundY-55,6,0,Math.PI*2);
  ctx.arc(x+12,groundY-55,6,0,Math.PI*2);
  ctx.fill();
  ctx.restore();
}

// 放塔时的半场提示
function drawTowerPlacementHint(mouseX, mouseY) {
  const layout = getLayout();
  ctx.save();
  ctx.fillStyle='rgba(255,215,0,0.15)';
  ctx.fillRect(layout.baseX,layout.groundY-200,layout.midX-layout.baseX,200);
  ctx.strokeStyle='rgba(255,215,0,0.4)'; ctx.lineWidth=1; ctx.setLineDash([5,5]);
  ctx.strokeRect(layout.baseX,layout.groundY-200,layout.midX-layout.baseX,200);
  ctx.setLineDash([]);
  // 塔预览
  if (mouseX < layout.midX && mouseX > layout.baseX+20) {
    ctx.globalAlpha=0.5;
    ctx.fillStyle='#8b6914';
    ctx.fillRect(mouseX-10,mouseY-50,20,22);
    ctx.fillStyle='#ffd700';
    ctx.beginPath(); ctx.arc(mouseX,mouseY-40,8,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
}

// ============================================================
// HUD 更新
// ============================================================
function updateHUD() {
  const magic=Math.floor(state.magic);
  const magCfg=getMagicCfg();
  document.getElementById('magic-val').textContent=magic;
  document.getElementById('magic-max').textContent=magCfg.max;
  document.getElementById('debris-val').textContent=state.debris;

  // 魔力升级按钮
  const mlBtn=document.getElementById('btn-magic-up');
  if (state.magicLevel>=9) {
    mlBtn.textContent='魔力满级';
    mlBtn.disabled=true;
  } else {
    const nextCost=CONFIG.MAGIC_LEVELS[state.magicLevel+1].cost;
    mlBtn.textContent=`⬆ 魔力上限 (${nextCost}残骸)`;
    mlBtn.disabled=state.debris<nextCost;
  }

  // 英雄
  if (state.hero) {
    const h=state.hero;
    const maxHp=h.effMaxHp();
    document.getElementById('hero-hp-bar').style.width=(Math.max(0,h.hp)/maxHp*100)+'%';
    document.getElementById('hero-hp-text').textContent=`${Math.max(0,Math.floor(h.hp))}/${maxHp}`;
    document.getElementById('hero-level').textContent=`Lv.${h.level}`;
    if (h.level<10) {
      const expPct=h.exp/CONFIG.HERO_EXP_TABLE[h.level]*100;
      document.getElementById('hero-exp-bar').style.width=Math.min(100,expPct)+'%';
    } else {
      document.getElementById('hero-exp-bar').style.width='100%';
    }
  }

  // 基地
  const bpct=state.baseHP/CONFIG.BASE_HP*100;
  document.getElementById('base-hp-bar').style.width=bpct+'%';
  document.getElementById('base-hp-text').textContent=`${Math.floor(state.baseHP)}/${CONFIG.BASE_HP}`;

  // Boss
  if (state.phase==='boss'&&state.bossSpawned&&state.boss) {
    document.getElementById('boss-hp-area').classList.remove('hidden');
    if (state.boss.alive) {
      document.getElementById('boss-hp-bar').style.width=(state.boss.hp/CONFIG.BOSS_HP_PER_LIFE*100)+'%';
      for(let i=1;i<=3;i++){
        document.getElementById(`boss-life-${i}`)[state.boss.life>=i?'classList':'classList'][state.boss.life>=i?'remove':'add']('dead');
      }
    }
  }

  // 兵种按钮
  ['shield','sword','archer'].forEach(t=>{
    const btn=document.getElementById(`btn-${t}`);
    btn.disabled = state.magic<CONFIG.MINIONS[t].cost || !state.running;
  });

  // 建塔按钮
  const tBtn=document.getElementById('btn-tower');
  tBtn.disabled=state.debris<CONFIG.TOWER_COST||state.towers.length>=CONFIG.TOWER_MAX_COUNT||!state.running;
  tBtn.classList.toggle('active',state.placingTower);

  updateEquipUI();
}

function updateEquipUI() {
  ['wand','robe','gem'].forEach(t=>{
    const lv=state.equip[t];
    document.getElementById(`${t}-lv`).textContent=`Lv.${lv}`;
    const btn=document.querySelector(`[data-type="${t}"]`);
    if(lv>=3){btn.textContent='已满级';btn.disabled=true;}
    else{
      const cost=CONFIG.EQUIP_COSTS[lv-1];
      document.getElementById(`${t}-cost`).textContent=cost;
      btn.disabled=state.debris<cost;
    }
  });
}

// ============================================================
// 波次管理
// ============================================================
function spawnWave(idx) {
  const cfg=CONFIG.WAVES[idx];
  const layout=getLayout();
  for(let i=0;i<cfg.count;i++){
    setTimeout(()=>{
      if(!state.running)return;
      state.monsters.push(new Monster(
        layout.spawnX+Math.random()*20,
        layout.groundY-Math.random()*8, cfg));
    },i*900);
  }
}

function spawnBoss() {
  const layout=getLayout();
  state.boss=new Boss(layout.castleX-60,layout.groundY-25);
  state.monsters.push(state.boss);
  state.bossSpawned=true;
  document.getElementById('wave-info').textContent='👑 魔王 暗夜噬星者 登场！';
  document.getElementById('boss-hp-area').classList.remove('hidden');
}

// ============================================================
// 游戏主循环
// ============================================================
let mouseX=0, mouseY=0;

function gameLoop(timestamp) {
  if(!state.running)return;
  const dt=Math.min(timestamp-state.lastTime,50);
  state.lastTime=timestamp;

  // 魔力回复
  state.magicTimer+=dt;
  if(state.magicTimer>=1000){
    state.magicTimer=0;
    const magMax=getMagicCfg().max;
    const magRegen=getMagicCfg().regen;
    state.magic=Math.min(magMax,state.magic+magRegen);
  }

  // 波次逻辑
  if(state.phase==='wave'){
    state.waveTimer+=dt;
    if(!state.waveStarted){
      const cd=Math.max(0,Math.ceil((5000-state.waveTimer)/1000));
      if(state.waveTimer>=5000){
        state.waveStarted=true; state.waveTimer=0;
        spawnWave(state.currentWave);
        document.getElementById('wave-info').textContent=`第 ${state.currentWave+1} 波魔物来袭！`;
      } else {
        document.getElementById('wave-info').textContent=`第 1 波 ${cd}s 后开始...`;
      }
    } else {
      const alive=state.monsters.filter(m=>m.alive&&!(m instanceof Boss)).length;
      if(alive===0){
        if(state.currentWave<CONFIG.WAVES.length-1){
          const cd=Math.max(0,Math.ceil((CONFIG.WAVE_INTERVAL-state.waveTimer)/1000));
          if(state.waveTimer>=CONFIG.WAVE_INTERVAL){
            state.currentWave++;state.waveTimer=0;
            spawnWave(state.currentWave);
            document.getElementById('wave-info').textContent=`第 ${state.currentWave+1} 波魔物来袭！`;
          } else {
            document.getElementById('wave-info').textContent=`第 ${state.currentWave+2} 波 ${cd}s 后来袭...`;
          }
        } else {
          state.phase='boss'; state.waveTimer=0;
          document.getElementById('wave-info').textContent='召唤魔王中...';
          setTimeout(()=>{ if(state.running)spawnBoss(); },3000);
        }
      }
    }
  }

  // 收集战场单位
  const heroAlive = state.hero && !state.hero.dead ? [state.hero] : [];
  const allFriends=[...heroAlive,...state.minions,...state.towers].filter(e=>e.alive);
  const allEnemies=state.monsters.filter(e=>e.alive);

  // 更新
  if(state.hero) state.hero.update(dt, allEnemies);
  state.minions.forEach(m=>{ if(m.alive) m.update(dt,allEnemies); });
  state.towers.forEach(t=>{ if(t.alive) t.update(dt,allEnemies); });
  state.monsters.forEach(m=>{ if(m.alive) m.update(dt,allFriends); });
  state.projectiles.forEach(p=>{ if(p.alive) p.update(dt); });

  // 清理死亡单位
  state.minions=state.minions.filter(m=>m.alive);
  state.towers=state.towers.filter(t=>t.alive);
  state.monsters=state.monsters.filter(m=>m.alive);
  state.projectiles=state.projectiles.filter(p=>p.alive);
  state.floatTexts=state.floatTexts.filter(ft=>{
    ft.life-=dt; ft.y-=dt*0.022; return ft.life>0;
  });

  // 胜负检查
  if(state.baseHP<=0){ endGame(false); return; }
  if(state.phase==='boss'&&state.bossSpawned&&state.boss&&!state.boss.alive){ endGame(true); return; }

  render();
  updateHUD();
  requestAnimationFrame(gameLoop);
}

// ============================================================
// 渲染
// ============================================================
function render() {
  ctx.clearRect(0,0,canvas.width,canvas.height);
  drawMap();

  if(state.placingTower) drawTowerPlacementHint(mouseX,mouseY);

  // 塔攻击范围预览
  state.towers.forEach(t=>{
    ctx.save();
    ctx.strokeStyle='rgba(255,215,0,0.15)'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.arc(t.x,t.y,t.atkRange,0,Math.PI*2); ctx.stroke();
    ctx.restore();
  });

  state.minions.forEach(m=>{ if(m.alive) m.draw(ctx); });
  state.towers.forEach(t=>{ if(t.alive) t.draw(ctx); });
  state.monsters.forEach(m=>{ if(m.alive&&!(m instanceof Boss)) m.draw(ctx); });
  if(state.boss&&state.boss.alive) state.boss.draw(ctx);
  if(state.hero) state.hero.draw(ctx);
  state.projectiles.forEach(p=>{ if(p.alive) p.draw(ctx); });

  // 浮动文字
  state.floatTexts.forEach(ft=>{
    ctx.save();
    ctx.globalAlpha=ft.life/ft.maxLife;
    ctx.fillStyle=ft.color; ctx.font='bold 14px sans-serif';
    ctx.textAlign='center'; ctx.shadowColor=ft.color; ctx.shadowBlur=5;
    ctx.fillText(ft.text,ft.x,ft.y);
    ctx.restore();
  });

  // 英雄移动目标
  if(state.hero&&!state.hero.dead){
    ctx.save();
    ctx.strokeStyle='rgba(199,125,255,0.35)'; ctx.lineWidth=1; ctx.setLineDash([4,4]);
    ctx.beginPath(); ctx.arc(state.hero.targetX,state.hero.targetY,8,0,Math.PI*2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

// ============================================================
// 游戏结束
// ============================================================
function endGame(victory) {
  state.running=false;
  const icon=document.getElementById('end-icon');
  const title=document.getElementById('end-title');
  const text=document.getElementById('end-text');
  if(victory){
    icon.textContent='🏆'; title.textContent='✨ 胜利！'; title.style.color='#f9d4ff';
    text.textContent='白羽星奈挥动魔法杖，将最后一道星光刺入魔王的心脏。\n黑暗城堡轰然崩塌，魔物们化为尘埃消散于风中。\n星灵露米轻声说：「你做到了，星奈。人间将再次迎来光明。」\n而明天，她还要准时到校参加数学考试……';
  } else {
    icon.textContent='💀'; title.textContent='失败…'; title.style.color='#ff6b9d';
    text.textContent=state.baseHP<=0
      ?'基地沦陷了……魔物的黑暗笼罩了人间。\n但只要星之契约还在，就还有希望。重整旗鼓，再战一次！'
      :'星奈倒下了……但意志不会消逝，再次挑战吧！';
  }
  document.getElementById('game-screen').classList.add('hidden');
  document.getElementById('end-screen').classList.remove('hidden');
}

// ============================================================
// 初始化
// ============================================================
function initGame() {
  resizeCanvas(); stars=null;
  const layout=getLayout();
  Object.assign(state,{
    running:false, phase:'wave', currentWave:0,
    waveStarted:false, waveTimer:0, bossSpawned:false,
    gameOver:false, victory:false,
    magic:50, magicLevel:0, debris:0,
    baseHP:CONFIG.BASE_HP,
    equip:{wand:1,robe:1,gem:1},
    minions:[], monsters:[], towers:[], projectiles:[], floatTexts:[],
    placingTower:false, lastTime:0, magicTimer:0, boss:null,
  });
  state.hero=new Hero(layout.heroStartX,layout.heroStartY);
  document.getElementById('boss-hp-area').classList.add('hidden');
  document.getElementById('wave-info').textContent='第 1 波 准备中...';
  updateHUD();
}

function startGame(){
  state.running=true; state.lastTime=performance.now();
  requestAnimationFrame(gameLoop);
}

// ============================================================
// 事件绑定
// ============================================================
document.getElementById('start-btn').addEventListener('click',()=>{
  document.getElementById('start-screen').classList.add('hidden');
  document.getElementById('game-screen').classList.remove('hidden');
  initGame(); startGame();
});

document.getElementById('restart-btn').addEventListener('click',()=>{
  document.getElementById('end-screen').classList.add('hidden');
  document.getElementById('game-screen').classList.remove('hidden');
  initGame(); startGame();
});

// Canvas 点击
canvas.addEventListener('click',e=>{
  if(!state.running)return;
  const rect=canvas.getBoundingClientRect();
  const cx=e.clientX-rect.left, cy=e.clientY-rect.top;
  const layout=getLayout();

  if(state.placingTower){
    // 仅允许在我方半场（基地~中线，地面附近）放置
    if(cx<layout.midX&&cx>layout.baseX+20&&cy>layout.groundY-160&&cy<layout.groundY+10){
      if(state.debris>=CONFIG.TOWER_COST&&state.towers.length<CONFIG.TOWER_MAX_COUNT){
        state.debris-=CONFIG.TOWER_COST;
        state.towers.push(new Tower(cx,layout.groundY));
        addFloatText(cx,layout.groundY-60,'🏰 建造成功！','#ffd700');
      }
    } else {
      addFloatText(cx,cy-20,'只能在我方半场建塔喵～','#ff9999');
    }
    state.placingTower=false;
    updateHUD();
    return;
  }

  // 点击已有塔升级
  for(const t of state.towers){
    if(Math.hypot(cx-t.x,cy-t.y)<25){
      if(t.level<2){
        if(t.upgrade()){
          addFloatText(t.x,t.y-60,'🏰 防御塔升级！','#ffd700');
          updateHUD();
        } else {
          addFloatText(t.x,t.y-60,`残骸不足(需${CONFIG.TOWER_UPGRADE_COST})`,'#ff9999');
        }
      } else {
        addFloatText(t.x,t.y-60,'已满级','#aaa');
      }
      return;
    }
  }

  // 移动英雄
  if(state.hero&&!state.hero.dead) state.hero.moveTo(cx,cy);
});

canvas.addEventListener('mousemove',e=>{
  const rect=canvas.getBoundingClientRect();
  mouseX=e.clientX-rect.left; mouseY=e.clientY-rect.top;
});

// 召唤兵种
['shield','sword','archer'].forEach(type=>{
  document.getElementById(`btn-${type}`).addEventListener('click',()=>{
    if(!state.running)return;
    const cfg=CONFIG.MINIONS[type];
    if(state.magic<cfg.cost)return;
    state.magic-=cfg.cost;
    const layout=getLayout();
    state.minions.push(new Minion(
      layout.minionSpawnX+Math.random()*15,
      layout.groundY-Math.random()*5, type));
    addFloatText(layout.minionSpawnX+15,layout.groundY-30,`+${cfg.name}`,cfg.color);
    updateHUD();
  });
});

// 建造防御塔
document.getElementById('btn-tower').addEventListener('click',()=>{
  if(!state.running)return;
  state.placingTower=!state.placingTower;
  updateHUD();
});

// 魔力上限升级
document.getElementById('btn-magic-up').addEventListener('click',()=>{
  if(!state.running||state.magicLevel>=9)return;
  const cost=CONFIG.MAGIC_LEVELS[state.magicLevel+1].cost;
  if(state.debris<cost)return;
  state.debris-=cost;
  state.magicLevel++;
  const newMax=getMagicCfg().max;
  addFloatText(200,100,`魔力上限 → ${newMax}！`,'#c77dff');
  updateHUD();
});

// 装备升级
document.querySelectorAll('.btn-upgrade').forEach(btn=>{
  btn.addEventListener('click',()=>{
    if(!state.running)return;
    const type=btn.dataset.type;
    const lv=state.equip[type];
    if(lv>=3)return;
    const cost=CONFIG.EQUIP_COSTS[lv-1];
    if(state.debris<cost)return;
    state.debris-=cost;
    state.equip[type]++;
    if(type==='robe'&&state.hero){
      state.hero.maxHp=state.hero.effMaxHp();
      state.hero.hp=Math.min(state.hero.hp+30,state.hero.maxHp);
    }
    const names={wand:'魔法杖',robe:'魔法袍',gem:'魔宝石'};
    const hx=state.hero?state.hero.x:200, hy=state.hero?state.hero.y:200;
    addFloatText(hx,hy-30,`${names[type]} Lv.${state.equip[type]}!`,'#ffd700');
    updateHUD();
  });
});

window.addEventListener('resize',()=>{ if(state.running) resizeCanvas(); });
