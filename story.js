// Story layer: clues, close-up conversations, the Jester's ball quest and the
// early-game rooms, each translated from its room code in Scooby.exe.
"use strict";

// ---------------- clues (GameState::AwardClue, 0x4305c0 / 0x430f00) ----------------
const SUSPECTS = ["BRAD", "EWAN", "JESTER", "MARIA", "WIZARD"];
const REAL_CLUES = {
  BRAD: ["BRAD_COUPON", "BRAD_GLOVE", "BRAD_OIL", "BRAD_COAT", "BRAD_SHEATH"],
  EWAN: ["EWAN_COUPON", "EWAN_BELLOWS", "EWAN_K", "EWAN_FILM", "EWAN_SPOON"],
  JESTER: ["JESTER_COUPON", "JESTER_SIGN", "JESTER_BOOK", "JESTER_MAKEUP", "JESTER_BELL"],
  MARIA: ["MARIA_LICENSE", "MARIA_COUPON", "MARIA_KEYS", "MARIA_BOOTS", "MARIA_BOW"],
  WIZARD: ["WIZARD_SMOKEBOMBS", "WIZARD_COUPON", "WIZARD_SCROLL", "WIZARD_BOOK", "WIZARD_WAND"],
};
const RED_HERRINGS = ["RH_BRAD_SCHEDULE", "RH_BRAD_HELMET", "RH_EWAN_PAN", "RH_EWAN_SPATULA", "RH_JESTER_CLOTH",
  "RH_JESTER_TAP_SHOES", "RH_MARIA_BOOK", "RH_MARIA_MUFFLER", "RH_WIZARD_POTION", "RH_WIZARD_TESTTUBE"];
// a red herring points at an innocent suspect who is neither the culprit nor the giver
function redHerring(giver) {
  const g = gameState(), c = SUSPECTS.indexOf(g.whodunit), gv = SUSPECTS.indexOf(giver);
  let k; do { k = Math.floor(Math.random() * 5); } while (k === c || k === gv);
  return RED_HERRINGS[k * 2 + Math.floor(Math.random() * 2)];
}
// the culprit always lies; an innocent suspect gives one of the culprit's first three
// clues until those are found, then one of the last two
function awardClue(giver) {
  const g = gameState(); if (g.clues.some(c => c.owner === giver) || g.clues.length >= 5) return null;
  const have = c => g.clues.some(x => x.clue === c);
  let clue = null;
  for (let tries = 0; tries < 8 && (!clue || have(clue)); tries++) {
    if (giver === g.whodunit) clue = redHerring(giver);
    else {
      const real = REAL_CLUES[g.whodunit];
      clue = real.slice(0, 3).every(have) ? real[3 + Math.floor(Math.random() * 2)] : real[Math.floor(Math.random() * 3)];
    }
  }
  g.clues.push({ clue, owner: giver }); Game.persist(); return clue;
}

// ---------------- action sequences ----------------
// e.g. OBJ_FRED_P03_GET_WATER_BOTTLE: the character is swapped for a one-off animation
// object anchored at the same spot (same feet position as the idle sprite).
function act(who, objName, sound, done) {
  const ch = Game.chars[who], o = D.objects[objName];
  if (!ch || !o) { done && done(); return; }
  const anim = o.animOrder.find(a => /1$/.test(a)) || o.animOrder[0];
  ch.inst.visible = false; ch.busy = true; Game.inputLock++;
  const a = Game.add(new Inst(objName, anim, ch.inst.x, ch.inst.y, ch.inst.z, { depth: ch.inst.depth }));
  sfx(sound);
  a.setAnim(anim, "once", 3, () => { Game.remove(a); ch.inst.visible = true; ch.busy = false; ch.master(); Game.inputLock--; done && done(); });
}

// ---------------- close-up conversations (ROOM_Big_Head, 0x403180) ----------------
// A background (OBJ_BIG_HEAD_BG_*, with an animation per gang member who talks in it)
// plus the suspect's big body and talking mouth.
function bigHead(bg, conv, then, back) {
  Game.save.bigHead = { bg, conv, back: back || Game.roomName }; Game.persist();
  Game.pendingAfter = then || null; Game.goto("ROOM_Big_Head");
}
ROOMS.ROOM_Big_Head = class extends Room {
  drawBg(c) { c.fillStyle = "#000"; c.fillRect(0, 0, W, H); }
  enter() {
    const p = Game.save.bigHead || {}, after = Game.pendingAfter; Game.pendingAfter = null;
    const bgObj = "OBJ_" + p.bg, bo = D.objects[bgObj];
    const rest = bo ? (bo.animOrder.find(a => a.endsWith("DEFAULT")) || bo.animOrder[0]) : null;
    this.bg = bo ? Game.add(new Inst(bgObj, rest, 0, 0, 0, { depth: 0 })) : null;
    if (this.bg) this.bg.hold(0);
    const lines = AUD[p.conv] ? [{ who: p.conv.match(/([A-Z]+)$/)[1] }] : linesFor(p.conv);
    const who = [...new Set(lines.map(l => l.who))].filter(w => w !== "NARRATOR" && D.objects[`OBJ_${w}_BIG_BODY`]);
    // one big body + mouth per speaker; the suspect stays on screen between lines,
    // a gang member appears (with their own background angle) only while talking
    const figs = {};
    for (const w of who) {
      const body = Game.add(new Inst(`OBJ_${w}_BIG_BODY`, `ANIM_${w}_BIG_BODYA`, 0, 0, 1, { depth: 1 })); body.hold(0);
      const mouth = Game.add(new Inst(`OBJ_${w}_BIG_MOUTH`, `ANIM_${w}_BIG_MOUTHTALKS`, 0, 0, 2, { depth: 2 })); mouth.hold(0);
      figs[w] = { body, mouth, gang: GANG.includes(w) };
    }
    const suspect = who.find(w => !GANG.includes(w));
    const show = w => { for (const k in figs) { const v = k === w || (!figs[w] || !figs[w].gang ? k === suspect : false); figs[k].body.visible = figs[k].mouth.visible = v; } };
    show(suspect);
    for (const w of who) {
      const bgA = bo && bo.anims[`ANIM_${p.bg}${w}`] ? `ANIM_${p.bg}${w}` : rest;
      Game.chars[w] = {
        talk: () => { show(w); if (this.bg) this.bg.setAnim(bgA, "hold"); figs[w].mouth.setAnim(figs[w].mouth.animName, "loop", 3); },
        stopTalk: () => { figs[w].mouth.hold(0); show(suspect); if (this.bg) this.bg.setAnim(rest, "hold"); },
        mouth: v => figs[w].mouth.hold(Math.min(v, figs[w].mouth.anim.cels.length - 1)),
        tick() {},
      };
    }
    Game.say(p.conv, () => { Game.pendingAfter = after; Game.goto(p.back); });
  }
};

