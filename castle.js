// Generic castle rooms, the Mystery Machine toolbar, main menu and suspect board.
// Behaviour comes from the game's data: room music/arrival lines from each room's
// constructor in Scooby.exe, exits/scenes/hints/pickups from OBJECT.INI, hotspot
// gags from each hotspot's animations and their SFX_* sounds.
"use strict";
const GANG = ["FRED", "DAPHNE", "VELMA", "SHAGGY", "SCOOBY"];

function gameState() {
  const g = Game.save.game || (Game.save.game = { difficulty: 0 });
  g.visited ||= {}; g.scenes ||= {}; g.picked ||= {}; g.inv ||= []; g.flags ||= { Screaming: 1 }; g.clues ||= []; g.used ||= {};
  g.cyc ||= {};
  if (!g.crest) { const c = [1, 2, 3, 4]; for (let i = 3; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } g.crest = c; }
  if (!g.whodunit) g.whodunit = ["BRAD", "EWAN", "JESTER", "MARIA", "WIZARD"][Math.floor(Math.random() * 5)];
  return g;
}
const flag = (k, v) => { const g = gameState(); if (v === undefined) return !!g.flags[k]; g.flags[k] = v ? 1 : 0; Game.persist(); };
// "cycle" through numbered variants of a conversation on successive clicks (130A_, 130A1_, 130A2_ ...)
function cycle(key, list) { const g = gameState(); const i = (g.cyc[key] || 0) % list.length; g.cyc[key] = i + 1; Game.persist(); return list[i]; }
const pick = list => list[Math.floor(Math.random() * list.length)];
function hasItem(o) { return gameState().inv.some(i => i.obj === o); }
function addItem(o) {
  const g = gameState(), ini = INI[o] || {};
  g.had ||= {}; g.had[o] = 1;
  if (!hasItem(o)) g.inv.push({ obj: o, toolbar: ini.toolbaranim || "ANIM_TOOLBAR" + o.replace("OBJ_INV_", ""), cursor: ini.usecursor || "ANIM_CURSOR" + o.replace("OBJ_INV_", "") });
  Game.persist(); if (Game.room.toolbar) Game.room.toolbar.refreshSlots();
}
// "ever had" (0x407060): picked up at some point, whether or not it is still in the toolbar
function everHad(o) { const g = gameState(); return hasItem(o) || !!(g.had && g.had[o]) || !!g.used[o]; }
function removeItem(o) { const g = gameState(); g.inv = g.inv.filter(i => i.obj !== o); g.used[o] = 1; Game.persist(); if (Game.room.toolbar) Game.room.toolbar.refreshSlots(); }
// play a sound effect once (if it exists)
const sfx = n => { if (n && AUD[n]) Sound.play(n); };

