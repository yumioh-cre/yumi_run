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
const planKinds=['휴식','가벼운 운동','편안한 지속 운동','긴 운동','템포런','인터벌','언덕 훈련','대회 페이스런','대회'];
let planConfig=null, overrides={}, activeWeek=0, weekPlan=[];
const weekCount=c=>Math.max(1,Math.ceil((c.raceDate?dateGap(c.raceDate,c.start)+1:28)/7));
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
function phaseFor(c,week){
 const dayOffset=week*7;
 const remaining=c.raceDate?dateGap(c.raceDate,c.start)-dayOffset:999;
 if(remaining<=7)return {name:'테이퍼',factor:.45,quality:false};
 if(remaining<=14)return {name:'테이퍼',factor:.65,quality:false};
 if(remaining<=42)return {name:'대회 특화',factor:.9,quality:true};
 if(week<3)return {name:'기초 지구력',factor:.85,quality:false};
 return {name:'훈련 강화',factor:[.9,.95,1,.8][week%4],quality:true};
}
function phaseRanges(c){
 const count=weekCount(c);
 const gap=c.raceDate?dateGap(c.raceDate,c.start):null;
 const points=[0,3,count];
 if(gap!==null)for(const days of [42,14,7])points.push(Math.ceil((gap-days)/7));
 const bounds=[...new Set(points.map(n=>clamp(n,0,count)))].sort((a,b)=>a-b);
 const ranges=[];
 for(let i=0;i<bounds.length-1;i++){
  const start=bounds[i],end=bounds[i+1],name=phaseFor(c,start).name;
  if(ranges.at(-1)?.name===name)ranges.at(-1).end=end;
  else ranges.push({name,start,end});
 }
 return ranges;
}
function buildWeek(c,w){
 const phase=phaseFor(c,w);
 const dates=Array.from({length:7},(_,i)=>shiftFrom(c.start,w*7+i))
  .filter(d=>!c.raceDate||d<=c.raceDate);
 const training=dates.filter(d=>d!==c.raceDate&&c.days.includes(new Date(d+'T12:00:00').getDay()));
 const recoveryWeek=(w+1)%4===0&&phase.name==='훈련 강화';
 const factor=phase.factor*(c.condition==='tired'?.65:1)*(c.cautious?.8:1);
 const budget=Math.round(c.minutes*factor);
 const longDate=training.length>=3&&phase.name!=='테이퍼'?training.at(-1):null;
 const qualityAllowed=c.consistent&&phase.quality&&!recoveryWeek&&c.condition==='normal'&&!c.cautious&&training.length>=3&&['달리기','트레일러닝'].includes(c.sport);
 const qualityDate=qualityAllowed?training.find(d=>d!==longDate&&(!longDate||dateGap(longDate,d)>=2)&&training.indexOf(d)>0):null;
 const weights=training.map(d=>d===longDate?1.5:1);
 const total=weights.reduce((a,b)=>a+b,0);
 return dates.map(d=>{
  let kind='휴식', minutes=0;
  const i=training.indexOf(d);
  if(d===c.raceDate)kind='대회';
  else if(i>=0){
   minutes=Math.round(budget*weights[i]/total);
   kind=c.condition==='tired'||c.cautious||phase.name==='테이퍼'||recoveryWeek?'가벼운 운동':d===longDate?'긴 운동':'편안한 지속 운동';
   if(d===qualityDate&&minutes>=35){
    const choices=phase.name==='대회 특화'
     ? ['대회 페이스런','템포런']
     : c.sport==='트레일러닝'?['템포런','언덕 훈련','인터벌']:['템포런','인터벌'];
    kind=choices[Math.floor(w/2)%choices.length];
   }
  }
  return Object.assign({date:d,kind,sport:c.sport,minutes},overrides[d]||{});
 });
}
function shiftFrom(start,n){
 const d=new Date(start+'T12:00:00');d.setDate(d.getDate()+n);return iso(d);
}
function sessionDetail(p){
 if(p.kind==='휴식')return '회복과 휴식';
 if(p.kind==='대회')return '목표 대회일 · 대회 전후 일정은 직접 조정하세요.';
 const m=Number(p.minutes)||0;
 if(m<15||p.kind==='가벼운 운동'||p.kind==='편안한 지속 운동'||p.kind==='긴 운동')
  return m+'분 · 편안하게 대화할 수 있는 강도로 진행';
 const warm=10,cool=5,main=m-warm-cool;
 if(main<15)return m+'분 · 가벼운 준비 운동 후 편안하게 지속하고 마무리';
 if(p.kind==='인터벌'||p.kind==='언덕 훈련'){
  const work=p.kind==='언덕 훈련'?1:2,rest=2;
  const reps=Math.min(5,Math.floor(main/(work+rest)));
  return '준비 '+warm+'분 → '+reps+'회 반복 ('+work+'분 '+(p.kind==='언덕 훈련'?'완만한 오르막':'통제된 강도')+' + '+rest+'분 회복) → 가볍게 '+(main-reps*(work+rest))+'분 → 마무리 '+cool+'분';
 }
 return '준비 '+warm+'분 → '+(p.kind==='대회 페이스런'?'목표 대회 강도 참고, 무리 없는 지속':'통제된 지속 강도')+' '+main+'분 → 마무리 '+cool+'분';
}
$('planForm').onsubmit=e=>{
 e.preventDefault();
 const days=[...$('planDays').querySelectorAll('input:checked')].map(x=>Number(x.value));
 const minutes=Number($('planMinutes').value),condition=$('planCondition').value;
 const race=selectedRace(),sport=$('planType').value,goal=$('planGoal').value.trim();
 if(!days.length){toast('훈련 가능한 요일을 선택하세요.');return}
 if(condition==='pain'){
  planConfig=null;weekPlan=[];$('savePlan').hidden=true;
  $('planOutput').innerHTML='<div class="empty">통증이나 부상이 의심되면 계획 생성을 보류하세요. 통증이 지속되거나 심하면 의료 전문가와 상담하세요.</div>';return
 }
 const relevant=['달리기','트레일러닝'].includes(sport)?['달리기','트레일러닝']:[sport];
 const history=recentActivities().filter(a=>relevant.includes(a.type));
 const consistent=Array.from({length:4},(_,i)=>history.filter(a=>a.date>=shifted(-27+i*7)&&a.date<=shifted(-21+i*7)).length).every(n=>n>=2);
 const cautious=history.filter(a=>a.date>=shifted(-2)&&safeNum(a.aerobic)>=4).length>=2;
 planConfig={start:today(),raceDate:race?.date||'',raceName:race?.name||'',sport,goal,days,minutes,condition,consistent,cautious};
 overrides={};activeWeek=0;renderPlan();$('savePlan').hidden=false;
};
function renderPlan(){
 if(!planConfig)return;
 const c=planConfig,count=weekCount(c);
 activeWeek=clamp(activeWeek,0,count-1);
 const phase=phaseFor(c,activeWeek);
 weekPlan=buildWeek(c,activeWeek);
 const reason=c.raceDate?c.raceName+' · '+c.raceDate+'까지 '+count+'주':'4주 기본 계획';
 $('planOutput').className='';
 $('planOutput').innerHTML='<p class="plan-note">'+esc(reason)+(c.goal?' · 목표 메모 '+esc(c.goal):'')+' · '+esc(phase.name)+'<br>최근 훈련과 입력한 시간을 기준으로 만든 초안입니다.</p>'+
 '<div class="phase-list">'+phaseRanges(c).map(p=>'<button class="textbtn" data-phase="'+p.start+'">'+esc(p.name)+' · '+(p.start+1)+'~'+p.end+'주</button>').join('')+'</div>'+
 '<div class="calendar-toolbar"><button id="weekPrev" '+(activeWeek===0?'disabled':'')+'>‹</button><b>'+ (activeWeek+1)+' / '+count+'주</b><button id="weekNext" '+(activeWeek===count-1?'disabled':'')+'>›</button><label class="week-jump">주차 <input id="weekNumber" type="number" min="1" max="'+count+'" value="'+(activeWeek+1)+'"></label></div>'+
 '<div class="plan-week"><h3>'+esc(weekPlan[0]?.date||'')+' ~ '+esc(weekPlan.at(-1)?.date||'')+' · '+esc(phase.name)+'</h3>'+
 weekPlan.map((p,i)=>'<div class="plan-row"><span>'+esc(p.date.slice(5))+' ('+weekdays[new Date(p.date+'T12:00:00').getDay()]+')</span>'+
 '<select aria-label="운동 종류" data-kind="'+i+'">'+planKinds.map(k=>'<option '+(p.kind===k?'selected':'')+'>'+k+'</option>').join('')+'</select>'+
 '<select aria-label="종목" data-sport="'+i+'">'+types.map(t=>'<option '+(p.sport===t?'selected':'')+'>'+t+'</option>').join('')+'</select>'+
 '<input aria-label="시간 분" type="number" min="0" max="600" data-minutes="'+i+'" value="'+p.minutes+'"></div>'+
 '<details class="session-detail"><summary>세션 구성 보기</summary><p id="detail'+i+'">'+esc(sessionDetail(p))+'</p></details>').join('')+'</div>';
 $('planOutput').insertAdjacentHTML('afterbegin','<div class="plan-export"><button id="importCalendar" class="textbtn">대시보드 달력에 반영</button><button id="exportIcs" class="textbtn">캘린더 파일 (.ics)</button><button id="exportXlsx" class="textbtn">엑셀 (.xlsx)</button><button id="clearCalendarPlan" class="textbtn">달력 계획 제거</button></div>');
 $('importCalendar').onclick=importCalendarPlan;
 $('clearCalendarPlan').onclick=clearCalendarPlan;
 $('exportIcs').onclick=()=>exportPlan('ics');
 $('exportXlsx').onclick=()=>exportPlan('xlsx');
 document.querySelectorAll('[data-phase]').forEach(el=>el.onclick=()=>{activeWeek=Number(el.dataset.phase);renderPlan()});
 $('weekPrev').onclick=()=>{activeWeek--;renderPlan()};
 $('weekNext').onclick=()=>{activeWeek++;renderPlan()};
 $('weekNumber').onchange=e=>{activeWeek=clamp(Math.round(Number(e.target.value)||1)-1,0,count-1);renderPlan()};
 function update(i,field,value){
  const p=weekPlan[i];p[field]=value;
  overrides[p.date]={...(overrides[p.date]||{}),[field]:value};
  $('detail'+i).textContent=sessionDetail(p);
 }
 document.querySelectorAll('[data-kind]').forEach(el=>el.onchange=()=>update(+el.dataset.kind,'kind',el.value));
 document.querySelectorAll('[data-sport]').forEach(el=>el.onchange=()=>update(+el.dataset.sport,'sport',el.value));
 document.querySelectorAll('[data-minutes]').forEach(el=>el.onchange=()=>{el.value=clamp(Number(el.value)||0,0,600);update(+el.dataset.minutes,'minutes',Number(el.value))});
}
$('savePlan').onclick=()=>{
 if(!planConfig)return;
 try{localStorage.setItem('stride-plan-v2',JSON.stringify({config:planConfig,overrides,week:activeWeek}));toast('이 브라우저에 계획을 저장했습니다.')}catch{toast('브라우저에 저장하지 못했습니다.')}
};
try{
 const saved=JSON.parse(localStorage.getItem('stride-plan-v2')||'null');
 if(saved&&saved.config&&/^\d{4}-\d{2}-\d{2}$/.test(saved.config.start)&&types.includes(saved.config.sport)&&Array.isArray(saved.config.days)&&weekCount(saved.config)>0){
  planConfig=saved.config;overrides=saved.overrides||{};activeWeek=Number(saved.week)||0;
  renderPlan();$('savePlan').hidden=false;
 }
}catch{}

