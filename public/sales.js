/* Sales tab: everything here is worked out on the device from the bill register (no extra storage).
   A sale is a bill that is Sent or Approved; drafts and discarded bills are left out. Months go by bill date. */
const Sales=(()=>{
  const pad=x=>String(x).padStart(2,'0');
  const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const dateOf=b=>{if(b.date)return b.date;const d=new Date(b.createdAt);return`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
  const keyOf=c=>String(c||'').trim().replace(/\s+/g,' ').toLowerCase();
  const sum=l=>Math.round(l.reduce((t,b)=>t+(Number(b.total)||0),0)*100)/100;

  function range(period,today){ // [from, to] inclusive; the financial year runs April to March
    const [y,m]=today.split('-').map(Number),fy=m>=4?y:y-1;
    const month=(yy,mm)=>[`${yy}-${pad(mm)}-01`,`${yy}-${pad(mm)}-${pad(new Date(yy,mm,0).getDate())}`];
    if(period==='month')return month(y,m);
    if(period==='last')return m===1?month(y-1,12):month(y,m-1);
    if(period==='fy')return[`${fy}-04-01`,`${fy+1}-03-31`];
    if(period==='lastfy')return[`${fy-1}-04-01`,`${fy}-03-31`];
    return['0000-00-00','9999-99-99'];
  }
  function buckets(list,period,today){
    if(!list.length)return[];
    const dates=list.map(dateOf).sort(),first=dates[0],last=dates[dates.length-1];
    let keys=[],len=7,label,full;
    if(period==='month'||period==='last'){
      const [a,b]=range(period,today);len=10;
      for(let d=1;d<=+b.slice(8);d++)keys.push(a.slice(0,8)+pad(d));
      label=k=>String(+k.slice(8));full=k=>`${+k.slice(8)} ${MON[+k.slice(5,7)-1]} ${k.slice(0,4)}`;
    }else{
      let [y,m]=(period==='all'?first:range(period,today)[0]).split('-').map(Number);
      const end=(period==='all'?last:period==='fy'?(today>last?today:last):range(period,today)[1]).slice(0,7);
      for(let g=0;g<1200&&`${y}-${pad(m)}`<=end;g++){keys.push(`${y}-${pad(m)}`);if(++m>12){m=1;y++}}
      label=k=>MON[+k.slice(5)-1];full=k=>`${MON[+k.slice(5)-1]} ${k.slice(0,4)}`;
      if(keys.length>24){len=4;keys=[...new Set(keys.map(k=>k.slice(0,4)))];label=full=k=>k}
      else if(period==='all'&&keys.length>12)label=k=>MON[+k.slice(5)-1]+(k.slice(5)==='01'?" '"+k.slice(2,4):'');
    }
    const by=new Map(keys.map(k=>[k,[]]));
    list.forEach(b=>{const l=by.get(dateOf(b).slice(0,len));if(l)l.push(b)});
    return keys.map(k=>({label:label(k),full:full(k),count:by.get(k).length,total:sum(by.get(k))}));
  }
  function compute(register,period,customer,today){
    const [from,to]=range(period,today);
    const inPeriod=register.filter(b=>(b.status==='sent'||b.status==='approved')&&dateOf(b)>=from&&dateOf(b)<=to);
    const names=new Map();
    [...inPeriod].sort((a,b)=>a.updatedAt-b.updatedAt).forEach(b=>names.set(keyOf(b.customer),String(b.customer||'').trim()||'No name'));
    const list=customer==null?inPeriod:inPeriod.filter(b=>keyOf(b.customer)===customer);
    const groups=new Map();
    list.forEach(b=>{const k=keyOf(b.customer);groups.set(k,[...(groups.get(k)||[]),b])});
    const unpaid=list.filter(b=>!b.paidOn).sort((a,b)=>dateOf(a)<dateOf(b)?-1:1);
    const waiting=list.filter(b=>b.status==='sent');
    return{list,names,total:sum(list),unpaid,unpaidTotal:sum(unpaid),waiting,waitingTotal:sum(waiting),
      buckets:buckets(list,period,today),
      customers:[...groups].map(([key,l])=>({key,name:names.get(key),count:l.length,total:sum(l)})).sort((a,b)=>b.total-a.total)};
  }
  function csv(list){
    const cell=v=>{let t=String(v==null?'':v);if(typeof v==='string'&&/^[=+\-@\t\r]/.test(t))t="'"+t;return/[",\n\r]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t};
    const rows=[['Bill No.','Date','Customer','Ref','Status','Total','Paid on','Particulars']];
    [...list].sort((a,b)=>dateOf(a)<dateOf(b)?-1:1).forEach(b=>rows.push([b.no,dateOf(b),b.customer,b.ref,b.status==='sent'?'Sent':'Approved',Number(b.total)||0,b.paidOn||'',
      (b.rows||[]).filter(r=>r.desc&&(r.heading||r.amount)).map(r=>r.heading?r.desc:`${r.desc}: ${r.amount}`).join('; ')]));
    return'\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n');
  }
  function ticks(max){
    const raw=max/3,p=10**Math.floor(Math.log10(raw||1)),step=[1,2,2.5,5,10].map(x=>x*p).find(x=>x>=raw)||1;
    const out=[];for(let v=0;v<max+step*.999;v+=step)out.push(v);return out;
  }
  const short=v=>{const f=(x,u)=>String(Math.round(x*100)/100)+u;return v>=1e7?f(v/1e7,' Cr'):v>=1e5?f(v/1e5,' L'):v>=1e4?f(v/1e3,'K'):v.toLocaleString('en-IN')};
  return{range,buckets,compute,csv,ticks,short,dateOf,keyOf};
})();
if(typeof module!=='undefined')module.exports=Sales;

if(typeof document!=='undefined'){
  let customer=null;
  const plural=(k,w)=>`${k} ${w}${k===1?'':'s'}`;
  const period=()=>$('#sPeriod').value;

  function columns(bs){
    const W=Math.max(260,$('#sales').clientWidth||600),H=210,L=52,R=4,T=22,B=26,max=Math.max(...bs.map(b=>b.total));
    const tk=Sales.ticks(max),top=tk[tk.length-1]||1,y=v=>H-B-(H-B-T)*v/top;
    const slot=(W-L-R)/bs.length,w=Math.min(24,Math.max(4,slot-3)),best=bs.findIndex(b=>b.total===max);
    const every=Math.ceil(bs.length*34/(W-L-R));
    let s=`<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Sales over time">`;
    tk.forEach(v=>s+=`<line class="g" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end">${Sales.short(v)}</text>`);
    bs.forEach((b,i)=>{
      const cx=L+slot*(i+.5),x=cx-w/2,yy=y(b.total),h=H-B-yy,r=Math.min(4,h,w/2);
      s+='<g>';
      if(b.total>0)s+=`<path class="m" d="M${x} ${H-B}V${yy+r}Q${x} ${yy} ${x+r} ${yy}H${x+w-r}Q${x+w} ${yy} ${x+w} ${yy+r}V${H-B}Z"/>`;
      s+=`<rect class="hit" data-b="${i}" data-x="${cx/W}" x="${L+slot*i}" y="${T}" width="${slot}" height="${H-B-T}" tabindex="0" role="img" aria-label="${b.full}: ${inr(b.total)}, ${plural(b.count,'bill')}"/></g>`;
      if(i%every===0)s+=`<text x="${cx}" y="${H-6}" text-anchor="middle">${b.label}</text>`;
    });
    if(max>0){const cx=L+slot*(best+.5);s+=`<text class="v" x="${Math.min(W-30,Math.max(L+30,cx))}" y="${y(max)-6}" text-anchor="middle">${inr(max)}</text>`}
    return s+'</svg>';
  }

  window.renderSales=function(){
    const el=$('#sales');
    const names=Sales.compute(register,period(),null,isoToday()).names;
    if(customer!=null&&!names.has(customer))customer=null;
    const sel=$('#sCustomer');sel.innerHTML='';
    sel.add(new Option('All customers','*'));
    [...names].sort((a,b)=>a[1].localeCompare(b[1])).forEach(([k,v])=>sel.add(new Option(v,'c:'+k,false,k===customer)));
    const d=Sales.compute(register,period(),customer,isoToday());
    if(!d.list.length){
      el.innerHTML=`<div class="empty">No sales in this period. A bill counts once it is Sent or Approved.</div>`;return;
    }
    const wasOpen=!!el.querySelector('details[open]'),unit=period()==='month'||period()==='last'?'day':d.buckets[0].full.length===4?'year':'month';
    el.innerHTML=
      `<hr class="rule"><div class="hero"><span>Total billed</span><b>${inr(d.total)}</b><small>${plural(d.list.length,'bill')}, ${inr(Math.round(d.total/d.list.length))} on average</small></div>`
      +`<div class="tiles"><div class="tile"><span>Not paid yet</span><b>${inr(d.unpaidTotal)}</b><small>${plural(d.unpaid.length,'bill')}</small></div>`
      +`<div class="tile"><span>Waiting for approval</span><b>${inr(d.waitingTotal)}</b><small>${plural(d.waiting.length,'bill')}</small></div></div>`
      +`<h2>SALES BY ${unit.toUpperCase()} (₹)</h2><div class="plot">${columns(d.buckets)}<div class="tip" hidden></div></div>`
      +`<details${wasOpen?' open':''}><summary>Show as a table</summary><table><thead><tr><th>${unit[0].toUpperCase()+unit.slice(1)}</th><th>Bills</th><th>Billed</th></tr></thead><tbody>`
      +d.buckets.filter(b=>b.count).map(b=>`<tr><td>${b.full}</td><td>${b.count}</td><td>${inr(b.total)}</td></tr>`).join('')+'</tbody></table></details>'
      +(customer==null?`<h2>TOP CUSTOMERS</h2>`+d.customers.slice(0,8).map((c,i)=>
        `<button class="cust" data-c="${i}" type="button"><span class="l"><span>${esc(c.name)}</span><span>${inr(c.total)}</span></span><i style="width:${Math.max(0,c.total)/(d.customers[0].total||1)*100}%"></i></button>`).join('')
        +(d.customers.length>8?`<p class="hint">Showing 8 of ${d.customers.length}. Pick any customer from the list at the top.</p>`:''):'')
      +(d.unpaid.length?`<h2>NOT PAID YET, OLDEST FIRST</h2>`+d.unpaid.slice(0,10).map(b=>
        `<div class="due"><div><b>#${esc(b.no||'—')} ${esc(b.customer||'No name')}</b><small>${fmtDateShort(Sales.dateOf(b))} · ${inr(b.total||0)}</small></div><button class="act ok" data-paid="${b.id}" type="button">Mark paid</button></div>`).join('')
        +(d.unpaid.length>10?`<p class="hint">Showing the oldest 10 of ${d.unpaid.length}.</p>`:''):'')
      +`<button class="btn" data-csv type="button">Download for Excel (CSV)</button>`;
    const tip=el.querySelector('.tip'),plot=el.querySelector('.plot');
    const show=e=>{const h=e.target.closest('.hit');if(!h){tip.hidden=true;return}
      const b=d.buckets[h.dataset.b];tip.textContent='';
      const v=document.createElement('b');v.textContent=inr(b.total);tip.append(v,`${b.full}, ${plural(b.count,'bill')}`);tip.hidden=false;
      tip.style.left=Math.max(0,Math.min(plot.clientWidth-tip.offsetWidth,h.dataset.x*plot.clientWidth-tip.offsetWidth/2))+'px';
      tip.style.top=-tip.offsetHeight+8+'px'};
    ['pointermove','pointerdown','focusin'].forEach(n=>plot.addEventListener(n,show));
    ['pointerleave','focusout'].forEach(n=>plot.addEventListener(n,()=>tip.hidden=true));
    el.onclick=e=>{
      const t=e.target.closest('button');if(!t)return;
      if(t.dataset.c!=null){customer=d.customers[t.dataset.c].key;renderSales();scrollTo(0,0)}
      if(t.dataset.paid)setPaid(t.dataset.paid,true);
      if(t.dataset.csv!=null){
        const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([Sales.csv(d.list)],{type:'text/csv;charset=utf-8'}));
        a.download=`Firefly sales ${isoToday()}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1e4);
      }
    };
  };
  let drawn=innerWidth;
  addEventListener('resize',()=>{if(innerWidth!==drawn){drawn=innerWidth;if(tab==='sales')renderSales()}}); // width only: phones resize the height while scrolling
  document.getElementById('sPeriod').onchange=()=>renderSales();
  document.getElementById('sCustomer').onchange=e=>{customer=e.target.value==='*'?null:e.target.value.slice(2);renderSales()};
}
