const $=s=>document.querySelector(s);
const MAXROWS=12, BASE_CAP=9;
const STATUS={draft:'Draft',sent:'Sent',approved:'Approved',discarded:'Discarded'};
let rows=[];
let cur=null;            // the register record being edited (null = brand-new bill)
let register=[];         // every bill, newest synced copy
let tab='new', filter='all', openId=null;

const blank=(o={})=>Object.assign({desc:'',rate:'',km:'',time:'',toll:'',da:'',nda:'',days:'',amount:'',heading:false,underline:false},o);
const n=v=>parseFloat(v)||0;
const round2=x=>Math.round(x*100)/100;
const uid=()=>(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));
const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');

function suggest(r){ // rate × (km | time | days) + toll + driver allowance + night driver allowance
  if(r.heading) return 0;
  const q=n(r.km)||n(r.time)||n(r.days)||1;
  const base=n(r.rate)?n(r.rate)*q:0;
  return round2(base+n(r.toll)+n(r.da)+n(r.nda));
}
const fmtNum=v=>Number.isInteger(v)?String(v):v.toFixed(2);
const inr=v=>'₹ '+v.toLocaleString('en-IN',{maximumFractionDigits:2});

function words(num){
  const a=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const b=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  const two=x=>x<20?a[x]:b[Math.floor(x/10)]+(x%10?' '+a[x%10]:'');
  let r=Math.floor(num+1e-9),p=Math.round((num-r)*100);
  const cr=Math.floor(r/1e7);r%=1e7;const lk=Math.floor(r/1e5);r%=1e5;const th=Math.floor(r/1e3);r%=1e3;
  const h=Math.floor(r/100),t=r%100;
  const out=[];
  if(cr)out.push(two(cr)+' Crore');if(lk)out.push(two(lk)+' Lakh');if(th)out.push(two(th)+' Thousand');
  if(h)out.push(a[h]+' Hundred');
  let s=out.join(' ');
  if(t) s+=(s?' & ':'')+two(t);
  if(!s) s='Zero';
  if(p) s+=' & '+two(p)+' Paise';
  return s+' Only.';
}
const total=()=>round2(rows.reduce((t,r)=>t+(r.heading?0:n(r.amount)),0));
const fmtDate=v=>{if(!v)return'';const[y,m,d]=v.split('-');return `${+d}/${+m}/${y}`};
const fmtDateShort=v=>{if(!v)return'';const[y,m,d]=v.split('-');return `${+d}/${+m}/${y}`};
function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>t.hidden=true,3200)}

/* ---------------- register: this device + shared copy on the server ---------------- */
const REG_KEY='fireflyRegister2';
function loadLocal(){try{register=JSON.parse(localStorage.getItem(REG_KEY)||'[]')||[]}catch(e){register=[]}}
function saveLocal(){try{localStorage.setItem(REG_KEY,JSON.stringify(register))}catch(e){}}
const strip=r=>{const o={...r};delete o._dirty;return o};
let syncState='idle';
function syncText(){
  const dirty=register.filter(r=>r._dirty).length;
  if(syncState==='syncing')return'Syncing…';
  if(dirty)return`${dirty} change${dirty>1?'s':''} saved on this phone, waiting to sync`;
  if(syncState==='offline')return'Offline — showing what is saved on this phone';
  return'All bills synced across your devices';
}
async function push(rec){
  try{
    const r=await fetch('api/bills',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({bill:strip(rec)})});
    if(!r.ok)throw new Error('http '+r.status);
    const {bill}=await r.json();
    const i=register.findIndex(x=>x.id===bill.id);
    if(i>=0){ if(bill.updatedAt>register[i].updatedAt)register[i]=bill; else delete register[i]._dirty }
    saveLocal();syncState='ok';
  }catch(e){syncState='offline'}
  renderBills();
}
async function syncAll(){
  syncState='syncing';renderBills();
  try{
    const r=await fetch('api/bills',{cache:'no-store'});
    if(!r.ok)throw new Error('http '+r.status);
    const {bills}=await r.json();
    const byId=new Map(register.map(x=>[x.id,x]));
    for(const rb of bills){
      const l=byId.get(rb.id);
      if(!l||rb.updatedAt>l.updatedAt)byId.set(rb.id,rb);
    }
    register=[...byId.values()];
    if(cur){const c=register.find(x=>x.id===cur.id);if(c&&c.updatedAt>cur.updatedAt)cur=c}
    saveLocal();syncState='ok';
    await Promise.all(register.filter(x=>x._dirty).map(push));
  }catch(e){syncState='offline'}
  renderAll();
}
function upsert(rec){
  rec.updatedAt=Date.now();rec._dirty=true;
  const i=register.findIndex(x=>x.id===rec.id);
  if(i<0)register.push(rec);else register[i]=rec;
  if(cur&&cur.id===rec.id)cur=rec;
  saveLocal();renderAll();push(rec);
  return rec;
}
function snapshot(status){
  const base=cur||{id:uid(),createdAt:Date.now()};
  return{...base,no:$('#billno').value.trim(),status,customer:$('#customer').value.trim(),ref:$('#ref').value.trim(),
    date:$('#date').value,total:total(),rows:JSON.parse(JSON.stringify(rows))};
}

