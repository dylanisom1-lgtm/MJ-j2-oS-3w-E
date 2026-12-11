// Room scripts. Each is reconstructed from the matching room code in Scooby.exe
// (C:\Scooby\FBF\*_Room.cpp); notes say where behaviour had to be inferred.
"use strict";
const ROOMS = {};
const rand = n => Math.floor(Math.random() * n);

class Room {
  constructor(name, prev) { this.name = name; this.prev = prev; }
  enter() { Game.placeAll(); }
  // standard 3-state button: cel 0 = normal, 1 = rollover, 2 = pressed
  button(inst, action) {
    inst.clickable = true; inst.hold(0); inst.isButton = true; inst.onClick = action; return inst;
  }
  onHover(h, old) {
    if (old && old.isButton && old !== Game.pressed) old.hold(0);
    if (h && h.isButton) h.hold(1);
  }
  onPress(h) { if (h.isButton) h.hold(2); }
  onRelease(p, inside) { if (p.isButton) p.hold(inside ? 1 : 0); }
}

// ---------------- Title screen ----------------
// GameTitle: movies 26, 27, 28 on first run (FBFTitleMovies), then the 1920px ghost
// panorama scrolls 2px/tick behind the running gang for 324 ticks; any key/click skips.
ROOMS.ROOM_Title_Screen = class extends Room {
  enter() {
    Game.placeAll(() => true, () => ({ screen: true, clickable: false }));
    this.off = -640; this.count = 324; this.started = false;
    const start = () => { this.started = true; Music.set("Title_Screen.Music"); };
    const force = new URLSearchParams(location.search).has("logos");
    if (!Game.save.titleMoviesSeen || force) {
      Game.save.titleMoviesSeen = true; Game.persist();
      Game.playMovie(26, () => Game.playMovie(27, () => Game.playMovie(28, start)));
    } else start();
  }
  drawBg(c) {
    for (let x = this.off; x < W; x += 1920) c.drawImage(Game.bg, x, 0);
    if (this.off > 0) c.drawImage(Game.bg, this.off - 1920, 0);
  }
  tick() {
    if (!this.started || Game.video) return;
    this.off += 2; if (this.off > 0) this.off -= 1280;
    if (--this.count <= 0) this.next();
  }
  next() { if (!this.leaving) { this.leaving = true; Game.goto("ROOM_Sign_In"); } }
  onAnyClick() { if (this.started && !Game.video) { this.next(); return true; } return false; }
  onKey() { if (this.started) this.next(); }
};