// ---------------- Mystery Machine toolbar ----------------
// Layout from the toolbar constructor (0x406620): the van sits at the bottom edge
// (y = 479 - height); behind it trail 4 inventory slots, the magnifying glass,
// the snack box, Scrappy and the quit icon, each (width + 20) further left.
// Clicking the van drives it right to open the bar (15 px per tick) or back to x = 0.
class Toolbar {
  constructor(room) {
    this.room = room; this.open = !!Game.save.toolbarOpen; this.moving = 0; this.carry = null;
    const T = "OBJ_TOOLBAR", L = 1000;
    const mk = (anim, onClick) => {
      const i = Game.add(new Inst(T, anim, 0, 0, 0, { screen: true, clickable: true, layer: L, cursor: "ANIM_CURSORHot_Spot" }));
      i.onClick = onClick; i.toolbar = true; return i;
    };
    this.van = mk("ANIM_TOOLBARMYSTERY_MACHINE_IDLE", () => this.toggle());
    this.vanW = this.w("ANIM_TOOLBARMYSTERY_MACHINE_IDLE"); this.y = 479 - 61;
    this.slots = [0, 1, 2, 3].map(k => mk("ANIM_TOOLBARFINGERPRINT_DIM", () => this.useSlot(k)));
    this.mag = mk("ANIM_TOOLBARMAGGLASS_IDLE", () => this.goBoard());
    this.snack = mk("ANIM_TOOLBARSNACK_BOX_IDLE", () => Sound.play("Global.Snack_Box"));
    this.scrappy = mk("ANIM_TOOLBARSCRAPPY_IDLE", () => this.hint());
    this.quit = mk("ANIM_TOOLBARQUIT_GAME", () => { Sound.play("Global.Toolbar"); Game.goto("ROOM_Main_Menu"); });
    this.items = [...this.slots, this.mag, this.snack, this.scrappy, this.quit];
    let acc = 0; for (const it of this.items) { acc += this.w(it.animName) + 20; it.offset = -acc; }
    this.x = this.open ? 635 - this.vanW : 0;
    this.refreshSlots(); this.place();
    Game.chars.SCRAPPY = { talk: () => this.scrappy.setAnim("ANIM_TOOLBARSCRAPPY_TALK", "loop", 3), stopTalk: () => this.scrappy.setAnim("ANIM_TOOLBARSCRAPPY_IDLE", "hold"), tick() {} };
  }
  w(anim) { const o = D.objects.OBJ_TOOLBAR, c = o.cels[o.anims[anim].cels[0]]; return o.frames[c.frame][2]; }
  place() {
    this.van.x = this.x; this.van.y = this.y;
    for (const it of this.items) { it.x = this.x + it.offset; it.y = this.y; it.visible = it.x + 80 > 0; }
  }
  toggle() {
    if (this.moving) return;
    this.open = !this.open; Game.save.toolbarOpen = this.open; Game.persist();
    this.moving = this.open ? 1 : -1; Sound.play("Global.Toolbar");
    this.van.setAnim("ANIM_TOOLBARMYSTERY_MACHINE_ANIM", "loop", 2);
  }
  tick() {
    if (!this.moving) return;
    const target = this.open ? 635 - this.vanW : 0;
    this.x += 15 * this.moving;
    if ((this.moving > 0 && this.x >= target) || (this.moving < 0 && this.x <= target)) {
      this.x = target; this.moving = 0;
      this.van.setAnim("ANIM_TOOLBARMYSTERY_MACHINE_STOP", "once", 3, () => this.van.setAnim("ANIM_TOOLBARMYSTERY_MACHINE_IDLE", "hold"));
    }
    this.place();
  }
  refreshSlots() {
    const inv = gameState().inv;
    this.slots.forEach((s, k) => { const it = inv[k]; const a = it && D.objects.OBJ_TOOLBAR.anims[it.toolbar] ? it.toolbar : "ANIM_TOOLBARFINGERPRINT_DIM"; s.setAnim(a, "hold"); s.clickable = !!it; });
  }
  useSlot(k) {
    const it = gameState().inv[k]; if (!it) return;
    this.carry = this.carry === it ? null : it; Game.carryCursor = this.carry ? this.carry.cursor : null;
  }
  // Scrappy points you at an exit you haven't taken yet, using the hint line each exit
  // carries in OBJECT.INI (scrappyid).
  hint() {
    if (Game.inputLock > 0) return;
    const g = gameState();
    const exits = D.rooms[Game.roomName].objects.map(p => p.object).filter(o => INI[o] && INI[o].ID === "exitobject" && INI[o].scrappyid && AUD[INI[o].scrappyid]);
    const fresh = exits.filter(o => !g.visited[INI[o].destinationroom]);
    const pick = (fresh.length ? fresh : exits)[Math.floor(Math.random() * (fresh.length || exits.length))];
    Sound.play("Global.Scrappy.Help.Wiggle");
    Game.say(pick ? INI[pick].scrappyid : (Math.random() < .5 ? "Global.940_1_SCRAPPY" : "Global.940B_1_SCRAPPY"));
  }
  goBoard() { Sound.play("Global.Toolbar"); Game.save.returnRoom = Game.roomName; Game.persist(); Game.goto("ROOM_Suspect_Chooser"); }
}

