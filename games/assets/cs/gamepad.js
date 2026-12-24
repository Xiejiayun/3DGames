import { PAD as B, PadState, standardDevice } from './pad-state.js';
import { PadMenu } from './pad-menu.js';
import { StickSettings } from './stick-settings.js';
import { PadRumble } from './pad-rumble.js';

export const PAD_LABELS={KeyC:'B', KeyE:'Y', KeyR:'X', KeyQ:'R3', KeyB:'↑', KeyG:'←', KeyV:'→'};
export const PAD_LEGEND=[
  ['LS','k.move'],['RS','k.aim'],['RT','k.fire'],['LT','k.ads'],
  ['L3','k.sprint'],['A','k.jump'],['B','k.crouch'],['X','k.reload'],
  ['LB / RB','pad.cycle'],['R3','k.quick'],['←','k.frag'],['→','k.smoke'],
  ['Y','k.use'],['↑','k.buy'],['↓','pad.knife'],['View','k.help'],['Menu','k.pause'],
];

// These hints describe actions which differ from the keyboard. The
// remaining translated strings keep their normal {bind…} placeholders.
export const PAD_TEXT={
  en:{
    'boot.ready':'D-pad to choose · A confirm · X controls',
    'k.help':'Map & controls', 'pad.cycle':'Cycle weapons', 'pad.knife':'Equip knife',
    'hint.arc':'LT previews the arc. X switches throw strength. A red ! warns of blast damage here.',
    'banner.tip':'↑ Shop · View map and controls',
    'rescue.tip':'Hold Y to interact · View opens the route map',
    'hud.hint':'<b>View</b> Map · <b>↑</b> Shop · <b>Menu</b> Pause',
    'signal.hotkeys':'<b>Y</b> Squad order · <b>View</b> Map · <b>↑</b> Shop · <b>←</b> Frag · <b>→</b> Smoke',
    'rescue.hint':'<b>View</b> Route · <b>Y</b> Interact · <b>↑</b> Shop · <b>Menu</b> Pause',
    'help.release':'RS scroll · B resume',
    'msg.released':'D-pad to adjust · A select · RS scroll · B resume',
    'shop.how':'D-pad to preview · RS ↔ rotate · <b>A</b> buy · <b>B</b> return',
    'shop.close':'Back to the fight · B',
    'review.orbit':'RS orbit · R3 reset', 'review.tight':'Near cover · RS rotate',
    'review.follow':'Y Follow', 'review.rival':'↓ Attacker', 'review.back':'B Results',
    'review.play':'A Play', 'review.pause':'A Pause',
    'review.pad':'← → Seek · LT fine · LB / RB events · X speed · View audio',
  },
  zh:{
    'boot.ready':'十字键选择 · A 确认 · X 按键',
    'k.help':'地图与按键', 'pad.cycle':'切换武器', 'pad.knife':'切换匕首',
    'hint.arc':'用 LT 预览轨迹，X 切换远投或轻抛。红色感叹号表示留在原地可能受伤。',
    'banner.tip':'↑ 购买补给 · View 地图与按键',
    'rescue.tip':'按住 Y 交互 · View 查看路线',
    'hud.hint':'<b>View</b> 地图 · <b>↑</b> 补给 · <b>Menu</b> 暂停',
    'signal.hotkeys':'<b>Y</b> 小队指令 · <b>View</b> 地图 · <b>↑</b> 补给 · <b>←</b> 手雷 · <b>→</b> 烟雾',
    'rescue.hint':'<b>View</b> 路线 · <b>Y</b> 交互 · <b>↑</b> 补给 · <b>Menu</b> 暂停',
    'help.release':'右摇杆翻阅 · B 继续',
    'msg.released':'十字键调整 · A 确认 · 右摇杆翻阅 · B 继续',
    'shop.how':'十字键预览 · 右摇杆横向旋转 · <b>A</b> 购买 · <b>B</b> 返回战斗',
    'shop.close':'返回战斗 · B',
    'review.orbit':'右摇杆旋转 · R3 复位', 'review.tight':'贴近掩体 · 右摇杆换角度',
    'review.follow':'Y 跟随', 'review.rival':'↓ 对手', 'review.back':'B 结算',
    'review.play':'A 播放', 'review.pause':'A 暂停',
    'review.pad':'← → 进度 · LT 微调 · LB / RB 事件 · X 倍速 · View 声音',
  },
};

