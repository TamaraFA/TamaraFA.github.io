/* Versioned scenario files and validated restoration. No storage or network side effects here. */
function createMath4AIState(D,E) {
  'use strict';
  const FORMAT='math4ai-scenario',VERSION=1,MAX_BYTES=3*1024*1024;
  const times=new Set(['start','end','lunchStart','lunchEnd']);
  const choices={plenaryMinutes:[45,60],coffeeMinutes:[15,30,45],transfer:[5,10,15,20,30],blockTalks:[3,4],dinnerMinutes:[90,120,180],freeDay:[-1,0,1,2,3,4],
    freePeriod:[0,1,2],mondayOpening:[0,1],fridayEnd:[0,...Array.from({length:25},(_,i)=>600+30*i)],postersMinutes:[0,30,60,90,120],postersDay:[0,1,2,3,4]};
  const legacyDefaults=version=>version==='1.1'?E.EXTRA_DEFAULTS:version==='1.2'?{fridayEnd:0}:{};
  const clone=x=>JSON.parse(JSON.stringify(x));
  const fail=message=>{throw Error(message);};
  const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const numericText=v=>typeof v==='string'&&v.length<=32&&(v===''||(/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v)&&Number.isFinite(Number(v))));
  function fullAffinities(input) {
    if(!Array.isArray(input)||input.length>D.sessions.length*(D.sessions.length-1)/2)fail('Matriz de afinidades inválida.');
    E.checkInput(D.defaults,D.sessions,input);
    const pairs=new Map(input.map(a=>[E.key(a.a,a.b),a]));
    return D.sessions.flatMap((a,i)=>D.sessions.slice(i+1).map(b=>{
      const r=pairs.get(E.key(a.id,b.id));
      return {a:a.id,b:b.id,level:r?.level||'unknown',
        reason:typeof r?.reason==='string'?r.reason.slice(0,1000):'Afinidad importada.',
        basis:typeof r?.basis==='string'?r.basis.slice(0,1000):'Escenario guardado.'};
    }));
  }
  function draftFromSnapshot(s) {
    if(!record(s)||!record(s.config)||!Array.isArray(s.sessions))fail('Faltan los parámetros o sesiones del escenario.');
    if(s.sessions.length!==D.sessions.length||new Set(s.sessions.map(x=>x.id)).size!==D.sessions.length)fail('El archivo debe contener las mismas sesiones de Math4AI.');
    const fields={},counts={};
    for(const k of Object.keys(D.defaults)) {
      const v=s.config[k]===undefined?legacyDefaults(s.model_version)[k]:s.config[k];
      if(!Number.isInteger(v))fail('Parámetro inválido: '+k);
      fields[k]=times.has(k)?`${String(Math.floor(v/60)).padStart(2,'0')}:${String(v%60).padStart(2,'0')}`:String(v);
    }
    for(const original of D.sessions) {
      const found=s.sessions.find(x=>x.id===original.id);
      if(!found||!Number.isInteger(found.count))fail('Cantidad inválida: '+original.label);
      counts[original.id]=String(found.count);
    }
    const d=normaliseDraft({fields,counts,affinities:s.affinities});scenario(d);return d;
  }
  function normaliseDraft(d,version) {
    if(!record(d)||!record(d.fields)||!record(d.counts))fail('Borrador incompleto.');
    const fields={},counts={};
    for(const k of Object.keys(D.defaults)) {
      const defaults=legacyDefaults(version);
      const v=d.fields[k]===undefined&&Object.hasOwn(defaults,k)?String(defaults[k]):d.fields[k];
      if(times.has(k)?(typeof v!=='string'||!/^(?:\d{2}:\d{2})?$/.test(v)):!numericText(v))fail('Campo inválido: '+k);
      if(choices[k]&&!choices[k].map(String).includes(v))fail('Opción no admitida: '+k);
      if(times.has(k)&&v&&(Number(v.slice(0,2))>23||Number(v.slice(3))>59))fail('Hora inválida: '+k);
      fields[k]=v;
    }
    if(Object.keys(d.counts).length!==D.sessions.length)fail('Lista de sesiones incompatible.');
    for(const s of D.sessions) {
      const v=d.counts[s.id];if(!numericText(v))fail('Cantidad inválida: '+s.label);
      counts[s.id]=v;
    }
    return {fields,counts,affinities:fullAffinities(d.affinities)};
  }
  function scenario(d) {
    const config={};
    for(const [k,v]of Object.entries(d.fields)) {
      if(!v)fail('Completa el parámetro '+k+'.');
      config[k]=times.has(k)?Number(v.slice(0,2))*60+Number(v.slice(3)):Number(v);
      if(times.has(k)&&config[k]%15!==0)fail('Las horas deben estar en intervalos de 15 minutos.');
    }
    const sessions=D.sessions.map(s=>({...clone(s),count:Number(d.counts[s.id])}));
    const affinities=clone(d.affinities);
    E.checkInput(config,sessions,affinities);
    return {config,sessions,affinities,source:D.source,source_sha256:D.source_sha256,model_version:D.model_version};
  }
  function signature(s) {
    return JSON.stringify([Object.keys(D.defaults).map(k=>s.config[k]),D.sessions.map(x=>s.sessions.find(y=>y.id===x.id)?.count),
      fullAffinities(s.affinities).map(a=>a.level)]);
  }
  function verifiedResult(raw,snapshot) {
    if(!record(raw)||!Array.isArray(raw.solutions)||!raw.solutions.length||raw.solutions.length>snapshot.config.alternatives)fail('Propuestas guardadas inválidas.');
    const c=snapshot.config,calendar=E.calendar(c),parts=E.partsOf(snapshot.sessions,c.blockTalks);
    const expected=new Map(parts.map(p=>[p.id,p]));
    const solutions=raw.solutions.map(sol=>{
      if(!record(sol)||!Array.isArray(sol.assignments)||sol.assignments.length!==parts.length)fail('Asignaciones guardadas incompletas.');
      const assignments=sol.assignments.map(a=>{
        if(!record(a)||!expected.has(a.id))fail('Parte de sesión desconocida.');
        const p=expected.get(a.id);
        if(['session','part','parts','count','duration'].some(k=>a[k]!==p[k]))fail('La división de sesiones no corresponde al escenario.');
        const clean={...p};
        for(const k of ['slot','day','start','end','room']) {
          if(!Number.isInteger(a[k]))fail('Intervalo o sala inválidos.');clean[k]=a[k];
        }
        return clean;
      });
      const errors=E.validate(c,snapshot.sessions,snapshot.affinities,calendar,assignments);
      if(errors.length)fail('Horario inválido: '+errors.join(' '));
      const metrics=E.score(assignments,snapshot.affinities);
      return {assignments,metrics,score:metrics.total,placement:Object.fromEntries(assignments.map(a=>[a.id,a.slot])),validation:[]};
    });
    const diversity=Math.min(3,parts.length);
    for(let i=0;i<solutions.length;i++)for(let j=0;j<i;j++)
      if(parts.filter(p=>solutions[i].placement[p.id]!==solutions[j].placement[p.id]).length<diversity)fail('Las propuestas no tienen la diversidad mínima.');
    return {status:'feasible',solutions,calendar,parts,diversity,reports:[],reason:''};
  }
  function pack(draft,last,selected,view) {
    return {format:FORMAT,version:VERSION,source_sha256:D.source_sha256,model_version:D.model_version,
      savedAt:new Date().toISOString(),draft,last:last?.result.solutions.length?last:null,selected,view};
  }
  function read(value) {
    let raw=value;
    if(typeof value==='string') {
      if(value.length>MAX_BYTES)fail('El archivo supera el límite de 3 MB.');
      try{raw=JSON.parse(value);}catch{fail('El archivo no contiene JSON válido.');}
    }
    if(!record(raw))fail('Escenario inválido.');
    let draft,last,selected=0,view='week',changed=false;
    if(raw.format===FORMAT) {
      if(raw.version!==VERSION)fail('Versión de escenario no compatible.');
      draft=normaliseDraft(raw.draft,raw.model_version);last=raw.last;
      if(!Number.isInteger(raw.selected)||raw.selected<0||raw.selected>4||!['week','daily'].includes(raw.view))fail('Selección de vista inválida.');
      selected=raw.selected;view=raw.view;
      changed=raw.source_sha256!==D.source_sha256||raw.model_version!==D.model_version;
    } else if(raw.snapshot&&raw.result) {
      draft=draftFromSnapshot(raw.snapshot);last=raw;
      changed=raw.snapshot.source_sha256!==D.source_sha256||raw.snapshot.model_version!==D.model_version;
    } else fail('No es un escenario de Math4AI.');
    if(changed)last=null;
    if(last) {
      const snapshot=scenario(draft),old=scenario(draftFromSnapshot(last.snapshot));
      if(signature(snapshot)!==signature(old))fail('Los horarios no corresponden a los parámetros guardados.');
      last={snapshot,result:verifiedResult(last.result,snapshot)};
      if(selected>=last.result.solutions.length)fail('Propuesta seleccionada inexistente.');
    }
    const previousVersion=raw.model_version||raw.snapshot?.model_version;
    return {draft,last:last||null,selected:last?selected:0,view,
      notice:changed?(previousVersion==='1.2'?
        'Se recuperaron los parámetros, cantidades y afinidades. La sesión de cierre fue sustituida por «Fin del viernes», que conserva inicialmente la hora habitual. Revisa esa opción y genera nuevas propuestas.':
        'Los datos iniciales o el motor cambiaron. Se recuperaron los parámetros, cantidades y afinidades; genera nuevas propuestas.') :''};
  }
  return {pack,read,normaliseDraft,draftFromSnapshot,scenario,MAX_BYTES};
}
if(typeof module!=='undefined'&&module.exports)module.exports=createMath4AIState;
else globalThis.createMath4AIState=createMath4AIState;