// ---------------- generic castle room ----------------
class CastleRoom extends Room {
  enter() { this.setupCommon(); this.placeObjects(); if (Game.chars.JESTER && typeof Jester !== "undefined") Jester.setup(this); this.arrive(); }
  setupCommon() {
    const g = gameState(); g.room = this.name; Game.persist();
    Music.set((ROOM_META[this.name] || {}).music);
    this.chatter = 36 * (25 + Math.floor(Math.random() * 30));
    this.toolbar = new Toolbar(this);
  }
  arrive() {
    const g = gameState(), intro = (ROOM_META[this.name] || {}).intro;
    const first = !g.visited[this.name]; g.visited[this.name] = true; Game.persist();
    // coming back from a close-up, the clue board, the menu or a movie in this same room
    // isn't arriving: the room's arrival lines don't play again
    const back = !first && (this.prev === this.name || ["ROOM_Big_Head", "ROOM_Suspect_Chooser", "ROOM_Main_Menu"].includes(this.prev));
    const conv = back ? null : this.arrival ? this.arrival(this.prev, first) : (first ? intro : null);
    const after = () => { if (this.afterArrival) this.afterArrival(); if (Game.pendingAfter) { const f = Game.pendingAfter; Game.pendingAfter = null; f(); } };
    if (conv && (AUD[conv] || linesFor(conv).length)) Game.say(conv, after); else after();
  }
  placeObjects(filter = () => true) {
    const g = gameState(), seen = new Set();
    for (const p of D.rooms[this.name].objects) {
      if (!filter(p) || g.picked[p.object] || p.object === "OBJ_GHOST") continue; // ghost sightings are a later feature
      const rule = PLACEMENT[this.name] && PLACEMENT[this.name](p);
      if (rule === false) continue;
      if (this.allow && this.allow(p) === false) continue;
      const gang = p.object.match(/^OBJ_(FRED|DAPHNE|VELMA|SHAGGY|SCOOBY)_[A-Z]$/);
      if (gang) { if (seen.has(gang[1])) continue; seen.add(gang[1]); }
      const ini = INI[p.object] || {}, obj = D.objects[p.object];
      const inst = Game.add(new Inst(p.object, p.anim, p.x, p.y, p.z, { layer: ini.layer ? +ini.layer : 0 }));
      if (Object.keys(obj.anims).some(a => a.endsWith("IDLE_MASTER"))) {
        const ch = new Character(inst); if (!Game.chars[ch.name]) Game.chars[ch.name] = ch;
        if (this.customize) this.customize(inst, p); continue;
      }
      if (ini.ID === "exitobject") { inst.clickable = true; inst.cursor = ini.rolloveranim || "ANIM_CURSOREU"; inst.onClick = () => exitTo(p.object); }
      else if (ini.ID === "inventoryobject") { inst.clickable = true; inst.cursor = "ANIM_CURSOROPEN"; inst.onClick = () => this.pickup(inst, ini); }
      else if (ini.ID === "requiresobject" && ini.requiredanim && ini.requiredanim !== "ANIM_CURSOROPEN") {
        // needs an item from the toolbar: only reacts when you're carrying it
        inst.clickable = true; inst.hold(0); inst.cursor = "ANIM_CURSORHot_Spot";
        inst.gags = obj.animOrder.filter(a => obj.anims[a].cels.length > 1); inst.gagN = 0;
        inst.onClick = () => { if (Game.carryCursor === ini.requiredanim) this.gag(inst); };
      }
      else if ((ini.ID === "clickableobject" || ini.ID === "requiresobject") && obj.atlas) {
        inst.clickable = true; inst.hold(0); if (ini.requiredanim === "ANIM_CURSOROPEN") inst.cursor = "ANIM_CURSOROPEN"; inst.gags = obj.animOrder.filter(a => obj.anims[a].cels.length > 1); inst.gagN = 0;
        inst.onClick = () => this.gag(inst);
      } else if (ini.ID === "clickableobject" || ini.ID === "requiresobject") inst.clickable = false;
      if (this.customize) this.customize(inst, p);
    }
  }
  // hotspot gags: each click plays the hotspot's next animation (A, B, C...) with its SFX_ sound
  gag(inst) {
    if (inst.busy || !inst.gags.length) return;
    const anim = inst.gags[inst.gagN++ % inst.gags.length], rest = inst.animName === anim ? anim : inst.gags[0];
    inst.busy = true; const s = sfxFor(anim); if (s) Sound.play(s);
    inst.setAnim(anim, "once", 3, () => { inst.busy = false; inst.setAnim(inst.gags[0], "hold"); });
  }
  pickup(inst, ini) {
    const g = gameState(); if (g.inv.length >= 4) { Game.banner = "The toolbar is full"; Game.bannerT = Game.tickN + 72; return; }
    const after = () => {
      g.picked[inst.objName] = true; Game.persist(); Game.remove(inst); addItem(inst.objName);
      if (ini.pickupsfx && ini.pickupsfx !== "<none>" && AUD[ini.pickupsfx]) Sound.play(ini.pickupsfx);
    };
    const mv = +ini.pickupmovie; if (mv > 0) Game.playMovie(mv, after); else after();
  }
  tick() {
    if (this.onFrame && --this.frameTimer <= 0) { const f = this.onFrame; this.onFrame = null; f(); }
    if (this.afterTick) { const f = this.afterTick; this.afterTick = null; f(); return; }
    if (this.toolbar) this.toolbar.tick();
    // idle chatter (GameRoom: every 25-54 seconds someone in the gang pipes up)
    if (Game.inputLock > 0 || Game.voice || Game.video) return;
    if (--this.chatter > 0) return;
    this.chatter = 36 * (25 + Math.floor(Math.random() * 30));
    if (this.chatterLines) { const c = this.chatterLines(); if (c) { Game.say(c, null, { lock: false }); return; } }
    const here = GANG.filter(n => Game.chars[n]);
    if (!here.length) return;
    const who = here[Math.floor(Math.random() * here.length)];
    const room = this.name.replace("ROOM_", "");
    const pool = [`${room}.Idle.${who}`, `Global.Idle.${who}`, `Global.Idle2.${who}`, `Global.Idle3.${who}`, `Global.Idle4.${who}`].filter(n => AUD[n]);
    if (pool.length) Game.say(pool[Math.floor(Math.random() * pool.length)], null, { lock: false });
  }
  onAnyClick() {
    if (Game.carryCursor && this.toolbar && this.toolbar.carry) {
      const h = Game.topHit(); if (h && h.toolbar) return false;
      const item = this.toolbar.carry.obj; Game.carryCursor = null; this.toolbar.carry = null;
      if (h && this.onUse) this.onUse(h, item);
      return true;
    }
    return false;
  }
}
ROOMS.DEFAULT = CastleRoom;