// Calendar plans remain in this browser and never replace Garmin activities.
let calendarPlan=null;
try{calendarPlan=JSON.parse(localStorage.getItem('stride-calendar-plan')||'null')}catch{}
function getPlannedForDate(day){
 if(!calendarPlan?.config)return null;
 const c=calendarPlan.config, gap=dateGap(day,c.start);
 if(!Number.isFinite(gap)||gap<0||(c.raceDate&&day>c.raceDate))return null;
 const w=Math.floor(gap/7);
 if(w>=weekCount(c))return null;
 // Build with the imported overrides, independent of the editor's current plan.
 const previous=overrides;
 try{
  overrides=calendarPlan.overrides||{};
  return buildWeek(c,w).find(p=>p.date===day&&p.kind!=='휴식')||null;
 }finally{overrides=previous}
}
function importCalendarPlan(){
 if(!planConfig)return;
 const next={config:planConfig,overrides};
 try{
  localStorage.setItem('stride-calendar-plan',JSON.stringify(next));
  calendarPlan=next;
  calendarDate=new Date(planConfig.start+'T12:00:00');calendarDate.setDate(1);
  navigate('overview');renderCalendar();toast('이 브라우저의 운동 달력에 계획을 반영했습니다.');
 }catch{toast('달력 계획을 저장하지 못했습니다.')}
}
function clearCalendarPlan(){
 try{localStorage.removeItem('stride-calendar-plan');calendarPlan=null;renderCalendar();toast('달력의 계획 표시를 제거했습니다.')}catch{toast('달력 계획을 제거하지 못했습니다.')}
}
function exportRows(){
 if(!planConfig)return [];
 const count=weekCount(planConfig);
 if(count>523)throw Error('파일 내보내기는 10년 이내 계획을 지원합니다.');
 const rows=[];
 for(let w=0;w<count;w++){
  for(const p of buildWeek(planConfig,w))rows.push({...p,week:w+1,phase:phaseFor(planConfig,w).name,detail:sessionDetail(p)});
 }
 return rows;
}
function downloadFile(bytes,mime,name){
 const url=URL.createObjectURL(new Blob([bytes],{type:mime}));
 const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const utf8=new TextEncoder();
function icsEscape(s){return String(s??'').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,')}
function foldIcs(line){
 const parts=[];let part='',size=0;
 for(const ch of line){
  const n=utf8.encode(ch).length;
  if(size+n>75){parts.push(part);part=' ';size=1}
  part+=ch;size+=n;
 }
 parts.push(part);return parts.join('\r\n');
}
function makeIcs(rows){
 const stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Stride//Training Plan//KO','CALSCALE:GREGORIAN'];
 for(const p of rows.filter(p=>p.kind!=='휴식')){
  const day=p.date.replace(/-/g,''),end=shiftFrom(p.date,1).replace(/-/g,'');
  lines.push('BEGIN:VEVENT','UID:stride-'+planConfig.start+'-'+day+'@stride.local','DTSTAMP:'+stamp,
   'DTSTART;VALUE=DATE:'+day,'DTEND;VALUE=DATE:'+end,
   'SUMMARY:'+icsEscape(p.sport+' · '+p.kind),
   'DESCRIPTION:'+icsEscape(p.phase+' · '+p.minutes+'분\n'+p.detail),
   'END:VEVENT');
 }
 lines.push('END:VCALENDAR');return lines.map(foldIcs).join('\r\n')+'\r\n';
}
function xmlText(s){return String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function zipStored(files){
 const chunks=[],central=[];let offset=0,centralSize=0;
 const crc32=bytes=>{
  let crc=0xffffffff;
  for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
  return (crc^0xffffffff)>>>0;
 };
 const header=(length,fields)=>{
  const bytes=new Uint8Array(length),v=new DataView(bytes.buffer);
  for(const [pos,value,width] of fields){if(width===2)v.setUint16(pos,value,true);else v.setUint32(pos,value,true)}
  return bytes;
 };
 for(const [name,content] of Object.entries(files)){
  const n=utf8.encode(name),b=utf8.encode(content),crc=crc32(b);
  const local=header(30,[[0,0x04034b50,4],[4,20,2],[6,0x800,2],[12,33,2],[14,crc,4],[18,b.length,4],[22,b.length,4],[26,n.length,2]]);
  const dir=header(46,[[0,0x02014b50,4],[4,20,2],[6,20,2],[8,0x800,2],[14,33,2],[16,crc,4],[20,b.length,4],[24,b.length,4],[28,n.length,2],[42,offset,4]]);
  chunks.push(local,n,b);central.push(dir,n);offset+=local.length+n.length+b.length;centralSize+=dir.length+n.length;
 }
 const count=Object.keys(files).length;
 const end=header(22,[[0,0x06054b50,4],[8,count,2],[10,count,2],[12,centralSize,4],[16,offset,4]]);
 return new Blob([...chunks,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function makeXlsx(rows){
 const table=[['주차','날짜','훈련 단계','종목','훈련 종류','시간(분)','세션 구성'],
  ...rows.map(p=>[p.week,p.date,p.phase,p.sport,p.kind,p.minutes,p.detail])];
 const sheet=table.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
  const ref=String.fromCharCode(65+j)+(i+1);
  return typeof v==='number'?'<c r="'+ref+'"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xmlText(v)+'</t></is></c>';
 }).join('')+'</row>').join('');
 const files={
  '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  '_rels/.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':'<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="훈련 계획" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml':'<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="6" width="18" customWidth="1"/><col min="7" max="7" width="75" customWidth="1"/></cols><sheetData>'+sheet+'</sheetData></worksheet>'
 };
 return zipStored(files);
}
function exportPlan(format){
 try{
  const rows=exportRows();if(!rows.length)return;
  if(format==='ics')downloadFile(makeIcs(rows),'text/calendar;charset=utf-8','stride-training.ics');
  else downloadFile(makeXlsx(rows),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','stride-training.xlsx');
  toast('훈련 계획 파일을 만들었습니다.');
 }catch(e){toast(e.message||'파일을 만들지 못했습니다.')}
}