// ---------------- Sign-in guest book ----------------
// GameSignIn: name up to 10 chars (A-Z, 0-9, single spaces). Shaggy asks for a name after
// 90 ticks and nags every 1080 ticks of inactivity ("Saved_Game" if names exist).
ROOMS.ROOM_Sign_In = class extends Room {
  enter() {
    Music.set((ROOM_META.ROOM_Sign_In || {}).music || "1");
    this.typed = ""; this.top = 0; this.sel = -1; this.idle = 1080; this.prompt = 90; this.locked = false;
    this.players = Game.save.players || [];
    for (const p of D.rooms.ROOM_Sign_In.objects) {
      const i = Game.add(new Inst(p.object, p.anim, p.x, p.y, p.z));
      if (p.object === "OBJ_SIGN_IN_CHARACTERS") {
        const ch = p.anim.slice(-1); i.cursor = "ANIM_CURSORHot_Spot";
        this.button(i, () => this.type(ch)); i.keyCap = true;
      } else if (p.object === "OBJ_SIGN_IN_PLAY") this.button(i, () => this.play());
      else if (p.object === "OBJ_SIGN_IN_QUIT") this.button(i, () => this.quit());
      else if (p.object === "OBJ_SIGN_IN_L_ARROW") this.button(i, () => this.backspace());
      else if (p.object === "OBJ_SIGN_IN_R_ARROW") this.button(i, () => this.type(" "));
      else if (p.object === "OBJ_SIGN_IN_U_ARROW") this.button(i, () => { this.top = Math.max(0, this.top - 1); });
      else if (p.object === "OBJ_SIGN_IN_D_ARROW") this.button(i, () => { this.top = Math.max(0, Math.min(this.players.length - 4, this.top + 1)); });
      else if (p.anim === "ANIM_SIGN_IN_TEXT_FIELDNAMES") { i.hidden = true; i.clickable = true; i.onClick = () => this.pick(); }
      else if (p.object === "OBJ_SIGN_IN_TEXT_FIELD") i.hidden = true;
    }
    this.font = D.objects.OBJ_SIGN_IN_FONT; this.fontImg = loadImage(this.font.atlas);
    this.hl = new Inst("OBJ_SIGN_IN_TEXT_FIELD", "ANIM_SIGN_IN_TEXT_FIELDHIGHLIGHT", 118, 187, 0);
  }
  // key caps: the 2-cel anims are normal/highlighted
  onHover(h, old) { super.onHover(h, old); }
  onPress(h) { if (h.keyCap) h.hold(1); else super.onPress(h); }
  shaggy(line, done) { this.voice && this.voice.stop(); this.voice = Sound.play(line, { onEnd: () => { this.voice = null; done && done(); } }); }
  click() { Sound.play("Sign_In.Click"); }
  activity() { this.idle = 1080; }
  type(ch) {
    if (this.locked) return; this.activity();
    if (this.typed.length >= 10) return;
    if (ch === " " && (!this.typed.length || this.typed.endsWith(" "))) return;
    this.typed += ch; this.sel = -1; this.click();
  }
  backspace() { if (this.locked) return; this.activity(); this.typed = this.typed.slice(0, -1); this.click(); }
  pick() {
    const row = Math.floor((Game.mouse.y - 187) / 28); const idx = this.top + row;
    if (idx >= 0 && idx < this.players.length) { this.sel = idx; this.typed = this.players[idx]; this.click(); this.activity(); }
  }
  play() {
    if (this.locked) return; this.activity();
    const name = this.typed.trim();
    if (!name) { this.shaggy("Sign_In.SHAGGY.Type_Name_Idle"); return; }
    this.locked = true; Game.inputLock++;
    if (!this.players.includes(name)) this.players.push(name);
    Game.save.players = this.players; Game.save.current = name; Game.persist();
    const g = Game.save.game, resume = g && g.owner === name && g.room;
    this.shaggy("Sign_In.SHAGGY.Click_Play", () => { Game.inputLock--; Game.goto(resume ? "ROOM_Main_Menu" : "ROOM_Difficulty"); });
  }
  quit() {
    if (this.locked) return; this.locked = true; Game.inputLock++;
    Sound.play("Sign_In.Quit_Button", { onEnd: () => { Game.inputLock--; Game.goto("ROOM_Quit"); } });
  }
  onKey(e) {
    if (this.locked) return;
    if (e.key === "Backspace") this.backspace();
    else if (e.key === "Enter") this.play();
    else if (e.key === "Delete" && this.sel >= 0) { this.players.splice(this.sel, 1); Game.save.players = this.players; Game.persist(); this.sel = -1; this.typed = ""; }
    else if (e.key === " ") this.type(" ");
    else if (/^[a-z0-9]$/i.test(e.key)) this.type(e.key.toUpperCase());
  }
  tick() {
    if (this.locked) return;
    if (this.prompt > 0 && --this.prompt === 0) this.shaggy("Sign_In.SHAGGY.Type_Name");
    if (--this.idle <= 0) { this.idle = 1080; this.shaggy(this.players.length ? "Sign_In.SHAGGY.Saved_Game" : "Sign_In.SHAGGY.Type_Name_Idle"); }
  }
  text(c, s, x, y, hi) {
    const base = hi ? 36 : 0;
    for (const ch of s) {
      if (ch === " ") { x += 9; continue; }
      const k = ch >= "0" && ch <= "9" ? ch.charCodeAt(0) - 48 : ch.charCodeAt(0) - 55;
      const cel = this.font.cels[this.font.anims[hi ? "ANIM_SIGN_IN_FONTHIGHLIGHTED" : "ANIM_SIGN_IN_FONTCHARSET"].cels[k]];
      if (!cel) continue;
      const [fx, fy, fw, fh] = this.font.frames[cel.frame];
      c.drawImage(this.fontImg, fx, fy, fw, fh, x, y, fw, fh); x += fw;
    }
  }
  drawOver(c) {
    this.text(c, this.typed, 162, 135, false);
    for (let r = 0; r < 4; r++) {
      const i = this.top + r; if (i >= this.players.length) break;
      if (i === this.sel) { this.hl.y = 187 + r * 28 - 1; this.hl.draw(c, 0); }
      this.text(c, this.players[i], 124, 190 + r * 28, i === this.sel);
    }
  }
};