// ---------------- what exists in each room (the placement filters, vtable slot 6) ----------------
// Each castle room's code in Scooby.exe decides, object by object, whether a placement record
// is created, from the story state. A rule returns false to leave the object out; anything
// else falls through to the room's own allow() and then the default. Addresses are the
// filter functions. "used" = ever had it and no longer carrying it (0x407060 && !0x4070c0).
const used = o => everHad(o) && !hasItem(o);
const jester = p => p.object.startsWith("OBJ_JESTER");
const allBalls = () => flag("RedBallFound") && flag("BlueBallFound") && flag("YellowBallFound");
// Mini-game rooms whose own code isn't rebuilt yet. On generic defaults they'd be wrong at
// best and a dead end at worst (the hedge maze's exits all lead to "<none>"), so the way in
// shows a "not rebuilt yet" note instead.
const NOT_REBUILT = new Set(["ROOM_Hedge_Maze", "ROOM_P16_Treasury", "ROOM_P31_KST", "ROOM_P30_WFR", "ROOM_Wizards_Skull", "ROOM_Brad_SPOOKY", "ROOM_Brad_SPOOKIER",
  "ROOM_Brad_SPOOKTACULAR", "ROOM_Maria", "ROOM_Maze_Map", "ROOM_Ghost_Spot", "ROOM_Options"]);