// ---------------- the Jester (0x4122e0 / 0x412b80) ----------------
// He follows the gang around the castle. Each ball he's given (red from the Royal
// Gallery, blue from below the balcony, yellow from the well) sets him juggling and
// reciting the four crest symbols in this game's order (220D1-4: one line per symbol);
// once you've read the garden plaque, Velma repeats them (220E1-4). With all three
// balls he hands over his clue.
const BALLS = [["RED", "RedBallFound", "RedBallTaken"], ["BLUE", "BlueBallFound", "BlueBallTaken"], ["YELLOW", "YellowBallFound", "YellowBallTaken"]];
const Jester = {
  setup(room) {
    const ch = Game.chars.JESTER; if (!ch) return;
    ch.inst.clickable = true; ch.inst.cursor = "ANIM_CURSORHot_Spot"; ch.inst.onClick = () => this.click(room);
    // take any ball found since he last saw the gang
    const queue = BALLS.filter(([, f, t]) => flag(f) && !flag(t));
    if (!queue.length) return;
    room.afterArrival = () => {
      const next = () => {
        const b = queue.shift(); if (!b) { this.afterBalls(room); return; }
        flag(b[2], 1); ch.play("TAKES_" + b[0], next);
      };
      next();
    };
  },
  anyBall() { return BALLS.some(([, f]) => flag(f)); },
  allBalls() { return BALLS.every(([, , t]) => flag(t)); },
  recite(done) {
    const g = gameState(), seq = ["Souvenir_Shop_Room.220D_", ...g.crest.map(n => `Souvenir_Shop_Room.220D${n}_`)];
    if (flag("PlaqueSeen")) seq.push("Souvenir_Shop_Room.220E_", ...g.crest.map(n => `Souvenir_Shop_Room.220E${n}_`), "Souvenir_Shop_Room.220E5_", "Souvenir_Shop_Room.220E6_");
    const ch = Game.chars.JESTER;
    if (ch && ch.has("JUGGLES_BLUE_RED_YELLOW")) {
      const have = BALLS.filter(([, , t]) => flag(t)).map(b => b[0]);
      const j = "JUGGLES_" + (have.length ? have.join("_").replace("RED_BLUE", "BLUE_RED").replace("RED_YELLOW", "RED_YELLOW") : "RED");
      if (ch.has(j)) { ch.busy = true; ch.inst.setAnim(ch.a(j), "loop", 3); }
    }
    const run = () => { const c = seq.shift(); if (!c) { if (ch) { ch.busy = false; ch.master(); } done && done(); return; } Game.say(c, run); };
    run();
  },
  afterBalls(room) {
    if (this.allBalls() && !gameState().clues.some(c => c.owner === "JESTER")) this.giveClue();
    else if (!flag("CrestPuzzle")) this.recite();
  },
  giveClue() {
    const ch = Game.chars.JESTER;
    Game.say("Global.Jester.Clue_", () => ch.play("GIVES", () => showClue("JESTER")));
  },
  click(room) {
    if (Game.inputLock > 0) return;
    const g = gameState();
    if (room.name === "ROOM_P11_Room_Of_Doors" && !g.flags.JesterIntro) { flag("JesterIntro", 1); meet("JESTER"); bigHead("BIG_HEAD_BG_P11", "Souvenir_Shop_Room.220B_"); return; }
    if (this.allBalls() && !g.clues.some(c => c.owner === "JESTER")) { this.giveClue(); return; }
    if (!flag("CrestPuzzle") && this.anyBall()) { this.recite(); return; }
    Game.say(pick(["Global.1010J_", "Global.1010J1_", "Global.Jester1_", "Global.Jester2_", "Global.Jester3_"]));
  },
};

// the suspects the gang has met (0x40a8b0 / 0x40a930)
function meet(who) { const g = gameState(); g.met ||= {}; g.met[who] = 1; Game.persist(); }
function hasMet(who) { const g = gameState(); return !!(g.met && g.met[who]) || flag(who[0] + who.slice(1).toLowerCase() + "Intro"); }
// a suspect hands over a clue: award it and open the suspect board on it
function showClue(giver) {
  const clue = awardClue(giver);
  Game.save.returnRoom = Game.roomName; Game.save.newClue = clue; Game.persist();
  Game.goto("ROOM_Suspect_Chooser");
}

// ---------------- P04 Town ----------------
function janeScream(room) {
  if (!flag("Screaming")) return;
  const r = Math.floor(Math.random() * 5);
  sfx(`${room}.Jane_Screaming${r >= 3 ? 5 : r + 1}`);
}
ROOMS.ROOM_P04_Town = class extends CastleRoom {
  enter() { super.enter(); janeScream("Town"); }
};

