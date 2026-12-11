// Scooby-Doo! Phantom of the Knight — browser engine (rebuild of the TerraGlyph engine)
// Timing reverse-engineered from Scooby.exe: the game logic runs at 36 ticks/second,
// sprite animations default to 3 ticks per frame (12 fps).
"use strict";
const TICK_HZ = 36, TICK_MS = 1000 / TICK_HZ, W = 640, H = 480;
const D = window.GAMEDATA, AUD = window.AUDIO, INI = window.OBJINI;

// ---------- images ----------
const IMG = {};
function loadImage(src) {
  if (IMG[src]) return IMG[src];
  const im = new Image(); im.src = src; IMG[src] = im; return im;
}
function preloadAll() {
  const list = [];
  for (const rn in D.rooms) list.push(loadImage(`assets/room/${rn}.webp`));
  for (const on in D.objects) if (D.objects[on].atlas) list.push(loadImage(D.objects[on].atlas));
  return Promise.all(list.map(im => im.complete ? 1 : new Promise(r => { im.onload = im.onerror = r; })));
}

// ---------- sound ----------
// Files live in assets/audio/<cat>/<name>.ogg. If a file is missing the engine waits out
// the line's real length (from the archive index) so the game logic still flows.
const Sound = {
  vol: { music: 0.6, sfx: 0.9, voice: 1.0 }, music: null, musicName: null, playing: new Set(),
  play(name, { loop = false, onEnd = null } = {}) {
    const meta = AUD[name];
    const h = { name, done: false, el: null, timer: null, onEnd };
    const finish = () => { if (h.done) return; h.done = true; this.playing.delete(h); clearTimeout(h.timer); if (h.onEnd) h.onEnd(); };
    h.finish = finish;
    h.stop = () => { h.onEnd = null; if (h.el) { h.el.pause(); } finish(); };
    this.playing.add(h);
    if (!meta) { console.warn("unknown sound", name); h.timer = setTimeout(finish, 10); return h; }
    const el = new Audio(`assets/audio/${meta.cat}/${encodeURIComponent(name)}.ogg`);
    el.volume = this.vol[meta.cat] ?? 1; el.loop = loop; h.el = el;
    el.onended = finish;
    el.onerror = () => { if (!loop) h.timer = setTimeout(finish, meta.dur * 1000); };
    el.play().catch(() => { if (!loop) h.timer = setTimeout(finish, meta.dur * 1000); });
    return h;
  },
  playMusic(name) {
    if (this.musicName === name) return;
    this.stopMusic(); this.musicName = name; if (name) this.music = this.play(name, { loop: true });
  },
  stopMusic() { if (this.music) this.music.stop(); this.music = null; this.musicName = null; },
  stopAll() { for (const h of [...this.playing]) if (h !== this.music) h.stop(); },
};

// voice lines grouped by prefix, e.g. "Drawbridge.100A_" -> [..._1_FRED, ..._2_DAPHNE]
function linesFor(prefix) {
  return Object.keys(AUD).filter(n => n.startsWith(prefix) && AUD[n].cat === "voice")
    .map(n => ({ n, k: parseInt(n.slice(prefix.length), 10) || 0, who: n.split("_").pop() }))
    .sort((a, b) => a.k - b.k);
}