/* ---------------- bill numbers ---------------- */
const numOf=r=>/^\d+$/.test(r.no||'')?+r.no:NaN;
function numberHelp(){
  const others=register.filter(r=>!cur||r.id!==cur.id);
  const live=others.filter(r=>r.status!=='discarded'&&!isNaN(numOf(r)));
  const max=live.length?Math.max(...live.map(numOf)):0;
  const lastRec=live.find(r=>numOf(r)===max);
  const used=new Set(live.map(numOf));
  const gaps=[...new Set(others.filter(r=>r.status==='discarded'&&!isNaN(numOf(r))&&!used.has(numOf(r))).map(numOf))].sort((a,b)=>b-a).slice(0,3);
  return{max,lastRec,next:max+1,gaps,has:live.length>0};
}
function renderNumHelp(){
  const h=numberHelp(),v=$('#billno').value.trim(),el=$('#numhelp');
  if(!h.has&&!h.gaps.length){el.innerHTML='<span class="last">No earlier bills saved yet. Type your bill number; it is remembered from now on.</span>';}
  else{
    let html='';
    if(h.has)html+=`<span class="last">Last bill: <b>#${h.max}</b>${h.lastRec.customer?' · '+esc(h.lastRec.customer):''} · ${STATUS[h.lastRec.status]}</span>`;
    html+='<div class="pills">';
    if(h.has)html+=`<button class="pill ${v==String(h.next)?'on':''}" data-use="${h.next}" type="button">Use ${h.next}</button>`;
    h.gaps.forEach(g=>html+=`<button class="pill alt ${v==String(g)?'on':''}" data-use="${g}" type="button">Reuse ${g}</button>`);
    html+='</div>';
    el.innerHTML=html;
  }
  const c=conflict(),d=$('#dup');
  if(c){d.hidden=false;d.innerHTML=`Bill ${esc(c.no)} is already used${c.customer?' by '+esc(c.customer):''} (${STATUS[c.status]}). <button type="button" data-open="${c.id}">Open it</button>`}
  else d.hidden=true;
}
function conflict(){
  const v=$('#billno').value.trim();if(!v)return null;
  return register.find(r=>(!cur||r.id!==cur.id)&&r.status!=='discarded'&&String(r.no)===v)||null;
}
$('#numhelp').addEventListener('click',e=>{const b=e.target.closest('[data-use]');if(!b)return;$('#billno').value=b.dataset.use;saveDraft();renderNumHelp()});
$('#dup').addEventListener('click',e=>{const b=e.target.closest('[data-open]');if(b)openBill(b.dataset.open)});