// ---------------- P03 Souvenir Shop (0x417060-0x417580) ----------------
// The sports bottle costs tokens: use the tokens on it and Fred buys it.
ROOMS.ROOM_P03_Souvenir_Shop = class extends CastleRoom {
  arrival(prev, first) {
    if (flag("Screaming")) { janeScream("Souvenir_Shop"); return "Souvenir_Shop.330A1_"; }
    return first ? "Souvenir_Shop.1201_" : null;
  }
  customize(inst) {
    if (inst.objName === "OBJ_INV_BOTTLE_EMPTY") {
      if (hasItem("OBJ_INV_BOTTLE_EMPTY") || gameState().used.OBJ_INV_BOTTLE_EMPTY || hasItem("OBJ_INV_BOTTLE_FULL")) inst.setAnim("ANIM_INV_BOTTLE_EMPTYB", "hold");
      else { inst.clickable = true; inst.cursor = "ANIM_CURSORHot_Spot"; inst.onClick = () => Game.say("Souvenir_Shop.120A_"); }
      this.bottle = inst;
    }
    if (inst.objName === "OBJ_P03_SOUVENIR_STORE_HOTSPOT1") {
      const gag = inst.onClick; inst.onClick = () => { gag && gag(); Game.say(cycle("p03hs1", ["Souvenir_Shop.120X_", "Souvenir_Shop.120X1_"])); };
    }
  }
  onUse(target, item) {
    if (target === this.bottle && item === "OBJ_INV_TOKENS" && this.bottle.animName !== "ANIM_INV_BOTTLE_EMPTYB") {
      removeItem("OBJ_INV_TOKENS");
      act("FRED", "OBJ_FRED_P03_GET_WATER_BOTTLE", "Souvenir_Shop.Fred_Takes_Bottle", () => {
        this.bottle.setAnim("ANIM_INV_BOTTLE_EMPTYB", "hold"); this.bottle.clickable = false;
        addItem("OBJ_INV_BOTTLE_EMPTY"); Game.say("Souvenir_Shop.120B_");
      });
    }
  }
};

// ---------------- P05 Gardener's House (0x411c70-0x412110) ----------------
// The plaque by the door: before you've found any of the Jester's balls it's just read
// aloud (130A); after that it opens the crest puzzle. Solving the puzzle opens the door
// to the Garden.
ROOMS.ROOM_P05_Gardeners_House = class extends CastleRoom {
  enter() {
    super.enter(); janeScream("Gardeners_House");
    if (this.prev === "ROOM_Garden_Plaque") {
      if (flag("CrestPuzzle") && !gameState().flags.DoorOpened) {
        flag("DoorOpened", 1); sfx("Gardeners_House.Puzzle_Right"); sfx("Gardeners_House.Door");
        if (this.door) this.door.setAnim(this.door.animName, "once", 3);
      } else if (!flag("CrestPuzzle") && flag("CrestAttempted")) sfx("Gardeners_House.Puzzle_Wrong");
    }
  }
  allow(p) {
    if (p.object === "OBJ_P05_TO_P06") return flag("CrestPuzzle");
    if (p.object === "OBJ_P05_GARDENERS_HOUSE_PLACQUE") return !flag("CrestPuzzle");
  }
  arrival(prev, first) {
    if (prev === "ROOM_Garden_Plaque") {
      if (flag("CrestPuzzle")) return "Gardeners_House.130C_";
      if (flag("CrestAttempted")) return cycle("p05b", ["Gardeners_House.130B_", "Gardeners_House.130B1_", "Gardeners_House.130B2_"]);
      return null;
    }
    if (flag("Screaming")) return pick(["Gardeners_House.Intro_", "Gardeners_House.Intro2_"]);
    return null;
  }
  customize(inst) {
    if (inst.objName === "OBJ_P05_GARDENERS_HOUSE_DOOR") {
      this.door = inst;
      if (gameState().flags.DoorOpened) inst.hold(99); else inst.hold(0);
    }
    if (inst.objName === "OBJ_P05_GARDENERS_HOUSE_PLACQUE") {
      inst.clickable = true; inst.cursor = "ANIM_CURSORHot_Spot";
      inst.onClick = () => {
        if (Game.inputLock > 0) return;
        flag("PlaqueSeen", 1);
        if (!Jester.anyBall()) bigHead("BIG_HEAD_BG_PLAQUE", cycle("p05a", ["Gardeners_House.130A_", "Gardeners_House.130A1_", "Gardeners_House.130A2_"]));
        else Game.goto("ROOM_Garden_Plaque");
      };
    }
  }
};

// ---------------- the crest puzzle (Garden_Plaque, 0x40f940 / 0x40fb20) ----------------
// Four buttons: bush = 1, deer = 2, lion = 3, dragon = 4. Pressing all four in this
// game's crest order solves it; any other order sends you back to try again.
ROOMS.ROOM_Garden_Plaque = class extends CastleRoom {
  setupCommon() { Music.set((ROOM_META[this.name] || {}).music || "1"); this.chatter = 1e9; }
  arrive() {}
  enter() {
    this.setupCommon(); this.pressed = 0; this.right = true;
    const val = { OBJ_GARDEN_PLAQUE_BUSH: 1, OBJ_GARDEN_PLAQUE_DEER: 2, OBJ_GARDEN_PLAQUE_LION: 3, OBJ_GARDEN_PLAQUE_DRAGON: 4 };
    for (const p of D.rooms.ROOM_Garden_Plaque.objects) {
      const i = Game.add(new Inst(p.object, p.anim, p.x, p.y, p.z));
      if (val[p.object]) {
        i.hold(0); i.clickable = true; i.cursor = "ANIM_CURSOROPEN";
        i.onClick = () => {
          if (i.done || Game.inputLock > 0) return; i.done = true;
          if (gameState().crest[this.pressed] !== val[p.object]) this.right = false;
          this.pressed++; flag("CrestAttempted", 1); sfx("Gardeners_House.Button_Click");
          i.setAnim(p.anim, "once", 3);
          if (this.pressed === 4) { Game.inputLock++; setTimeout(() => { Game.inputLock--; if (this.right) flag("CrestPuzzle", 1); Game.goto("ROOM_P05_Gardeners_House"); }, 700); }
        };
      } else if (p.object === "OBJ_GARDEN_PLAQUE_EXIT") { i.clickable = true; i.cursor = "ANIM_CURSOREU45L"; i.onClick = () => Game.goto("ROOM_P05_Gardeners_House"); }
    }
  }
};

