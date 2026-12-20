const $=s=>document.querySelector(s);
const MAXROWS=12, BASE_CAP=9;
let rows=[];
const blank=(o={})=>Object.assign({desc:'',rate:'',km:'',time:'',toll:'',da:'',nda:'',days:'',amount:'',heading:false},o);
const n=v=>parseFloat(v)||0;
const round2=x=>Math.round(x*100)/100;

function suggest(r){ // rate × (km | time | days) + toll + driver allowance + night driver allowance
  if(r.heading) return 0;
  const q=n(r.km)||n(r.time)||n(r.days)||1;
  const base=n(r.rate)?n(r.rate)*q:0;
  return round2(base+n(r.toll)+n(r.da)+n(r.nda));
}
const fmtNum=v=>Number.isInteger(v)?String(v):v.toFixed(2);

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

function render(){
  const el=$('#rows');el.innerHTML='';
  const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/"/g,'&quot;');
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
      +`<input class="desc" data-i="${i}" data-c="desc" value="${esc(r.desc)}" placeholder="${r.heading?'e.g. 16th & 17th Dec 2026':'Particulars'}" autocapitalize="sentences" enterkeyhint="next">`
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
  $('#total').textContent='₹ '+(t?t.toLocaleString('en-IN',{maximumFractionDigits:2}):'0');
  $('#words').textContent=t?'Rupees: '+words(t):'';
  save();
  $('#warn').textContent=rows.length>MAXROWS?`The bill fits ${MAXROWS} lines; remove ${rows.length-MAXROWS}.`:'';
}
$('#rows').addEventListener('input',e=>{
  const i=e.target.dataset.i,c=e.target.dataset.c;if(i==null)return;
  if(c==='heading'){rows[i].heading=e.target.checked;if(rows[i].heading)rows[i].amount='';render();return}
  rows[i][c]=e.target.value;refresh();
});
$('#rows').addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.dataset.s!=null){rows[t.dataset.s].amount=fmtNum(suggest(rows[t.dataset.s]));render()}
  if(t.dataset.x!=null){rows.splice(t.dataset.x,1);render()}
  const mv=(i,j)=>{[rows[i],rows[j]]=[rows[j],rows[i]];render();const el=document.querySelectorAll('.line')[j];if(el)el.scrollIntoView({block:'center',behavior:'smooth'})};
  if(t.dataset.up!=null&&+t.dataset.up>0)mv(+t.dataset.up,+t.dataset.up-1);
  if(t.dataset.down!=null&&+t.dataset.down<rows.length-1)mv(+t.dataset.down,+t.dataset.down+1);
});
const chips=[['Heading',{heading:true}],['Car',{}],['Extra Hrs.',{desc:'Extra Hrs.'}],['Extra Km.',{desc:'Extra Km.'}],['Parking',{desc:'Parking'}],['Toll',{desc:'Toll'}],['Other',{}]];
chips.forEach(([l,o])=>{const b=document.createElement('button');b.type='button';b.textContent='+ '+l;b.onclick=()=>{rows.push(blank(o));render()};$('#chips').appendChild(b)});

// draft is kept on this phone so a reload or a phone call doesn't lose the bill
const FIELDS=['customer','ref','billno','date'];
let ready=false;
function save(){if(!ready)return;try{localStorage.setItem('fireflyDraft',JSON.stringify({f:Object.fromEntries(FIELDS.map(k=>[k,$('#'+k).value])),rows}))}catch(e){}}
function fresh(){
  rows=[{desc:'',heading:true},{desc:'Innova Crysta'},{desc:'Extra Hrs.'},{desc:'Extra Km.'},{desc:'Parking'},{desc:'Toll'}].map(blank);
  FIELDS.forEach(k=>$('#'+k).value='');
  $('#date').valueAsDate=new Date();
  try{const last=localStorage.getItem('lastBill');if(last&&/^\d+$/.test(last))$('#billno').value=String(+last+1)}catch(e){}
}
FIELDS.forEach(k=>$('#'+k).addEventListener('input',save));
$('#reset').onclick=()=>{if(confirm('Clear this bill and start a new one?')){fresh();render()}};
let draft=null;try{draft=JSON.parse(localStorage.getItem('fireflyDraft')||'null')}catch(e){}
if(draft&&Array.isArray(draft.rows)&&draft.rows.length){rows=draft.rows.map(blank);FIELDS.forEach(k=>$('#'+k).value=(draft.f&&draft.f[k])||'')}
else fresh();
ready=true;
render();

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
  [151.6,205.2,222.2,423.2+dy,443.3+dy].forEach(y=>doc.line(8.3,y,460,y));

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
    rich(doc,r.desc,34.4,y,14,{underline:r.heading});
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
async function build(){
  if(rows.length>MAXROWS){alert(`Please keep it to ${MAXROWS} lines.`);return null}
  const doc=await makePDF();
  const no=$('#billno').value.trim();
  try{if(/^\d+$/.test(no))localStorage.setItem('lastBill',no)}catch(e){}
  const name=($('#customer').value.trim()||'bill').replace(/[^\w\- ]+/g,'').slice(0,40);
  return{doc,file:`Firefly bill ${no||'draft'} ${name}.pdf`};
}
$('#pdf').onclick=async()=>{const r=await build();if(r)r.doc.save(r.file)};
$('#share').onclick=async()=>{
  const r=await build();if(!r)return;
  const f=new File([r.doc.output('blob')],r.file,{type:'application/pdf'});
  try{
    if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:r.file});return}
  }catch(e){if(e&&e.name==='AbortError')return}
  r.doc.save(r.file); // browsers that can't share files just download
};
window.__makePDF=makePDF;
