const types=['달리기','트레일러닝','수영','사이클'];
const colors=['#83cdb7','#b8a7e3','#8dc9e8','#f1ba91'];
const icons=['↗','△','≈','◎'];
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const today=()=>iso(new Date());
const shifted=(days)=>{let d=new Date();d.setDate(d.getDate()+days);return iso(d)};
const fmt=n=>Number(n||0).toLocaleString('ko-KR',{maximumFractionDigits:1});
let data={activities:[],metrics:[],races:[]},period='month',view='overview';
let calendarDate=new Date(new Date().getFullYear(),new Date().getMonth(),1);
function toast(s){$('toast').textContent=s;$('toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').style.display='none',4500)}
async function load(){const response=await fetch('/api/dashboard');const result=await response.json();if(!response.ok)throw Error(result.error||'기록을 불러오지 못했습니다.');data=result;render()}
function navigate(v){view=v;['overview','activities','races','analysis','planner'].forEach(k=>$(k).hidden=k!==v);document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('active',b.dataset.view===v));$('crumb').textContent={overview:'OVERVIEW',activities:'ACTIVITIES',races:'RACES',analysis:'ANALYSIS',planner:'PLANNER'}[v];render()}
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>navigate(b.dataset.view));
$('all').onclick=()=>navigate('activities');
function render(){
 $('source').textContent=(data.source==='demo'?'● 예시 데이터':'● Garmin 연결 데이터')+(data.storage==='postgres'?' · DB 저장':' · 임시 저장');
 const month=today().slice(0,7);
 $('metrics').innerHTML=types.map((t,i)=>{
 const a=data.activities.filter(x=>x.type===t&&x.date.startsWith(month));
 return `<div class="metric"><div class="label"><span class="icon" style="color:${colors[i]}">${icons[i]}</span>${t}</div><div class="value">${fmt(a.reduce((s,x)=>s+x.km,0))}<span class="unit">km</span></div><div class="sub">이번 달 · ${a.length}회</div></div>`
 }).join('');
 let w=data.wellness||{};
 $('wellness').innerHTML=w.resting||w.steps!=null?`<span class="eyebrow teal">RECOVERY</span>${w.resting?`<span>안정시 심박수 <b>${fmt(w.resting)} bpm</b></span>`:''}${w.steps!=null?`<span>최근 걸음 수 <b>${fmt(w.steps)} 걸음</b></span>`:''}${w.date?`<span class="muted">${esc(w.date)} 기준</span>`:''}`:'';
 chart();trend();races();records();
 renderCalendar();
 if(typeof renderAnalysis==='function') renderAnalysis();
 if(typeof refreshPlanRaces==='function') refreshPlanRaces();
}
function chart(){
 $('legend').innerHTML=types.map((t,i)=>`<span><i style="background:${colors[i]}"></i>${t}</span>`).join('');
 let keys=[];
 if(period==='day'){for(let i=29;i>=0;i--)keys.push(shifted(-i))}
 else{let d=new Date();d.setDate(1);for(let i=5;i>=0;i--)keys.push(iso(new Date(d.getFullYear(),d.getMonth()-i,1)).slice(0,7))}
 const rows=keys.map(k=>types.map(t=>data.activities.filter(a=>a.type===t&&a.date.startsWith(k)).reduce((s,a)=>s+a.km,0)));
 const max=Math.max(1,...rows.flat());
 const step=Math.pow(10,Math.floor(Math.log10(max)))/2;
 const top=Math.ceil(max/step)*step;
 const axis=[1,.75,.5,.25,0].map(f=>`<span>${fmt(top*f)}</span>`).join('');
 const bars=rows.map((r,i)=>{
 const label=period==='month'?Number(keys[i].slice(5))+'월':keys[i].slice(5).replace('-','/');
 const columns=r.map((n,j)=>n>0?`<div class="series-bar" style="height:${n/top*100}%;background:${colors[j]}" title="${keys[i]} · ${types[j]} · ${fmt(n)} km"><span class="series-value">${fmt(n)}</span></div>`:'<div class="series-empty"></div>').join('');
 return `<div class="series-group">${columns}<span class="xlabel">${label}</span></div>`;
 }).join('');
 $('chart').innerHTML=`<div class="plot grouped"><div class="axis">${axis}</div><div class="plot-scroll"><div class="group-bars ${period}">${bars}</div></div></div><div class="muted">단위 km · ${period==='day'?'최근 30일':'최근 6개월'}</div>`;

}
document.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{period=b.dataset.period;document.querySelectorAll('[data-period]').forEach(x=>x.classList.toggle('selected',x===b));chart()});
function trend(){
 let m=data.metrics.filter(x=>x.date>=shifted(-89)&&Number.isFinite(Number(x.vo2))&&x.vo2!=null).sort((a,b)=>a.date.localeCompare(b.date));
 if(!m.length){$('trend').innerHTML='<div class="empty">VO₂max 기록이 없습니다.</div>';return}
 let vals=m.map(x=>Number(x.vo2)),lo=Math.floor(Math.min(...vals)-1),hi=Math.ceil(Math.max(...vals)+1);
 const points=m.map((x,i)=>[35+i*420/Math.max(1,m.length-1),110-(Number(x.vo2)-lo)/(hi-lo)*90]);
 const path=points.map(p=>p.join(',')).join(' ');
 $('trend').innerHTML=`<div class="value">${fmt(vals.at(-1))}<span class="unit">ml/kg/min</span></div><svg class="trend-svg" viewBox="0 0 470 135" preserveAspectRatio="none" role="img" aria-label="최근 90일 VO2max 추이"><defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#64b69a" stop-opacity=".35"/><stop offset="1" stop-color="#64b69a" stop-opacity=".02"/></linearGradient></defs>${[0,.5,1].map(f=>`<line x1="35" x2="455" y1="${20+90*f}" y2="${20+90*f}" stroke="#e3e9e5"/><text x="0" y="${24+90*f}" font-size="10" fill="#71837b">${fmt(hi-(hi-lo)*f)}</text>`).join('')}<polygon points="35,110 ${path} ${points.at(-1)[0]},110" fill="url(#fill)"/><polyline points="${path}" fill="none" stroke="#25836c" stroke-width="2.5" stroke-linejoin="round"/><text x="35" y="130" font-size="10" fill="#71837b">${esc(m[0].date.slice(5))}</text><text x="455" y="130" text-anchor="end" font-size="10" fill="#71837b">${esc(m.at(-1).date.slice(5))}</text></svg>`;
}
function daysUntil(s){return Math.round((Date.parse(s+'T12:00:00Z')-Date.parse(today()+'T12:00:00Z'))/86400000)}
function dday(n){return n===0?'D-DAY':n>0?'D−'+n:'D+'+(-n)}
function races(){
 let sorted=[...data.races].sort((a,b)=>a.date.localeCompare(b.date));
 let next=sorted.find(r=>daysUntil(r.date)>=0);
 $('nextRace').innerHTML=next?`<div class="racecard"><div class="count">${dday(daysUntil(next.date))}</div><div class="race-name">${esc(next.name)}</div><div class="muted">${esc(next.date)} · ${esc(next.type)}</div></div>`:'<div class="empty">등록된 예정 대회가 없습니다.<br>목표 대회를 등록해 보세요.</div>';
 $('raceList').innerHTML=sorted.length?sorted.map(r=>`<div class="record"><b>${esc(r.name)}</b><span>${esc(r.date)}</span><span class="pill">${dday(daysUntil(r.date))}</span><button class="textbtn" hidden data-delete="${data.races.indexOf(r)}">삭제</button></div>`).join(''):'<div class="empty">등록된 대회가 없습니다.</div>';
 document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('이 대회를 삭제할까요?'))return;let next=data.races.filter((_,i)=>i!==Number(b.dataset.delete));await saveRaces(next)});
}
function recordHTML(a){return a.length?a.map(x=>`<div class="record"><span>${esc(x.date)}</span><span><span class="pill" style="color:${colors[types.indexOf(x.type)]}">${esc(x.type)}</span></span><b>${fmt(x.km)} km</b><span class="muted">${fmt(x.minutes)}분</span></div>`).join(''):'<div class="empty">운동 기록이 없습니다.</div>'}
function records(){
 let a=data.activities.filter(x=>(!$('typeFilter').value||x.type===$('typeFilter').value)&&(!$('monthFilter').value||x.date.startsWith($('monthFilter').value))).sort((a,b)=>b.date.localeCompare(a.date));
 $('totals').textContent=`${a.length}회 · ${fmt(a.reduce((s,x)=>s+x.km,0))} km · ${fmt(a.reduce((s,x)=>s+x.minutes,0))}분`;
 $('activityList').innerHTML=recordHTML(a);
}
types.forEach(t=>{for(const el of [$('typeFilter'),$('raceForm').elements.type]){let o=document.createElement('option');o.value=t;o.textContent=t;el.append(o)}});
$('typeFilter').onchange=records;$('monthFilter').onchange=records;$('clear').onclick=()=>{$('monthFilter').value='';records()};
function openDialog(){$('raceForm').reset();$('raceForm').elements.date.value=today();$('dialog').showModal()}
$('add').onclick=openDialog;$('add2').onclick=openDialog;$('cancel').onclick=()=>$('dialog').close();
async function saveRaces(list){let r=await fetch('/api/races',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(list)});let j=await r.json();if(!r.ok){toast(j.error);return false}await load();return true}
$('raceForm').onsubmit=async e=>{e.preventDefault();let r=Object.fromEntries(new FormData(e.target));if(await saveRaces([...data.races,r])){$('dialog').close();toast('대회를 등록했습니다.')}};
$('sync').onclick=async()=>{let b=$('sync');b.disabled=true;b.textContent='동기화 중…';try{let r=await fetch('/api/sync',{method:'POST'});let j=await r.json();if(!r.ok)throw Error(j.error);await load();toast('Garmin 동기화를 완료했습니다.')}catch(e){toast(e.message)}finally{b.disabled=false;b.textContent='↻   Garmin 동기화'}};
load().catch(e=>toast(e.message||'대시보드를 불러오지 못했습니다.'));