// ---------------- P06 Garden (0x411ad0) ----------------
ROOMS.ROOM_P06_Garden = class extends CastleRoom {
  customize(inst) {
    if (inst.objName === "OBJ_P06_GARDEN_TRACKS") { inst.clickable = true; inst.onClick = () => Game.say(cycle("p06", ["Garden.230X_", "Garden.230X1_", "Garden.230X2_"])); }
  }
};

// ---------------- P11 Room of Doors (0x4157f0-0x415f80) ----------------
ROOMS.ROOM_P11_Room_Of_Doors = class extends CastleRoom {
  enter() { super.enter(); janeScream("Room_of_Doors"); }
  arrival(prev, first) {
    if (first) return "Room_Of_Doors.140_";
    if (prev === "ROOM_P20_Kings_Armory") return pick(["Room_Of_Doors.140A_", "Room_Of_Doors.140A1_", "Room_Of_Doors.140A2_"]);
    if (prev === "ROOM_P10_Throne_Room") {
      if (!gameState().flags.RodThrone) { flag("RodThrone", 1); return "Room_of_Doors.160D1_"; }
      return pick(["Room_Of_Doors.140B_", "Room_Of_Doors.140B1_", "Room_Of_Doors.140B2_"]);
    }
    if (prev === "ROOM_P12_Dining_Room") {
      if (hasItem("OBJ_INV_DUSTER")) return pick(["Room_Of_Doors.140C_", "Room_Of_Doors.140C1_"]);
      this.afterArrival = () => act("VELMA", "OBJ_VELMA_P11_DOOR_LOCKED", "Room_Of_Doors.Velma_Door_Locked", () => Game.say("Room_of_Doors.130B_"));
    }
    return null;
  }
  chatterLines() {
    if (Math.random() < 0.2 && Game.chars.VELMA) { Game.chars.VELMA.play("GLASSES"); return "Global.1000A2_"; }
    return pick(["Room_Of_Doors.1401_", "Room_Of_Doors.1402_", "Room_Of_Doors.140D_", "Room_Of_Doors.140D2_"]);
  }
};

// ---------------- P07 Royal Gallery (0x4162f0-0x4168d0) ----------------
// The red ball is sitting here (clicking it plays the Jester's catch, movie 3).
// Hanging the hand mirror on the wall opens the way into the Magic Mirror Room.
ROOMS.ROOM_P07_Royal_Gallery = class extends CastleRoom {
  arrival(prev, first) {
    if (prev === "ROOM_P08_Magic_Mirror_Room") return ["Royal_Gallery.210C_", "Royal_Gallery.210C1_", "Royal_Gallery.210C2_"][gameState().difficulty || 0];
    return first ? "Royal_Gallery.210_" : null;
  }
  customize(inst) {
    if (inst.objName === "OBJ_INV_BALL_RED") {
      inst.clickable = true; inst.cursor = "ANIM_CURSOROPEN";
      inst.onClick = () => { flag("RedBallFound", 1); Game.playMovie(3, () => Game.goto(this.name)); };
    }
    if (inst.objName === "OBJ_P07_ROYAL_GALLERY_MIRROR") {
      this.mirror = inst;
      if (gameState().flags.MirrorHung) inst.hold(99); else inst.hold(0);
      inst.clickable = true; inst.cursor = "ANIM_CURSORHot_Spot";
      inst.onClick = () => { if (!gameState().flags.MirrorHung) Game.say(cycle("p07a", ["Royal_Gallery.210A_", "Royal_Gallery.210A1_", "Royal_Gallery.210A2_"])); };
    }
  }
  onUse(target, item) {
    if (target === this.mirror && item === "OBJ_INV_MIRROR" && !gameState().flags.MirrorHung) {
      removeItem("OBJ_INV_MIRROR");
      act("SHAGGY", "OBJ_SHAGGY_P07_PUT_MIRROR", "Royal_Gallery.Shaggy_Puts_Mirror", () => {
        flag("MirrorHung", 1); sfx("Royal_Gallery.Mirror"); this.mirror.setAnim(this.mirror.animName, "once", 3);
        const ex = D.rooms[this.name].objects.find(o => o.object === "OBJ_P07_TO_P08");
        const e = Game.add(new Inst(ex.object, ex.anim, ex.x, ex.y, ex.z, { clickable: true, cursor: INI[ex.object].rolloveranim }));
        e.onClick = () => exitTo(ex.object);
        Game.say(["Royal_Gallery.210B_", "Royal_Gallery.210B2_", "Royal_Gallery.210B3_"][gameState().difficulty || 0]);
      });
    }
  }
};

// ---------------- P10 Throne Room (0x417b20-0x417fb0) ----------------
// First visit plays movie 18. Arriving here stops the screaming heard around the castle.
ROOMS.ROOM_P10_Throne_Room = class extends CastleRoom {
  enter() {
    const g = gameState();
    if (!g.flags.ThroneMovie) { flag("ThroneMovie", 1); flag("Screaming", 0); Game.playMovie(18, () => Game.goto(this.name)); return; }
    flag("Screaming", 0); super.enter();
  }
  customize(inst) {
    if (inst.objName === "OBJ_P10_THRONE_ROOM_THRONE") { inst.clickable = true; inst.cursor = "ANIM_CURSORHot_Spot"; inst.onClick = () => Game.say("Throne_Room.160X_"); this.throne = inst; }
  }
  onUse(target, item) {
    if (target === this.throne && item === "OBJ_INV_RUBY") { removeItem("OBJ_INV_RUBY"); Game.playMovie(9, () => Game.goto(this.name)); }
  }
};

