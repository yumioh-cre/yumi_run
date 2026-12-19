const weekdays=['일','월','화','수','목','금','토'];
const safeNum=v=>typeof v==='number'&&Number.isFinite(v)&&v>0?v:null;
const recentActivities=()=>data.activities.filter(a=>a.date>=shifted(-27)&&a.date<=today());
const dateGap=(a,b)=>Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
function renderAnalysis(){
 const recent=recentActivities();
 const days=Array.from({length:28},(_,i)=>{
  const day=shifted(i-27), values=recent.filter(a=>a.date===day).map(a=>safeNum(a.load)).filter(Boolean);
  return {day,value:values.length?values.reduce((s,n)=>s+n,0):null};
 });
 const max=Math.max(1,...days.map(d=>d.value||0));
 $('loadTrend').innerHTML=days.some(d=>d.value!=null)
  ? `<div class="load-bars">${days.map(d=>`<div class="load-column" title="${d.day} · ${d.value==null?'기록 없음':fmt(d.value)}"><span>${d.value==null?'':fmt(d.value)}</span><i style="height:${d.value==null?0:Math.max(2,d.value/max*110)}px"></i></div>`).join('')}</div><div class="muted">${days[0].day} ~ ${today()} · 값이 없는 날은 공백</div>`
  : '<div class="empty">활동별 부하 기록이 없습니다. Garmin 동기화 후 다시 확인하세요.</div>';
 const effects=[...recent].filter(a=>safeNum(a.aerobic)||safeNum(a.anaerobic)).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,12);
 $('effectList').innerHTML=effects.length?effects.map(a=>`<div class="analysis-row"><span>${esc(a.date)} · ${esc(a.type)}</span><b>유산소 ${safeNum(a.aerobic)?fmt(a.aerobic):'—'} · 무산소 ${safeNum(a.anaerobic)?fmt(a.anaerobic):'—'}</b></div>`).join(''):'<div class="empty">훈련 효과 기록이 없습니다.</div>';
 const thresholds=[...data.activities].filter(a=>safeNum(a.threshold_hr)||safeNum(a.threshold_speed)).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,12);
 $('thresholdList').innerHTML=thresholds.length?thresholds.map(a=>{
  const speed=safeNum(a.threshold_speed);
  const seconds=speed&&speed>=1&&speed<=10?Math.round(1000/speed):null;
  const pace=seconds?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' /km':'—';
  return `<div class="analysis-row"><span>${esc(a.date)}</span><b>${safeNum(a.threshold_hr)?fmt(a.threshold_hr)+' bpm':'—'} · ${pace}</b></div>`;
 }).join(''):'<div class="empty">역치 기록이 제공되지 않았습니다.</div>';
 const r=data.recovery||{};
 const latest=rows=>Array.isArray(rows)?[...rows].filter(x=>safeNum(x.value)).sort((a,b)=>b.date.localeCompare(a.date))[0]:null;
 const h=latest(r.hrv),s=latest(r.sleep);
 $('recoveryList').innerHTML=h||s?`${h?`<div class="analysis-row">HRV · ${esc(h.date)} <b>${fmt(h.value)} ms</b></div>`:''}${s?`<div class="analysis-row">수면 · ${esc(s.date)} <b>${fmt(s.value)}시간</b></div>`:''}`:'<div class="empty">공개된 회복 지표가 없습니다.</div>';
}
$('planType').innerHTML=types.map(t=>`<option>${esc(t)}</option>`).join('');
$('planDays').innerHTML=weekdays.map((d,i)=>`<label><input type="checkbox" value="${i}" ${[2,4,6].includes(i)?'checked':''}> ${d}</label>`).join('');
function baselineMinutes(sport){
 const relevant=sport==='달리기'||sport==='트레일러닝'?['달리기','트레일러닝']:[sport];
 return recentActivities().filter(a=>relevant.includes(a.type)).reduce((s,a)=>s+(Number(a.minutes)||0),0)/4;
}
function refreshPlanRaces(){
 const old=$('planRace').value;
 const races=data.races.filter(r=>r.date>=today()).sort((a,b)=>a.date.localeCompare(b.date));
 $('planRace').innerHTML='<option value="">대회 없이 훈련</option>'+races.map((r,i)=>`<option value="${i}">${esc(r.name)} · ${esc(r.date)}</option>`).join('');
 $('planRace').value=races[Number(old)]&&old!==''?old:'';
 const avg=baselineMinutes($('planType').value);
 if(!$('planMinutes').value&&avg>=20)$('planMinutes').value=Math.round(avg);
}
function selectedRace(){
 const v=$('planRace').value;
 return v===''?null:data.races.filter(r=>r.date>=today()).sort((a,b)=>a.date.localeCompare(b.date))[Number(v)]||null;
}
$('planRace').onchange=()=>{const r=selectedRace();if(r&&types.includes(r.type)){$('planType').value=r.type;const avg=baselineMinutes(r.type);$('planMinutes').value=avg>=20?Math.round(avg):''}};
$('planType').onchange=()=>{const avg=baselineMinutes($('planType').value);$('planMinutes').value=avg>=20?Math.round(avg):''};
let plan=[];
const planKinds=['휴식','가벼운 운동','편안한 지속 운동','긴 운동','선택적 템포','대회'];
$('planForm').onsubmit=e=>{
 e.preventDefault();
 const selected=[...$('planDays').querySelectorAll('input:checked')].map(x=>Number(x.value));
 const minutes=Number($('planMinutes').value), condition=$('planCondition').value;
 const race=selectedRace(), sport=$('planType').value, goal=$('planGoal').value.trim();
 if(!selected.length){toast('훈련 가능한 요일을 선택하세요.');return}
 if(condition==='pain'){
  plan=[];$('savePlan').hidden=true;
  $('planOutput').innerHTML='<div class="empty">통증이나 부상이 의심되면 훈련 계획을 보류하세요. 통증이 지속되거나 심하면 의료 전문가와 상담하세요.</div>';return
 }
 plan=[];
 const relevant=sport==='달리기'||sport==='트레일러닝'?['달리기','트레일러닝']:[sport];
 const history=recentActivities().filter(a=>relevant.includes(a.type));
 const consistent=Array.from({length:4},(_,i)=>history.filter(a=>a.date>=shifted(-27+i*7)&&a.date<=shifted(-21+i*7)).length).every(n=>n>=2);
 const hardRecent=history.filter(a=>a.date>=shifted(-2)&&safeNum(a.aerobic)>=4).length;
 const cautious=hardRecent>=2;
 for(let w=0;w<4;w++){
  const dates=Array.from({length:7},(_,i)=>shifted(w*7+i));
  const available=dates.filter(d=>selected.includes(new Date(d+'T12:00:00').getDay())&&(!race||d<race.date));
  const remaining=race?dateGap(race.date,dates[0]):999;
  const taper=remaining<=7?.5:remaining<=14?.75:1;
  const budget=Math.round(minutes*(condition==='tired'?.65:cautious?.8:1)*taper);
  const weights=available.map((_,i)=>i===available.length-1&&available.length>=3?1.5:1);
  const sum=weights.reduce((a,b)=>a+b,0);
  for(const d of dates){
   const i=available.indexOf(d);
   if(race&&d===race.date)plan.push({date:d,kind:'대회',sport,minutes:0,week:w});
   else if(i>=0)plan.push({date:d,kind:condition==='tired'||cautious||taper<1?'가벼운 운동':i===available.length-1&&available.length>=3?'긴 운동':i===0&&available.length>=3&&consistent&&sport==='달리기'?'선택적 템포':'편안한 지속 운동',sport,minutes:Math.max(1,Math.round(budget*weights[i]/sum)),week:w});
   else plan.push({date:d,kind:'휴식',sport,minutes:0,week:w});
  }
 }
 const avg=baselineMinutes($('planType').value);
 $('planOutput').dataset.reason=`${goal?'목표 기록 메모 '+goal+' · ':''}최근 28일 주평균 ${fmt(avg)}분을 참고했습니다. ${condition==='tired'?'피로를 반영해 시간을 줄였습니다. ':cautious?'최근 높은 유산소 효과 기록을 고려해 시간을 줄였습니다. ':''}${race?'대회가 가까우면 시간을 줄입니다.':'대회가 없는 기본 계획입니다.'}`;
 renderPlan();$('savePlan').hidden=false;
};
function renderPlan(){
 const reason=$('planOutput').dataset.reason||'저장된 계획입니다.';
 $('planOutput').className='';
 $('planOutput').innerHTML=`<p class="plan-note">${esc(reason)} 초안은 수정할 수 있습니다. 통증이나 과도한 피로가 있으면 운동을 중단하세요.</p>`+
 Array.from({length:4},(_,w)=>`<div class="plan-week"><h3>${w+1}주차 · ${esc(plan.find(p=>p.week===w)?.date||'')}</h3>${plan.map((p,i)=>p.week===w?`<div class="plan-row"><span>${esc(p.date.slice(5))} (${weekdays[new Date(p.date+'T12:00:00').getDay()]})</span><select aria-label="운동 종류" data-kind="${i}">${planKinds.map(k=>`<option ${p.kind===k?'selected':''}>${k}</option>`).join('')}</select><select aria-label="종목" data-sport="${i}">${types.map(t=>`<option ${p.sport===t?'selected':''}>${t}</option>`).join('')}</select><input aria-label="시간 분" type="number" min="0" max="600" data-minutes="${i}" value="${p.minutes}"></div>`:'' ).join('')}</div>`).join('');
 document.querySelectorAll('[data-kind]').forEach(el=>el.onchange=()=>{plan[+el.dataset.kind].kind=el.value});
 document.querySelectorAll('[data-sport]').forEach(el=>el.onchange=()=>{plan[+el.dataset.sport].sport=el.value});
 document.querySelectorAll('[data-minutes]').forEach(el=>el.onchange=()=>{plan[+el.dataset.minutes].minutes=Math.min(600,Math.max(0,Number(el.value)||0));el.value=plan[+el.dataset.minutes].minutes});
}
$('savePlan').onclick=()=>{try{localStorage.setItem('stride-plan',JSON.stringify({plan,reason:$('planOutput').dataset.reason}));toast('이 브라우저에 계획을 저장했습니다.')}catch{toast('브라우저에 저장하지 못했습니다.')}};
try{
 const saved=JSON.parse(localStorage.getItem('stride-plan')||'null');
 if(saved&&Array.isArray(saved.plan)&&saved.plan.length===28&&saved.plan.every(p=>typeof p.date==='string'&&planKinds.includes(p.kind)&&types.includes(p.sport))){
  plan=saved.plan;$('planOutput').dataset.reason=saved.reason||'저장된 계획';renderPlan();$('savePlan').hidden=false;
 }
}catch{}