function renderCalendar(){
 const codes=['R','T','S','C'];
 const y=calendarDate.getFullYear(),m=calendarDate.getMonth();
 const first=new Date(y,m,1).getDay(), count=new Date(y,m+1,0).getDate();
 $('calendarMonth').textContent=y+'년 '+(m+1)+'월';
 const headers=['일','월','화','수','목','금','토'].map(d=>`<div class="cal-head">${d}</div>`).join('');
 let cells='';
 const total=Math.ceil((first+count)/7)*7;
 for(let i=0;i<total;i++){
  const day=i-first+1;
  if(day<1||day>count){cells+='<div class="cal-cell outside"></div>';continue}
  const key=iso(new Date(y,m,day));
  const items=data.activities.filter(a=>a.date===key).map(a=>{
   const j=types.indexOf(a.type);
   if(j<0)return '';
   const km=Number(Number(a.km).toFixed(2)).toString();
   return `<div class="cal-activity cal-type-${j}" title="${esc(a.type)} · ${km} km">${codes[j]} ${km}K</div>`;
  }).join('');
  const planned=typeof getPlannedForDate==='function'?getPlannedForDate(key):null;
  const plannedHTML=planned?`<div class="cal-activity planned-entry" title="${esc(planned.sport)} · ${planned.minutes}분">계획 · ${esc(planned.kind)}</div>`:'';
  cells+=`<div class="cal-cell ${key===today()?'is-today':''}"><span class="cal-day">${day}</span>${items}${plannedHTML}</div>`;
 }
 $('calendar').innerHTML=`<div class="calendar-grid">${headers}${cells}</div>`;
 $('nextMonth').disabled=false;
}
function moveMonth(n){calendarDate=new Date(calendarDate.getFullYear(),calendarDate.getMonth()+n,1);renderCalendar()}
$('prevMonth').onclick=()=>moveMonth(-1);
$('nextMonth').onclick=()=>moveMonth(1);
$('currentMonth').onclick=()=>{calendarDate=new Date(new Date().getFullYear(),new Date().getMonth(),1);renderCalendar()};