// Own the controller's held inputs separately from the keyboard, mouse
// and touch pad. Sample once per display tick, apply axes per simulation step.
export class GamepadInput {
  constructor(input) {
    this.input=input;
    this.game=input.game;
    this.menu=new PadMenu();
    this.sticks=new StickSettings(this.game);
    let rumble;
    try { rumble=localStorage.getItem('midnight-port.rumble'); } catch {}
    this.rumble=new PadRumble(rumble,()=>this.syncRumble());
    this.feedback=document.getElementById('pad-feedback');
    this.feedback.addEventListener('click',event=>{
      const level=event.target.closest('button')?.dataset.rumble;
      if(!level || this.game.state!=='paused' || this.feedback.hidden || this.suspended || document.hidden) return;
      this.rumble.select(level,performance.now());
      try { localStorage.setItem('midnight-port.rumble',this.rumble.level); } catch {}
    });
    this.state=new PadState(this.sticks.zones);
    this.index=-1;
    this.active=false;
    this.suspended=!document.hasFocus();
    // Buttons held through loading (including A and Menu) belong to the
    // previous screen. Block only those inputs until they are released.
    this.waitForNeutral=true;
    this.scanAt=this.last=0;
    this.aimToggle=false;
    try { this.aimToggle=localStorage.getItem('midnight-port.padAimToggle')==='1'; } catch {}
    this.release();
    window.addEventListener('gamepadconnected',()=>{this.scanAt=0;});
    window.addEventListener('gamepaddisconnected',e=>{
      if(e.gamepad.index===this.index) this.disconnect();
    });
    const switchBack=e=>{if(!e.repeat) this.setActive(false);};
    document.addEventListener('pointerdown',switchBack,true);
    document.addEventListener('keydown',switchBack,true);
    document.addEventListener('wheel',switchBack,{capture:true,passive:true});
    window.addEventListener('blur',()=>{this.suspended=this.waitForNeutral=true;this.sticks.cancel();this.rumble.stop();});
    window.addEventListener('focus',()=>{this.suspended=false;this.scanAt=0;});
    document.addEventListener('visibilitychange',()=>{
      this.suspended=document.hidden || !document.hasFocus();
      this.rumble.stop();
      this.sticks.cancel();
      this.waitForNeutral=true;
      this.scanAt=0;
    });
  }

  release() {
    this.rumble.stop();
    if(this.game.state!=='paused') this.sticks.cancel();
    this.state.reset();
    this.map=this.aim=this.fire=this.sprint=this.interact=this.duck=false;
    this.forward=this.strafe=this.turn=this.pitch=0;
    this.nextSeek=0;
    this.menu.reset();
  }

  syncRumble() {
    const g=this.game;
    if(!this.rumble.output && this.feedback.contains(document.activeElement))
      document.getElementById('btn-resume').focus({preventScroll:true});
    this.feedback.hidden=!this.rumble.output;
    if(this.feedback.hidden) return;
    g.ui.markChoice('rumble',this.rumble.level);
    document.getElementById('rumble-status').textContent=g.translate(this.rumble.blocked?'rumble.unavailable':'rumble.hint');
  }

  pulse(action,strength) {
    if(this.active && !this.suspended && !this.map && this.game.state==='playing')
      this.rumble.queue(action,strength);
  }

  blockFire() {
    this.fire=false;
    this.state.block(B.fire);
  }

  setActive(value) {
    if(this.active===value) return;
    const i=this.input;
    i.release(value);
    if(value) this.touch=i.touch.enabled;
    this.active=value;
    i.touch.enabled=!value && this.touch;
    document.documentElement.classList.toggle('touch-mode',i.touch.enabled);
    document.documentElement.classList.toggle('pad-mode',value);
    this.game.ui.padChanged(value);
  }

  disconnect() {
    this.index=-1;
    this.rumble.connect(null);
    this.sticks.connect(false);
    if(this.active) {
      const g=this.game;
      this.setActive(false);
      g.cancelLaunch();
      if(g.state==='replay') g.replay.suspend();
      else if(g.state==='paused') g.ui.pauseNote(g.translate('pad.lost'));
      else g.pause(g.translate('pad.lost'));
    }
    this.state=new PadState(this.sticks.zones);
    this.waitForNeutral=false;
    this.scanAt=0;
  }

