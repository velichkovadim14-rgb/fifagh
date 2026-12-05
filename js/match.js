// Match simulation: players, AI, ball physics, rules, camera.
import * as THREE from 'three';
import { HALF_L, HALF_W } from './textures.js';
import { GOAL_W, GOAL_H, GOAL_D } from './world.js';
import { PlayerModel, makeKitMaterials } from './player.js';
import { makeBallMaterial, makeGlowTexture } from './textures.js';
import { playerNames, SHIRT_NUMBERS, DIFFICULTIES } from './data.js';

const BALL_R = 0.16;
const G = 9.81;
// 4-3-3: x = 0 own goal .. 1 opposition goal ; z = -1..1
const FORMATION = [
  { x: 0.02, z: 0, role: 'GK' },
  { x: 0.22, z: -0.68, role: 'DEF' },
  { x: 0.17, z: -0.24, role: 'DEF' },
  { x: 0.17, z: 0.24, role: 'DEF' },
  { x: 0.22, z: 0.68, role: 'DEF' },
  { x: 0.40, z: -0.38, role: 'MID' },
  { x: 0.34, z: 0, role: 'MID' },
  { x: 0.40, z: 0.38, role: 'MID' },
  { x: 0.62, z: -0.66, role: 'FWD' },
  { x: 0.67, z: 0, role: 'FWD' },
  { x: 0.62, z: 0.66, role: 'FWD' },
];

const v3 = () => new THREE.Vector3();
const tmp = v3(), tmp2 = v3();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
const dist2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

class Player {
  constructor(team, index, data, kit, name, number) {
    this.team = team;
    this.index = index;
    this.f = FORMATION[index];
    this.role = this.f.role;
    this.keeper = this.role === 'GK';
    this.name = name;
    this.number = number;
    this.pos = v3();
    this.vel = v3();
    this.facing = 0;
    this.stun = 0;
    this.kickCd = 0;
    this.tackleCd = 0;
    this.diving = 0;
    this.holdT = 0;
    const s = data.stats;
    const jitter = () => (Math.random() - 0.5) * 8;
    this.stats = {
      pac: clamp(s.pac + jitter() + (this.role === 'FWD' ? 3 : this.role === 'DEF' ? -2 : 0), 50, 99),
      sho: clamp(s.sho + jitter() + (this.role === 'FWD' ? 5 : this.role === 'DEF' ? -12 : 0), 30, 99),
      pas: clamp(s.pas + jitter() + (this.role === 'MID' ? 4 : 0), 40, 99),
      def: clamp(s.def + jitter() + (this.role === 'DEF' ? 6 : this.role === 'FWD' ? -20 : 0), 25, 99),
    };
    this.maxSpeed = 6.6 * (0.8 + this.stats.pac / 100 * 0.3);
    this.model = new PlayerModel(data, kit, { number, name: name.last, keeper: this.keeper, seed: Math.random() });
  }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
}

class Team {
  constructor(data, side, isHuman) {
    this.data = data;
    this.side = side;
    this.isHuman = isHuman;
    this.dir = side === 0 ? 1 : -1; // attacking direction along x
    this.players = [];
    this.score = 0;
    this.shots = 0;
    this.onTarget = 0;
    this.possTime = 0;
    this.opp = null;
  }
  get ownGoalX() { return -this.dir * HALF_L; }
  get oppGoalX() { return this.dir * HALF_L; }
}