// ---------- instances ----------
class Inst {
  constructor(objName, anim, x = 0, y = 0, z = 0, o = {}) {
    this.objName = objName; this.obj = D.objects[objName]; this.x = x; this.y = y; this.z = z;
    this.visible = o.visible ?? true; this.screen = o.screen ?? false; this.clickable = o.clickable ?? false;
    this.cursor = o.cursor ?? null; this.tag = o.tag ?? objName; this.onClick = o.onClick ?? null;
    this.hidden = o.hidden ?? false; // drawn as hit region only
    this.img = this.obj.atlas ? loadImage(this.obj.atlas) : null;
    this.setAnim(anim || this.obj.animOrder[0], o.mode ?? "loop", o.tpf ?? 3);
    // draw order: scene objects are layered by the bottom edge of their starting frame
    // (a fixed depth, so the drawbridge stays behind the flags even once lowered)
    const c0 = this.cel(); this.layer = o.layer ?? 0;
    this.depth = o.depth ?? (this.screen || !c0 ? z : this.y + c0.dy + this.obj.frames[c0.frame][3]);
  }
  setAnim(name, mode = "loop", tpf = 3, onEnd = null, start = 0) {
    const a = this.obj.anims[name];
    if (!a) { console.warn("missing anim", this.objName, name); return this; }
    this.animName = name; this.anim = a; this.mode = mode; this.tpf = tpf; this.onEnd = onEnd; this.t = 0;
    this.frame = mode === "reverse" ? a.cels.length - 1 : Math.min(start, a.cels.length - 1);
    this.ended = false; return this;
  }
  // switch to another object at the same spot (Character walk-offs use separate objects)
  swap(objName) { this.objName = objName; this.obj = D.objects[objName]; this.img = this.obj.atlas ? loadImage(this.obj.atlas) : null; return this; }
  hold(i) { this.mode = "hold"; this.frame = Math.min(i, this.anim.cels.length - 1); return this; }
  tick() {
    if (this.mode === "hold" || this.ended) return;
    const n = this.anim.cels.length; if (n <= 1 && this.mode === "loop") return;
    if (++this.t < this.tpf) return; this.t = 0;
    if (this.mode === "loop") this.frame = (this.frame + 1) % n;
    else if (this.mode === "once") { if (this.frame < n - 1) this.frame++; else this.end(); }
    else if (this.mode === "reverse") { if (this.frame > 0) this.frame--; else this.end(); }
  }
  end() { this.ended = true; const f = this.onEnd; this.onEnd = null; if (f) f(this); }
  cel() { const c = this.anim.cels[this.frame]; return c == null ? null : this.obj.cels[c]; }
  draw(ctx, camX) {
    if (!this.visible || this.hidden || !this.img) return;
    const c = this.cel(); if (!c) return;
    const [fx, fy, fw, fh] = this.obj.frames[c.frame];
    const ox = this.screen ? 0 : camX;
    ctx.drawImage(this.img, fx, fy, fw, fh, Math.round(this.x + c.dx + ox), Math.round(this.y + c.dy), fw, fh);
  }
  hit(mx, my, camX) {
    if (!this.visible || !this.clickable) return false;
    const px = mx - (this.screen ? 0 : camX) - this.x, py = my - this.y;
    const pi = this.anim.polys[this.frame] ?? this.anim.polys.find(p => p != null);
    if (pi != null && this.obj.polys[pi]) return pointInPoly(px, py, this.obj.polys[pi].points);
    const c = this.cel(); if (!c) return false;
    const [, , fw, fh] = this.obj.frames[c.frame];
    return px >= c.dx && py >= c.dy && px < c.dx + fw && py < c.dy + fh;
  }
}
function sfxFor(anim) { const n = "SFX_" + anim.replace(/^ANIM_/, ""); return AUD[n] ? n : null; }
function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ---------- characters (idle / talk behaviour) ----------
// Works for the gang (ANIM_FRED_AIDLE_MASTER...) and the suspects (ANIM_JANEIDLE_MASTER...):
// the prefix is whatever comes before IDLE_MASTER.
class Character {
  constructor(inst) {
    this.inst = inst; this.name = inst.objName.split("_")[1];
    const master = Object.keys(inst.obj.anims).find(a => a.endsWith("IDLE_MASTER"));
    this.prefix = master.slice(0, -"IDLE_MASTER".length);
    // at rest a character always returns to its IDLE_MASTER pose (Character state 6, 0x405190);
    // a room that wants another resting pose (Ewan stirring) sets ch.rest itself
    this.rest = master;
    this.talking = false; this.busy = false; this.idleTimer = 36 * (3 + Math.random() * 6); this.master();
  }
  a(s) { return this.prefix + s; }
  has(s) { return !!this.inst.obj.anims[this.a(s)]; }
  master() { this.inst.setAnim(this.rest, "loop", 3); }
  talk() { this.talking = true; if (this.has("TALKS")) this.inst.setAnim(this.a("TALKS"), "loop", 3); }
  stopTalk() { this.talking = false; this.master(); }
  // lip-sync: hold the TALKS frame for this mouth shape (0 = closed)
  mouth(v) { const a = this.a("TALKS"); if (!this.has("TALKS")) return; if (this.inst.animName !== a) this.inst.setAnim(a, "hold"); this.inst.hold(Math.min(v, this.inst.anim.cels.length - 1)); }
  play(s, done) { if (!this.has(s)) { done && done(); return; } this.busy = true; this.inst.setAnim(this.a(s), "once", 3, () => { this.busy = false; this.master(); done && done(); }); }
  tick() {
    if (this.talking || this.busy || this.noIdle || !this.inst.visible) return;
    if (--this.idleTimer > 0) return;
    this.idleTimer = 36 * (4 + Math.random() * 7);
    const pool = ["BLINK", "BLINK", "IDLE_P1", "IDLE_P2", "IDLE_S1"].filter(s => this.has(s));
    if (pool.length) this.play(pool[Math.floor(Math.random() * pool.length)]);
  }
}