const PLACEMENT = {
  // checked, nothing conditional (or handled in the room's customize()):
  ROOM_P03_Souvenir_Shop: p => {},       // 0x417170: the bottle is a pickup until bought, then a plain sprite (story.js)
  ROOM_P08_Magic_Mirror_Room: p => {},   // 0x415060: everything always placed (HOTSPOT5 / TO_WIZARDS_SKULL as plain sprites)
  ROOM_P19_Secret_Passage2: p => {},     // 0x416d90: flame state set in story.js
  ROOM_P24_Wizards_Bedroom: p => {},     // 0x42d140: the maze map is always there until picked up
  ROOM_P06_Garden: p => {                                                    // 0x411b50
    if (p.object === "OBJ_P06_GARDEN_TRACKS") return flag("MazeEntered");
  },
  ROOM_P07_Royal_Gallery: p => {                                             // 0x4168d0
    if (p.object === "OBJ_INV_BALL_RED") return !flag("RedBallFound") && hasMet("JESTER");
    if (jester(p)) return flag("RedBallFound");
    if (p.object === "OBJ_P07_TO_P08") return used("OBJ_INV_MIRROR") || !!gameState().flags.MirrorHung;
  },
  ROOM_P10_Throne_Room: p => {                                               // 0x417c10
    if (p.object === "OBJ_P10_THRONE_ROOM_THRONE") return !used("OBJ_INV_RUBY");
    if (jester(p)) return everHad("OBJ_INV_RUBY") && !allBalls();
  },
  ROOM_P11_Room_Of_Doors: p => {                                             // 0x415f80
    if (p.object === "OBJ_P11_ROD_DINING_ROOM_DOOR") return used("OBJ_INV_DUSTER");
    if (jester(p)) return !(everHad("OBJ_INV_DUSTER") && hasItem("OBJ_INV_DUSTER"));
  },
  ROOM_P12_Dining_Room: p => {                                               // 0x40fee0
    if (p.object === "OBJ_INV_BURGER") return flag("MariaPuzzle");
  },
  ROOM_P18_Storage: p => {                                                   // 0x4179c0
    if (p.object === "OBJ_INV_ROPE") return !everHad("OBJ_INV_ROPE");
  },
  ROOM_P20_Kings_Armory_Slide: p => {                                        // 0x40ef10
    if (p.object === "OBJ_INV_DUSTER") return !everHad("OBJ_INV_DUSTER");
  },
  ROOM_P22_Well_In_Maze: p => {                                              // 0x42ca20
    if (p.object === "OBJ_INV_BALL_YELLOW") return !flag("YellowBallFound");
    if (jester(p)) return flag("YellowBallFound");
    if (p.object === "OBJ_P22_TO_P21" || p.object === "OBJ_P22_WELL_ROPE") return used("OBJ_INV_ROPE");
    if (p.object === "OBJ_P22_WELL") return !used("OBJ_INV_ROPE");
  },
  ROOM_P23_Maze_Center: p => {                                               // 0x42a280
    if (p.object === "OBJ_INV_RUSTY_SHEARS") return !everHad("OBJ_INV_RUSTY_SHEARS");
    if (p.object === "OBJ_P23_TO_P44") return !everHad("OBJ_INV_TOKENS");
  },
  ROOM_P25_Wizards_Library: p => {                                           // 0x42d600
    if (p.object === "OBJ_P25_WIZARDS_LIBRARY_UNDERLAY" || p.object === "OBJ_P25_TO_P24") return flag("SkullPuzzle");
    if (p.object === "OBJ_P25_WIZARDS_LIBRARY_SHELF") return !flag("SkullPuzzle");
  },
  ROOM_P27A_Below_Balcony_Door: p => {                                       // 0x4108c0
    if (p.object === "OBJ_INV_BALL_BLUE") return !flag("BlueBallFound");
    if (jester(p)) return flag("BlueBallFound");
  },
  ROOM_P27_Below_Balcony: p => {                                             // 0x40f380
    if (p.object === "OBJ_P27_BELOW_BALCONY_OVERLAY") return !used("OBJ_INV_SHARP_SHEARS");
    if (p.object === "OBJ_P27_TO_P26") return used("OBJ_INV_SHARP_SHEARS");
    if (p.object === "OBJ_P27_BELOW_BALCONY_BALL") return false;              // created hidden; shown by the room's click code
  },
  ROOM_P29_Princess_Bedroom: p => {                                          // 0x4155e0
    if (p.object === "OBJ_INV_SPELL_BOOK") return !everHad("OBJ_INV_SPELL_BOOK");
  },
  ROOM_P44_Fountain_Closeup: p => {                                          // 0x429cc0
    if (p.object === "OBJ_INV_TOKENS") return !everHad("OBJ_INV_TOKENS");
  },
};