/* ---------------- line editor ---------------- */
function render(){
  const el=$('#rows');el.innerHTML='';
  const last=rows.length-1;
  rows.forEach((r,i)=>{
    const d=document.createElement('div');d.className='line'+(r.heading?' is-head':'');
    const num=(c,l)=>`<div><label>${l}</label><input data-i="${i}" data-c="${c}" value="${esc(r[c])}" inputmode="decimal" enterkeyhint="next"></div>`;
    d.innerHTML=
      `<div class="line-top"><span class="n">Line ${i+1}</span><span class="ctl">`
      +`<button class="mv" data-up="${i}" type="button" aria-label="Move line ${i+1} up" ${i===0?'disabled':''}>▲</button>`
      +`<button class="mv" data-down="${i}" type="button" aria-label="Move line ${i+1} down" ${i===last?'disabled':''}>▼</button>`
      +`<label class="switch"><input type="checkbox" data-i="${i}" data-c="heading" ${r.heading?'checked':''}>Heading</label>`
      +`<button class="del" data-x="${i}" type="button" aria-label="Remove line ${i+1}">✕</button></span></div>`
      +`<div class="desc-row"><input class="desc${r.underline?' ul':''}" data-i="${i}" data-c="desc" value="${esc(r.desc)}" placeholder="${r.heading?'e.g. 16th & 17th Dec 2026':'Particulars'}" autocapitalize="sentences" enterkeyhint="next">`
      +(r.heading?'':`<button class="ulbtn" data-u="${i}" type="button" aria-label="Underline line ${i+1}" title="Underline" aria-pressed="${!!r.underline}">U</button>`)+'</div>'
      +(r.heading?'':`<div class="nums">${num('rate','Rate')}${num('km','Km')}${num('time','Time')}${num('toll','Toll')}</div>`
      +`<div class="allow">${num('da','Driver allowance')}${num('nda','Night driver allowance')}</div>`
      +`<div class="amtbox"><div><label>× Days</label><input data-i="${i}" data-c="days" value="${esc(r.days)}" inputmode="decimal"></div>`
      +`<div><label>Amount</label><input data-i="${i}" data-c="amount" value="${esc(r.amount)}" inputmode="decimal"></div>`
      +`<button class="sug" data-s="${i}" type="button"></button></div>`);
    el.appendChild(d);
  });
  refresh();
}
function refresh(){
  document.querySelectorAll('[data-s]').forEach(b=>{
    const r=rows[b.dataset.s],s=suggest(r);
    b.textContent=s?'Use '+fmtNum(s):'';
    b.style.display=s&&String(s)!==String(r.amount)?'':'none';
  });
  const t=total();
  $('#total').textContent=inr(t);
  $('#words').textContent=t?'Rupees: '+words(t):'';
  $('#warn').textContent=rows.length>MAXROWS?`The bill fits ${MAXROWS} lines; remove ${rows.length-MAXROWS}.`:'';
  saveDraft();
}
$('#rows').addEventListener('input',e=>{
  const i=e.target.dataset.i,c=e.target.dataset.c;if(i==null)return;
  if(c==='heading'){rows[i].heading=e.target.checked;if(rows[i].heading)rows[i].amount='';render();return}
  rows[i][c]=e.target.value;refresh();
});
$('#rows').addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.dataset.s!=null){rows[t.dataset.s].amount=fmtNum(suggest(rows[t.dataset.s]));render()}
  if(t.dataset.u!=null){
    const r=rows[t.dataset.u];r.underline=!r.underline;
    t.setAttribute('aria-pressed',r.underline);t.previousElementSibling.classList.toggle('ul',r.underline);saveDraft();
  }
  if(t.dataset.x!=null){rows.splice(t.dataset.x,1);render()}
  const mv=(i,j)=>{[rows[i],rows[j]]=[rows[j],rows[i]];render();const el=document.querySelectorAll('.line')[j];if(el)el.scrollIntoView({block:'center',behavior:'smooth'})};
  if(t.dataset.up!=null&&+t.dataset.up>0)mv(+t.dataset.up,+t.dataset.up-1);
  if(t.dataset.down!=null&&+t.dataset.down<rows.length-1)mv(+t.dataset.down,+t.dataset.down+1);
});
const chips=[['Heading',{heading:true}],['Car',{}],['Extra Hrs.',{desc:'Extra Hrs.'}],['Extra Km.',{desc:'Extra Km.'}],['Parking',{desc:'Parking'}],['Toll',{desc:'Toll'}],['Other',{}]];
chips.forEach(([l,o])=>{const b=document.createElement('button');b.type='button';b.className='pill'+(o.heading?' alt':'');b.style.flex='none';b.textContent='+ '+l;b.onclick=()=>{rows.push(blank(o));render()};$('#chips').appendChild(b)});