export class Match {
  constructor({ scene, camera, home, away, ball, settings, audio, input, hud, world, onEnd }) {
    this.scene = scene;
    this.camera = camera;
    this.settings = settings;
    this.audio = audio;
    this.input = input;
    this.hud = hud;
    this.world = world;
    this.onEnd = onEnd;
    this.ballData = ball;
    this.diff = DIFFICULTIES[settings.difficulty] || DIFFICULTIES.normal;
    this.root = new THREE.Group();
    scene.add(this.root);

    this.teams = [new Team(home, 0, true), new Team(away, 1, false)];
    this.teams[0].opp = this.teams[1];
    this.teams[1].opp = this.teams[0];
    this.kits = [];
    for (const team of this.teams) {
      const names = playerNames(team.data.id);
      const kit = makeKitMaterials(team.data, false);
      const gkKit = makeKitMaterials(team.data, true);
      this.kits.push(kit, gkKit);
      for (let i = 0; i < 11; i++) {
        const p = new Player(team, i, team.data, i === 0 ? gkKit : kit, names[i], SHIRT_NUMBERS[i]);
        team.players.push(p);
        this.root.add(p.model.group);
      }
    }
    this.all = [...this.teams[0].players, ...this.teams[1].players];

    // ball
    this.ballMat = makeBallMaterial(ball.style);
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 40, 28), this.ballMat);
    this.ballMesh.castShadow = true;
    this.root.add(this.ballMesh);
    if (ball.glow) {
      this.ballLight = new THREE.PointLight(ball.glow, 3, 6, 2);
      this.root.add(this.ballLight);
    }
    this.ball = { pos: v3(), vel: v3(), spin: v3(), owner: null, lastTouch: null, lastKicker: null, passTarget: null, shot: false, noKeeper: 0, curve: 0 };
    this.ballQuat = new THREE.Quaternion();

    // trail
    this.trailN = 70;
    this.trailPts = [];
    if (ball.trail) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.trailN * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.trailN * 3), 3));
      this.trail = new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.trail.frustumCulled = false;
      this.root.add(this.trail);
      // thicker look: ribbon of points
      this.trailSprites = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.55, map: makeGlowTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
      this.trailSprites.frustumCulled = false;
      this.root.add(this.trailSprites);
    }

    // control indicator
    const ringGeo = new THREE.RingGeometry(0.55, 0.75, 40);
    ringGeo.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x29e3ff, transparent: true, opacity: 0.9, depthWrite: false }));
    this.ring.material.color.multiplyScalar(1.5);
    this.root.add(this.ring);
    const arrowGeo = new THREE.ConeGeometry(0.16, 0.32, 3);
    arrowGeo.rotateX(Math.PI);
    this.arrow = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0x29e3ff }));
    this.root.add(this.arrow);
    // pass/shot aim line
    this.aimLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.25), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false }));
    this.aimLine.rotation.x = -Math.PI / 2;
    this.root.add(this.aimLine);

    // confetti
    this.confetti = null;

    this.clock = 0; // match seconds (0..5400)
    this.half = 1;
    this.state = 'intro';
    this.stateT = 0;
    this.human = null;
    this.charge = -1;
    this.chargeType = null;
    this.switchCd = 0;
    this.camPos = new THREE.Vector3(0, 30, 60);
    this.camLook = new THREE.Vector3();
    this.events = [];
    this.lastBallSpeed = 0;
    this.kickoff(0);
    this.state = 'intro';
    this.stateT = 2.4;
    this.hud.banner(`${home.short}  vs  ${away.short}`, 'KICK OFF', 2.2);
    this.audio.setCrowd(0.5, 1);
    this.time = 0;
  }

  dispose() {
    this.scene.remove(this.root);
    for (const o of [this.ballMesh, this.ring, this.arrow, this.aimLine, this.trail, this.trailSprites, this.confetti && this.confetti.mesh]) {
      if (!o) continue;
      if (o !== this.trailSprites) o.geometry.dispose();
      if (o !== this.ballMesh) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    }
    for (const p of this.all) p.model.dispose();
    for (const k of this.kits) for (const m of Object.values(k)) m.dispose();
    if (this.ballMat.map) this.ballMat.map.dispose();
    if (this.ballMat.emissiveMap) this.ballMat.emissiveMap.dispose();
    this.ballMat.dispose();
  }

  // ---------------------------------------------------------------- setup
  formationPos(p, out, kickoff = false, kickTeam = null) {
    const team = p.team, dir = team.dir;
    if (kickoff) {
      const cap = team === kickTeam ? 0.475 : 0.4;
      const nx = Math.min(p.f.x * 0.78, cap);
      out.set(-dir * HALF_L + dir * nx * 105, 0, p.f.z * 26);
      return out;
    }
    const b = this.ball.pos;
    const tBall = clamp((b.x * dir + HALF_L) / 105, 0, 1);
    const poss = this.possessionTeam();
    const attacking = poss === team;
    let nx = p.f.x * 0.62 + tBall * 0.42 - 0.08 + (attacking ? 0.09 : -0.03);
    if (p.role === 'DEF') nx = Math.min(nx, attacking ? 0.62 : 0.5);
    if (p.role === 'FWD' && !attacking) nx = Math.max(nx, 0.42);
    if (attacking) {
      if (p.role === 'FWD') nx = Math.max(nx, Math.min(0.86, tBall + 0.2));
      if (p.role === 'MID') nx = Math.max(nx, Math.min(0.75, tBall + 0.04));
    }
    nx = clamp(nx, 0.06, 0.93);
    const width = attacking ? 31 : 24;
    let z = p.f.z * width + b.z * (attacking ? 0.2 : 0.35);
    z += Math.sin(this.time * 0.37 + p.index * 1.7) * 1.6;
    const x = -dir * HALF_L + dir * nx * 105 + Math.cos(this.time * 0.29 + p.index) * 1.2;
    out.set(x, 0, clamp(z, -HALF_W + 1.5, HALF_W - 1.5));
    return out;
  }

  kickoff(teamIndexWithBall) {
    const kt = this.teams[teamIndexWithBall];
    this.kickTeam = kt;
    for (const p of this.all) {
      this.formationPos(p, p.pos, true, kt);
      p.vel.set(0, 0, 0);
      p.facing = p.team.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      p.stun = 0; p.kickCd = 0; p.diving = 0;
      p.model.celebrate = false;
    }
    // kicker
    const st = kt.players[9];
    st.pos.set(-kt.dir * 0.4, 0, 0.1);
    const mate = kt.players[6];
    mate.pos.set(-kt.dir * 6, 0, -4);
    this.ball.pos.set(0, BALL_R, 0);
    this.ball.vel.set(0, 0, 0);
    this.ball.owner = st;
    this.ball.lastTouch = kt;
    this.ball.passTarget = null;
    this.ball.shot = false;
    this.state = 'kickoff';
    this.stateT = 1.4;
    if (kt.isHuman) this.setHuman(st); else this.setHuman(this.teams[0].players[9]);
    this.trailPts.length = 0;
  }

  setHuman(p) {
    if (!p || p.keeper) return;
    if (this.human !== p) {
      this.human = p;
      this.hud.setPlayer(p);
    }
  }

  possessionTeam() {
    return this.ball.owner ? this.ball.owner.team : null;
  }

  // ---------------------------------------------------------------- main loop
  update(dt) {
    dt = Math.min(dt, 1 / 30);
    this.time += dt;
    this.world.update(dt);
    const inp = this.input;

    if (inp.consume('pause')) { this.hud.pause(); return; }

    switch (this.state) {
      case 'intro':
        this.stateT -= dt;
        if (this.stateT <= 0) { this.state = 'kickoff'; this.stateT = 0.9; }
        break;
      case 'kickoff':
        this.stateT -= dt;
        if (this.stateT <= 0) {
          this.state = 'play';
          this.audio.whistle(1);
          this.audio.setCrowd(0.42, 1.5);
        }
        break;
      case 'restart':
        this.stateT -= dt;
        if (this.stateT <= 0) this.state = 'play';
        break;
      case 'goal':
        this.stateT -= dt;
        if (this.stateT <= 0) {
          if (this.clock >= 90 * 60) this.fullTime();
          else if (this.half === 1 && this.clock >= 45 * 60) this.halfTime();
          else this.kickoff(this.lastConceded);
        }
        break;
      case 'halftime':
        this.stateT -= dt;
        if (this.stateT <= 0) {
          this.half = 2;
          for (const t of this.teams) t.dir *= -1;
          this.kickoff(1);
        }
        break;
      case 'fulltime':
        break;
    }

    const playing = this.state === 'play';
    if (playing) {
      const rate = (90 * 60) / (this.settings.matchLength * 60);
      this.clock += dt * rate;
      const poss = this.possessionTeam();
      if (poss) poss.possTime += dt;
      if (this.half === 1 && this.clock >= 45 * 60) { this.clock = 45 * 60; this.halfTime(); }
      else if (this.clock >= 90 * 60) { this.clock = 90 * 60; this.fullTime(); }
    }

    const frozen = this.state === 'kickoff' || this.state === 'intro' || this.state === 'restart';
    const live = playing || frozen;
    if (live) {
      this.updateHuman(dt, frozen);
      this.updateAI(dt, frozen);
    } else if (this.state === 'goal') {
      this.updateCelebration(dt);
    } else {
      for (const p of this.all) { p.vel.multiplyScalar(0.9); }
    }
    this.integratePlayers(dt);
    this.updateBall(dt, playing);
    this.updateVisuals(dt);
    this.updateCamera(dt);
    this.hud.update(this, dt);
  }

  // ---------------------------------------------------------------- human
  inputDir(out) {
    const ax = this.input.axis();
    // camera-relative mapping: screen right = +x, screen up = -z (all cameras look from +z side)
    out.set(ax.x, 0, -ax.y);
    return out;
  }

  updateHuman(dt, frozen) {
    const inp = this.input;
    const team = this.teams[0];
    this.switchCd -= dt;
    const h = this.human;
    if (!h) return;
    const dirIn = this.inputDir(v3());
    const hasInput = dirIn.lengthSq() > 0.01;
    const owner = this.ball.owner;
    const hasBall = owner === h;

    // switch player
    if (inp.consume('switch') && !hasBall) {
      this.switchToBest(true);
    }
    // auto switch
    if (this.settings.autoSwitch && !hasBall && this.switchCd <= 0 && (!owner || owner.team !== team)) {
      const best = this.bestDefender(team);
      if (best && best !== h && dist2d(best.pos, this.ball.pos) + 9 < dist2d(h.pos, this.ball.pos) && !(this.ball.passTarget && this.ball.passTarget.team === team)) {
        this.setHuman(best);
        this.switchCd = 1.2;
      }
    }

    if (frozen) {
      h.vel.multiplyScalar(0.8);
      if (hasBall && this.state === 'restart') {
        if (inp.consume('pass')) this.humanPass(dirIn, false);
        else if (inp.consume('lob')) this.humanPass(dirIn, true);
      }
      inp.consume('shoot');
      return;
    }

    // movement
    const sprint = inp.down('sprint');
    let maxS = h.maxSpeed * (sprint ? 1.3 : 1.0) * (hasBall ? 0.92 : 1);
    if (h.stun > 0) maxS *= 0.25;
    const desired = hasInput ? dirIn.clone().normalize().multiplyScalar(maxS * Math.min(1, dirIn.length())) : v3();
    // assist: receive pass when no input
    if (!hasInput && !owner && this.ball.passTarget === h) {
      const target = this.ballIntercept(h);
      tmp.subVectors(target, h.pos).setY(0);
      if (tmp.length() > 0.4) desired.copy(tmp.normalize().multiplyScalar(h.maxSpeed));
    }
    this.steer(h, desired, dt, 30);

    // actions
    const shootDown = inp.down('shoot');
    if (hasBall) {
      if (this.charge < 0) inp.consume('shoot');
      if (inp.consume('pass')) { this.humanPass(dirIn, false); return; }
      if (inp.consume('lob')) { this.humanPass(dirIn, true); return; }
      if (shootDown) {
        if (this.charge < 0) { this.charge = 0; }
        this.charge = Math.min(1, this.charge + dt / 0.85);
        this.hud.power(this.charge);
      } else if (this.charge >= 0) {
        this.humanShoot(dirIn, this.charge);
        this.charge = -1;
        this.hud.power(-1);
      }
    } else {
      if (this.charge >= 0) { this.charge = -1; this.hud.power(-1); }
      inp.consume('pass'); inp.consume('lob');
      if (inp.consume('shoot')) this.humanTackle(dirIn);
    }
  }

  switchToBest(manual) {
    const team = this.teams[0];
    let best = null, bd = 1e9;
    const target = this.ball.owner && this.ball.owner.team === team ? null : this.ball.pos;
    if (!target) return;
    for (const p of team.players) {
      if (p.keeper || (manual && p === this.human)) continue;
      const d = dist2d(p.pos, target);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) { this.setHuman(best); this.switchCd = 1.0; }
  }

  bestDefender(team) {
    let best = null, bd = 1e9;
    for (const p of team.players) {
      if (p.keeper) continue;
      const d = dist2d(p.pos, this.ball.pos);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  humanPass(dirIn, lob) {
    const h = this.human;
    const dir = dirIn.lengthSq() > 0.01 ? dirIn.clone().normalize() : new THREE.Vector3(Math.sin(h.facing), 0, Math.cos(h.facing));
    const target = this.choosePassTarget(h, dir);
    if (target) {
      this.passTo(h, target, lob, 0.6);
    } else {
      // pass into space
      tmp.copy(h.pos).addScaledVector(dir, lob ? 25 : 14);
      this.kickTowards(h, tmp, lob ? 18 : 15, lob ? 7 : 0.5);
    }
  }

  humanShoot(dirIn, power) {
    const h = this.human;
    const team = h.team;
    const gx = team.oppGoalX;
    const distGoal = Math.hypot(gx - h.pos.x, h.pos.z);
    let aimZ;
    if (Math.abs(dirIn.z) > 0.2) aimZ = Math.sign(dirIn.z) * (GOAL_W - 0.55) * Math.min(1, Math.abs(dirIn.z) * 1.4);
    else aimZ = (Math.random() - 0.5) * 2.4;
    // finesse toward far post if shooting from wide and no vertical input
    if (Math.abs(dirIn.z) <= 0.2 && Math.abs(h.pos.z) > 8) aimZ = -Math.sign(h.pos.z) * (GOAL_W - 0.9);
    const acc = (1 - h.stats.sho / 125) * (0.6 + distGoal / 22);
    aimZ += gauss() * acc * 1.4;
    const p = Math.max(0.15, power);
    let y = 0.25 + p * p * 1.9 + (p > 0.86 ? (p - 0.86) * 9 : 0) + gauss() * acc * 0.4;
    y = Math.max(0.15, y);
    const speed = (15 + p * 19) * this.ballData.stats.power * (0.9 + h.stats.sho / 1000);
    tmp.set(gx, y, aimZ);
    this.shootAt(h, tmp, speed);
  }

  humanTackle(dirIn) {
    const h = this.human;
    if (h.tackleCd > 0 || h.stun > 0) return;
    h.tackleCd = 0.8;
    const owner = this.ball.owner;
    const d = owner ? dist2d(owner.pos, h.pos) : 99;
    h.model.slide();
    const dir = dirIn.lengthSq() > 0.01 ? dirIn.clone().normalize() : new THREE.Vector3(Math.sin(h.facing), 0, Math.cos(h.facing));
    h.vel.addScaledVector(dir, 3.5);
    if (owner && !owner.keeper && owner.team !== h.team && d < 2.4) {
      const p = clamp(0.62 + (h.stats.def - owner.stats.pas) / 200 - (d - 1) * 0.12, 0.25, 0.92);
      if (Math.random() < p) this.winTackle(h, owner);
      else { h.stun = 0.5; }
    } else if (!owner && dist2d(this.ball.pos, h.pos) < 2.2 && this.ball.pos.y < 1) {
      // poke the loose ball
      this.kickTowards(h, tmp.copy(h.pos).addScaledVector(dir, 6), 8, 0.3);
    } else {
      h.stun = 0.35;
    }
  }

  // ---------------------------------------------------------------- AI
  updateAI(dt, frozen) {
    const ball = this.ball;
    const owner = ball.owner;
    // per team: chaser
    for (const team of this.teams) {
      const hasPoss = owner && owner.team === team;
      let chaser = null, chaser2 = null;
      if (!hasPoss) {
        let bd = 1e9, bd2 = 1e9;
        const target = owner ? owner.pos : this.ballFuture(0.35);
        for (const p of team.players) {
          if (p.keeper) continue;
          const d = dist2d(p.pos, target);
          if (d < bd) { bd2 = bd; chaser2 = chaser; bd = d; chaser = p; } else if (d < bd2) { bd2 = d; chaser2 = p; }
        }
        if (ball.passTarget && ball.passTarget.team === team && !owner) chaser = ball.passTarget;
      }
      for (const p of team.players) {
        p.kickCd -= dt; p.stun -= dt; p.tackleCd -= dt; p.diving -= dt;
        if (team.isHuman && p === this.human) continue;
        if (frozen) {
          if (p === owner) { p.vel.multiplyScalar(0.8); if (this.state === 'restart' && !team.isHuman) this.restartAI(p); continue; }
          if (this.state !== 'restart') { p.vel.multiplyScalar(0.8); continue; }
        }
        if (p.keeper) { this.keeperAI(p, dt); continue; }
        if (p === owner) { this.carrierAI(p, dt); continue; }
        const desired = v3();
        if (!hasPoss && (p === chaser || (p === chaser2 && owner && this.diff.tackle > 0.9 && !team.isHuman))) {
          // press / chase
          let target;
          if (owner) {
            // goal-side approach
            tmp2.set(team.ownGoalX, 0, 0).sub(owner.pos).setY(0).normalize();
            target = tmp.copy(owner.pos).addScaledVector(tmp2, p === chaser ? 0.8 : 4);
          } else {
            target = this.ballIntercept(p);
          }
          tmp2.subVectors(target, p.pos).setY(0);
          const d = tmp2.length();
          const sp = p.maxSpeed * (team.isHuman ? 1.15 : 1.15 * this.diff.speed) * (p === chaser ? 1 : 0.8);
          if (d > 0.2) desired.copy(tmp2.normalize().multiplyScalar(Math.min(sp, d * 3)));
          // AI tackle
          if (owner && !owner.keeper && owner.team !== team && p.tackleCd <= 0 && p.stun <= 0 && dist2d(owner.pos, p.pos) < 1.7) {
            const rate = team.isHuman ? 0.45 : this.diff.tackle;
            if (Math.random() < rate * dt * 2.2) {
              p.tackleCd = 1.0;
              p.model.slide();
              const humanCarrier = owner === this.human;
              let pr = 0.42 + (p.stats.def - owner.stats.pas) / 180;
              if (humanCarrier) pr *= 0.65 + this.diff.mult * 0.25;
              if (Math.random() < pr) this.winTackle(p, owner); else p.stun = 0.7;
            }
          }
        } else {
          const target = this.formationPos(p, tmp);
          // support runs: forwards push when team in possession near box
          if (hasPoss && p.role !== 'DEF') {
            const forward = (owner.pos.x - p.pos.x) * team.dir;
            if (forward > 2 && Math.random() < 0.002) p.runT = 2 + Math.random() * 2;
          }
          if (p.runT > 0) { p.runT -= dt; target.x += team.dir * 8; }
          tmp2.subVectors(target, p.pos).setY(0);
          const d = tmp2.length();
          const urgency = d > 12 ? 1.1 : d > 4 ? 0.8 : 0.5;
          if (d > 0.6) desired.copy(tmp2.normalize().multiplyScalar(Math.min(p.maxSpeed * urgency * (team.isHuman ? 1 : this.diff.speed), d * 1.5)));
        }
        if (p.stun > 0) desired.multiplyScalar(0.2);
        this.steer(p, desired, dt, 18);
        // face ball when slow
        if (p.speed < 1) p.faceTarget = this.ball.pos;
      }
    }
  }

  restartAI(p) {
    if (this.stateT > 0.25) return;
    const team = p.team;
    if (p.keeper) {
      const t = this.choosePassTarget(p, new THREE.Vector3(team.dir, 0, 0), true);
      if (t) this.passTo(p, t, dist2d(t.pos, p.pos) > 30, 0.4);
      return;
    }
    // corners: cross into box
    if (Math.abs(p.pos.x) > HALF_L - 3) {
      let best = null, bd = 1e9;
      for (const m of team.players) {
        if (m === p || m.keeper) continue;
        const d = Math.hypot(m.pos.x - team.oppGoalX * 0.85, m.pos.z);
        if (d < bd) { bd = d; best = m; }
      }
      tmp.set(team.oppGoalX - team.dir * (7 + Math.random() * 5), 0, (Math.random() - 0.5) * 10);
      if (best) { best.pos.lerp(tmp, 0.0); this.ball.passTarget = best; }
      this.kickTowards(p, tmp, 21, 9);
      if (best) this.ball.passTarget = best;
      return;
    }
    const t = this.choosePassTarget(p, new THREE.Vector3(team.dir, 0, 0), true);
    if (t) this.passTo(p, t, false, 0.3);
  }

  carrierAI(p, dt) {
    const team = p.team;
    const gx = team.oppGoalX;
    const distGoal = Math.hypot(gx - p.pos.x, p.pos.z);
    p.thinkT = (p.thinkT || 0) - dt;
    let pressure = 99, presser = null;
    for (const o of team.opp.players) {
      const d = dist2d(o.pos, p.pos);
      if (d < pressure) { pressure = d; presser = o; }
    }
    const react = team.isHuman ? 0.3 : this.diff.react;
    if (p.thinkT <= 0) {
      p.thinkT = react + Math.random() * 0.25;
      const angleOk = Math.abs(p.pos.z) < 18 || distGoal < 13;
      if (distGoal < 28 && angleOk && (distGoal < 17 || Math.random() < 0.28 + (pressure < 3 ? 0.25 : 0))) {
        const sho = p.stats.sho;
        const acc = (1.25 - sho / 100) * (team.isHuman ? 0.8 : 1.6 - this.diff.shoot) * (0.5 + distGoal / 25);
        const z = clamp((Math.random() < 0.5 ? -1 : 1) * (GOAL_W - 0.6 - Math.random() * 1.2) + gauss() * acc * 2.5, -8, 8);
        const y = clamp(0.3 + Math.random() * 1.7 + gauss() * acc * 0.8, 0.15, 4);
        const speed = (22 + Math.random() * 8) * (0.88 + sho / 800);
        this.shootAt(p, tmp.set(gx, y, z), speed);
        return;
      }
      if ((pressure < 3.0 && Math.random() < 0.6) || (pressure < 6 && Math.random() < 0.08) || Math.random() < 0.03) {
        const t = this.choosePassTarget(p, new THREE.Vector3(team.dir, 0, 0), true);
        if (t) {
          const d = dist2d(t.pos, p.pos);
          this.passTo(p, t, d > 28 && Math.random() < 0.6, team.isHuman ? 0.6 : 1.4 - this.diff.shoot);
          return;
        }
      }
    }
    // dribble toward goal, dodge defenders sideways (never backwards)
    const desired = tmp.set(team.dir, 0, 0);
    const far = Math.abs(p.pos.x - gx) > 28;
    desired.z = far ? (p.f.z * 18 - p.pos.z) * 0.03 : (-p.pos.z / Math.max(8, distGoal)) * 0.9;
    let lateral = 0, blocked = 0;
    for (const o of team.opp.players) {
      const ahead = (o.pos.x - p.pos.x) * team.dir;
      const dz = p.pos.z - o.pos.z;
      if (ahead > -0.5 && ahead < 7 && Math.abs(dz) < 4) {
        const w = (1 - ahead / 7) * (1 - Math.abs(dz) / 4);
        lateral += (dz >= 0 ? 1 : -1) * w * 1.6;
        blocked = Math.max(blocked, w);
      }
    }
    if (Math.abs(p.pos.z) > HALF_W - 6) lateral -= Math.sign(p.pos.z) * 0.8;
    desired.z += lateral;
    desired.x *= 1 - blocked * 0.4;
    desired.setY(0).normalize();
    // heavily blocked: look for a pass sooner
    if (blocked > 0.6 && p.thinkT > 0.15) p.thinkT = 0.15;
    const sp = p.maxSpeed * (blocked > 0.5 ? 0.8 : 0.95) * (team.isHuman ? 1 : this.diff.speed);
    this.steer(p, desired.multiplyScalar(sp), dt, 14);
  }

  keeperAI(p, dt) {
    const team = p.team;
    const ball = this.ball;
    const gx = team.ownGoalX;
    const inward = team.dir;
    const desired = v3();
    let target = tmp.set(gx + inward * 1.2, 0, 0);
    const hasBall = ball.owner === p;
    if (hasBall) {
      p.holdT += dt;
      p.vel.multiplyScalar(0.85);
      if (p.holdT > 1.1) {
        p.holdT = 0;
        const t = this.choosePassTarget(p, new THREE.Vector3(team.dir, 0, 0), true);
        if (t) this.passTo(p, t, dist2d(t.pos, p.pos) > 25, 0.4);
        else this.kickTowards(p, tmp.set(0, 0, (Math.random() - 0.5) * 30), 24, 12);
      }
      return;
    }
    const toGoal = (ball.vel.x * -inward);
    const threat = !ball.owner && toGoal > 4;
    let diveTarget = null;
    if (threat) {
      const t = (gx - ball.pos.x) / ball.vel.x;
      if (t > 0 && t < 1.8) {
        const zAt = ball.pos.z + ball.vel.z * t;
        if (Math.abs(zAt) < GOAL_W + 1.5) diveTarget = { z: zAt, t };
      }
    }
    if (diveTarget) {
      target.set(gx + inward * 0.5, 0, clamp(diveTarget.z, -GOAL_W, GOAL_W));
      const lateral = target.z - p.pos.z;
      if (Math.abs(lateral) > 0.8 && diveTarget.t < 0.6 && p.diving <= 0) {
        p.diving = 0.9;
        const localX = new THREE.Vector3(Math.cos(p.facing), 0, -Math.sin(p.facing));
        p.model.dive(Math.sign(lateral * localX.z) || 1);
      }
    } else {
      const bd = dist2d(ball.pos, { x: gx, z: 0 });
      // rush loose balls in the box
      const inBox = Math.abs(ball.pos.x - gx) < 16 && Math.abs(ball.pos.z) < 20;
      if (inBox && !ball.owner && bd < 14 && ball.vel.length() < 14) {
        target = this.ballIntercept(p);
      } else if (inBox && ball.owner && ball.owner.team !== team && bd < 10) {
        target.copy(ball.owner.pos).lerp(tmp2.set(gx, 0, 0), 0.4);
      } else {
        const off = clamp(bd * 0.12, 1, 4.5);
        tmp2.set(ball.pos.x - gx, 0, ball.pos.z).normalize();
        target.set(gx + tmp2.x * off, 0, clamp(tmp2.z * off * 1.4, -GOAL_W + 0.4, GOAL_W - 0.4));
      }
    }
    tmp2.subVectors(target, p.pos).setY(0);
    const d = tmp2.length();
    const sp = (p.diving > 0 ? 9.5 : 6.2) * (team.isHuman ? 1 : 0.85 + this.diff.keeper * 0.3);
    if (d > 0.15) desired.copy(tmp2.normalize().multiplyScalar(Math.min(sp, d * 5)));
    this.steer(p, desired, dt, p.diving > 0 ? 60 : 25);
    p.faceTarget = ball.pos;
  }

  updateCelebration(dt) {
    const s = this.scorer;
    for (const p of this.all) {
      const desired = v3();
      if (s && p.team === s.team) {
        if (p === s) {
          tmp.set(s.team.oppGoalX * 0.75, 0, Math.sign(s.pos.z || 1) * (HALF_W - 3)).sub(p.pos).setY(0);
          if (tmp.length() > 1) desired.copy(tmp.normalize().multiplyScalar(7));
        } else if (!p.keeper) {
          tmp.subVectors(s.pos, p.pos).setY(0);
          if (tmp.length() > 2) desired.copy(tmp.normalize().multiplyScalar(6.5));
        }
      }
      this.steer(p, desired, dt, 10);
    }
  }

  // ---------------------------------------------------------------- helpers
  steer(p, desired, dt, accel) {
    tmp2.subVectors(desired, p.vel).setY(0);
    const max = accel * dt;
    if (tmp2.length() > max) tmp2.setLength(max);
    p.vel.add(tmp2);
  }

  ballFuture(t) {
    const b = this.ball;
    return tmp.set(b.pos.x + b.vel.x * t, 0, b.pos.z + b.vel.z * t);
  }

  ballIntercept(p) {
    // find earliest time where player can reach ball path
    const b = this.ball;
    const out = new THREE.Vector3();
    const k = 0.45;
    for (let t = 0; t <= 2.5; t += 0.1) {
      const f = (1 - Math.exp(-k * t)) / k;
      out.set(b.pos.x + b.vel.x * f, 0, b.pos.z + b.vel.z * f);
      if (dist2d(out, p.pos) <= p.maxSpeed * 1.1 * t + 0.6) return out;
    }
    return out;
  }

  choosePassTarget(p, dir, ai = false) {
    const team = p.team;
    let best = null, bestS = -1e9;
    for (const t of team.players) {
      if (t === p) continue;
      if (t.keeper && !p.keeper) { if (ai) continue; }
      tmp.subVectors(t.pos, p.pos).setY(0);
      const d = tmp.length();
      if (d < 4 || d > (ai ? 38 : 50)) continue;
      tmp.divideScalar(d);
      const align = tmp.dot(dir);
      // openness: min distance from opponents to the pass segment
      let open = 99;
      for (const o of team.opp.players) {
        tmp2.subVectors(o.pos, p.pos).setY(0);
        const proj = clamp(tmp2.dot(tmp), 0, d);
        const px = p.pos.x + tmp.x * proj - o.pos.x, pz = p.pos.z + tmp.z * proj - o.pos.z;
        open = Math.min(open, Math.hypot(px, pz));
      }
      const forward = (t.pos.x - p.pos.x) * team.dir;
      let s;
      if (ai) {
        s = forward * 0.8 + Math.min(open, 6) * 1.5 - d * 0.1 + (open < 1.5 ? -12 : 0) + (forward > 0 ? Math.min(this.spaceAhead(t), 12) * 0.4 : -4);
        if (p.keeper && t.role === 'DEF') s += 3;
        s += Math.random() * 3;
      } else {
        if (align < 0.35) continue;
        s = align * 40 - d * 0.35 + Math.min(open, 5) * 1.2;
      }
      if (s > bestS) { bestS = s; best = t; }
    }
    return best;
  }

  spaceAhead(t) {
    let m = 30;
    for (const o of t.team.opp.players) {
      const ahead = (o.pos.x - t.pos.x) * t.team.dir;
      if (ahead > 0 && Math.abs(o.pos.z - t.pos.z) < 5) m = Math.min(m, ahead);
    }
    return m;
  }

  passTo(p, t, lob, errScale = 1) {
    const d = dist2d(t.pos, p.pos);
    const speed = clamp(7 + d * 0.62, 9, 27) * Math.sqrt(this.ballData.stats.power) * (lob ? 0.85 : 1);
    const travel = d / (speed * 0.8);
    tmp.copy(t.pos).addScaledVector(t.vel, Math.min(travel, 1.4) * 0.8);
    // through ball into space for forwards
    const fwdSpace = (t.role === 'FWD' || t.role === 'MID') && !lob && this.spaceAhead(t) > 8;
    if (fwdSpace && (t.pos.x - p.pos.x) * p.team.dir > 0) {
      tmp.x += p.team.dir * 5;
      t.runT = 2.2;
    }
    const err = (1 - p.stats.pas / 110) * errScale;
    tmp.x += gauss() * err * d * 0.12;
    tmp.z += gauss() * err * d * 0.12;
    let vy = lob ? clamp(d * 0.3, 4, 12) : 0.6;
    this.kickTowards(p, tmp, speed, vy);
    this.ball.passTarget = t;
    if (p.team.isHuman) this.setHuman(t);
  }

  kickTowards(p, target, speed, vy) {
    const b = this.ball;
    tmp2.subVectors(target, b.pos).setY(0);
    if (tmp2.lengthSq() < 0.01) tmp2.set(p.team.dir, 0, 0);
    tmp2.normalize();
    if (vy > 3) {
      // lofted: solve horizontal speed so it lands near target
      const d = dist2d(target, b.pos);
      const tFlight = (2 * vy) / G;
      speed = clamp(d / tFlight / 0.92, 6, 30);
    }
    b.vel.set(tmp2.x * speed, vy, tmp2.z * speed);
    this.releaseBall(p);
    b.shot = false;
    b.curve = 0;
    this.audio.kick(Math.min(1, speed / 30));
  }

  shootAt(p, target, speed) {
    const b = this.ball;
    const dx = target.x - b.pos.x, dz = target.z - b.pos.z;
    const dh = Math.hypot(dx, dz);
    const t = dh / speed;
    const vy = (target.y - b.pos.y + 0.5 * G * t * t) / t;
    b.vel.set(dx / dh * speed, clamp(vy, 0, 14), dz / dh * speed);
    this.releaseBall(p);
    b.shot = true;
    b.passTarget = null;
    b.curve = (Math.random() - 0.5) * 2 * this.ballData.stats.curve * 6;
    // compensate curve so it still ends near target: start slightly opposite
    b.vel.z -= b.curve * t * 0.5;
    p.team.shots++;
    if (Math.abs(target.z) < GOAL_W && target.y < GOAL_H) p.team.onTarget++;
    this.audio.kick(1);
    this.audio.ooh();
    this.hud.toast(`${p.name.last} shoots!`);
  }

  releaseBall(p) {
    const b = this.ball;
    b.owner = null;
    b.lastTouch = p.team;
    b.lastKicker = p;
    b.passTarget = null;
    p.kickCd = 0.35;
    p.holdT = 0;
    p.model.kick();
    b.pos.y = Math.max(b.pos.y, BALL_R);
    b.noKeeper = 0;
  }

  winTackle(tackler, victim) {
    const b = this.ball;
    victim.stun = 0.8;
    victim.kickCd = 0.6;
    this.audio.kick(0.3);
    if (Math.random() < 0.55) {
      b.owner = tackler;
      b.lastTouch = tackler.team;
      if (tackler.team.isHuman) this.setHuman(tackler);
    } else {
      b.owner = null;
      b.lastTouch = tackler.team;
      tmp.subVectors(tackler.pos, victim.pos).setY(0).normalize();
      b.vel.set(tmp.x * 5 + (Math.random() - 0.5) * 4, 1.5, tmp.z * 5 + (Math.random() - 0.5) * 4);
      tackler.kickCd = 0.25;
    }
  }

  integratePlayers(dt) {
    // separation
    const all = this.all;
    for (let i = 0; i < all.length; i++) {
      const a = all[i];
      for (let j = i + 1; j < all.length; j++) {
        const b = all[j];
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.81 && d2 > 1e-6) {
          const d = Math.sqrt(d2), push = (0.9 - d) * 0.5;
          const nx = dx / d, nz = dz / d;
          a.pos.x -= nx * push; a.pos.z -= nz * push;
          b.pos.x += nx * push; b.pos.z += nz * push;
        }
      }
    }
    for (const p of all) {
      p.pos.addScaledVector(p.vel, dt);
      p.pos.x = clamp(p.pos.x, -HALF_L - 3, HALF_L + 3);
      p.pos.z = clamp(p.pos.z, -HALF_W - 3, HALF_W + 3);
      // facing
      let target = null;
      const sp = p.speed;
      if (sp > 0.5) target = Math.atan2(p.vel.x, p.vel.z);
      else if (p.faceTarget) target = Math.atan2(p.faceTarget.x - p.pos.x, p.faceTarget.z - p.pos.z);
      if (target != null) {
        let d = target - p.facing;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        p.facing += d * Math.min(1, dt * (sp > 4 ? 8 : 10));
      }
      p.faceTarget = null;
    }
  }

  // ---------------------------------------------------------------- ball
  updateBall(dt, playing) {
    const b = this.ball;
    const owner = b.owner;
    const prev = this._prev || (this._prev = v3());
    prev.copy(b.pos);
    if (owner) {
      const fx = Math.sin(owner.facing), fz = Math.cos(owner.facing);
      const sp = owner.speed;
      const lead = 0.55 + sp * 0.06 + Math.sin(this.time * (6 + sp)) * 0.08 * Math.min(sp / 5, 1);
      const tx = owner.pos.x + fx * lead, tz = owner.pos.z + fz * lead;
      const k = Math.min(1, dt * 18);
      b.pos.x += (tx - b.pos.x) * k;
      b.pos.z += (tz - b.pos.z) * k;
      b.pos.y = owner.keeper ? 1.1 : BALL_R;
      if (owner.keeper) { b.pos.x = owner.pos.x + fx * 0.35; b.pos.z = owner.pos.z + fz * 0.35; }
      b.vel.set((b.pos.x - prev.x) / dt, 0, (b.pos.z - prev.z) / dt);
    } else {
      // physics
      b.vel.y -= G * dt;
      if (b.curve) { b.vel.z += b.curve * dt; b.curve *= Math.exp(-dt * 0.8); }
      b.pos.addScaledVector(b.vel, dt);
      const onGround = b.pos.y <= BALL_R + 0.01;
      if (b.pos.y < BALL_R) {
        b.pos.y = BALL_R;
        if (b.vel.y < -1.2) { b.vel.y = -b.vel.y * 0.52; b.vel.x *= 0.9; b.vel.z *= 0.9; }
        else b.vel.y = 0;
      }
      const drag = onGround ? 0.45 : 0.08;
      const f = Math.exp(-drag * dt);
      b.vel.x *= f; b.vel.z *= f;
      if (onGround && Math.hypot(b.vel.x, b.vel.z) < 0.15) { b.vel.x = 0; b.vel.z = 0; }
      this.ballCollisions(prev);
      if (playing) {
        this.checkCapture();
        this.checkOut(prev);
      } else if (this.state === 'goal') {
        this.netContain();
      }
    }
    // roll rotation
    const mv = tmp2.subVectors(b.pos, prev);
    mv.y = 0;
    const l = mv.length();
    if (l > 1e-5) {
      const axis = new THREE.Vector3(mv.z, 0, -mv.x).normalize();
      const q = new THREE.Quaternion().setFromAxisAngle(axis, l / BALL_R);
      this.ballQuat.premultiply(q);
    }
  }

  ballCollisions(prev) {
    const b = this.ball;
    // posts and crossbar
    for (const side of [-1, 1]) {
      const gx = side * HALF_L;
      if (Math.abs(b.pos.x - gx) > 1) continue;
      for (const zs of [-1, 1]) {
        const dx = b.pos.x - gx, dz = b.pos.z - zs * GOAL_W;
        const d = Math.hypot(dx, dz);
        if (d < BALL_R + 0.06 && b.pos.y < GOAL_H) {
          const nx = dx / d, nz = dz / d;
          const vn = b.vel.x * nx + b.vel.z * nz;
          if (vn < 0) { b.vel.x -= 1.7 * vn * nx; b.vel.z -= 1.7 * vn * nz; this.audio.post(); this.hud.toast('OFF THE POST!'); this.audio.ooh(); }
          b.pos.x = gx + nx * (BALL_R + 0.07); b.pos.z = zs * GOAL_W + nz * (BALL_R + 0.07);
        }
      }
      // crossbar (line along z at x=gx,y=GOAL_H)
      if (Math.abs(b.pos.z) < GOAL_W) {
        const dx = b.pos.x - gx, dy = b.pos.y - GOAL_H;
        const d = Math.hypot(dx, dy);
        if (d < BALL_R + 0.06) {
          const nx = dx / d, ny = dy / d;
          const vn = b.vel.x * nx + b.vel.y * ny;
          if (vn < 0) { b.vel.x -= 1.7 * vn * nx; b.vel.y -= 1.7 * vn * ny; this.audio.post(); this.hud.toast('OFF THE BAR!'); this.audio.ooh(); }
          b.pos.x = gx + nx * (BALL_R + 0.07); b.pos.y = GOAL_H + ny * (BALL_R + 0.07);
        }
      }
    }
  }

  netContain() {
    const b = this.ball;
    const side = Math.sign(b.pos.x);
    if (Math.abs(b.pos.x) > HALF_L) {
      const back = HALF_L + GOAL_D - 0.2;
      if (Math.abs(b.pos.x) > back) { b.pos.x = side * back; b.vel.x *= -0.15; b.vel.z *= 0.5; }
      if (Math.abs(b.pos.z) > GOAL_W - 0.2) { b.pos.z = Math.sign(b.pos.z) * (GOAL_W - 0.2); b.vel.z *= -0.2; }
      if (b.pos.y > GOAL_H - 0.2) { b.pos.y = GOAL_H - 0.2; b.vel.y *= -0.2; }
    }
  }

  checkCapture() {
    const b = this.ball;
    if (b.owner) return;
    const bs = Math.hypot(b.vel.x, b.vel.z);
    let best = null, bestD = 1e9;
    for (const p of this.all) {
      if (p.kickCd > 0 || p.stun > 0.3) continue;
      const d = dist2d(p.pos, b.pos);
      if (p.keeper) {
        const inBox = Math.abs(b.pos.x - p.team.ownGoalX) < 16.5 && Math.abs(b.pos.z) < 20.2;
        if (!inBox) { if (d < 0.9 && b.pos.y < 1) { if (d < bestD) { bestD = d; best = p; } } continue; }
        const reach = p.diving > 0 ? 2.0 : 1.25;
        if (d < reach && b.pos.y < 2.6 && b.noKeeper <= 0) {
          // save attempt for fast shots
          if (b.shot && bs > 11 && b.lastTouch !== p.team) {
            const human = p.team.isHuman;
            let save = (human ? 0.6 : this.diff.keeper) + 0.25 - (bs - 15) * 0.02 - (d / reach) * 0.25;
            if (Math.random() < save) {
              if (Math.random() < 0.55 && bs < 26) { this.gainBall(p); this.hud.toast('GREAT SAVE!'); this.audio.ooh(); }
              else {
                // parry
                b.vel.x = -b.vel.x * 0.35 + p.team.dir * 3;
                b.vel.z = (Math.random() - 0.5) * 14;
                b.vel.y = 2 + Math.random() * 3;
                b.lastTouch = p.team; b.shot = false;
                p.kickCd = 0.5;
                this.hud.toast('PARRIED!');
                this.audio.ooh();
              }
              return;
            } else {
              b.noKeeper = 1; // beaten
              continue;
            }
          }
          if (d < bestD) { bestD = d; best = p; }
        }
        continue;
      }
      const reach = 0.95 * this.ballData.stats.control;
      const heightOk = b.pos.y < 1.1 || (b.pos.y < 2.1 && d < 0.6); // headers/chest
      if (d < reach && heightOk && (bs < 30 || d < 0.5)) {
        if (d < bestD) { bestD = d; best = p; }
      }
    }
    b.noKeeper -= 1 / 60;
    if (best) this.gainBall(best);
  }

  gainBall(p) {
    const b = this.ball;
    const prevTeam = b.lastTouch;
    b.owner = p;
    b.lastTouch = p.team;
    b.passTarget = null;
    b.shot = false;
    b.curve = 0;
    p.holdT = 0;
    p.thinkT = 0.15 + Math.random() * 0.2;
    if (p.team.isHuman && !p.keeper) this.setHuman(p);
    if (prevTeam && prevTeam !== p.team && p.team.isHuman === false && this.settings.autoSwitch) this.switchCd = 0;
  }

  checkOut(prev) {
    const b = this.ball;
    if (Math.abs(b.pos.x) > HALF_L + BALL_R) {
      const side = Math.sign(b.pos.x);
      // crossed goal line: interpolate z/y at crossing
      const t = (side * HALF_L - prev.x) / (b.pos.x - prev.x || 1e-6);
      const zc = prev.z + (b.pos.z - prev.z) * t, yc = prev.y + (b.pos.y - prev.y) * t;
      const attacking = this.teams.find((tm) => tm.dir === side);
      const defending = attacking.opp;
      if (Math.abs(zc) < GOAL_W - BALL_R * 0.5 && yc < GOAL_H) {
        this.goal(attacking);
        return;
      }
      if (b.lastTouch === defending) {
        this.setPiece(attacking, new THREE.Vector3(side * (HALF_L - 0.5), 0, Math.sign(b.pos.z || 1) * (HALF_W - 0.5)), 'CORNER');
      } else {
        this.setPiece(defending, new THREE.Vector3(side * (HALF_L - 5.5), 0, Math.sign(b.pos.z || 1) * 5), 'GOAL KICK', true);
      }
      if (b.shot) this.audio.ooh();
      return;
    }
    if (Math.abs(b.pos.z) > HALF_W + BALL_R) {
      const team = b.lastTouch ? b.lastTouch.opp : this.teams[0];
      this.setPiece(team, new THREE.Vector3(clamp(b.pos.x, -HALF_L + 1, HALF_L - 1), 0, Math.sign(b.pos.z) * (HALF_W - 0.3)), 'THROW IN');
    }
  }

  setPiece(team, pos, label, keeper = false) {
    const b = this.ball;
    let taker;
    if (keeper) taker = team.players[0];
    else {
      let bd = 1e9;
      for (const p of team.players) {
        if (p.keeper) continue;
        const d = dist2d(p.pos, pos);
        if (d < bd) { bd = d; taker = p; }
      }
    }
    taker.pos.copy(pos);
    taker.vel.set(0, 0, 0);
    taker.facing = Math.atan2(-pos.x * 0.3, -pos.z) ;
    if (keeper) taker.facing = team.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    // face into the field
    const fx = -pos.x * 0.15 + team.dir * 5, fz = -pos.z;
    taker.facing = Math.atan2(fx, fz);
    b.owner = taker;
    b.vel.set(0, 0, 0);
    b.pos.set(pos.x + Math.sin(taker.facing) * 0.5, BALL_R, pos.z + Math.cos(taker.facing) * 0.5);
    b.lastTouch = team;
    b.passTarget = null;
    b.shot = false;
    taker.kickCd = 0;
    taker.holdT = 0;
    // clear opponents from taker
    for (const o of team.opp.players) {
      if (dist2d(o.pos, pos) < 6) { tmp.subVectors(o.pos, pos).setY(0); if (tmp.lengthSq() < 0.01) tmp.set(1, 0, 0); o.pos.copy(pos).addScaledVector(tmp.normalize(), 6); }
    }
    if (team.isHuman && !keeper) this.setHuman(taker);
    this.state = 'restart';
    this.stateT = team.isHuman ? 0.6 : 1.1;
    this.hud.toast(label);
    this.audio.whistle(1);
  }

  goal(team) {
    team.score++;
    this.lastConceded = team.opp === this.teams[0] ? 0 : 1;
    const scorer = this.ball.lastKicker && this.ball.lastKicker.team === team ? this.ball.lastKicker : team.players[9];
    const own = this.ball.lastKicker && this.ball.lastKicker.team !== team;
    this.scorer = own ? team.players[9] : scorer;
    this.state = 'goal';
    this.stateT = 4.2;
    this.scorer.model.celebrate = true;
    const min = Math.min(90, Math.floor(this.clock / 60) + 1);
    this.events.push({ team: team.side, name: own ? `${this.ball.lastKicker.name.last} (OG)` : scorer.name.last, min });
    this.hud.banner('GOAL!', own ? `Own goal — ${this.ball.lastKicker.name.last}` : `${scorer.name.first} ${scorer.name.last}  ${min}'`, 3.6, team.data);
    this.audio.cheer(team.isHuman ? 1 : 0.6);
    this.world.crowdUniforms.uExcite.value = 1;
    this.spawnConfetti(team);
  }

  halfTime() {
    this.state = 'halftime';
    this.stateT = 3.5;
    this.audio.whistle(2, true);
    this.hud.banner('HALF TIME', `${this.teams[0].data.short} ${this.teams[0].score} - ${this.teams[1].score} ${this.teams[1].data.short}`, 3.2);
    this.ball.owner = null;
  }

  fullTime() {
    if (this.state === 'fulltime') return;
    this.state = 'fulltime';
    this.audio.whistle(3, true);
    this.ball.owner = null;
    const [h, a] = this.teams;
    const total = h.possTime + a.possTime || 1;
    setTimeout(() => this.onEnd({
      home: h.data, away: a.data, hs: h.score, as: a.score,
      events: this.events,
      stats: { possession: [Math.round(h.possTime / total * 100), Math.round(a.possTime / total * 100)], shots: [h.shots, a.shots], onTarget: [h.onTarget, a.onTarget] },
    }), 1800);
    this.hud.banner('FULL TIME', `${h.data.short} ${h.score} - ${a.score} ${a.data.short}`, 2);
  }

  spawnConfetti(team) {
    if (this.confetti) { this.root.remove(this.confetti.mesh); this.confetti.mesh.geometry.dispose(); }
    const n = 600;
    const geo = new THREE.PlaneGeometry(0.18, 0.1);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const cols = [new THREE.Color(team.data.primary), new THREE.Color(team.data.secondary), new THREE.Color('#ffffff'), new THREE.Color('#ffd700')];
    const parts = [];
    const gx = team.oppGoalX;
    for (let i = 0; i < n; i++) {
      mesh.setColorAt(i, cols[i % cols.length]);
      parts.push({
        p: new THREE.Vector3(gx + (Math.random() - 0.5) * 6, 0.5, (Math.random() - 0.5) * 10),
        v: new THREE.Vector3((Math.random() - 0.5) * 8 - team.dir * 3, 10 + Math.random() * 10, (Math.random() - 0.5) * 10),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), s: Math.random() * 10,
      });
    }
    mesh.frustumCulled = false;
    this.root.add(mesh);
    this.confetti = { mesh, parts, t: 0 };
  }

  // ---------------------------------------------------------------- visuals
  updateVisuals(dt) {
    for (const p of this.all) {
      const g = p.model.group;
      g.position.set(p.pos.x, 0, p.pos.z);
      g.rotation.y = p.facing;
      p.model.update(dt, p.speed);
    }
    const b = this.ball;
    this.ballMesh.position.copy(b.pos);
    this.ballMesh.quaternion.copy(this.ballQuat);
    if (this.ballLight) this.ballLight.position.copy(b.pos);

    // trail
    if (this.trail) {
      const speed = b.vel.length();
      const lastP = this.trailPts[0];
      if (lastP) {
        const gap = lastP.p.distanceTo(b.pos);
        const steps = Math.min(4, Math.floor(gap / 0.25));
        for (let i = 1; i <= steps; i++) this.trailPts.unshift({ p: lastP.p.clone().lerp(b.pos, i / (steps + 1)), s: speed });
      }
      this.trailPts.unshift({ p: b.pos.clone(), s: speed });
      while (this.trailPts.length > this.trailN) this.trailPts.pop();
      const pos = this.trail.geometry.attributes.position.array;
      const col = this.trail.geometry.attributes.color.array;
      const base = new THREE.Color(this.ballData.trail === 'rainbow' ? '#ffffff' : this.ballData.trail);
      for (let i = 0; i < this.trailN; i++) {
        const tp = this.trailPts[Math.min(i, this.trailPts.length - 1)] || { p: b.pos, s: 0 };
        pos[i * 3] = tp.p.x; pos[i * 3 + 1] = tp.p.y; pos[i * 3 + 2] = tp.p.z;
        const fade = (1 - i / this.trailN) * clamp((tp.s - 9) / 12, 0, 1);
        let c = base;
        if (this.ballData.trail === 'rainbow') c = tmpColor.setHSL((i / this.trailN + this.time) % 1, 1, 0.6);
        col[i * 3] = c.r * fade; col[i * 3 + 1] = c.g * fade; col[i * 3 + 2] = c.b * fade;
      }
      this.trail.geometry.attributes.position.needsUpdate = true;
      this.trail.geometry.attributes.color.needsUpdate = true;
    }

    // indicator
    const h = this.human;
    if (h && this.state !== 'goal' && this.state !== 'fulltime') {
      this.ring.visible = this.arrow.visible = true;
      this.ring.position.set(h.pos.x, 0.03, h.pos.z);
      const pulse = 1 + Math.sin(this.time * 6) * 0.06;
      this.ring.scale.setScalar(pulse);
      this.arrow.position.set(h.pos.x, 2.35 + Math.sin(this.time * 4) * 0.08, h.pos.z);
      this.arrow.rotation.y += dt * 2;
      // aim line when charging shot
      if (this.charge >= 0) {
        this.aimLine.material.opacity = 0.35;
        const gx = h.team.oppGoalX;
        const dx = gx - h.pos.x, dz = -h.pos.z;
        const len = Math.hypot(dx, dz);
        this.aimLine.scale.set(Math.min(len, 6), 1, 1);
        this.aimLine.position.set(h.pos.x + dx / len * Math.min(len, 6) / 2, 0.04, h.pos.z + dz / len * Math.min(len, 6) / 2);
        this.aimLine.rotation.set(-Math.PI / 2, 0, Math.atan2(-dz, dx));
      } else this.aimLine.material.opacity = 0;
    } else {
      this.ring.visible = this.arrow.visible = false;
      this.aimLine.material.opacity = 0;
    }

    if (this.confetti) {
      const c = this.confetti;
      c.t += dt;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < c.parts.length; i++) {
        const pt = c.parts[i];
        pt.v.y -= 6 * dt;
        pt.v.multiplyScalar(Math.exp(-1.2 * dt));
        pt.v.x += Math.sin(c.t * 3 + pt.s) * dt * 2;
        pt.p.addScaledVector(pt.v, dt);
        if (pt.p.y < 0.02) { pt.p.y = 0.02; pt.v.set(0, 0, 0); }
        pt.r.x += dt * 5; pt.r.y += dt * 3;
        q.setFromEuler(pt.r);
        m4.compose(pt.p, q, s);
        c.mesh.setMatrixAt(i, m4);
      }
      c.mesh.instanceMatrix.needsUpdate = true;
      if (c.t > 8) { this.root.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); this.confetti = null; }
    }
  }

  updateCamera(dt) {
    const mode = this.settings.camera;
    const b = this.ball.pos;
    let focus = tmp.copy(b);
    if (this.state === 'goal' && this.scorer) focus = tmp.copy(this.scorer.pos);
    const goalCam = this.state === 'goal' && this.stateT < 3.8;
    let pos, look;
    if (goalCam) {
      const s = this.scorer.pos;
      const a = this.time * 0.4;
      pos = new THREE.Vector3(s.x + Math.sin(a) * 9, 3.2, s.z + Math.cos(a) * 9);
      look = new THREE.Vector3(s.x, 1.3, s.z);
    } else if (mode === 'close') {
      pos = new THREE.Vector3(focus.x * 0.97, 8.5, focus.z * 0.6 + 16);
      look = new THREE.Vector3(focus.x, 0, focus.z * 0.85 - 1);
    } else if (mode === 'tactical') {
      pos = new THREE.Vector3(focus.x * 0.7, 52, focus.z * 0.2 + 30);
      look = new THREE.Vector3(focus.x * 0.75, 0, focus.z * 0.3 - 2);
    } else if (mode === 'stadium') {
      pos = new THREE.Vector3(focus.x * 0.55, 30, 68);
      look = new THREE.Vector3(focus.x * 0.8, 0, focus.z * 0.4);
    } else { // broadcast
      pos = new THREE.Vector3(focus.x * 0.88, 14.5, focus.z * 0.4 + 30);
      look = new THREE.Vector3(focus.x * 0.95, 0, focus.z * 0.7 - 1.5);
    }
    const k = goalCam ? Math.min(1, dt * 2) : Math.min(1, dt * 3.2);
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k * 1.2);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    const fov = goalCam ? 45 : mode === 'close' ? 50 : 42;
    if (Math.abs(this.camera.fov - fov) > 0.1) { this.camera.fov += (fov - this.camera.fov) * k; this.camera.updateProjectionMatrix(); }
  }
}
const tmpColor = new THREE.Color();
