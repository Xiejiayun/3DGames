// W3C standard mapping. Use physical positions, never device names or
// vendor-specific button numbers. Non-standard layouts keep native input.
export const PAD={
  jump:1, crouch:2, reload:4, use:8, prev:16, next:32, aim:64, fire:128,
  view:256, menu:512, sprint:1024, quick:2048,
  shop:4096, knife:8192, frag:16384, smoke:32768,
};

const finite=n=>Number.isFinite(n)?Math.max(-1,Math.min(1,n)):0;
const left=1, right=2;

// A radial dead zone preserves diagonals. Rescale the remaining travel
// so a small input leaves the dead zone at zero and a full push reaches 1.
function stick(out,x,y,dead,curve) {
  x=finite(x); y=finite(y);
  const length=Math.hypot(x,y);
  const u=(Math.min(length,1)-dead)/(1-dead);
  const k=u>0 ? u*(1-curve+curve*u)/length : 0;
  out.x=x*k; out.y=y*k;
}

export class PadState {
  constructor() {
    this.move={x:0,y:0};
    this.look={x:0,y:0};
    this.raw=this.held=this.pressed=this.blocked=this.center=0;
  }

  // A held trigger must return below its release threshold before it
  // can start another burst, even across an overlay or weapon handover.
  block(mask) {
    this.blocked|=this.raw&mask;
    this.held&=~mask;
    this.pressed&=~mask;
  }

  reset() {
    this.block(0xffff);
    if(this.move.x || this.move.y) this.center|=left;
    if(this.look.x || this.look.y) this.center|=right;
    this.move.x=this.move.y=this.look.x=this.look.y=0;
  }

  read(device) {
    const before=this.raw, buttons=device.buttons, axes=device.axes;
    let next=0;
    for(let i=0;i<16;i++) {
      const b=buttons[i], mask=1<<i;
      if(!b) continue;
      if(i===6 || i===7) {
        const value=Number.isFinite(b.value)?b.value:Number(b.pressed);
        if(value>=(before&mask ? .32 : .56)) next|=mask;
      } else if(b.pressed || b.value>.5) next|=mask;
    }
    this.raw=next;
    this.blocked&=next;
    this.held=next&~this.blocked;
    this.pressed=this.held&~before;
    stick(this.move,axes[0],axes[1],.17,0);
    stick(this.look,axes[2],axes[3],.15,.82);
    if(this.center&left) {
      if(!this.move.x && !this.move.y) this.center&=~left;
      this.move.x=this.move.y=0;
    }
    if(this.center&right) {
      if(!this.look.x && !this.look.y) this.center&=~right;
      this.look.x=this.look.y=0;
    }
  }

  get direction() {
    const {held,move}=this;
    if(held&PAD.shop) return 'up';
    if(held&PAD.knife) return 'down';
    if(held&PAD.frag) return 'left';
    if(held&PAD.smoke) return 'right';
    if(Math.max(Math.abs(move.x),Math.abs(move.y))<.5) return '';
    if(Math.abs(move.x)>Math.abs(move.y)) return move.x<0?'left':'right';
    return move.y<0?'up':'down';
  }
}

export function standardDevice(d) {
  return d?.connected!==false && d?.mapping==='standard' &&
    d.axes?.length>=4 && d.buttons?.length>=16;
}