/* ---------------- draft on this phone (survives reloads) ---------------- */
const FIELDS=['customer','ref','billno','date'];
let ready=false;
function saveDraft(){
  if(!ready)return;
  try{localStorage.setItem('fireflyDraft2',JSON.stringify({f:Object.fromEntries(FIELDS.map(k=>[k,$('#'+k).value])),rows,cur}))}catch(e){}
  renderEditing();
}
function freshForm(){
  cur=null;
  rows=[{desc:'',heading:true},{desc:'Innova Crysta'},{desc:'Extra Hrs.'},{desc:'Extra Km.'},{desc:'Parking'},{desc:'Toll'}].map(blank);
  FIELDS.forEach(k=>$('#'+k).value='');
  $('#date').valueAsDate=new Date();
  const h=numberHelp();if(h.has)$('#billno').value=String(h.next);
}
function renderEditing(){
  const b=$('#editing');
  if(cur&&register.some(r=>r.id===cur.id)){b.hidden=false;$('#editingText').textContent=`Editing bill #${cur.no||'?'} · ${STATUS[(register.find(r=>r.id===cur.id)||cur).status]}`}
  else b.hidden=true;
  renderNumHelp();
}
FIELDS.forEach(k=>$('#'+k).addEventListener('input',()=>{saveDraft()}));
$('#closeEdit').onclick=()=>{freshForm();render();renderEditing()};
$('#reset').onclick=()=>{if(confirm('Clear this bill and start a new one? Saved bills in the Bills tab are not touched.')){freshForm();render()}};

