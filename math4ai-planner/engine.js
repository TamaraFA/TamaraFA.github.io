/* Finite, bounded scheduling search. Runs identically in Node and a browser Worker. */
function createMath4AIScheduler() {
  'use strict';
  const DAYS = ['Lunes 12', 'Martes 13', 'Miércoles 14', 'Jueves 15', 'Viernes 16'];
  const EXTRA_DEFAULTS = {freePeriod:0,mondayOpening:0,postersMinutes:0,postersDay:3,fridayEnd:0};
  const halfFree = (c,day,period) => day===c.freeDay && (c.freePeriod===0 || c.freePeriod===period);
  const dayEnd = (c,day) => Math.min(c.end,day===3?1140-c.transfer:day===4?(c.fridayEnd||c.end):c.end);
  const key = (a,b) => [a,b].sort().join('|');
  const overlap = (a,b) => a.day === b.day && a.start < b.end && b.start < a.end;
  const minutes = (a,b) => overlap(a,b) ? Math.min(a.end,b.end)-Math.max(a.start,b.start) : 0;
  function checkInput(config, sessions, affinities) {
    const ranges = {rooms:[1,6],plenaries:[1,8],plenaryMinutes:[30,90],coffees:[0,4],
      coffeeMinutes:[15,45],transfer:[5,30],blockTalks:[3,4],freeDay:[-1,4],
      freePeriod:[0,2],mondayOpening:[0,1],fridayEnd:[0,1320],postersMinutes:[0,120],postersDay:[0,4],
      start:[360,720],end:[900,1320],lunchStart:[660,900],lunchEnd:[720,1020],
      dinnerMinutes:[30,240],alternatives:[1,5],seed:[0,2147483646]};
    for (const [field,[lo,hi]] of Object.entries(ranges))
      if (!Number.isInteger(config[field]) || config[field]<lo || config[field]>hi)
        throw Error(`Parámetro inválido: ${field} (${lo}–${hi}).`);
    if (!(config.start < config.lunchStart && config.lunchStart < config.lunchEnd && config.lunchEnd < config.end))
      throw Error('Revisar el orden de inicio, almuerzo y fin de jornada.');
    if ((config.coffees && config.coffeeMinutes < config.transfer) || config.lunchEnd-config.lunchStart < config.transfer)
      throw Error('Las pausas deben permitir al menos el tiempo de traslado indicado.');
    if (config.postersMinutes%15) throw Error('Los pósteres deben durar múltiplos de 15 minutos.');
    if (config.fridayEnd && (config.fridayEnd<=config.start || config.fridayEnd%15))
      throw Error('El fin del viernes debe ser posterior al inicio y estar en intervalos de 15 minutos.');
    if (config.mondayOpening && halfFree(config,0,1)) throw Error('El lunes AM no puede ser libre y tener registro de apertura a la vez.');
    if (config.mondayOpening && config.coffeeMinutes<config.transfer) throw Error('El coffee de apertura debe permitir el traslado.');
    if (config.postersMinutes && halfFree(config,config.postersDay,2)) throw Error('Los pósteres necesitan una tarde activa; cambia su día o el periodo libre.');
    if (!Array.isArray(sessions) || !sessions.length || sessions.length>60) throw Error('Se necesitan entre 1 y 60 sesiones.');
    const ids = new Set();
    for (const s of sessions) {
      if (!s.id || ids.has(s.id)) throw Error('Identificadores de sesiones repetidos o vacíos.');
      ids.add(s.id);
      if (!Number.isInteger(s.count) || s.count<1 || s.count>30) throw Error(`Cantidad inválida en ${s.label}.`);
      if (!Array.isArray(s.people)) throw Error('Falta la lista de participantes.');
    }
    const pairs=new Set();
    for (const a of affinities) {
      if (!ids.has(a.a)||!ids.has(a.b)||a.a===a.b||pairs.has(key(a.a,a.b)) ||
          !['unknown','none','partial','medium','strong','hard'].includes(a.level)) throw Error('Afinidad inválida o repetida.');
      pairs.add(key(a.a,a.b));
    }
  }
  function calendar(c) {
    const common=[], slots=[];
    const halves=[0,1,2,3,4].flatMap(day=>[1,2].filter(period=>!halfFree(c,day,period)).map(period=>({day,period,
      start:period===1?c.start:c.lunchEnd,
      end:period===1?Math.min(c.lunchStart,dayEnd(c,day)):dayEnd(c,day)}))).filter(h=>h.end>h.start);
    const active=[...new Set(halves.map(h=>h.day))];
    if(c.mondayOpening && !halves.some(h=>h.day===0&&h.period===1))throw Error('La apertura requiere el lunes AM activo.');
    if(c.postersMinutes && !halves.some(h=>h.day===c.postersDay&&h.period===2))throw Error('Los pósteres necesitan una tarde activa.');
    if(c.plenaries>halves.length)throw Error(`Hay ${halves.length} medias jornadas activas para ${c.plenaries} plenarias. El modelo admite una por media jornada: reduce el total de plenarias o amplía el tiempo disponible.`);
    const plenaryHalves=new Set([...halves].sort((a,b)=>a.period-b.period||a.day-b.day).slice(0,c.plenaries));
    function event(day,start,end,type,label) {
      if (end>start) common.push({day,start,end,type,label});
    }
    function interval(day,start,end) {
      let t=start;
      while (end-t>=30) {
        const duration=Math.min(c.blockTalks*30, Math.floor((end-t)/30)*30);
        slots.push({id:slots.length,day,start:t,end:t+duration});
        t+=duration;
        if (end-t>=c.transfer+30) {event(day,t,t+c.transfer,'transfer','Cambio de sala');t+=c.transfer;}
        else break;
      }
    }
    function half(day,start,end,hasPlenary,nCoffee) {
      let t=start;
      if (hasPlenary) {
        if (t+c.plenaryMinutes>end) throw Error('La plenaria no cabe en la media jornada.');
        event(day,t,t+c.plenaryMinutes,'plenary','Espacio plenario · persona por asignar');t+=c.plenaryMinutes;
        if (!nCoffee) {event(day,t,t+c.transfer,'transfer','Cambio de sala');t+=c.transfer;}
      }
      if (t>end || nCoffee*c.coffeeMinutes>end-t) throw Error('Las pausas solicitadas no caben en la jornada.');
      if (hasPlenary && nCoffee) {
        event(day,t,t+c.coffeeMinutes,'coffee','Coffee break · traslado incluido');t+=c.coffeeMinutes;nCoffee--;
      }
      const free=end-t-nCoffee*c.coffeeMinutes;
      const spacing=Math.floor(free/(nCoffee+1)/15)*15;
      for (let j=0;j<nCoffee;j++) {
        const b=t+spacing;
        interval(day,t,b);
        event(day,b,b+c.coffeeMinutes,'coffee','Coffee break · traslado incluido');t=b+c.coffeeMinutes;
      }
      interval(day,t,end);
    }
    for(const day of active) {
      event(day,c.lunchStart,Math.min(c.lunchEnd,dayEnd(c,day)),'lunch','Almuerzo');
      if(halfFree(c,day,1))event(day,c.start,Math.min(c.lunchStart,dayEnd(c,day)),'free','Mañana libre · sin programación científica');
      if(halfFree(c,day,2))event(day,c.lunchEnd,dayEnd(c,day),'free','Tarde libre · sin programación científica');
    }
    for(const h of halves) {
      const {day,period,start}=h;
      let finish=h.end;
      if(finish<=start)throw Error('La media jornada no tiene tiempo disponible antes de la cena.');
      // Reserve common activities from the end, with a transfer before each one.
      function tail(duration,type,label) {
        if(finish-duration-c.transfer<start)throw Error('No caben '+label+' y su traslado en la media jornada elegida.');
        event(day,finish-duration,finish,type,label);finish-=duration;
        event(day,finish-c.transfer,finish,'transfer','Cambio de sala');finish-=c.transfer;
      }
      if(day===c.postersDay && period===2 && c.postersMinutes)tail(c.postersMinutes,'posters','Sesión de pósteres');
      if(day===0 && period===1 && c.mondayOpening) {
        const registrationEnd=finish-c.plenaryMinutes-c.coffeeMinutes;
        if(registrationEnd-start<30)throw Error('El lunes AM necesita al menos 30 minutos de registro, un coffee y una plenaria.');
        event(day,start,registrationEnd,'registration','Registro y acreditación');
        event(day,registrationEnd,registrationEnd+c.coffeeMinutes,'coffee','Coffee break · apertura');
        event(day,registrationEnd+c.coffeeMinutes,finish,'plenary','Plenaria de apertura · persona por asignar');
      } else half(day,start,finish,plenaryHalves.has(h),period===1?Math.ceil(c.coffees/2):Math.floor(c.coffees/2));
    }
    event(3,1140,1140+c.dinnerMinutes,'dinner','Cena del congreso · duración provisional');
    common.sort((a,b)=>a.day-b.day||a.start-b.start);
    return {common,slots,active,days:DAYS};
  }
  function partsOf(sessions,maxTalks) {
    return sessions.flatMap(s=>{
      const n=Math.ceil(s.count/maxTalks), base=Math.floor(s.count/n), extra=s.count%n;
      return Array.from({length:n},(_,i)=>({id:`${s.id}.${i+1}`,session:s.id,part:i+1,parts:n,
        count:base+(i<extra?1:0),duration:(base+(i<extra?1:0))*30}));
    });
  }
  function relations(sessions, affinities) {
    const hard=new Set(), soft=new Map(), personal=new Set();
    for (let i=0;i<sessions.length;i++) for (let j=i+1;j<sessions.length;j++) {
      const a=sessions[i],b=sessions[j];
      if (a.people.some(p=>b.people.includes(p))) {hard.add(key(a.id,b.id));personal.add(key(a.id,b.id));}
    }
    for (const a of affinities) {
      if (a.level==='hard') hard.add(key(a.a,a.b));
      if (['partial','medium','strong'].includes(a.level)) soft.set(key(a.a,a.b),a.level==='strong'?3:a.level==='medium'?2:1);
    }
    return {hard,soft,personal};
  }
  function rng(seed) {
    let s=(seed>>>0)||1;
    return ()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296;};
  }
  function score(assignments, affinities) {
    const levels=new Map(affinities.map(a=>[key(a.a,a.b),a.level]));
    const pairs=new Map(); let total=0,unknownMinutes=0;
    for(let i=0;i<assignments.length;i++)for(let j=i+1;j<assignments.length;j++) {
      const a=assignments[i],b=assignments[j],m=minutes(a,b);
      if(!m)continue;
      const k=key(a.session,b.session), level=levels.get(k)||'unknown';
      if(level==='unknown')unknownMinutes+=m;
      const weight=level==='strong'?3:level==='medium'?2:level==='partial'?1:0;
      if(weight) {total+=weight*m;pairs.set(k,{pair:k,level,minutes:(pairs.get(k)?.minutes||0)+m,weight});}
    }
    return {total,unknownMinutes,pairs:[...pairs.values()]};
  }
  // Independent output checks use actual intervals, not the search's candidate filter.
  function validate(c,sessions,affinities,cal,assignments) {
    const errors=[], ids=new Set(),counts=new Map(), known=new Map(sessions.map(s=>[s.id,s]));
    const fixed=calendar(c);
    if(JSON.stringify(cal.common)!==JSON.stringify(fixed.common)||JSON.stringify(cal.slots)!==JSON.stringify(fixed.slots))
      errors.push('El calendario base fue alterado.');
    for(const a of assignments) {
      const s=known.get(a.session),slot=fixed.slots.find(b=>b.id===a.slot);
      if(!s){errors.push('Sesión desconocida.');continue;}
      if(ids.has(a.id))errors.push('Parte duplicada.');ids.add(a.id);
      if(!Number.isInteger(a.part)||!Number.isInteger(a.parts)||a.part<1||a.part>a.parts||a.id!==`${s.id}.${a.part}`)
        errors.push('Identificador o número de parte inválido.');
      if(!Number.isInteger(a.count)||a.count<1||a.count>c.blockTalks)errors.push('Tamaño de parte inválido.');
      counts.set(a.session,(counts.get(a.session)||0)+a.count);
      if(!slot||a.day!==slot.day||a.start!==slot.start||a.end>slot.end||a.end-a.start!==a.count*30)
        errors.push('Intervalo de sesión inválido.');
      if((halfFree(c,a.day,1)&&a.start<c.lunchStart)||(halfFree(c,a.day,2)&&a.end>c.lunchEnd)||!Number.isInteger(a.room)||a.room<1||a.room>c.rooms)errors.push('Día libre o sala inválida.');
      if(a.day===4&&a.end>dayEnd(c,4))errors.push('Actividad posterior al fin del viernes.');
      if(fixed.common.some(b=>overlap(a,b)))errors.push('Solapamiento con actividad común.');
    }
    for(const s of sessions) {
      if(counts.get(s.id)!==s.count)errors.push(`Cantidad incompleta o duplicada: ${s.label}.`);
      const chunks=assignments.filter(a=>a.session===s.id);
      if(chunks.some(a=>a.parts!==chunks.length)||!chunks.every((_,i)=>chunks.some(a=>a.part===i+1)))
        errors.push('Secuencia de partes incompleta.');
    }
    const hard=new Set(affinities.filter(a=>a.level==='hard').map(a=>key(a.a,a.b)));
    for(let i=0;i<assignments.length;i++)for(let j=i+1;j<assignments.length;j++) {
      const a=assignments[i],b=assignments[j];
      if(a.session===b.session && (a.part-b.part)*(a.day*1440+a.start-b.day*1440-b.start)<=0)
        errors.push('Partes de sesión fuera de orden cronológico.');
      if(!overlap(a,b))continue;
      if(a.room===b.room)errors.push('Doble reserva de sala.');
      if(a.session===b.session)errors.push('Una sesión se solapa consigo misma.');
      if(hard.has(key(a.session,b.session)))errors.push('Incompatibilidad temática.');
      if(known.get(a.session)?.people.some(p=>known.get(b.session)?.people.includes(p)))errors.push('Conflicto de participantes.');
    }
    if(fixed.common.filter(e=>e.type==='plenary').length!==c.plenaries)errors.push('Cantidad de plenarias incorrecta.');
    for(const day of fixed.active) {
      const expected=(halfFree(c,day,1)||dayEnd(c,day)<=c.start?0:day===0&&c.mondayOpening?1:Math.ceil(c.coffees/2))+
        (halfFree(c,day,2)||dayEnd(c,day)<=c.lunchEnd?0:Math.floor(c.coffees/2));
      if(fixed.common.filter(e=>e.day===day&&e.type==='coffee').length!==expected)errors.push('Cantidad de coffee breaks incorrecta.');
    }
    return [...new Set(errors)];
  }
  function solve(c,sessions,affinities,options={}) {
    checkInput(c,sessions,affinities);
    const cal=calendar(c),parts=partsOf(sessions,c.blockTalks),rel=relations(sessions,affinities);
    const nodeLimit=options.nodeLimit??50000, timeLimit=options.timeLimitMs??1800;
    const solutions=[],reports=[]; const started=Date.now();
    if(!cal.slots.length)return {status:'infeasible_grid',solutions,reports,calendar:cal,parts,
      reason:'No quedan bloques para charlas en la rejilla construida.'};
    const capacity=cal.slots.reduce((n,s)=>n+(s.end-s.start)*c.rooms,0);
    if(parts.reduce((n,p)=>n+p.duration,0)>capacity)return {status:'infeasible_grid',solutions,reports,calendar:cal,parts,
      reason:'La duración solicitada supera la capacidad de las salas en esta rejilla.'};
    const diversity=Math.min(3,parts.length);
    for(let iteration=0;iteration<c.alternatives;iteration++) {
      const random=rng(c.seed+iteration*7919), deadline=Date.now()+timeLimit;
      let nodes=0,limited=false,best=null,zero=false;
      const assigned=new Map(),buckets=cal.slots.map(()=>[]);
      const degree=p=>parts.filter(q=>q.session!==p.session&&rel.hard.has(key(p.session,q.session))).length;
      const order=parts.map(p=>({...p,jitter:random()})).sort((a,b)=>degree(b)-degree(a)||b.duration-a.duration||a.jitter-b.jitter);
      function compatible(p,slot) {
        return p.duration<=slot.end-slot.start && buckets[slot.id].length<c.rooms &&
          buckets[slot.id].every(q=>q.session!==p.session&&!rel.hard.has(key(p.session,q.session))) &&
          parts.filter(q=>q.session===p.session&&assigned.has(q.id)).every(q=>{
            const other=cal.slots[assigned.get(q.id)];
            return (p.part-q.part)*(slot.day*1440+slot.start-other.day*1440-other.start)>0;
          });
      }
      function visit(depth,cost) {
        if(zero||limited)return;
        if(++nodes>nodeLimit || (nodes%64===0&&Date.now()>deadline)){limited=true;return;}
        if(best&&cost>=best.score)return;
        // Only differences in time/day count; room permutations are never searched.
        for(const previous of solutions) {
          let changed=0;
          for(const [id,slot] of assigned)if(previous.placement[id]!==slot)changed++;
          if(changed+parts.length-depth<diversity)return;
        }
        if(depth===order.length) {
          best={score:cost,placement:Object.fromEntries(assigned)};if(cost===0)zero=true;return;
        }
        const p=order[depth];
        const candidates=cal.slots.filter(s=>compatible(p,s)).map(slot=>({slot,
          delta:buckets[slot.id].reduce((v,q)=>v+(rel.soft.get(key(p.session,q.session))||0)*Math.min(p.duration,q.duration),0),
          load:cal.slots.filter(s=>s.day===slot.day).reduce((n,s)=>n+buckets[s.id].reduce((m,q)=>m+q.duration,0),0),
          fill:buckets[slot.id].length,tie:random()})).sort((a,b)=>a.delta-b.delta||a.load-b.load||a.fill-b.fill||a.tie-b.tie);
        for(const {slot,delta} of candidates) {
          assigned.set(p.id,slot.id);buckets[slot.id].push(p);
          visit(depth+1,cost+delta);
          assigned.delete(p.id);buckets[slot.id].pop();if(zero||limited)break;
        }
      }
      visit(0,0);reports.push({iteration:iteration+1,nodes,limited,exhausted:!limited&&!zero});
      if(!best)break;
      const assignments=[];
      for(const slot of cal.slots) {
        const placed=parts.filter(p=>best.placement[p.id]===slot.id).sort((a,b)=>a.id.localeCompare(b.id));
        placed.forEach((p,i)=>assignments.push({...p,slot:slot.id,day:slot.day,start:slot.start,end:slot.start+p.duration,room:i+1}));
      }
      const errors=validate(c,sessions,affinities,cal,assignments);
      if(errors.length)throw Error('Validación interna: '+errors.join(' '));
      const metrics=score(assignments,affinities);
      if(metrics.total!==best.score)throw Error('La puntuación no coincide con los intervalos.');
      const solution={...best,assignments,metrics,validation:errors};solutions.push(solution);
      if(options.onProgress)options.onProgress({found:solutions.length,score:best.score});
    }
    const status=solutions.length?'feasible':reports.some(r=>r.limited)?'unknown':'infeasible_grid';
    return {status,solutions,reports,calendar:cal,parts,diversity,elapsedMs:Date.now()-started,
      reason:status==='unknown'?'No se encontró solución dentro del límite; no demuestra imposibilidad.':
        status==='infeasible_grid'?'Sin solución en la rejilla y partición fijadas; otra estructura temporal podría funcionar.':''};
  }
  return {checkInput,calendar,partsOf,solve,validate,score,key,DAYS,EXTRA_DEFAULTS,dayEnd,
    workerSource:()=>`const engine=(${createMath4AIScheduler.toString()})();self.onmessage=({data})=>{try{const result=engine.solve(data.config,data.sessions,data.affinities,{onProgress:p=>self.postMessage({progress:p})});self.postMessage({result});}catch(e){self.postMessage({error:e.message});}};`};
}
if(typeof module!=='undefined'&&module.exports)module.exports=createMath4AIScheduler();
else globalThis.Math4AIScheduler=createMath4AIScheduler();