  poll(now) {
    if(this.suspended || document.hidden || this.game.editor.dialog.open) {
      this.sticks.cancel();
      this.rumble.stop();
      this.waitForNeutral=true;
      return;
    }
    if(this.index<0 && now<this.scanAt && !this.waitForNeutral) return;
    let pads;
    try { pads=navigator.getGamepads?.(); }
    catch { /* Unsupported in some iframes and privacy modes. */ }
    if(this.index>=0 && !standardDevice(pads?.[this.index])) this.disconnect();
    let pad=pads?.[this.index];
    if(!pad) {
      this.scanAt=now+400;
      if(!pads) {this.waitForNeutral=false;return;}
      // An idle pad in the first slot must not steal a second pad's input.
      for(const candidate of pads) {
        if(!standardDevice(candidate)) continue;
        this.scanAt=0;
        const axes=candidate.axes;
        if(candidate.buttons.some((b,i)=>i<16 && (b?.pressed || b?.value>.55)) ||
           Math.hypot(axes[0],axes[1])>.585 || Math.hypot(axes[2],axes[3])>.65) {
          pad=candidate; break;
        }
      }
      if(!pad) {this.waitForNeutral=false;return;}
      this.index=pad.index;
      this.sticks.connect(true);
      this.rumble.connect(pad);
    }
    const g=this.game, s=this.state;
    const dt=Math.max(0,Math.min(.06,(now-this.last)/1000));
    this.last=now;
    if(this.waitForNeutral) this.sticks.cancel();
    else this.sticks.poll(pad.axes,now);
    s.read(pad);
    if(this.waitForNeutral) {
      this.waitForNeutral=false;
      this.release();
      return;
    }
    if(!this.active) {
      if(!s.pressed && !s.direction && Math.hypot(s.look.x,s.look.y)<.35) return;
      this.setActive(true);
    }
    if(g.state==='playing' && !this.map) this.play(s);
    else if(g.state==='replay') this.review(s,now,dt);
    else {
      const scene=this.map ? 'route' : ['dead','won'].includes(g.state)?'result':g.state;
      if(['route','menu','paused','shop','result'].includes(scene)) this.menu.tick(g,scene,s,now,dt);
    }
  }

  play({pressed,held,move,look}) {
    const i=this.input,g=this.game,w=g.weapons,p=g.player;
    if(pressed&B.menu) {g.pause();return;}
    if(pressed&B.view) {i.release();this.map=true;return;}
    if(!p.alive) {this.release();return;}
    if(!g.rangeMode && pressed&B.shop) {g.openShop();return;}
    this.forward=-move.y;
    this.strafe=move.x;
    this.turn=look.x*3.8;
    this.pitch=look.y*2.65;
    if(pressed&B.sprint) this.sprint=!this.sprint;
    if(this.forward<.3 || pressed&(B.crouch|B.aim|B.fire)) this.sprint=false;
    if(pressed&B.jump) i.queueJump();
    this.duck=!!(held&B.crouch);
    if(pressed&B.crouch) {
      if(i.crouchHold) p.crouch(); else p.toggleCrouch();
    }
    this.interact=!!(held&B.use);
    this.fire=!!(held&B.fire);
    if(pressed&B.fire) i.firePressed=true;
    if(pressed&B.use && g.signalMode) g.signal.command();
    if(pressed&B.prev) w.cycle(-1);
    else if(pressed&B.next) w.cycle(1);
    else if(pressed&B.quick) w.quickSwitch();
    else if(pressed&B.knife) w.select('knife');
    else if(pressed&B.reload) w.reload();
    else if(pressed&B.frag) w.throwNade('frag');
    else if(pressed&B.smoke) w.throwNade('smoke');
    if(this.aimToggle) {
      if(pressed&B.aim) this.aim=!this.aim;
    } else this.aim=!!(held&B.aim);
  }

  review({pressed,held,look},now,dt) {
    const g=this.game,r=g.replay;
    // Clear the replay buttons before close restores the result selection.
    if(pressed&B.crouch) {this.release(); r.close();return;}
    if(pressed&(B.jump|B.menu)) r.toggle();
    if(pressed&B.use) r.toggleFollow();
    if(pressed&B.knife) r.toggleRival();
    if(pressed&B.sprint) r.cycleAlly();
    if(pressed&B.fire) r.toggleFlight();
    if(pressed&B.shop) r.switchTrack();
    if(pressed&B.reload) {
      if(held&B.aim && r.shots?.length) r.toggleShots();
      else r.setSpeed(r.speed===1?.5:1);
    }
    if(pressed&B.view) g.ui.toggleAudio();
    if(pressed&B.quick && r.orbit.enabled) r.resetView();
    if(pressed&B.prev && (!(held&B.aim) || !r.cycleEvent(-1))) r.jump(-1);
    if(pressed&B.next && (!(held&B.aim) || !r.cycleEvent(1))) r.jump(1);
    const step=B.frag|B.smoke;
    if(held&step && (pressed&step || now>=this.nextSeek)) {
      const sign=held&B.frag?-1:1;
      if(r.orbit.inspect) r.jump(sign);
      else r.seek(r.offset+sign*((held&B.aim)?.05:.5));
      this.nextSeek=now+(pressed&step?345:125);
    }
    if(r.orbit.enabled && (look.x || look.y)) {
      r.orbit.yaw-=look.x*dt*3;
      r.orbit.pitch=Math.min(.86,Math.max(-.46,r.orbit.pitch+look.y*dt*2));
      g.dirty=true;
    }
  }
}