// Exits: the INI's "scene" lines play the first time you take that exit, then any movie,
// while the gang turns the way OBJECT.INI says.
function exitTo(objName, over) {
  const ini = Object.assign({}, INI[objName], over || {}), g = gameState(); if (Game.inputLock > 0) return;
  const dest = ini.destinationroom;
  if (!dest || dest === "<none>" || !D.rooms[dest] || NOT_REBUILT.has(dest)) { notBuilt(dest || "That way"); return; }
  const go = () => {
    Game.inputLock++;
    const gen = Game.gen, finish = () => {
      if (gen !== Game.gen) return; Game.inputLock--;
      const mv = +ini.movie; if (mv > 0) Game.playMovie(mv, () => Game.goto(dest)); else Game.goto(dest);
    };
    exitWalk(ini, finish);
  };
  const scene = ini.scene && ini.scene !== "<none>" ? ini.scene : null;
  if (scene && !g.scenes[scene] && linesFor(scene).length) { g.scenes[scene] = true; Game.persist(); Game.say(scene, go); }
  else go();
}
// The gang leaves the room (GameRoom exit, 0x40be20 / Character state 0, 0x405190):
// each member listed in the exit's INI line plays either a turn (TURN_UR -> ANIM_FRED_ATURN_UR)
// or walks off ("UR" -> object OBJ_FRED_STARTWALK_UR_A). Everyone is timed to finish together:
// the longest animation leads, the others start when that many frames remain, and the room
// changes once the leader's last frame is up. Walking up/down moves 50 priority back/forward.
function exitWalk(ini, done) {
  const jobs = [];
  for (const k in Game.chars) {
    const ch = Game.chars[k], dir = (ini[k.toLowerCase()] || "").toUpperCase();
    if (!dir || !ch.inst || !ch.prefix) continue;
    const pose = "_" + ch.prefix.slice(-1);
    let obj = ch.inst.objName, anim;
    if (dir.startsWith("TURN")) anim = `${ch.prefix}${dir}`;
    else { obj = `OBJ_${k}_STARTWALK_${dir}${pose}`; anim = `ANIM_${k}_STARTWALK_${dir}${pose}1`; }
    const o = D.objects[obj]; if (!o || !o.anims[anim]) continue;
    jobs.push({ ch, obj, anim, dir, n: o.anims[anim].cels.length, started: false });
  }
  if (!jobs.length) { setTimeout(done, 200); return; }
  const lead = Math.max(...jobs.map(j => j.n)), gen = Game.gen;
  let t = 0; // in animation frames (3 ticks each)
  for (const j of jobs) j.ch.busy = true;
  const step = () => {
    if (gen !== Game.gen) return;
    for (const j of jobs) if (!j.started && lead - t <= j.n) {
      j.started = true; const i = j.ch.inst;
      if (i.objName !== j.obj) i.swap(j.obj);
      if (j.dir === "D") i.depth += 50; else if (j.dir === "U") i.depth -= 50;
      i.setAnim(j.anim, "once", 3);
    }
    if (++t >= lead) { Game.room.afterTick = done; return; }
    Game.room.afterTick = null; Game.room.frameTimer = 3; Game.room.onFrame = step;
  };
  Game.room.onFrame = step; Game.room.frameTimer = 0;
}
// A gang member walks into the room (Character::EndWalk, 0x405e60-0x406020): the
// OBJ_<NAME>_ENDWALK_<dir>_<pose> object plays once where they stand, drawn 50 back
// (coming in from above: U, UL, UR) or 50 forward (from below), then they're back to normal.
function walkIn(name, dir) {
  const ch = Game.chars[name]; if (!ch || !ch.inst) return;
  const i = ch.inst, pose = "_" + ch.prefix.slice(-1), obj = `OBJ_${name}_ENDWALK_${dir}${pose}`, anim = `ANIM_${name}_ENDWALK_${dir}${pose}1`;
  if (!D.objects[obj] || !D.objects[obj].anims[anim]) return;
  const home = i.objName, depth = i.depth;
  i.depth += /^U/.test(dir) ? -50 : /^D/.test(dir) ? 50 : 0;
  ch.busy = true; i.swap(obj).setAnim(anim, "once", 3, () => { i.swap(home); i.depth = depth; ch.busy = false; ch.master(); });
}
function notBuilt(what) { Game.banner = `${String(what).replace("ROOM_", "").replace(/_/g, " ")} isn't rebuilt yet`; Game.bannerT = Game.tickN + 36 * 3; }

