(() => {
  'use strict';
  const D=globalThis.MATH4AI_DATA,E=globalThis.Math4AIScheduler,S=globalThis.createMath4AIState(D,E);
  const $=s=>document.querySelector(s), clone=x=>JSON.parse(JSON.stringify(x));
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const time=n=>`${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
  const themeColors={'Optimización':['#7252a3','#f1ecf8'],'Ecuaciones diferenciales':['#147d78','#e6f4f1'],
    'Formación':['#a0761b','#fff7e2'],'Control':['#ac5b25','#fff0e5'],'Representaciones':['#286fa3','#eaf4fc'],
    'Transporte':['#477a36','#eff7e9'],'Lenguaje':['#a34379','#fbeaf4'],'Estadística':['#365f92','#edf1fb'],
    'Grafos':['#207858','#eaf6ee'],'Visión':['#a44f36','#fff0e9'],'Alineamiento':['#665bb0','#efedff'],'Desconocido':['#72777e','#f0f1f3']};
  let sessions=clone(D.sessions),affinities=[],worker=null,workerURL=null,last=null,selected=0,stale=false,view='week';
  const storageKey='math4ai-scenario:v1:'+location.pathname.replace(/(?:index|planner)\.html$/,'').replace(/\/?$/,'/');
  let restoring=false;
  function draft() {
    return {fields:Object.fromEntries(Object.keys(D.defaults).map(k=>[k,$('#parameters').elements.namedItem(k).value])),
      counts:Object.fromEntries([...document.querySelectorAll('[data-session]')].map(el=>[el.dataset.session,el.value])),affinities:clone(affinities)};
  }
  function packageScenario() {return S.pack(draft(),stale?null:last,selected,view);}
  function saveLocal() {
    if(restoring)return;
    try {
      localStorage.setItem(storageKey,JSON.stringify(packageScenario()));
      $('#storage-status').textContent='Guardado en este navegador. '+(stale||!last?.result.solutions.length?'Borrador pendiente de generar.':'Incluye las propuestas vigentes.');
    }catch {
      $('#storage-status').textContent='No se pudo guardar en este navegador (almacenamiento bloqueado o sin espacio). Exporta el JSON para conservar tus cambios.';
    }
  }
  function applyScenario(saved) {
    restoring=true;hidePopup();stop();
    sessions=clone(D.sessions);affinities=saved.draft.affinities;
    for(const s of sessions)s.count=Number(saved.draft.counts[s.id]);
    renderInputs();
    for(const [key,value]of Object.entries(saved.draft.fields))$('#parameters').elements.namedItem(key).value=value;
    document.querySelectorAll('[data-session]').forEach(el=>el.value=saved.draft.counts[el.dataset.session]);
    last=saved.last;selected=saved.selected;view=saved.view;stale=!last;
    $('#results').innerHTML='';$('#results').classList.remove('stale');
    if(last)renderResults();else $('#status').textContent='Escenario recuperado. Revisa los datos y pulsa Generar propuestas.';
    restoring=false;
  }
  $('#export-scenario').addEventListener('click',()=>download('math4ai-escenario.json',JSON.stringify(packageScenario(),null,2),'application/json',true));
  $('#import-scenario').addEventListener('click',()=>$('#scenario-file').click());
  $('#scenario-file').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;
    try {
      if(file.size>S.MAX_BYTES)throw Error('El archivo supera el límite de 3 MB.');
      const saved=S.read(await file.text()); // Validate completely before replacing the active scenario.
      applyScenario(saved);saveLocal();
      $('#import-status').textContent=saved.notice||'Escenario importado. '+(last?'Horarios comprobados y recuperados.':'Pulsa Generar propuestas para calcular.');
    }catch(error){$('#import-status').textContent='No se importó el archivo: '+error.message+' Se conserva el escenario anterior.';}
    finally{event.target.value='';}
  });
  function restoreLocal() {
    let raw;
    try{raw=localStorage.getItem(storageKey);}catch{
      $('#storage-status').textContent='Guardado local no disponible. Puedes calcular y exportar el JSON.';return false;
    }
    try {
      if(!raw)return false;
      const saved=S.read(raw);applyScenario(saved);
      $('#storage-status').textContent=saved.notice||'Escenario recuperado de este navegador. '+(last?'Horarios comprobados.':'Hay cambios pendientes de calcular.');
      return true;
    }catch(error){
      $('#storage-status').textContent='No se pudo recuperar el guardado local: '+error.message;
      $('#status').textContent='Puedes importar un respaldo, restablecer los valores iniciales o generar un escenario nuevo.';
      return true; // Do not silently overwrite unreadable saved data on startup.
    }
  }
  function initAffinities() {
    affinities=[];
    for(let i=0;i<sessions.length;i++)for(let j=i+1;j<sessions.length;j++) {
      const a=sessions[i],b=sessions[j],original=D.affinities.find(x=>E.key(x.a,x.b)===E.key(a.id,b.id));
      affinities.push(original?clone(original):{a:a.id,b:b.id,level:'unknown',reason:'Sin revisión temática específica.'});
    }
  }
  function readConfig() {
    const form=$('#parameters'),c={};
    for(const name of Object.keys(D.defaults)) {
      const el=form.elements.namedItem(name);
      c[name]=el.type==='time'?el.value.split(':').reduce((v,x,i)=>v+Number(x)*(i?1:60),0):Number(el.value);
    }
    return c;
  }
  function setDefaults() {
    for(const [name,value] of Object.entries(D.defaults)) {
      const el=$('#parameters').elements.namedItem(name);el.value=el.type==='time'?time(value):value;
    }
  }
  function renderInputs() {
    $('#sessions tbody').innerHTML=sessions.map(s=>`<tr><td><strong>${esc(s.label)}</strong><br>${esc(s.title)}${s.topic_status?`<br><span class="tag">${esc(s.topic_status)}</span><br><small>${esc(s.topic_basis)}</small>`:''}<br><small>Fila ${s.row} · ${esc(s.organiser)}</small></td><td><input type="number" min="1" max="30" required value="${s.count}" data-session="${s.id}" aria-label="Charlas de ${esc(s.label)}"></td><td>${esc(s.theme)}</td><td>${esc(s.count_basis)}<br><small>${s.speakers.length} nombres consignados; asistencia por confirmar.</small></td></tr>`).join('');
    const labels={unknown:'?',none:'0',partial:'1',medium:'2',strong:'3',hard:'X'};
    $('#matrix').innerHTML='<table><caption>Matriz de afinidad provisional</caption><thead><tr><th>Sesión</th>'+sessions.map((s,i)=>`<th title="${esc(s.label)}" scope="col">${i+1}</th>`).join('')+'</tr></thead><tbody>'+sessions.map((a,i)=>`<tr><th scope="row" title="${esc(a.title)}">${i+1}. ${esc(a.label)}</th>`+sessions.map((b,j)=>{
      if(i>=j)return '<td aria-label="Mitad no editable">—</td>';
      const index=affinities.findIndex(x=>E.key(x.a,x.b)===E.key(a.id,b.id)),r=affinities[index];
      return `<td><select data-affinity="${index}" data-level="${r.level}" title="${esc(r.reason)}" aria-label="Afinidad: ${esc(a.label)} y ${esc(b.label)}">`+Object.entries(labels).map(([level,label])=>`<option value="${level}" ${level===r.level?'selected':''}>${label}</option>`).join('')+'</select></td>';
    }).join('')+'</tr>').join('')+'</tbody></table>';
    $('#session-key').innerHTML=sessions.map((s,i)=>`<span>${i+1}. ${esc(s.label)}</span>`).join('');
  }
  function stop(message) {
    if(worker)worker.terminate();worker=null;
    if(workerURL)URL.revokeObjectURL(workerURL);workerURL=null;
    $('#generate').disabled=false;$('#cancel').disabled=true;
    if(message)$('#status').textContent=message;
  }
  function dirty() {
    hidePopup();stop();stale=true;
    $('#status').textContent='Parámetros modificados. Genera de nuevo para actualizar las propuestas.';
    $('#results').classList.add('stale');
    $('#results').querySelectorAll('button').forEach(b=>b.disabled=true);saveLocal();
  }
  $('#parameters').addEventListener('input',dirty);
  $('#sessions').addEventListener('input',event=>{
    if(event.target.dataset.session) {sessions.find(s=>s.id===event.target.dataset.session).count=Number(event.target.value);dirty();}
  });
  $('#matrix').addEventListener('change',event=>{
    if(event.target.dataset.affinity!==undefined) {
      const relation=affinities[Number(event.target.dataset.affinity)];relation.level=event.target.value;
      relation.reason='Clasificación editada en el planificador.';relation.basis='Revisión del usuario en este escenario.';
      event.target.dataset.level=relation.level;event.target.title=relation.reason;dirty();
    }
  });
  function run(event) {
    event?.preventDefault();if(!$('#parameters').reportValidity())return;
    const badCount=[...document.querySelectorAll('[data-session]')].find(el=>!el.checkValidity());
    if(badCount){$('#sessions').closest('details').open=true;badCount.reportValidity();return;}
    hidePopup();stop();const snapshot={config:readConfig(),sessions:clone(sessions),affinities:clone(affinities),
      source:D.source,source_sha256:D.source_sha256,model_version:D.model_version};
    try {E.checkInput(snapshot.config,snapshot.sessions,snapshot.affinities);}catch(error){$('#status').textContent=error.message;return;}
    stale=false;last=null;saveLocal();$('#results').innerHTML='';$('#results').classList.remove('stale');
    $('#generate').disabled=true;$('#cancel').disabled=false;$('#status').textContent='Buscando alternativas y comprobando restricciones…';
    try {
      workerURL=URL.createObjectURL(new Blob([E.workerSource()],{type:'text/javascript'}));worker=new Worker(workerURL);
      worker.onmessage=({data})=>{
        if(data.progress){$('#status').textContent=`Encontradas ${data.progress.found} propuestas. Buscando alternativas…`;return;}
        stop();if(data.error){$('#status').textContent=data.error;return;}
        last={snapshot,result:data.result};selected=0;renderResults();saveLocal();
      };
      worker.onerror=event=>{stop('No se pudo ejecutar la búsqueda: '+event.message);};worker.postMessage(snapshot);
    }catch(error){stop('No se pudo iniciar el planificador: '+error.message);}
  }
  $('#parameters').addEventListener('submit',run);
  $('#cancel').addEventListener('click',()=>stop('Búsqueda detenida. Puedes ajustar parámetros y volver a generar.'));
  $('#reset').addEventListener('click',()=>{stop();last=null;selected=0;view='week';sessions=clone(D.sessions);initAffinities();setDefaults();renderInputs();$('#results').innerHTML='';$('#import-status').textContent='';dirty();});
  function renderResults() {
    hidePopup();
    const {result:r,snapshot:s}=last;
    if(!r.solutions.length){$('#status').textContent=r.reason;$('#results').innerHTML='<p class="notice">Prueba menos pausas, una jornada más larga, más salas o bloques más cortos. Las incompatibilidades no se relajan automáticamente.</p>';return;}
    $('#status').textContent=`${r.solutions.length} de ${s.config.alternatives} propuestas encontradas y verificadas para este escenario. No se certifica optimalidad.`;
    const shortfall=r.solutions.length<s.config.alternatives?'<p class="notice">No se encontraron todas las alternativas solicitadas. No implica que no existan otras; se exige diversidad y la búsqueda es acotada.</p>':'';
    $('#results').innerHTML=shortfall+'<div class="scroll"><table><caption>Comparación · menor competencia conocida es mejor</caption><thead><tr><th>Propuesta</th><th>Penalización temática</th><th>Minutos-pareja de afinidad desconocida</th><th>Validación</th></tr></thead><tbody>'+r.solutions.map((p,i)=>`<tr class="${i===selected?'selected-row':''}"><td>${i+1}</td><td>${p.metrics.total}</td><td>${p.metrics.unknownMinutes}</td><td>Reglas del escenario verificadas</td></tr>`).join('')+'</tbody></table></div><p class="hint">La penalización suma minutos de coincidencia × peso (1, 2 o 3). Los minutos-pareja cuentan cada pareja simultánea por separado; pueden superar el tiempo de reloj. Afinidad desconocida no significa ausencia de competencia.</p><div class="tabs" role="group" aria-label="Seleccionar propuesta">'+r.solutions.map((_,i)=>`<button class="secondary" data-proposal="${i}" aria-pressed="${i===selected}">Propuesta ${i+1}</button>`).join('')+'</div><div class="actions"><button class="secondary" id="download-json">Descargar escenario y propuestas · JSON</button><button class="secondary" id="download-csv">Descargar esta propuesta · CSV</button></div><div id="schedule"></div>';
    $('#results').querySelectorAll('[data-proposal]').forEach(b=>b.addEventListener('click',()=>{selected=Number(b.dataset.proposal);renderResults();saveLocal();}));
    $('#download-json').addEventListener('click',()=>download('math4ai-propuestas.json',JSON.stringify(last,null,2),'application/json'));
    $('#download-csv').addEventListener('click',exportCSV);renderSchedule();
  }
  function renderSchedule() {
    const {result:r,snapshot:s}=last,p=r.solutions[selected],c=s.config,labels=new Map(s.sessions.map(x=>[x.id,x]));
    const total=s.sessions.reduce((n,x)=>n+x.count,0);
    let html=`<div class="metrics"><div class="metric"><strong>${total}</strong>charlas supuestas</div><div class="metric"><strong>${c.plenaries}</strong>espacios plenarios</div><div class="metric"><strong>${r.calendar.common.filter(e=>e.type==='coffee').length}</strong>coffee breaks totales</div><div class="metric"><strong>${c.rooms}</strong>salas</div></div>`;
    if(p.metrics.pairs.length)html+='<details><summary>Competencia temática residual de esta propuesta</summary><ul>'+p.metrics.pairs.map(x=>`<li>${x.pair.split('|').map(id=>esc(labels.get(id).label)).join(' ↔ ')}: ${x.minutes} minutos, peso ${x.weight}.</li>`).join('')+'</ul></details>';
    html+=`<div class="tabs view-tabs" role="group" aria-label="Formato del horario"><button class="secondary" data-view="daily">Vista 1 · Por día</button><button class="secondary" data-view="week">Vista 2 · Semana horizontal</button></div><p class="hint">Misma propuesta, dos vistas. Pasa el cursor, enfoca con Tab o toca una sesión para ver su ficha; Escape la cierra. Los temas con * son provisionales. Horas de Santiago.</p><div id="week-view">${renderWeek(r,p,c,labels)}</div><div id="daily-view">`;
    for(let day=0;day<5;day++) {
      html+=`<div class="day"><h3>${E.DAYS[day]} de abril${day===4&&c.fridayEnd?' · Fin: '+time(E.dayEnd(c,4)):''}</h3>`;
      if(!r.calendar.active.includes(day)){
        html+='<div class="free">Día libre · sin programación científica</div>';
        if(day===3)html+=`<p class="notice">19:00–${time(1140+c.dinnerMinutes)} · Cena del congreso. Duración provisional.</p>`;
        html+='</div>';continue;
      }
      const entries=[...r.calendar.common.filter(x=>x.day===day),...r.calendar.slots.filter(x=>x.day===day).map(x=>({...x,type:'block'}))].sort((a,b)=>a.start-b.start);
      html+='<div class="scroll"><table class="schedule"><caption class="sr-only">Horario del '+E.DAYS[day]+'</caption><thead><tr><th scope="col">Horario</th>'+Array.from({length:c.rooms},(_,i)=>`<th scope="col">Sala ${i+1}</th>`).join('')+'</tr></thead><tbody>';
      for(const e of entries) {
        html+=`<tr><th scope="row">${time(e.start)}–${time(e.end)}</th>`;
        if(e.type!=='block')html+=`<td colspan="${c.rooms}" class="${e.type}">${esc(e.label)}</td>`;
        else for(let room=1;room<=c.rooms;room++) {
          const a=p.assignments.find(x=>x.slot===e.id&&x.room===room);
          if(!a)html+='<td class="empty">Sin asignación</td>';
          else {
            const session=labels.get(a.session);
            const colors=themeColors[session.theme]||themeColors.Desconocido;
            html+=`<td><button type="button" class="session" data-assignment="${esc(a.id)}" style="border-color:${colors[0]};background:${colors[1]}"><strong>${esc(session.label)}${session.topic_status?' *':''}</strong><span>${time(a.start)}–${time(a.end)} · ${a.count} charlas</span><small>${esc(session.theme)}${a.parts>1?` · parte ${a.part}/${a.parts}`:''}</small></button></td>`;
          }
        }
        html+='</tr>';
      }
      html+='</tbody></table></div></div>';
    }
    $('#schedule').innerHTML=html+'</div>';
    $('#schedule').querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{view=button.dataset.view;setView();saveLocal();}));
    setView();bindPopups();
  }
  function setView() {
    hidePopup();
    $('#week-view').hidden=view!=='week';$('#daily-view').hidden=view!=='daily';
    $('#schedule').querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
  }
  function renderWeek(r,p,c,labels) {
    const start=Math.floor(Math.min(c.start,...r.calendar.common.map(e=>e.start))/60)*60;
    const end=Math.ceil(Math.max(c.end,...r.calendar.common.map(e=>e.end))/60)*60;
    const scale=1.05,height=(end-start)*scale;
    const compactLabels={s06:'Aprend. autosup.',s07:'Optim. no convexa',s09:'Modelos LLM',s10:'Algoritmos de optim.',s13:'Ecs. y ML',s15:'Optim. y modelos',s16:'Alineam. en IA'};
    const position=e=>`top:${(e.start-start)*scale}px;height:${(e.end-e.start)*scale}px;`;
    let axis='';for(let t=start;t<=end;t+=60)axis+=`<span style="top:${(t-start)*scale}px">${time(t)}</span>`;
    let html=`<h3>Semana completa · Propuesta ${selected+1}</h3><div class="week-scroll" tabindex="0" role="region" aria-label="Horario semanal, desplazable horizontalmente"><div class="week-grid" style="--day-min:${Math.max(180,c.rooms*62)}px;--timeline-height:${height}px;--hour-height:${60*scale}px"><div class="week-heading">Hora</div>`;
    for(let day=0;day<5;day++)html+=`<div class="week-heading">${esc(E.DAYS[day])}<small>${!r.calendar.active.includes(day)?'Día libre':'Salas '+Array.from({length:c.rooms},(_,i)=>i+1).join(' · ')}</small></div>`;
    html+=`<div class="time-axis">${axis}</div>`;
    for(let day=0;day<5;day++) {
      html+=`<div class="week-day ${!r.calendar.active.includes(day)?'week-free':''}" aria-label="${esc(E.DAYS[day])}">`;
      if(!r.calendar.active.includes(day))html+='<div class="free-label">Día libre<br><small>Sin programación científica</small></div>';
      for(const e of r.calendar.common.filter(e=>e.day===day))html+=`<div class="week-event common ${e.type}" style="${position(e)}" title="${esc(e.label)} · ${time(e.start)}–${time(e.end)}"><strong>${esc(({plenary:'Plenaria',coffee:'Coffee break',transfer:'Cambio de sala',dinner:'Cena del congreso',lunch:'Almuerzo',registration:'Registro',posters:'Pósteres'})[e.type]||e.label)}</strong>${e.end-e.start>=30?`<small>${time(e.start)}–${time(e.end)}</small>`:''}</div>`;
      if(day===4&&c.fridayEnd&&r.calendar.active.includes(day))html+=`<div class="week-event day-end" style="${position({start:E.dayEnd(c,4),end})}">Fin del viernes · ${time(E.dayEnd(c,4))}</div>`;
      for(const a of p.assignments.filter(a=>a.day===day)) {
        const s=labels.get(a.session),colors=themeColors[s.theme]||themeColors.Desconocido;
        html+=`<button type="button" class="week-event week-session" data-assignment="${esc(a.id)}" style="${position(a)}left:calc(${(a.room-1)*100/c.rooms}% + 2px);width:calc(${100/c.rooms}% - 4px);border-color:${colors[0]};background:${colors[1]}" aria-label="${esc(s.label)}, ${esc(E.DAYS[day])}, sala ${a.room}, ${time(a.start)} a ${time(a.end)}${s.topic_status?', tema provisional':''}"><small>Sala ${a.room}${a.parts>1?` · ${a.part}/${a.parts}`:''}</small><strong>${esc(compactLabels[s.id]||s.label)}${s.topic_status?' *':''}</strong><small>${time(a.start)}–${time(a.end)}</small></button>`;
      }
      html+='</div>';
    }
    return html+'</div></div><p class="hint">Los espacios blancos no tienen actividad asignada. Las franjas comunes ocupan todas las salas. En pantallas pequeñas, desplaza la semana hacia los lados.</p>';
  }
  const popup=document.createElement('div');popup.id='session-popup';popup.className='session-popup';popup.setAttribute('role','tooltip');popup.hidden=true;document.body.append(popup);
  let popupTarget=null,popupTimer=null,pinned=false,visibleViewport=null;
  function hidePopup() {
    clearTimeout(popupTimer);popup.hidden=true;popupTarget?.removeAttribute('aria-describedby');popupTarget=null;pinned=false;
  }
  function placePopup() {
    if(!popupTarget)return;
    const rect=popupTarget.getBoundingClientRect();
    const top=Math.max(8,visibleViewport?.top??0),bottom=Math.min(innerHeight,visibleViewport?.bottom??innerHeight)-8;
    popup.style.maxHeight=Math.max(80,bottom-top)+'px';
    const box=popup.getBoundingClientRect();
    let y=rect.bottom+8;if(y+box.height>bottom)y=rect.top-box.height-8;
    popup.style.top=Math.max(top,Math.min(y,bottom-box.height))+'px';
    popup.style.left=Math.max(8,Math.min(rect.left,innerWidth-box.width-8))+'px';
  }
  function showPopup(target) {
    if(stale||!last)return;
    clearTimeout(popupTimer);
    if(target===popupTarget){placePopup();return;}
    hidePopup();popupTarget=target;
    const a=last.result.solutions[selected].assignments.find(x=>x.id===target.dataset.assignment);
    const s=last.snapshot.sessions.find(x=>x.id===a.session);
    popup.innerHTML=`<strong class="popup-title">${esc(s.title)}</strong><p>${esc(E.DAYS[a.day])} · ${time(a.start)}–${time(a.end)} · Sala ${a.room}<br>${a.count} charlas en este bloque${a.parts>1?` · Parte ${a.part}/${a.parts}`:''}</p><p><b>Organización:</b> ${esc(s.organiser)}<br><b>Participantes consignados:</b> ${s.speakers.length?s.speakers.map(esc).join('; '):'Sin nombres consignados.'}</p>${s.topic_status?`<p class="popup-provisional">${esc(s.topic_status)}<br>${esc(s.topic_basis)}</p>`:''}<small>Borrador. Participación por confirmar; nombres de la sesión completa, sin orden de charlas asignado.</small>`;
    popup.hidden=false;target.setAttribute('aria-describedby',popup.id);placePopup();
  }
  function deferHide() {clearTimeout(popupTimer);if(!pinned)popupTimer=setTimeout(hidePopup,160);}
  function bindPopups() {
    $('#schedule').querySelectorAll('[data-assignment]').forEach(target=>{
      target.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch'&&!pinned)showPopup(target);});
      target.addEventListener('pointerleave',deferHide);
      target.addEventListener('focus',()=>showPopup(target));
      target.addEventListener('blur',()=>{if(!pinned)deferHide();});
      target.addEventListener('click',()=>{if(pinned&&popupTarget===target)hidePopup();else{showPopup(target);pinned=true;}});
    });
    $('.week-scroll').addEventListener('scroll',hidePopup,{passive:true});
  }
  popup.addEventListener('pointerenter',()=>clearTimeout(popupTimer));popup.addEventListener('pointerleave',deferHide);
  document.addEventListener('keydown',event=>{if(event.key==='Escape')hidePopup();});
  document.addEventListener('pointerdown',event=>{if(!popup.contains(event.target)&&!event.target.closest('[data-assignment]'))hidePopup();});
  window.addEventListener('resize',hidePopup);window.addEventListener('scroll',hidePopup,{passive:true});
  window.addEventListener('message',event=>{
    if(event.source===window.parent&&event.data?.type==='math4ai-planner-viewport'&&Number.isFinite(event.data.top)&&Number.isFinite(event.data.bottom)) {
      visibleViewport=event.data;placePopup();
    }
  });
  function download(name,contents,type,allowDraft=false) {
    if(stale&&!allowDraft)return;const url=URL.createObjectURL(new Blob([contents],{type})),a=document.createElement('a');
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function exportCSV() {
    const {snapshot:s,result:r}=last,p=r.solutions[selected],sessionsById=new Map(s.sessions.map(x=>[x.id,x]));
    const rows=[['fecha','inicio','fin','sala','tipo','actividad','charlas','parte','estado']];
    const entries=[...r.calendar.common.map(x=>({...x,room:'Todas',title:x.label})),...p.assignments.map(x=>({...x,type:'sesion',title:sessionsById.get(x.session).title}))].sort((a,b)=>a.day-b.day||a.start-b.start);
    for(const e of entries)rows.push([`2027-04-${12+e.day}`,time(e.start),time(e.end),e.room,e.type,e.title,e.count||'',e.part||'','Provisional']);
    const cell=v=>{let value=String(v);if(/^[=+@-]/.test(value))value="'"+value;return '"'+value.replace(/"/g,'""')+'"';};
    download(`math4ai-propuesta-${selected+1}.csv`,'\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
  }
  initAffinities();setDefaults();renderInputs();
  if(window.parent!==window)new ResizeObserver(()=>window.parent.postMessage({type:'math4ai-planner-height',height:Math.ceil(document.body.getBoundingClientRect().height)},'*')).observe(document.body);
  globalThis.math4aiPlanner={run,getLast:()=>last};
  if(!restoreLocal())setTimeout(()=>run(),50);
})();