// ---------------- P27A Below the Balcony door: the blue ball (0x410760) ----------------
ROOMS.ROOM_P27A_Below_Balcony_Door = class extends CastleRoom {
  customize(inst) {
    if (inst.objName === "OBJ_INV_BALL_BLUE") {
      inst.clickable = true; inst.cursor = "ANIM_CURSOROPEN";
      inst.onClick = () => { const m = flag("YellowBallFound") ? 67 : 2; flag("BlueBallFound", 1); Game.playMovie(m, () => Game.goto(this.name)); };
    }
  }
};

// ---------------- P22 Well in the Maze: rope down the well, then the yellow ball (0x42c8e0) ----------------
ROOMS.ROOM_P22_Well_In_Maze = class extends CastleRoom {
  enter() { flag("WellVisited", 1); super.enter(); }
  allow(p) {

  }
  customize(inst) {
    if (inst.objName === "OBJ_INV_BALL_YELLOW") {
      inst.clickable = true; inst.cursor = "ANIM_CURSOROPEN";
      inst.onClick = () => { const m = flag("BlueBallFound") ? 4 : 66; flag("YellowBallFound", 1); Game.playMovie(m, () => Game.goto(this.name)); };
    }
    if (inst.objName === "OBJ_P22_WELL") {
      this.well = inst; inst.clickable = true; inst.cursor = "ANIM_CURSORHot_Spot";
      inst.onClick = () => Game.say(cycle("p22", ["Well_in_Maze.290_", "Well_In_Maze.330X1_", "Well_In_Maze.330X2_"]));
    }
  }
  onUse(target, item) {
    if (target === this.well && item === "OBJ_INV_ROPE") { removeItem("OBJ_INV_ROPE"); flag("RopeInWell", 1); Game.playMovie(59, () => Game.goto(this.name)); }
  }
};

// ---------------- P09 Arena 1: the grindstone (0x40d4e0-0x40d6f0) ----------------
// Clicking the grindstone gets a different remark each time (170XB, 170A, 170A1, 170A2).
// Use the rusty shears on it: movie 40, and the shears come back sharp.
ROOMS.ROOM_P09_Arena1 = class extends CastleRoom {
  enter() {
    super.enter();
    if (this.prev === "ROOM_P10_Throne_Room") walkIn("VELMA", "U"); else if (this.prev === "ROOM_P14_Arena2") walkIn("VELMA", "D");
  }
  customize(inst) {
    if (inst.objName === "OBJ_P09_ARENA_ONE_STONE") {
      this.stone = inst; inst.clickable = true; inst.cursor = "ANIM_CURSORHot_Spot";
      inst.onClick = () => { if (Game.inputLock <= 0) Game.say(cycle("p09stone", ["Arena_1.170XB_", "Arena_1.170A_", "Arena_1.170A1_", "Arena_1.170A2_"])); };
    }
    if (inst.objName === "OBJ_P09_ARENA_ONE_HOTSPOT3") {
      const gag = inst.onClick; inst.onClick = () => { gag && gag(); if (Game.inputLock <= 0) Game.say("Arena_1.170X_"); };
    }
  }
  onUse(target, item) {
    if (target === this.stone && item === "OBJ_INV_RUSTY_SHEARS") {
      removeItem("OBJ_INV_RUSTY_SHEARS");
      Game.playMovie(40, () => { addItem("OBJ_INV_SHARP_SHEARS"); Game.goto(this.name); });
    }
  }
};
INI.OBJ_INV_SHARP_SHEARS ||= { ID: "inventoryobject", toolbaranim: "ANIM_TOOLBARSHARP_SHEARS", usecursor: "ANIM_CURSORSHARP_SHEARS" };

// ---------------- P14 Arena 2: Sir Lacksalot (placement rules from 0x40e090) ----------------
// Until his armour puzzle is solved Brad is a head poking out of a pile of armour
// (OBJ_BRAD_ARMOR_PILE + OBJ_BRAD_H); afterwards he stands in one piece (OBJ_BRAD).
// The shield hangs here once it has been given to him.
ROOMS.ROOM_P14_Arena2 = class extends CastleRoom {
  enter() {
    super.enter();
    if (this.prev === "ROOM_P10_Throne_Room") walkIn("FRED", "UL"); else if (this.prev === "ROOM_P09_Arena1") walkIn("VELMA", "D");
  }
  allow(p) {
    const done = flag("BradPuzzle"), g = gameState();
    if (p.object === "OBJ_BRAD_ARMOR_PILE" || p.object === "OBJ_BRAD_H") return !done;
    if (p.object === "OBJ_BRAD") return done;
    if (p.object === "OBJ_P14_ARENA2_POLE") return false;
    if (p.object === "OBJ_P14_ARENA2_SHIELD") return !!g.used.OBJ_INV_SHIELD && !hasItem("OBJ_INV_SHIELD");
  }
};

