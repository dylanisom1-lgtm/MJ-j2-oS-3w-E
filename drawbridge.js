"use strict";
// ---------------- P01 Drawbridge ----------------
// Drawbridge_Room.cpp: four flag poles (P1-P4) each fly one of four flags. The pennants
// on the wall (SP1-SP4) show a random target. Clicking a pole lowers its flag and raises
// the next one (1>2>3>4>1). Matching all four lowers the drawbridge and opens the exit
// to Town. The "EST. 1428" sign gives Velma's hint lines.
ROOMS.ROOM_P01_Drawbridge = class extends CastleRoom {
  enter() {
    const g = gameState();
    const st = g.drawbridge || (g.drawbridge = this.newPuzzle());
    this.setupCommon();
    this.placeObjects(p => p.object !== "OBJ_P01_TO_P04" && !/DRAWBRIDGE_S?P\d/.test(p.object));
    this.poles = []; this.busy = [false, false, false, false];
    for (let i = 1; i <= 4; i++) {
      const pp = D.rooms.ROOM_P01_Drawbridge.objects.find(o => o.object === `OBJ_P01_DRAWBRIDGE_P${i}`);
      const sp = D.rooms.ROOM_P01_Drawbridge.objects.find(o => o.object === `OBJ_P01_DRAWBRIDGE_SP${i}`);
      Game.add(new Inst(sp.object, `ANIM_P01_DRAWBRIDGE_SP${i}F${st.target[i - 1]}`, sp.x, sp.y, sp.z, { tpf: 4 }));
      const pole = Game.add(new Inst(pp.object, `ANIM_P01_DRAWBRIDGE_P${i}F${st.flags[i - 1]}`, pp.x, pp.y, pp.z,
        { tpf: 4, clickable: !st.solved, cursor: "ANIM_CURSORHot_Spot" }));
      pole.setAnim(pole.animName, "loop", 4, null, rand(4));
      pole.onClick = () => this.cycle(i - 1);
      this.poles.push(pole);
    }
    this.sign = Game.placed("OBJ_INV_1428_SIGN")[0];
    if (this.sign) { this.sign.clickable = true; this.sign.onClick = () => { st.signHint = !st.signHint; Game.persist(); Game.say(st.signHint ? "Drawbridge.100X1_" : "Drawbridge.100X2_"); }; }
    this.door = Game.placed("OBJ_P01_DRAWBRIDGE_DOOR")[0];
    if (st.solved) { this.door.hold(99); this.addExit(); }
    else { this.door.hold(0); this.loop = Sound.play("Drawbridge.Flag_Loop", { loop: true }); }
    if (!g.visited.ROOM_P01_Drawbridge) st.velmaSaid = true;
    this.arrive();
  }
  leave() { if (this.loop) this.loop.stop(); }
  newPuzzle() {
    const target = [], flags = [];
    for (let i = 0; i < 4; i++) { const t = rand(4) + 1; target.push(t); flags.push((t + rand(3)) % 4 + 1); }
    return { target, flags, solved: false, velmaSaid: false };
  }
  cycle(i) {
    const st = gameState().drawbridge; if (st.solved || this.busy[i]) return;
    const pole = this.poles[i], s = st.flags[i], n = s % 4 + 1, P = `ANIM_P01_DRAWBRIDGE_P${i + 1}`;
    this.busy[i] = true;
    Sound.play("Drawbridge.Flag_Raise");
    pole.setAnim(`${P}F${s}_RISE`, "reverse", 3, () => {
      Sound.play("Drawbridge.Flag_Raise");
      pole.setAnim(`${P}F${n}_RISE`, "once", 3, () => {
        pole.setAnim(`${P}F${n}`, "loop", 4, null, rand(4));
        st.flags[i] = n; this.busy[i] = false; Game.persist();
        if (n === st.target[i]) {
          Sound.play("Drawbridge.Flag_Fanfare.1");
          if (!st.velmaSaid) { st.velmaSaid = true; Game.persist(); Game.say("Drawbridge.100A_3_VELMA", null, { lock: false }); }
        }
        this.check();
      });
    });
  }
  check() {
    const st = gameState().drawbridge;
    if (!st.flags.every((f, i) => f === st.target[i])) return;
    st.solved = true; Game.persist();
    for (const p of this.poles) p.clickable = false;
    if (this.loop) this.loop.stop();
    Game.inputLock++;
    Sound.play("Drawbridge.Flag_Fanfare.2", { onEnd: () => {
      Sound.play("Drawbridge.Down");
      this.door.setAnim(this.door.animName, "once", 3, () => {
        Game.inputLock--; this.addExit();
        Game.say("Drawbridge.Enter_");
      });
    } });
  }
  addExit() {
    if (Game.placed("OBJ_P01_TO_P04").length) return;
    const e = Game.add(new Inst("OBJ_P01_TO_P04", "ANIM_P01_TO_P04EXIT", 0, 0, 43, { clickable: true, cursor: "ANIM_CURSOREU" }));
    e.onClick = () => exitTo("OBJ_P01_TO_P04");
  }
};