/* ---------------- Bills tab ---------------- */
function openBill(id){
  const r=register.find(x=>x.id===id);if(!r)return;
  cur=r;rows=(r.rows||[]).map(blank);if(!rows.length)rows=[blank()];
  $('#customer').value=r.customer||'';$('#ref').value=r.ref||'';$('#billno').value=r.no||'';$('#date').value=r.date||'';
  setTab('new');render();window.scrollTo(0,0);
}
function duplicateBill(id){
  const r=register.find(x=>x.id===id);if(!r)return;
  cur=null;rows=(r.rows||[]).map(blank);
  $('#customer').value=r.customer||'';$('#ref').value=r.ref||'';$('#date').valueAsDate=new Date();
  const h=numberHelp();$('#billno').value=h.has?String(h.next):'';
  setTab('new');render();window.scrollTo(0,0);toast('Copied into a new bill');
}
function setStatus(id,status){
  const r=register.find(x=>x.id===id);if(!r)return;
  upsert({...r,status});
  toast(`Bill #${r.no} → ${STATUS[status]}`);
}
function renderFilters(){
  const counts={all:register.length};Object.keys(STATUS).forEach(k=>counts[k]=register.filter(r=>r.status===k).length);
  $('#filters').innerHTML=['all','draft','sent','approved','discarded'].map(k=>`<button class="pill ${filter===k?'on':''}" data-f="${k}" type="button" style="flex:none">${k==='all'?'All':STATUS[k]} ${counts[k]}</button>`).join('');
}
function renderBills(){
  $('#cnt').textContent=register.filter(r=>r.status!=='discarded').length;
  $('#syncText').textContent=syncText();
  if(tab!=='bills')return;
  renderFilters();
  const list=register.filter(r=>filter==='all'||r.status===filter)
    .sort((a,b)=>(numOf(b)||0)-(numOf(a)||0)||b.updatedAt-a.updatedAt);
  if(!list.length){$('#list').innerHTML=`<div class="empty">${register.length?'No bills here.':'No bills yet. Fill in a bill and tap Save, Share or Download PDF — it will show up here.'}</div>`;return}
  $('#list').innerHTML=list.map(r=>{
    const open=openId===r.id;
    const acts=[];
    acts.push(`<button class="act" data-a="open" data-id="${r.id}" type="button">${r.status==='discarded'?'View':'Open'}</button>`);
    if(r.status==='draft')acts.push(`<button class="act" data-a="sent" data-id="${r.id}" type="button">Mark sent</button>`);
    if(r.status==='sent'||r.status==='draft')acts.push(`<button class="act ok" data-a="approved" data-id="${r.id}" type="button">Approved ✓</button>`);
    if(r.status==='approved')acts.push(`<button class="act" data-a="sent" data-id="${r.id}" type="button">Back to Sent</button>`);
    if(r.status==='sent')acts.push(`<button class="act" data-a="draft" data-id="${r.id}" type="button">Back to Draft</button>`);
    acts.push(`<button class="act" data-a="dup" data-id="${r.id}" type="button">Duplicate</button>`);
    acts.push(r.status==='discarded'?`<button class="act ok" data-a="draft" data-id="${r.id}" type="button">Restore</button>`:`<button class="act bad" data-a="discarded" data-id="${r.id}" type="button">Discard</button>`);
    return `<article class="bill ${r.status}">
      <button class="bill-head" data-toggle="${r.id}" type="button" aria-expanded="${open}">
        <span class="no">#${esc(r.no||'—')}</span>
        <span class="who"><span>${esc(r.customer||'No name')}</span><small>${esc(r.ref?r.ref+' · ':'')}${fmtDateShort(r.date)} · ${inr(r.total||0)}</small></span>
        <span class="chip st-${r.status}">${STATUS[r.status]}</span>
      </button>
      ${open?`<div class="bill-actions">${acts.join('')}</div>`:''}
    </article>`}).join('');
}
$('#filters').addEventListener('click',e=>{const b=e.target.closest('[data-f]');if(b){filter=b.dataset.f;renderBills()}});
$('#list').addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.dataset.toggle){openId=openId===t.dataset.toggle?null:t.dataset.toggle;renderBills();return}
  const id=t.dataset.id,a=t.dataset.a;
  if(a==='open')openBill(id);
  else if(a==='dup')duplicateBill(id);
  else if(a)setStatus(id,a);
});
$('#syncNow').onclick=syncAll;
function setTab(t){
  tab=t;
  $('#viewNew').hidden=t!=='new';$('#viewBills').hidden=t!=='bills';
  $('#tabNew').classList.toggle('on',t==='new');$('#tabBills').classList.toggle('on',t==='bills');
  $('#bar').hidden=t!=='new';document.body.classList.toggle('no-bar',t!=='new');
  if(t==='bills')renderBills();
}
$('#tabNew').onclick=()=>setTab('new');
$('#tabBills').onclick=()=>{setTab('bills');syncAll()};
function renderAll(){renderBills();renderEditing();}

/* ---------------- start up ---------------- */
loadLocal();
let draft=null;try{draft=JSON.parse(localStorage.getItem('fireflyDraft2')||'null')}catch(e){}
if(draft&&Array.isArray(draft.rows)&&draft.rows.length){
  rows=draft.rows.map(blank);FIELDS.forEach(k=>$('#'+k).value=(draft.f&&draft.f[k])||'');
  cur=draft.cur&&register.find(r=>r.id===draft.cur.id)||null;
}else freshForm();
ready=true;
render();renderAll();
syncAll();

/* ---------- PDF (matches the FireFly_bill_sidd layout, 468 x 648 pt) ---------- */
const BLUE=[0x44,0x72,0xC4],LINK=[0x05,0x63,0xC1],EO=[0x2E,0x74,0xB5];
async function img(url){const r=await fetch(url);const b=await r.blob();return new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result);f.readAsDataURL(b)})}

function tint(src,rgb){ // grey mask -> purple PNG with transparency
  return new Promise(ok=>{const im=new Image();im.onload=()=>{
    const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
    const g=c.getContext('2d');g.drawImage(im,0,0);
    const d=g.getImageData(0,0,c.width,c.height),px=d.data;
    for(let i=0;i<px.length;i+=4){const a=px[i];px[i]=rgb[0];px[i+1]=rgb[1];px[i+2]=rgb[2];px[i+3]=a}
    g.putImageData(d,0,0);ok(c.toDataURL('image/png'))};im.src=src})}