// ======================= Ewan, the castle cook =======================
// ---------------- P13 Kitchen (0x412ea0 enter, 0x4130d0 tick, 0x4136c0 clicks, 0x413740 placement) ----------------
// Before his puzzle Ewan stands by his cauldron. Click him: the first time a close-up (190A)
// that leads into his notebook quiz (ROOM_Ewan), afterwards straight to the quiz. Once the
// quiz is passed the gang comes back to him for his clue (190B, then he GIVES), the pantry
// door opens up, and he goes back to stirring - or, once Fred has the screwdriver (and the
// hand mirror isn't somewhere else), he's asleep at the pot.
ROOMS.ROOM_P13_Kitchen = class extends CastleRoom {
  enter() {
    super.enter();
    if (this.prev === "ROOM_P12_Dining_Room") walkIn("DAPHNE", "UR");
    else if (this.prev === "ROOM_P17_Kitchen_Storage") { walkIn("DAPHNE", "UL"); walkIn("FRED", "UR"); }
  }
  allow(p) {
    if (p.object === "OBJ_P13_TO_P17") return flag("EwanPuzzle");
    if (p.object === "OBJ_P13_KITCHEN_HOTSPOT1") return everHad("OBJ_INV_SCREWDRIVER") && !everHad("OBJ_INV_BOTTLE_FULL");
  }
  customize(inst) {
    const n = inst.objName;
    if (n === "OBJ_EWAN") {
      const ch = Game.chars.EWAN; this.ewan = ch;
      inst.clickable = true; inst.cursor = "ANIM_CURSORHot_Spot"; inst.onClick = () => this.clickEwan();
      if (flag("EwanPuzzle")) {
        this.sleeping = everHad("OBJ_INV_SCREWDRIVER") && (!everHad("OBJ_INV_MIRROR") || hasItem("OBJ_INV_MIRROR"));
        ch.rest = this.sleeping ? "ANIM_EWANSLEEPING" : "ANIM_EWANSTIRRING"; ch.master();
        inst.depth = -1; // pushed behind everything (priority -1)
        if (this.sleeping) { ch.noIdle = true; sfx("Kitchen.Ewan_Sleeping"); }
      }
    }
    if (n === "OBJ_P13_KITCHEN_HOTSPOT1") {        // the grease
      this.grease = inst; inst.clickable = true; inst.cursor = "ANIM_CURSORHot_Spot";
      inst.onClick = () => { if (Game.inputLock <= 0) Game.say("Kitchen.190C_"); };
    }
    if (n === "OBJ_P13_KITCHEN_HOTSPOT3") {
      const gag = inst.onClick; inst.onClick = () => { gag && gag(); const d = Game.chars.DAPHNE; if (d && !d.busy) { sfx("Global.Scared.DAPHNE"); d.play("SCARED"); } };
    }
    if (n === "OBJ_P13_TO_P17") {
      // once Fred has the screwdriver the pantry door is off its hinges: no door-shutting movie
      inst.onClick = () => exitTo(n, everHad("OBJ_INV_SCREWDRIVER") ? { movie: "-1" } : null);
    }
  }
  arrival(prev, first) {
    if (flag("EwanPuzzle") && !gameState().clues.some(c => c.owner === "EWAN")) return "Kitchen.190B_";
    return first ? (ROOM_META[this.name] || {}).intro : null;
  }
  afterArrival() {
    if (flag("EwanPuzzle") && !gameState().clues.some(c => c.owner === "EWAN") && this.ewan) {
      const ch = this.ewan; ch.rest = "ANIM_EWANIDLE_MASTER"; this.ewan.inst.depth = 1e4;
      Game.inputLock++;
      ch.play("GIVES", () => { Game.inputLock--; showClue("EWAN"); });
    }
  }
  clickEwan() {
    if (Game.inputLock > 0) return;
    if (!flag("EwanPuzzle")) {
      if (!flag("EwanIntro")) { flag("EwanIntro", 1); meet("EWAN"); bigHead("BIG_HEAD_BG_P13", "Kitchen.190A_", null, "ROOM_Ewan"); }
      else Game.goto("ROOM_Ewan");
      return;
    }
    if (this.sleeping) Game.say(cycle("p13sleep", ["Kitchen.190F_", "Kitchen.190F1_", "Kitchen.190F2_"]));
    else Game.say(cycle("p13ewan", ["Kitchen.1010G_1_EWAN", "Kitchen.1010G1_1_EWAN", "Kitchen.1010G3_1_EWAN"]), null, { lock: false });
  }
  onUse(target, item) {
    if (target === this.grease && item === "OBJ_INV_BOTTLE_EMPTY") {
      removeItem("OBJ_INV_BOTTLE_EMPTY");
      act("FRED", "OBJ_FRED_P13_GET_GREASE", "Kitchen.Get_Grease", () => {
        if (!everHad("OBJ_INV_BOTTLE_FULL")) addItem("OBJ_INV_BOTTLE_FULL");
        Game.remove(this.grease); Game.say("Kitchen.190G_");
      });
    }
  }
};