// ---------------- Main menu (from the toolbar's quit icon) ----------------
ROOMS.ROOM_Main_Menu = class extends Room {
  enter() {
    Music.set("Track6.Music");
    const back = gameState().room;
    for (const p of D.rooms.ROOM_Main_Menu.objects) {
      const i = Game.add(new Inst(p.object, p.anim, p.x, p.y, p.z));
      if (p.object === "OBJ_MAIN_MENU_PLAY") this.button(i, () => Game.goto(back && D.rooms[back] ? back : "ROOM_P01_Drawbridge"));
      else if (p.object === "OBJ_MAIN_MENU_MYSTERY") { this.button(i, () => Game.goto("ROOM_Difficulty")); i.narr = "Main_Menu.New_Mystery_NARRATOR"; }
      else if (p.object === "OBJ_MAIN_MENU_OPTIONS") { this.button(i, () => notBuilt("Options")); i.narr = "Main_Menu.Sound_NARRATOR"; }
      else if (p.object === "OBJ_MAIN_MENU_QUIT") this.button(i, () => Game.goto("ROOM_Quit"));
    }
  }
  onHover(h, old) {
    super.onHover(h, old);
    if (h && h.narr) { if (this.v) this.v.stop(); this.v = Sound.play(h.narr); }
  }
};

// ---------------- Suspect board (magnifying glass) ----------------
ROOMS.ROOM_Suspect_Chooser = class extends Room {
  enter() {
    Music.set("Track6.Music");
    const who = { 1: "Ewan", 2: "Brad", 3: "Maria", 4: "Wizard", 5: "Chester" };
    for (const p of D.rooms.ROOM_Suspect_Chooser.objects) {
      if (p.object === "OBJ_SUSPECT_CLUE_INFO" || p.object === "OBJ_SUSPECT_FINAL_CLUE") continue;
      const i = Game.add(new Inst(p.object, p.anim, p.x, p.y, p.z));
      if (p.object === "OBJ_SUSPECT_PICTURES") {
        const n = who[p.anim.slice(-1)]; i.clickable = true; i.hold(0); i.isButton = true; i.cursor = "ANIM_CURSORHot_Spot";
        i.onClick = () => { if (Game.inputLock <= 0) Game.say(`Suspect_and_Clues.SCRAPPY_${n}_Info`, () => i.hold(0)); };
      } else if (p.object === "OBJ_SUSPECT_EXIT") {
        i.clickable = true; i.cursor = "ANIM_CURSORHot_Spot";
        i.onClick = () => Game.goto(Game.save.returnRoom && D.rooms[Game.save.returnRoom] ? Game.save.returnRoom : gameState().room);
      } else i.setAnim(p.anim, "hold");
    }
    Game.chars.SCRAPPY = { talk() {}, stopTalk() {}, tick() {} };
    Game.chars.SHAGGY = { talk() {}, stopTalk() {}, tick() {} };
    // found clues sit above the numbered tags (slot x positions from 0x424c30); clicking
    // a tag shows the clue's caption on the scroll and Scrappy explains it
    const SLOT_X = [132, 208, 300, 379, 463], g = gameState();
    this.info = null;
    g.clues.forEach((c, k) => {
      const anim = "ANIM_SUSPECT_CLUES" + c.clue;
      if (D.objects.OBJ_SUSPECT_CLUES.anims[anim]) Game.add(new Inst("OBJ_SUSPECT_CLUES", anim, SLOT_X[k], 291, 50, { depth: 1e5 })).hold(0);
      const h = Game.add(new Inst("OBJ_SUSPECT_CLUES_HOTSPOT", "ANIM_SUSPECT_CLUES_HOTSPOT" + (k + 1), 0, 0, 60, { clickable: true, cursor: "ANIM_CURSOROPEN" }));
      h.onClick = () => this.explain(c.clue);
    });
    const fresh = Game.save.newClue; Game.save.newClue = null; Game.persist();
    if (fresh) this.explain(fresh);
    else if (!Game.save.boardIntro) { Game.save.boardIntro = true; Game.persist(); Game.say("Suspect_and_Clues.SHAGGY_Introduce_Screen"); }
  }
  explain(clue) {
    if (Game.inputLock > 0) return;
    if (this.info) Game.remove(this.info);
    const a = "ANIM_SUSPECT_CLUE_INFO" + clue;
    if (D.objects.OBJ_SUSPECT_CLUE_INFO.anims[a]) { this.info = Game.add(new Inst("OBJ_SUSPECT_CLUE_INFO", a, 0, 0, 70, { depth: 1e5 })); this.info.hold(0); }
    Game.say("Global.Scrappy.Clue." + clue);
  }
  onHover(h, old) { if (old && old.isButton) old.hold(0); if (h && h.isButton) h.hold(1); }
  onPress() {} onRelease() {}
};