// music: a track name, or a group number ("1") which steps to the group's next track
// each time you arrive from somewhere playing different music (GameRoom::SetMusic)
const Music = {
  group: null, counters: {},
  set(spec) {
    if (!spec) return;
    if (/^\d+$/.test(spec)) {
      if (this.group === spec && (Sound.musicName || "").startsWith(`Group${spec}_`)) return;
      this.group = spec; let k = (this.counters[spec] || 0) + 1;
      if (!AUD[`Group${spec}_${k}.Music`]) k = 1;
      this.counters[spec] = k; Sound.playMusic(`Group${spec}_${k}.Music`);
    } else { this.group = null; Sound.playMusic(spec); }
  },
};

// ---------- engine ----------
const Game = {
  canvas: null, ctx: null, room: null, roomName: null, insts: [], camX: 0, mouse: { x: -100, y: -100, down: false },
  cursor: null, chars: {}, inputLock: 0, tickN: 0, keys: [], video: null, save: null,
  init() {
    this.canvas = document.getElementById("screen"); this.ctx = this.canvas.getContext("2d");
    this.ctx.imageSmoothingEnabled = false;
    this.cursor = new Inst("OBJ_CURSOR", "ANIM_CURSORARROW", 0, 0, 1e9, { screen: true });
    this.save = JSON.parse(localStorage.getItem("scooby_potk") || "{}");
    const pos = e => { const r = this.canvas.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
    this.canvas.addEventListener("mousemove", e => { [this.mouse.x, this.mouse.y] = pos(e); });
    this.canvas.addEventListener("mouseleave", () => { this.mouse.x = this.mouse.y = -100; });
    this.canvas.addEventListener("mousedown", e => { [this.mouse.x, this.mouse.y] = pos(e); this.mouse.down = true; this.press(); });
    window.addEventListener("mouseup", () => { if (this.mouse.down) { this.mouse.down = false; this.release(); } });
    window.addEventListener("keydown", e => { if (e.key === "Backspace" || e.key === " ") e.preventDefault(); if (this.video) { this.skipVideo(); return; } if (this.room && this.room.onKey) this.room.onKey(e); });
    let last = performance.now(), acc = 0;
    const frame = now => {
      acc += Math.min(250, now - last); last = now;
      while (acc >= TICK_MS) { this.tick(); acc -= TICK_MS; }
      this.draw(); requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  },
  persist() { localStorage.setItem("scooby_potk", JSON.stringify(this.save)); },
  goto(roomName, from) {
    if (this.room && this.room.leave) this.room.leave();
    if (this.video) { const v = document.getElementById("movie"); v.onended = v.onerror = null; v.pause(); v.removeAttribute("src"); v.load(); v.style.display = "none"; this.video = null; }
    Sound.stopAll(); this.inputLock = 0; this.gen = (this.gen || 0) + 1; this.voice = null; this.lip = null;
    const prev = this.roomName; this.roomName = roomName; this.carryCursor = null; this.insts = []; this.chars = {}; this.camX = 0; this.hover = null; this.pressed = null;
    const R = ROOMS[roomName] || ROOMS.DEFAULT;
    this.room = new R(roomName, prev ?? from);
    this.bg = loadImage(`assets/room/${roomName}.webp`);
    this.room.enter();
    console.log("Entered Room", roomName);
  },
  add(inst) { this.insts.push(inst); return inst; },
  remove(inst) { this.insts = this.insts.filter(i => i !== inst); },
  placed(objName, anim) { return this.insts.filter(i => i.objName === objName && (!anim || i.animName === anim)); },
  // place every object listed in the room's placement data
  placeAll(filter = () => true, opts = () => ({})) {
    for (const p of D.rooms[this.roomName].objects) {
      if (!filter(p)) continue;
      const ini = INI[p.object] || {};
      const o = Object.assign({ clickable: ini.ID === "exitobject" || ini.ID === "clickableobject", cursor: ini.rolloveranim || null,
        layer: ini.layer != null && ini.layer !== "" ? +ini.layer : 0 }, opts(p));
      const inst = this.add(new Inst(p.object, p.anim, p.x, p.y, p.z, o));
      if (Object.keys(inst.obj.anims).some(a => a.endsWith("IDLE_MASTER"))) {
        const ch = new Character(inst); if (!this.chars[ch.name]) this.chars[ch.name] = ch; inst.character = ch;
      }
    }
  },
  // play a conversation: all voice lines with this prefix, speaker animates TALKS while speaking
  say(prefix, done, { lock = true } = {}) {
    const lines = AUD[prefix] ? [{ n: prefix, who: (prefix.match(/([A-Z]+)$/) || [, ""])[1] }] : linesFor(prefix);
    if (!lines.length) { console.warn("no lines", prefix); done && done(); return; }
    if (lock) this.inputLock++;
    let i = 0; const gen = this.gen;
    const next = () => {
      if (gen !== this.gen) return;
      if (i >= lines.length) { if (lock) this.inputLock--; done && done(); return; }
      const L = lines[i++], ch = this.chars[L.who];
      // the line's own lip-sync track (from its VOICE.DAT header) drives the speaker's mouth,
      // frame by frame (0 = closed): during the crickets after the Jester's joke Daphne is on
      // screen with her mouth shut. Lines without a track fall back to the looping TALKS animation.
      const track = (window.LIPSYNC || {})[L.n];
      if (ch) ch.talk();
      this.voice = Sound.play(L.n, { onEnd: () => { if (ch) ch.stopTalk(); this.voice = null; this.lip = null; next(); } });
      this.lip = ch && track && ch.mouth ? { ch, fps: track[0], v: track[1], h: this.voice, t0: this.tickN } : null;
    };
    next();
  },
  playMovie(num, done) {
    const v = document.getElementById("movie");
    const file = `assets/movies/BK${String(num).padStart(3, "0")}.mp4`;
    Sound.stopAll(); const mus = Sound.musicName; Sound.stopMusic();
    this.video = { done: () => { v.pause(); v.removeAttribute("src"); v.load(); v.style.display = "none"; this.video = null; done && done(); } };
    v.style.display = "block"; v.src = file;
    v.onended = () => this.video && this.video.done();
    v.onerror = () => this.video && this.video.done();
    v.play().catch(() => this.video && this.video.done());
  },
  skipVideo() { if (this.video) this.video.done(); },
  topHit() {
    if (this.inputLock > 0 || this.video) return null;
    const list = this.insts.filter(i => i.clickable && i.visible).sort((a, b) => b.layer - a.layer || b.depth - a.depth || b.z - a.z);
    return list.find(i => i.hit(this.mouse.x, this.mouse.y, this.camX)) || null;
  },
  press() {
    if (this.video) { this.skipVideo(); return; }
    if (this.room.onAnyClick && this.room.onAnyClick()) return;
    const h = this.topHit(); this.pressed = h;
    if (h && this.room.onPress) this.room.onPress(h);
  },
  release() {
    const h = this.topHit(); const p = this.pressed; this.pressed = null;
    if (p && this.room.onRelease) this.room.onRelease(p, h === p);
    if (h && h === p) { if (h.onClick) h.onClick(h); else if (this.room.onClick) this.room.onClick(h); }
  },
  tick() {
    this.tickN++;
    if (this.room.tick) this.room.tick();
    if (this.lip) {
      const L = this.lip, t = L.h.el && L.h.el.currentTime > 0 ? L.h.el.currentTime : (this.tickN - L.t0) / TICK_HZ;
      L.ch.mouth(+L.v[Math.min(L.v.length - 1, Math.floor(t * L.fps))] || 0);
    }
    for (const i of this.insts) i.tick();
    for (const k in this.chars) this.chars[k].tick();
    const h = this.topHit();
    if (h !== this.hover) { if (this.room.onHover) this.room.onHover(h, this.hover); this.hover = h; }
    const want = this.carryCursor && this.carryCursor !== "<none>" ? this.carryCursor : this.inputLock > 0 ? "ANIM_CURSORARROW" : (h && h.cursor) || (h ? "ANIM_CURSORHot_Spot" : "ANIM_CURSORARROW");
    if (this.cursor.animName !== want) this.cursor.setAnim(want, "loop", 3);
    this.cursor.tick();
  },
  draw() {
    const c = this.ctx; c.fillStyle = "#000"; c.fillRect(0, 0, W, H);
    if (this.bg && this.bg.complete) {
      if (this.room.drawBg) this.room.drawBg(c); else c.drawImage(this.bg, this.camX, 0);
    }
    for (const i of [...this.insts].sort((a, b) => a.layer - b.layer || a.depth - b.depth || a.z - b.z)) i.draw(c, this.camX);
    if (this.room.drawOver) this.room.drawOver(c);
    if (this.banner && this.tickN < this.bannerT) {
      c.fillStyle = "rgba(0,0,0,0.7)"; c.fillRect(0, 8, W, 30); c.fillStyle = "#fff"; c.font = "15px sans-serif";
      c.textAlign = "center"; c.fillText(this.banner, W / 2, 28); c.textAlign = "start";
    }
    if (this.mouse.x >= 0 && !this.video) { this.cursor.x = this.mouse.x; this.cursor.y = this.mouse.y; this.cursor.draw(c, 0); }
  },
};