// ---------------- P17 Kitchen Storage, the pantry (0x413a00 enter, 0x413b20 tick, 0x413ea0 clicks) ----------------
// The door swings shut behind the gang (movie 8). Fred takes the screwdriver off the shelf;
// use it on the door and he starts on the hinges (movie 62); two more clicks on the door
// (movies 63 and 64) and it's off, which uncovers the way back to the kitchen. Daphne can
// take the shield off the wall.
function pantryDoor(v) { const g = gameState(); if (v === undefined) return g.flags.PantryDoor || 0; g.flags.PantryDoor = v; Game.persist(); }
ROOMS.ROOM_P17_Kitchen_Storage = class extends CastleRoom {
  allow(p) {
    if (p.object === "OBJ_P17_KITCHEN_STORAGE_DOOR") return pantryDoor() <= 2;
    if (p.object === "OBJ_INV_SCREWDRIVER") return !everHad("OBJ_INV_SCREWDRIVER");
    if (p.object === "OBJ_INV_SHIELD") return !everHad("OBJ_INV_SHIELD");
  }
  arrival(prev, first) {
    if (prev === this.name && pantryDoor() === 3) return "Kitchen_Storage.200A_";
    if (prev === this.name && pantryDoor() === 1) return "Kitchen_Storage.200D_";
    return first ? (ROOM_META[this.name] || {}).intro : null;
  }
  customize(inst) {
    const n = inst.objName, door = pantryDoor();
    if (n === "OBJ_FRED_A" && door > 0) { inst.x -= 144; inst.y -= 13; inst.depth -= 13; }   // Fred stays at the door
    if (n === "OBJ_P17_TO_P13" && door <= 2) inst.clickable = false;                        // behind the door
    if (n === "OBJ_P17_KITCHEN_STORAGE_DOOR") {
      this.door = inst; inst.clickable = true; inst.cursor = door > 0 ? "ANIM_CURSORSCREWDRIVER" : "ANIM_CURSORHot_Spot";
      inst.onClick = () => this.clickDoor(false);
    }
    if (n === "OBJ_INV_SCREWDRIVER") {
      inst.clickable = true; inst.cursor = "ANIM_CURSOROPEN";
      inst.onClick = () => { if (Game.inputLock > 0) return; Game.remove(inst);
        act("FRED", "OBJ_FRED_P17_TAKE_SCREWDRIVER", "Kitchen_Storage.Fred_Takes_Screwdriver", () => { addItem("OBJ_INV_SCREWDRIVER"); Game.say("Kitchen_Storage.200C_"); }); };
    }
    if (n === "OBJ_INV_SHIELD") {
      inst.clickable = true; inst.cursor = "ANIM_CURSOROPEN";
      inst.onClick = () => { if (Game.inputLock > 0) return; Game.remove(inst);
        act("DAPHNE", "OBJ_DAPHNE_P17_TAKES_SHIELD", "Kitchen_Storage.Daphne_Takes_Shield", () => { addItem("OBJ_INV_SHIELD"); Game.say(hasMet("BRAD") ? "Kitchen_Storage.200G_" : "Kitchen_Storage.400A_"); }); };
    }
    if (n === "OBJ_P17_KITCHEN_STORAGE_HOTSPOT1") { const gag = inst.onClick; inst.onClick = () => { gag && gag(); if (Game.inputLock <= 0) Game.say(cycle("p17hs1", ["Kitchen_Storage.200XB_", "Kitchen_Storage.200XB1_", "Kitchen_Storage.200XB2_"])); }; }
    if (n === "OBJ_P17_KITCHEN_STORAGE_HOTSPOT2") { const gag = inst.onClick; inst.onClick = () => { gag && gag(); if (Game.inputLock <= 0) Game.say(cycle("p17hs2", ["Kitchen_Storage.200X_", "Kitchen_Storage.200X1_", "Kitchen_Storage.200X2_"])); }; }
    if (n === "OBJ_P17_KITCHEN_STORAGE_HOTSPOT3") { const gag = inst.onClick; inst.onClick = () => { const first = inst.animName.endsWith("3A"); gag && gag(); if (first && Game.inputLock <= 0) Game.say("Kitchen_Storage.200XA_"); }; }
  }
  // the door "exits" back into this same room through a movie, with Fred turning to it
  doorMovie(movie, fredTurns) {
    const ini = fredTurns ? { fred: "TURN_UL" } : {};
    Game.inputLock++;
    exitWalk(ini, () => { Game.inputLock--; Game.playMovie(movie, () => Game.goto(this.name)); });
  }
  clickDoor(withScrewdriver) {
    if (Game.inputLock > 0) return;
    const d = pantryDoor();
    if (d === 1) { pantryDoor(2); this.doorMovie(63); return; }
    if (d === 2) { pantryDoor(3); this.doorMovie(64); return; }
    if (withScrewdriver) { pantryDoor(1); removeItem("OBJ_INV_SCREWDRIVER"); this.doorMovie(62, true); return; }
    if (!flag("PantryDoorTried")) { flag("PantryDoorTried", 1); this.doorMovie(65, true); return; }
    Game.say(cycle("p17door", ["Kitchen_Storage.200B1_", "Kitchen_Storage.200B2_"]));
  }
  onUse(target, item) {
    if (target === this.door && item === "OBJ_INV_SCREWDRIVER") this.clickDoor(true);
  }
};

// ---------------- ROOM_Ewan: the notebook quiz (0x4109d0-0x411780) ----------------
// A page of Ewan's notebook goes up on the board (pages 2 and 5 are never used), Ewan reads the
// question and the four answers (each lights up as it's read). Pick the right one and the board
// is wiped for the next page; get difficulty + 3 right in a row and he's satisfied. One wrong
// answer and he sends the gang back to the kitchen.
const EWAN_RIGHT = { 1: "B", 2: "B", 3: "A", 4: "D", 5: "B", 6: "A", 7: "B", 8: "A", 9: "C", 10: "A", 11: "A", 12: "B" };
ROOMS.ROOM_Ewan = class extends Room {
  enter() {
    Music.set((ROOM_META.ROOM_Ewan || {}).music);
    const g = gameState(); this.done = new Set(); this.ready = false;
    this.answers = {};
    for (const p of D.rooms.ROOM_Ewan.objects) {
      const i = Game.add(new Inst(p.object, p.anim, p.x, p.y, p.z));
      if (p.object === "OBJ_EWAN_BOARD") { this.board = i; i.hold(0); }
      else if (p.object === "OBJ_EWAN_ERASE") { this.erase = i; i.hold(0); i.visible = false; }
      else if (p.object === "OBJ_EWAN_EXIT") { i.hold(0); i.clickable = true; i.cursor = INI.OBJ_EWAN_EXIT.rolloveranim; i.isButton = true; i.onClick = () => { if (Game.inputLock <= 0) Game.goto("ROOM_P13_Kitchen"); }; }
      else if (p.object.startsWith("OBJ_EWAN_ANSWER")) {
        const L = p.object.slice(-1); this.answers[L] = i; i.letter = L; i.hold(0); i.cursor = "ANIM_CURSORHot_Spot";
        i.onClick = () => this.answer(i);
      }
    }
    const first = !g.visited.ROOM_Ewan; g.visited.ROOM_Ewan = true; Game.persist();
    const intro = (ROOM_META.ROOM_Ewan || {}).intro;
    if (first && intro) Game.say(intro, () => this.nextPage()); else this.nextPage();
  }
  nextPage() {
    const pages = [1, 3, 4, 6, 7, 8, 9, 10, 11, 12].filter(n => !this.done.has(n));
    const n = this.page = pick(pages);
    this.board.setAnim(`ANIM_EWAN_BOARDPAGE${n}`, "hold"); this.board.hold(1); this.board.visible = true;
    const shown = [];
    for (const L of "ABCD") {
      const i = this.answers[L], a = `ANIM_EWAN_ANSWER${L}${n}`;
      if (i && i.obj.anims[a]) { i.setAnim(a, "hold"); i.hold(0); i.visible = true; i.clickable = true; shown.push(L); }
      else if (i) { i.visible = false; i.clickable = false; }
    }
    // read the question, then each answer lit up in turn
    this.ready = false;
    const seq = [[`Ewan.NOTEBOOKPAGE${n}`, null], ...shown.map(L => [`Ewan.NOTEBOOKPAGE${n}_${L}`, L])];
    Game.inputLock++;
    const step = () => {
      const s = seq.shift();
      for (const L of shown) this.answers[L].hold(0);
      if (!s) { Game.inputLock--; this.ready = true; return; }
      if (s[1]) this.answers[s[1]].hold(1);
      if (AUD[s[0]]) Sound.play(s[0], { onEnd: step }); else step();
    };
    step();
  }
  onHover(h, old) {
    if (old && old.letter && this.ready) old.hold(0);
    if (h && h.letter && this.ready) h.hold(1);
    if (old && old.isButton) old.hold(0); if (h && h.isButton) h.hold(1);
  }
  answer(i) {
    if (!this.ready || Game.inputLock > 0) return;
    this.ready = false; i.hold(2);
    const need = (gameState().difficulty || 0) + 3;
    if (EWAN_RIGHT[this.page] === i.letter) {
      this.done.add(this.page);
      Game.inputLock++;
      let pending = 2;
      const after = () => {
        if (--pending) return;
        Game.inputLock--;
        if (this.done.size >= need) { flag("EwanPuzzle", 1); Game.goto("ROOM_P13_Kitchen"); }
        else this.nextPage();
      };
      Sound.play(`Ewan.NOTEBOOKPAGE_ANSWER_RIGHT_${1 + Math.floor(Math.random() * 2)}`, { onEnd: after });
      for (const L in this.answers) this.answers[L].visible = false;
      this.board.visible = false;
      this.erase.visible = true; sfx("Ewan.Erase_Board");
      this.erase.setAnim("ANIM_EWAN_ERASEA", "once", 3, () => { this.erase.visible = false; after(); });
    } else {
      Game.inputLock++;
      Sound.play(`Ewan.NOTEBOOKPAGE_ANSWER_WRONG_1.${1 + Math.floor(Math.random() * 5)}`, { onEnd: () =>
        Sound.play("Ewan.NOTEBOOKPAGE_ANSWER_WRONG_2", { onEnd: () => { Game.inputLock--; Game.goto("ROOM_P13_Kitchen"); } }) });
    }
  }
};

