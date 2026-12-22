// Store only per-opponent totals at checkpoints. The links below are
// derived from the two clips that are actually playable on this device.
const total=()=>({dealt:0,taken:0,hits:0,wounds:0});
const count=n=>Number.isInteger(n) && n>=0 && n<=1e7;
const valid=(n,hits)=>Number.isFinite(n) && n>=0 && n<=1e7 && count(hits) && !!n===!!hits;

function validReport(data,stage,size) {
  if(!data || typeof data.partial!=='boolean' || !Array.isArray(data.rows) || data.rows.length>size+1) return false;
  const seen=new Set();
  let taken=0;
  for(const row of data.rows) {
    if(!row || !Number.isInteger(row.slot) || row.slot<-1 || row.slot>=size || seen.has(row.slot) ||
       !valid(row.dealt,row.hits) || !valid(row.taken,row.wounds) || !(row.hits || row.wounds) ||
       typeof row.down!=='boolean' || (row.down && (!row.hits || !stage.cleared.includes(row.slot))) ||
       (row.slot===-1 && row.hits)) return false;
    seen.add(row.slot);
    taken+=row.taken;
  }
  const gap=stage.stats.damageTaken-taken;
  return gap>=-1e-5 && (data.partial || gap<1e-5);
}

export function reviewContacts(tape) {
  const targets=new Map();
  if(tape.recording || tape.duration<.5) return targets;
  for(const track of [tape.highlight,tape]) {
    if(!track) continue;
    for(const event of track.events) {
      if(!Number.isInteger(event.opponent) || event.time<track.startTime || event.time>track.end) continue;
      const last=targets.get(event.opponent);
      if(!last || event.time>=last.event.time) targets.set(event.opponent,{event,track});
    }
  }
  return targets;
}

export class CombatReport {
  constructor(size,stage) {
    this.rows=new Map();
    this.partial=false;
    if(!stage) return;
    if(!validReport(stage.report,stage,size)) {
      this.partial=true;
      return;
    }
    this.partial=stage.report.partial;
    for(const {slot,dealt,taken,hits,wounds,down} of stage.report.rows)
      this.rows.set(slot,{slot,dealt,taken,hits,wounds,down});
  }

  snapshot() {
    return {partial:this.partial,rows:Array.from(this.rows.values(),row=>({...row}))};
  }

  row(slot) {
    if(!this.rows.has(slot)) this.rows.set(slot,{slot,...total(),down:false});
    return this.rows.get(slot);
  }

  give(slot,amount,down) {
    const row=this.row(slot);
    row.dealt+=amount;
    row.hits++;
    row.down=down;
  }

  take(slot,amount,lethal) {
    const row=this.row(slot);
    row.taken+=amount;
    row.wounds++;
    if(lethal) row.lethal=true;
  }

  render(board,game,tr) {
    const targets=reviewContacts(game.replay.tape), sum=total();
    const table=document.createElement('table');
    table.className='combat-report';
    table.createCaption().textContent=tr(this.partial?'combat.partial':'combat.legend');
    const header=table.createTHead().insertRow();
    const title=(row,scope,text)=>{
      const th=document.createElement('th');
      th.scope=scope;
      th.textContent=text;
      row.append(th);
      return th;
    };
    for(const label of ['opponent','dealt','taken','watch']) title(header,'col',tr('combat.'+label));
    const damage=(row,amount,hits)=>{
      const cell=row.insertCell();
      if(!hits) { cell.textContent='—'; return; }
      const count=document.createElement('small');
      count.textContent='×'+hits;
      cell.append(String(Math.round(amount)||'<1'),count);
    };
    const body=table.createTBody();
    const rows=Array.from(this.rows.values()).sort((a,b)=>
      Number(!!b.lethal)-Number(!!a.lethal) || b.taken-a.taken || b.dealt-a.dealt || a.slot-b.slot);
    for(const entry of rows) {
      const {slot,dealt,taken,hits,wounds,lethal,down}=entry;
      const row=body.insertRow();
      const name=slot<0 ? tr('combat.other') : game.enemies.list[slot].name;
      const label=title(row,'row',name);
      if(lethal || down) {
        row.className=lethal?'lethal':'down';
        const status=document.createElement('small');
        status.textContent=tr(lethal?'combat.lethal':'combat.down');
        label.append(status);
      }
      damage(row,dealt,hits);damage(row,taken,wounds);
      sum.dealt+=dealt;sum.hits+=hits;sum.taken+=taken;sum.wounds+=wounds;
      const action=row.insertCell(),target=targets.get(slot);
      if(target) {
        const button=document.createElement('button');
        button.type='button';
        button.dataset.opponent=slot;
        button.title=tr('combat.jump',{name});
        button.setAttribute('aria-label',button.title);
        button.setAttribute('aria-controls','replay');
        button.addEventListener('click',()=>game.replay.open(target));
        action.append(button);
      }
    }
    const footer=table.createTFoot().insertRow();
    title(footer,'row',tr('combat.total'));
    damage(footer,sum.dealt,sum.hits);damage(footer,sum.taken,sum.wounds);
    footer.insertCell();
    board.replaceChildren(table);
  }
}