// ---------------- Difficulty ----------------
// The three doors set difficulty 0/1/2, then movie 1 (the intro) plays and the game
// starts at the Drawbridge.
ROOMS.ROOM_Difficulty = class extends Room {
  enter() {
    Music.set((ROOM_META.ROOM_Difficulty || {}).music || "1");
    const lvl = { OBJ_DIFFICULTY_SPOOKY: 0, OBJ_DIFFICULTY_SPOOKIER: 1, OBJ_DIFFICULTY_SPOOKTAC: 2 };
    for (const p of D.rooms.ROOM_Difficulty.objects) {
      const i = Game.add(new Inst(p.object, p.anim, p.x, p.y, p.z));
      this.button(i, () => this.choose(lvl[p.object]));
    }
  }
  choose(level) {
    Game.save.game = { owner: Game.save.current, difficulty: level, visited: {}, scenes: {}, picked: {}, inv: [] }; Game.persist();
    Game.playMovie(1, () => Game.goto("ROOM_P01_Drawbridge"));
  }
};

// ---------------- Quit ----------------
ROOMS.ROOM_Quit = class extends Room {
  enter() {
    Music.set("Quit_Screen.Music");
    this.mouth = Game.add(new Inst("OBJ_QUIT_BIG_MOUTH", "ANIM_QUIT_BIG_MOUTHTALKS", 0, 0, 1, { mode: "hold" }));
    this.mouth.hold(0);
    this.button(Game.add(new Inst("OBJ_QUIT_BUTTONS", "ANIM_QUIT_BUTTONSYES", 0, 0, 2)), () => this.answer("Yes"));
    this.button(Game.add(new Inst("OBJ_QUIT_BUTTONS", "ANIM_QUIT_BUTTONSNO", 0, 0, 2)), () => this.answer("No"));
  }
  answer(a) {
    Game.inputLock++; this.mouth.setAnim("ANIM_QUIT_BIG_MOUTHTALKS", "loop", 3);
    Sound.play(`Quit_Screen.${a}_1_SCOOBY`, { onEnd: () => {
      Game.inputLock--; this.mouth.hold(0);
      if (a === "No") Game.goto(this.prev && this.prev !== "ROOM_Quit" ? this.prev : "ROOM_Sign_In");
      else { Sound.stopMusic(); this.bye = true; Game.insts = []; }
    } });
  }
  drawOver(c) {
    if (!this.bye) return;
    c.fillStyle = "#000"; c.fillRect(0, 0, W, H); c.fillStyle = "#c8e64b"; c.font = "bold 28px sans-serif"; c.textAlign = "center";
    c.fillText("Thanks for playing!", W / 2, H / 2 - 10); c.font = "16px sans-serif"; c.fillStyle = "#aaa";
    c.fillText("Click to return to the title screen", W / 2, H / 2 + 24); c.textAlign = "start";
  }
  onAnyClick() { if (this.bye) { Game.goto("ROOM_Title_Screen"); return true; } return false; }
};