function rich(doc,text,x,y,size,opt={}){ // superscript ordinals: 16th, 1st, 2nd
  const parts=text.split(/(?<=\d)(st|nd|rd|th)\b/);
  let cx=x;
  for(let k=0;k<parts.length;k++){
    const p=parts[k];if(!p)continue;
    const sup=k%2===1;
    const s=sup?size*0.58:size;
    doc.setFontSize(s);
    doc.text(p,cx,sup?y-size*0.4:y);
    cx+=doc.getTextWidth(p);
  }
  if(opt.underline){doc.setLineWidth(0.7);doc.line(x,y+1.6,cx,y+1.6)}
  return cx;
}

async function makePDF(){
  const {jsPDF}=window.jspdf;
  const doc=new jsPDF({unit:'pt',format:[468,648]});
  doc.addFileToVFS('Carlito-Bold.ttf',window.CARLITO_B64);
  doc.addFont('Carlito-Bold.ttf','Carlito','bold');
  const [hdr,wmMask,sig]=await Promise.all([img('assets/header.png'),img('assets/watermark.png'),img('assets/signature.png')]);
  const wm=await tint(wmMask,[0x70,0x2F,0xA0]);
  const lines=rows.filter(r=>r.desc||n(r.amount)||r.heading&&r.desc);
  const dy=Math.max(0,lines.length-BASE_CAP)*21.34;
  const col=c=>doc.setTextColor(c[0],c[1],c[2]);
  const T=(txt,x,y,size,o={})=>{doc.setFont('times','bold');doc.setFontSize(size);col(o.c||[0,0,0]);doc.text(txt,x,y,{align:o.a||'left'})};
  const C=(txt,x,y,size,o={})=>{doc.setFont('Carlito','bold');doc.setFontSize(size);col(o.c||BLUE);doc.text(txt,x,y,{align:o.a||'left'})};

  // frame + rules
  doc.setDrawColor(0,0,0);doc.setLineWidth(1.68);doc.rect(24.6,24.6,419.04,599.04);
  doc.setLineWidth(0.72);
  [151.6,205.2,222.2,423.2+dy,443.3+dy].forEach(y=>doc.line(24.6,y,443.64,y));

  // watermark + header image
  doc.addImage(wm,'PNG',160.2,312.6,147.5,22.9);
  doc.addImage(hdr,'PNG',118,68,190,46);
  T('26, N.A.Sawant Marg,Colaba,Mumbai-400 005',234,125,12,{c:BLUE,a:'center'});
  // contact line: "Mob:... Email: <link>"
  const mob='Mob:9869657778 / 7977139234   ',em='Email:',addr=' fireflycars1@gmail.com';
  doc.setFont('times','bold');doc.setFontSize(12);
  const w1=doc.getTextWidth(mob),w2=doc.getTextWidth(em),w3=doc.getTextWidth(addr);
  let x0=234-(w1+w2+w3)/2;
  T(mob,x0,141.9,12,{c:BLUE});T(em,x0+w1,141.9,12,{c:BLUE});T(addr,x0+w1+w2,141.9,12,{c:LINK});
  doc.setDrawColor(LINK[0],LINK[1],LINK[2]);doc.setLineWidth(0.6);doc.line(x0+w1+w2+doc.getTextWidth(' '),143.4,x0+w1+w2+w3,143.4);

  // name / date / ref / bill
  C('Name:',30.6,166.8,14);T($('#customer').value,72,166.8,14);
  T('Date:',338.7,166.8,12,{c:BLUE});
  doc.setFont('times','bold');doc.setFontSize(12);
  T(fmtDate($('#date').value),338.7+doc.getTextWidth('Date:'),166.8,12);
  C('Ref:',33.5,192.4,14);T($('#ref').value,62.7,192.4,14);
  T('Bill No.',337.6,192.4,12,{c:BLUE});
  doc.setFont('times','bold');doc.setFontSize(12);
  T($('#billno').value,337.6+doc.getTextWidth('Bill No. '),192.4,12);

  // column heads
  [['Particulars',39.6,'left'],['Rate',225.8,'center'],['Km',265.6,'center'],['Time',303.6,'center'],['Toll',339.2,'center'],['Amount',406.8,'center']]
    .forEach(([t,x,a])=>C(t,x,217.8,12.4,{a}));

  // rows
  doc.setDrawColor(0,0,0);
  lines.forEach((r,k)=>{
    const y=243.2+21.34*k;
    doc.setFont('times','bold');col([0,0,0]);
    rich(doc,r.desc,34.4,y,14,{underline:r.heading||r.underline});
    if(r.heading)return;
    const put=(v,x)=>{if(String(v).trim()!=='')T(String(v),x,y,14,{a:'center'})};
    put(r.rate,224.6);put(r.km,262);put(r.time,300.3);put(r.toll,339);
    if(String(r.amount).trim()!=='')T(String(n(r.amount)===Math.round(n(r.amount))?Math.round(n(r.amount)):n(r.amount).toFixed(2)),408.5,y,14,{a:'center'});
  });

  // total + words
  const tot=total();
  T('Total',319.9,437.7+dy,14);
  T(String(Number.isInteger(tot)?tot:tot.toFixed(2)),408.2,437.6+dy,13,{a:'center'});
  C('Rupees:',38.2,479.4+dy,12);
  doc.setFont('times','bold');doc.setFontSize(14);
  const wd=tot?words(tot):'';
  T(wd,82.2,479.4+dy,14);
  doc.setDrawColor(0,0,0);doc.setLineWidth(1.3);doc.line(82.2,481.5+dy,82.2+doc.getTextWidth(wd),481.5+dy);

  // E&O + signature
  T('E&O',388,501.4+dy,10,{c:EO});
  doc.addImage(sig,'PNG',341.2,487.7+dy,100.5,59.4);
  T('For Firefly',377.9,542.1+dy,10,{c:BLUE});
  return doc;
}
/* ---------------- save / share / download ---------------- */
function guards(){
  if(rows.length>MAXROWS){alert(`Please keep it to ${MAXROWS} lines.`);return false}
  const c=conflict();
  if(c&&!confirm(`Bill ${c.no} is already used${c.customer?' by '+c.customer:''} (${STATUS[c.status]}). Use the same number again?`))return false;
  return true;
}
function record(kind){ // kind: 'draft' on Save, 'sent' after a PDF leaves the app
  const no=$('#billno').value.trim();
  if(!no){toast('Not recorded: enter a bill number first');return null}
  const prev=cur?register.find(r=>r.id===cur.id):null;
  let status=kind;
  if(prev&&kind==='draft')status=prev.status;                       // saving never downgrades a sent/approved bill
  if(prev&&kind==='sent'&&prev.status==='approved')status='approved';
  const rec=snapshot(status);
  cur=rec;                       // from now on this form edits that same bill (no duplicate on 2nd tap)
  upsert(rec);
  return rec;
}
async function build(){
  if(!guards())return null;
  const doc=await makePDF();
  const no=$('#billno').value.trim();
  const name=($('#customer').value.trim()||'bill').replace(/[^\w\- ]+/g,'').slice(0,40);
  return{doc,file:`Firefly bill ${no||'draft'} ${name}.pdf`};
}
$('#save').onclick=()=>{if(!conflict()||confirm('That bill number is already used. Save anyway?')){const r=record('draft');if(r)toast(`Bill #${r.no} saved as ${STATUS[r.status]}`)}};
$('#pdf').onclick=async()=>{
  const r=await build();if(!r)return;
  r.doc.save(r.file);
  const rec=record('sent');if(rec)toast(`Bill #${rec.no} marked ${STATUS[rec.status]} — update approval in Bills`);
};
$('#share').onclick=async()=>{
  const r=await build();if(!r)return;
  const f=new File([r.doc.output('blob')],r.file,{type:'application/pdf'});
  try{
    if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:r.file})}
    else r.doc.save(r.file);
  }catch(e){if(e&&e.name==='AbortError')return;r.doc.save(r.file)}
  const rec=record('sent');if(rec)toast(`Bill #${rec.no} marked ${STATUS[rec.status]} — update approval in Bills`);
};
window.__makePDF=makePDF;
