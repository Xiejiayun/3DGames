import { reviewButton, reviewContacts } from './combat-report.js';
import { allyTarget } from './replay-team.js';
import { BEACONS, occupiesBeacon, signalSeconds } from './signal-rules.js';
import { displayedHealth } from './vitals.js';

function allyStatus(ally,match,tr) {
  const scout=ally===match.scout;
  const target=scout ? BEACONS[match.round.leg+1] : '';
  const order=scout ? ' → '+target : '';
  if(match.returnsNext(ally)) {
    return tr('signal.baseTime',{tag:BEACONS[match.round.leg+1],n:signalSeconds(ally.respawn)});
  }
  if(!ally.alive) return tr('board.back',{n:signalSeconds(ally.respawn)})+order;
  const health=tr('board.hp',{n:displayedHealth(ally.hp)});
  if(ally.shield>0) return health+' · '+tr('board.shield')+order;
  if(occupiesBeacon(ally,match.point)) return health+' · '+tr('board.here',{tag:BEACONS[match.round.leg]})+order;
  if(scout && match.waiting) return health+' · '+tr('board.here',{tag:target});
  return health+order;
}

// The six roster slots survive respawns. Store references to slots, not
// localised display names. A new match always starts with an empty ledger.
export class SignalBoard {
  constructor(hero,allies,rivals) {
    this.hero=hero;
    this.side=allies[0].faction;
    this.rows=new Map();
    for(const actor of [hero,...allies,...rivals]) {
      this.rows.set(actor,{
        actor,team:actor===hero?'home':actor.team,
        kills:0,assists:0,deaths:0,held:0,hits:[],
      });
    }
  }

  opponent(victim,by,self) {
    const target=this.rows.get(victim);
    if(self) return null;
    // Player damage has no AI callsign. Environmental deaths carry no credit.
    if(!by) return target.team==='away' ? this.rows.get(this.hero) : null;
    for(const row of this.rows.values()) {
      if(row.team!==target.team && row.actor.name===by) return row;
    }
    return null;
  }

  hit(victim,by,damage,now,self=false) {
    const attacker=this.opponent(victim,by,self);
    if(!attacker || damage<=0) return;
    const {hits}=this.rows.get(victim);
    while(hits.length && now-hits[0].time>6) hits.shift();
    hits.push({attacker,damage,time:now});
    return attacker.actor;
  }

  down(victim,by,now,self=false) {
    const row=this.rows.get(victim), killer=this.opponent(victim,by,self);
    row.deaths++;
    if(killer) {
      killer.kills++;
      const credit=new Map();
      for(const {attacker,damage,time} of row.hits) {
        if(attacker!==killer && now-time<=6) credit.set(attacker,(credit.get(attacker)||0)+damage);
      }
      for(const [helper,amount] of credit) if(amount>=20) helper.assists++;
    }
    row.hits.length=0;
    return killer?.actor;
  }

  // Use the exact interval consumed by SignalRound before a boundary.
  // Credit every defender without changing the team's scoring rate.
  hold(team,seconds,inside) {
    for(const row of this.rows.values()) {
      if(row.team===team && inside(row.actor)) row.held+=seconds;
    }
  }

  render(container,tr,{replay,match}={}) {
    const targets=replay && reviewContacts(replay.tape);
    const table=document.createElement('table');
    table.setAttribute('aria-label',tr('signal.board'));
    const head=table.createTHead().insertRow();
    for(const key of ['squad','kills','assists','deaths','held']) {
      const th=document.createElement('th');
      th.scope='col'; th.textContent=tr('board.'+key); head.append(th);
    }
    const peak=Math.max(1,...Array.from(this.rows.values(),r=>r.held));
    for(const team of ['home','away']) {
      const body=table.createTBody();
      body.dataset.team=team;
      body.setAttribute('aria-label',tr('board.'+team));
      for(const row of this.rows.values()) {
        if(row.team!==team) continue;
        const who=row.actor, mine=who===this.hero;
        const line=body.insertRow();
        if(mine) line.className='local';
        const label=document.createElement('th');
        label.scope='row';
        const badge=document.createElement('span');
        const ally=team==='home' && !mine;
        if(ally) {
          badge.className='ally-id';
          badge.textContent=String(who.slot);
        } else badge.textContent=(mine?this.side:who.faction).toUpperCase();
        // During play the map shows the same table without replay controls.
        const target=ally && replay ? allyTarget(replay.tape,who.slot)
          : team==='away' && targets?.get(who.idx);
        if(target) {
          const button=reviewButton(replay,target,who.name,tr);
          button.className='duel-review';
          button.append(badge,who.name);
          label.append(button);
          if(!table.caption) table.createCaption().textContent=tr('board.review');
        } else label.append(badge,mine?tr('you'):who.name);
        if(ally && match) {
          const note=document.createElement('small');
          note.className=who.alive?'ally-note':'ally-note down';
          note.textContent=allyStatus(who,match,tr);
          label.append(note);
        }
        line.append(label);
        for(const n of [row.kills,row.assists,row.deaths]) line.insertCell().textContent=String(n);
        const clock=line.insertCell(), sec=Math.floor(row.held+1e-7);
        clock.textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
        clock.style.setProperty('--held',(100*row.held/peak).toFixed(1)+'%');
      }
    }
    container.replaceChildren(table);
  }
}