// ---------------- P44 Fountain close-up: the piranha and the tokens (0x429800 tick, 0x429b50 clicks) ----------------
// Reach for the tokens and the piranha lunges (250D, 250D1, 250D2). Feed it the burger and
// while it eats Shaggy grabs the tokens, then the gang heads back out to the maze centre (250F).
ROOMS.ROOM_P44_Fountain_Closeup = class extends CastleRoom {
  customize(inst) {
    const n = inst.objName;
    if (n === "OBJ_PIRANHA") {
      this.fish = inst; inst.clickable = true; inst.cursor = "ANIM_CURSOROPEN";
      if (used("OBJ_INV_BURGER")) inst.setAnim("ANIM_PIRANHAFULL", "loop", 3);
      else { inst.setAnim("ANIM_PIRANHAIDLE", "loop", 3); sfx("Fountain_Closeup.Fountain_Closeup.Piranha_Swims"); }
      inst.onClick = () => this.reach();
    }
    if (n === "OBJ_INV_TOKENS") { this.tokens = inst; inst.clickable = true; inst.cursor = "ANIM_CURSOROPEN"; inst.onClick = () => this.reach(); }
    if (n === "OBJ_SHAGGY_P44_GRAB_TOKENS") { this.grab = inst; inst.visible = false; inst.hold(0); }
  }
  reach() {
    if (Game.inputLock > 0 || !this.fish || used("OBJ_INV_BURGER")) return;
    Game.say(cycle("p44", ["Fountain.250D_", "Fountain.250D1_", "Fountain.250D2_"]));
    sfx("Fountain_Closeup.Piranha_Lunge_Attack");
    this.fish.setAnim("ANIM_PIRANHALUNGE_ATTACK", "once", 3, () => this.fish.setAnim("ANIM_PIRANHAIDLE", "loop", 3));
  }
  onUse(target, item) {
    if ((target === this.fish || target === this.tokens) && item === "OBJ_INV_BURGER") {
      removeItem("OBJ_INV_BURGER"); Game.inputLock++;
      sfx("Fountain_Closeup.Piranha_Eats");
      this.fish.setAnim("ANIM_PIRANHALUNGE_EAT_START", "once", 3, () => {
        if (this.tokens) this.tokens.visible = false;
        sfx("Fountain_Closeup.Shaggy_Takes_Tokens");
        this.grab.visible = true;
        this.grab.setAnim(this.grab.animName, "once", 3, () => {
          this.grab.visible = false; if (!everHad("OBJ_INV_TOKENS")) addItem("OBJ_INV_TOKENS");
          this.fish.setAnim("ANIM_PIRANHALUNGE_EAT_FINISH", "once", 3, () => this.fish.setAnim("ANIM_PIRANHAFULL", "loop", 3));
          Game.inputLock--; exitTo("OBJ_P44_TO_P23", { scene: "Fountain.250F_" });
        });
      });
    }
  }
};
INI.OBJ_INV_TOKENS = Object.assign({}, INI.OBJ_INV_TOKENS, { toolbaranim: "ANIM_TOOLBARTOKENS", usecursor: "ANIM_CURSORTOKENS" });

// ---------------- P19 Secret Passage 2 (placement 0x416d90) ----------------
// The gargoyle's flame starts out (ANIM ...GAR_FLAMEB); the wall of fire (FLAMEA + Secret_2.Wall_Of_Fire)
// belongs to the passage's own puzzle, which isn't rebuilt yet.
ROOMS.ROOM_P19_Secret_Passage2 = class extends CastleRoom {
  customize(inst) { if (inst.objName === "OBJ_P19_SECRET_PASSAGE_GAR_FLAME") inst.setAnim("ANIM_P19_SECRET_PASSAGE_GAR_FLAMEB", "hold"); }
};
