"use strict";
const censusStore="CensusReports";
const censusWards=[["wardA","Ward A"],["wardB","Ward B"],["pedia","Pediatric Ward"],["respi","Respiratory Ward"]];
const censusOpd=[["dental","Dental"],["pediaOpd","Pedia"],["medical","Medical"],["surgical","Surgical"],["ortho","Ortho case"],["obGyn","OB-Gyn"],["animalBite","Animal Bite Treatment Center"],["employees","Employees / Dependents"],["first","1st Dose"],["secondThird","2nd & 3rd Dose"]];
const censusDailyExtras=[["dengueAdult","Dengue · Adult"],["denguePedia","Dengue · Pedia"],["dengueEr","Dengue · ER"]];
const censusEr=[["admissions","Shift admissions"],["newborn","Newborn"],["patients","ER patients"],["watcher","Watcher’s IDs issued"],["charts","Encoded iHOMIS + charts"],["oecb","OECB enrolled patients"]];
const censusTrauma=[["driver","Vehicular accident · Driver"],["passenger","Vehicular accident · Passenger"],["pedestrian","Vehicular accident · Pedestrian"],["mauling","Mauling"],["fall","Fall"],["gunshot","Gunshot"],["stabbing","Stabbing"],["hacking","Hacking"],["explosion","Explosion"],["suicide","Suicide"],["poisoning","Poisoning"],["occupational","Occupational injury"],["snake","Snake bite"],["lightning","Lightning strike"]];
const censusExamples={};
let censusDate="",censusShift="am";
async function readCensus(id) {
  return await transact([censusStore],"readonly",table=>request(table(censusStore).get(id)))??censusExamples[id]??{};
}
async function censusHistory() {
  const saved=await transact([censusStore],"readonly",table=>request(table(censusStore).getAll()));
  return new Map([...Object.entries(censusExamples),...saved.map(record=>[record.id,record])]);
}
function authorizedBeds(history,date) {
  const changes=[...history].filter(([id])=>id.startsWith("capacity:")&&id.slice(9)<=date)
    .sort(([a],[b])=>b.localeCompare(a));
  return changes[0]?.[1].beds??75;
}
function censusTotal(record,fields) {
  const counts=fields.map(([key])=>record[key]).filter(Number.isSafeInteger);
  return counts.length?counts.reduce((sum,count)=>sum+count,0):null;
}
function censusWarning(record) {
  const missing=censusWards.filter(([key])=>record[key]==null).map(([,label])=>label);
  return missing.length?'<p class="census-warning" role="status">Missing ward census entries for '+html(missing.join(", "))+'</p>':"";
}
function opdCensusTotal(record) {
  return record.noOpd?0:censusTotal(record,censusOpd);
}
function censusDashboardActions(section) {
  return '<button type="button" data-update-census="'+section+'">Update</button>'+
    '<button type="button" data-refresh-census>Refresh</button>';
}
function dashboardOpdCensus(record,showLink) {
  const count=opdCensusTotal(record);
  const status=record.noOpd?"No OPD Today":count==null?"No OPD census recorded":"";
  const breakdown=!status?'<dl class="opd-census-breakdown">'+censusOpd.map(([key,label])=>
    '<div><dt>'+html(label)+'</dt><dd>'+(record[key]??"—")+'</dd></div>').join("")+'</dl>':"";
  return '<section class="panel census-dashboard" aria-label="OPD Census"><div class="tools"><h2>OPD Census</h2>'+(showLink?censusDashboardActions("opd"):"")+'</div>'+
    '<div class="metric census-total"><span>Total OPD</span><strong>'+(count??"—")+'</strong>'+
    (count==null?"":'<span>'+(count===1?"Patient":"Patients")+'</span>')+
    (status?'<span class="opd-census-status">'+html(status)+'</span>':"")+'</div>'+breakdown+'</section>';
}
function dashboardCensus(record,{showLink=true,beds}={}) {
  const count=censusTotal(record,censusWards);
  const cards=censusWards.map(([key,label])=>[record[key]??"—",label]);
  return '<section class="panel census-dashboard"><div class="tools"><h2>Ward Census</h2>'+
    (showLink?censusDashboardActions("ward"):"")+'</div>'+
    censusWarning(record)+'<div class="metric census-total"><span>Total Census</span><strong>'+(count??"—")+'</strong>'+
    (count==null?"":'<span>'+(count===1?"Patient":"Patients")+'</span>')+'</div>'+
    (beds?occupancyCard(record,beds):"")+
    '<div class="metrics census-ward-metrics">'+cards.map(([value,label])=>
      '<div class="metric"><strong>'+value+'</strong><span>'+html(label)+'</span></div>').join("")+'</div></section>'+dashboardOpdCensus(record,showLink);
}
function occupancyCard(record,beds) {
  const total=censusTotal(record,censusWards);
  const incomplete=censusWards.some(([key])=>record[key]==null);
  const rate=total==null?"—":(total/beds*100).toFixed(1)+"%";
  return '<div class="metric census-total'+(total!=null&&total>=beds?" census-over-capacity":"")+'"><span>Bed Occupancy Rate</span><strong>'+rate+'</strong><span>'+
    beds+' authorized beds'+(total!=null&&incomplete?' · Reporting wards only':"")+'</span></div>';
}
function censusFields(fields,record) {
  return '<div class="census-fields">'+fields.map(([key,label])=>
    '<label>'+html(label)+'<input type="number" min="0" max="9999999" step="1" name="'+key+'" value="'+(record[key]??"")+'"></label>').join("")+'</div>';
}
async function drawCensus(token,daily) {
  const date=censusDate||today(), kind=daily?"daily":censusShift, id=kind+":"+date;
  const history=await censusHistory();
  const record=history.get(id)??{};
  const beds=authorizedBeds(history,date);
  if(token!==drawId) return;
  const title=daily?"Daily Census":"ER Census";
  const pngReport=daily?dailyCensusPngData(history,date):null;
  const fields=daily?[...censusWards,...censusOpd,...censusDailyExtras]:[...censusEr,...censusTrauma];
  main.innerHTML=page(title,daily?"VGPMH ward and outpatient counts.":"Admission update by date and shift.",
    '<div class="tools"><label>Report date<input id="census-date" type="date" value="'+html(date)+'"></label>'+
    (daily?"":'<label>Shift<select id="census-shift">'+[["am","AM"],["pm","PM"],["night","Night"]].map(([value,label])=>option(value,label,kind)).join("")+'</select></label>')+'<button id="census-export" type="button">Export Report</button>'+
    (daily?'<button id="census-export-png" type="button"'+(pngReport.missing.length?' disabled aria-describedby="census-png-status"':"")+'>Export PNG</button>':"")+'</div>')+
    (pngReport?.missing.length?'<p id="census-png-status" class="census-warning">PNG requires saved counts for '+html(pngReport.missing.join(", "))+'</p>':"")+
    (daily?'<form id="census-capacity" class="panel census-dashboard"><div class="tools"><label>Authorized Bed Capacity<input name="beds" type="number" min="1" max="9999999" step="1" required value="'+beds+'"></label>'+
      '<button type="submit">Save Capacity</button></div><p class="muted">Changes take effect on '+html(dateLabel(date))+' and apply until the next capacity change.</p></form>':"")+
    '<form id="census-form" class="panel">'+(daily?
      '<h2>Ward census</h2>'+censusWarning(record)+censusFields(censusWards,record)+
      '<p>Total Census <strong id="census-primary-total"></strong></p>'+
      '<h2>OPD census</h2><label><input type="checkbox" name="noOpd"'+(record.noOpd?" checked":"")+'> No OPD Today</label>'+
      '<fieldset id="census-opd"'+(record.noOpd?" disabled":"")+'><legend>OPD counts</legend>'+censusFields(censusOpd,record)+'</fieldset>'+
      '<p>Total No. of OPD <strong id="census-secondary-total"></strong></p>'+
      '<h2>Dengue cases</h2>'+censusFields(censusDailyExtras,record):
      '<h2>Admission Update</h2>'+censusFields(censusEr,record)+
      '<p>Total Admitted <strong id="census-primary-total"></strong> · Grand Total <strong id="census-secondary-total"></strong></p>'+
      '<h2>Trauma cases</h2>'+censusFields(censusTrauma,record))+
      '<button class="primary" type="submit">Save Census</button></form>';
  $("#census-date").onchange=event=>{if(event.target.value){censusDate=event.target.value;refresh().catch(report);}};
  if(!daily) $("#census-shift").onchange=event=>{censusShift=event.target.value;refresh().catch(report);};
  $("#census-export").onclick=()=>openCensusExport(daily,date);
  if(daily) $("#census-export-png").onclick=async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try { await exportDailyCensusPng(await censusHistory(),date); }
    catch(error){report(error);}
    finally{button.disabled=false;}
  };
  if(daily) $("#census-capacity").onsubmit=async event=>{
    event.preventDefault();
    const form=event.currentTarget,button=form.querySelector("button");
    button.disabled=true;
    try {
      const beds=form.elements.beds.valueAsNumber;
      await transact([censusStore],"readwrite",table=>request(table(censusStore).put({id:"capacity:"+date,beds})));
      await changed("Authorized bed capacity saved.");
    } catch(error){report(error);}
    finally{button.disabled=false;}
  };
  const form=$("#census-form");
  const counts=()=>Object.fromEntries(fields.flatMap(([key])=>{
    const field=form.elements.namedItem(key);
    return field.value===""||field.matches(":disabled")?[]:[[key,field.valueAsNumber]];
  }));
  const updateTotals=()=>{
    const data=counts();
    const admitted=daily?censusTotal(data,censusWards):censusTotal(data,censusEr.slice(0,2));
    const total=daily?opdCensusTotal({...data,noOpd:form.elements.noOpd.checked}):
      censusTotal({admitted,patients:data.patients},[["admitted"],["patients"]]);
    $("#census-primary-total").textContent=admitted??"—";
    $("#census-secondary-total").textContent=total??"—";
  };
  form.oninput=()=>{
    if(daily) $("#census-opd").disabled=form.elements.noOpd.checked;
    updateTotals();
  };
  updateTotals();
  form.onsubmit=async event=>{
    event.preventDefault();
    const save=form.querySelector('button[type="submit"]');
    save.disabled=true;
    try {
      const data={id,...counts(),...(daily?{noOpd:form.elements.noOpd.checked}:{})};
      await transact([censusStore],"readwrite",table=>request(table(censusStore).put(data)));
      await changed("Census saved.");
    } catch(error){report(error);}
    finally{save.disabled=false;}
  };
}

function openCensusExport(daily,date) {
  modal(daily?"Export Daily Census":"Export ER Census",form(
    '<label>Report period<select name="period"><option value="day">Day</option><option value="month" selected>Month</option><option value="year">Year</option></select></label>'+
    '<label>Report date<input type="date" name="date" required value="'+html(date)+'"></label>',
    "Open Report"));
  const controls=dialog.querySelector("form");
  const period=controls.elements.period, selected=controls.elements.date;
  function changePicker() {
    selected.type=period.value==="year"?"number":period.value==="month"?"month":"date";
    if(period.value==="year") {
      selected.min="1900"; selected.max="9999"; selected.step="1";
    } else {
      selected.removeAttribute("min");selected.removeAttribute("max");selected.removeAttribute("step");
    }
    selected.value=date.slice(0,period.value==="year"?4:period.value==="month"?7:10);
  }
  period.onchange=changePicker;
  changePicker();
  bindForm(async data=>{
    const popup=window.open("","_blank");
    if(!popup) throw Error("Allow pop-ups to open the census report.");
    try {
      const history=await censusHistory();
      const report=censusReport(history,daily,data.get("date"),data.get("period"));
      popup.document.open();
      popup.document.write(report);
      popup.document.close();
      dialog.close();
    } catch(error){popup.close();throw error;}
  });
}
const censusShifts=[["am","AM"],["pm","PM"],["night","Night"]];
const censusAverage=(total,count)=>count?(total/count).toFixed(2):"—";
const censusPercent=(count,total)=>total?(count/total*100).toFixed(1)+"%":"—";
function censusReportTable(title,head,rows) {
  return '<section><h2>'+html(title)+'</h2><table><thead><tr>'+head.map(item=>'<th scope="col">'+html(item)+'</th>').join("")+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(item=>'<td>'+html(String(item??"—"))+'</td>').join("")+'</tr>').join("")+
    '</tbody></table></section>';
}
function censusReport(history,daily,periodKey,period) {
  const title=daily?"VGPMH Daily Census Report":"VGPMH ER Census Report";
  const scopes=(daily?[["daily"]]:censusShifts).map(([kind])=>kind);
  const records=[...history].flatMap(([id,record])=>{
    const [kind,date]=id.split(":");
    return scopes.includes(kind)&&date?.startsWith(periodKey)?[{kind,date,record}]:[];
  }).sort((a,b)=>a.date.localeCompare(b.date)||scopes.indexOf(a.kind)-scopes.indexOf(b.kind));
  const counts=(record,fields)=>censusTotal(record,fields);
  const admitted=record=>counts(record,censusEr.slice(0,2));
  const erTotal=record=>admitted(record)==null&&record.patients==null?null:(admitted(record)??0)+(record.patients??0);
  const fieldsReport=(title,fields,items,denominator,heading="Share of total")=>censusReportTable(title,["Category","Total",heading],
    fields.map(([key,label])=>{
      const values=items.map(({record})=>record[key]).filter(Number.isSafeInteger);
      const count=values.length?values.reduce((sum,value)=>sum+value,0):null;
      return [label,count,censusPercent(count,denominator)];
    }));
  const aggregate=(items,read)=>{
    const reported=items.flatMap(item=>{const value=read(item.record);return value==null?[]:[{...item,value}];});
    const total=reported.reduce((sum,item)=>sum+item.value,0);
    const days=new Set(reported.map(item=>item.date)).size;
    const months=new Set(reported.map(item=>item.date.slice(0,7))).size;
    return {total,days,months,reported};
  };
  const summaryRow=(label,stats)=>[label,stats.days?stats.total:null,stats.days,censusAverage(stats.total,stats.days),
    ...(period==="year"?[stats.months,censusAverage(stats.total,stats.months),stats.days?stats.total:null]:[])];
  const summaryHead=["Service","Total patients","Reporting days","Avg. patients / reporting day",
    ...(period==="year"?["Reporting months","Avg. patients / reporting month","Avg. patients / year"]:[])];
  let body;
  if(daily) {
    const ward=aggregate(records,record=>counts(record,censusWards));
    const opd=aggregate(records.filter(({record})=>!record.noOpd),opdCensusTotal);
    const complete=ward.reported.filter(({record})=>censusWards.every(([key])=>record[key]!=null));
    const patientDays=complete.reduce((sum,item)=>sum+item.value,0);
    const bedDays=complete.reduce((sum,item)=>sum+authorizedBeds(history,item.date),0);
    body=censusReportTable("Period totals and averages",summaryHead,[summaryRow("Ward census",ward),summaryRow("OPD census",opd)])+
      '<p>OPD averages exclude No OPD Today and dates without OPD counts. Bed occupancy across fully reported dates: <strong>'+
      censusPercent(patientDays,bedDays)+'</strong> ('+complete.length+' fully reported dates).</p>'+
      fieldsReport("Ward totals",censusWards,records,ward.total)+fieldsReport("OPD totals",censusOpd,opd.reported,opd.total)+
      censusReportTable("Daily detail",["Date",...censusWards.map(([,label])=>label),"Ward total","Authorized beds","Bed occupancy","OPD total"],
        records.map(({date,record})=>{
          const total=counts(record,censusWards),beds=authorizedBeds(history,date);
          return [date,...censusWards.map(([key])=>record[key]),total,beds,total==null?"—":censusPercent(total,beds)+
            (censusWards.some(([key])=>record[key]==null)?" (partial)":""),record.noOpd?"0 · No OPD Today":opdCensusTotal(record)];
        }));
  } else {
    const er=aggregate(records,erTotal);
    const shiftTotals=censusShifts.map(([kind,label])=>[label,aggregate(records.filter(item=>item.kind===kind),erTotal)]);
    const reportedShifts=shiftTotals.filter(([,stats])=>stats.days);
    const max=Math.max(...reportedShifts.map(([,stats])=>stats.total));
    const leaders=reportedShifts.filter(([,stats])=>stats.total===max).map(([label])=>label);
    const highest=Math.max(...er.reported.map(item=>item.value));
    const peaks=er.reported.filter(item=>item.value===highest);
    const trauma=censusTrauma.reduce((total,[key])=>total+records.reduce((sum,{record})=>sum+(record[key]??0),0),0);
    body=censusReportTable("Period totals and averages",summaryHead,[summaryRow("ER patients and admissions",er)])+
      censusReportTable("Shift totals",["Shift","Total patients","Share of patients","Reporting days"],
        shiftTotals.map(([label,stats])=>[label,stats.days?stats.total:null,censusPercent(stats.total,er.total),stats.days]))+
      '<p>Peak shift by period total: <strong>'+html(leaders.length?leaders.join(" / ")+" ("+max+" patients)":"—")+
      '</strong></p><p>Busiest individual shift: <strong>'+html(peaks.length?highest+" patients":"—")+'</strong>'+
      (peaks.length?" · "+html(peaks.map(item=>item.date+" "+(censusShifts.find(([key])=>key===item.kind)?.[1]??item.kind)).join(", ")):"")+'</p>'+
      fieldsReport("Admission and processing totals",censusEr,records,er.total,"Per total patients")+
      fieldsReport("Trauma cases",censusTrauma,records,trauma,"Share of reported trauma")+
      censusReportTable("Shift detail",["Date","Shift",...censusEr.map(([,label])=>label),"Total admitted","Grand total"],
        records.map(({date,kind,record})=>[date,censusShifts.find(([key])=>key===kind)[1],
          ...censusEr.map(([key])=>record[key]),admitted(record),erTotal(record)]));
  }
  return '<!doctype html><html lang="en"><meta charset="utf-8"><title>'+html(title+" · "+periodKey)+'</title>'+
    '<style>body{font:14px system-ui;color:#17382d;margin:32px auto;padding:0 16px;max-width:1100px}h1{font-size:25px}h2{font-size:18px;margin-top:24px}table{border-collapse:collapse;width:100%;margin-bottom:16px}th,td{border:1px solid #bccbc1;padding:6px 8px;text-align:left}th{background:#edf4ee}tr{break-inside:avoid}thead{display:table-header-group}@media print{button{display:none}body{margin:0}@page{size:landscape;margin:12mm}}</style>'+
    '<button type="button" onclick="window.print()">Print / Save as PDF</button><h1>'+html(title)+'</h1><p>Reporting period '+html(periodKey)+
    '</p>'+(records.length?body:'<p>No reports have been recorded for this period.</p>')+'<footer style="margin-top:24px;font-size:11px">This is system generated · Printed <time id="census-printed">'+html(printedAtPht())+
    '</time></footer><script>window.addEventListener("beforeprint",()=>{document.getElementById("census-printed").textContent=new Intl.DateTimeFormat("en-PH",{dateStyle:"medium",timeStyle:"medium",timeZone:"Asia/Manila"}).format(new Date())+" PHT";});</script></html>';
}

function dailyCensusPngData(history,date) {
  const previous=new Date(date+"T00:00:00Z");
  previous.setUTCDate(previous.getUTCDate()-1);
  const opdDate=previous.toISOString().slice(0,10);
  const ward=history.get("daily:"+date)??{};
  const opd=history.get("daily:"+opdDate)??{};
  const missing=censusWards.filter(([key])=>!Number.isSafeInteger(ward[key])).map(([,label])=>label);
  const shifts=censusShifts.map(([key,label])=>{
    const row=history.get(key+":"+date);
    if(!row||!["admissions","newborn","patients"].every(field=>Number.isSafeInteger(row[field]))) {
      missing.push("ER "+label+" shift");
      return [label,null];
    }
    return [label,row.admissions+row.newborn+row.patients];
  });
  return {ward,opd,opdDate,shifts,missing,beds:authorizedBeds(history,date)};
}
async function exportDailyCensusPng(history,date) {
  const data=dailyCensusPngData(history,date);
  if(data.missing.length) throw Error("PNG requires saved counts for "+data.missing.join(", ")+".");
  const {ward,opd,opdDate,shifts,beds}=data;
  const logo=await imageAsset("vgpmh.png");
  const canvas=document.createElement("canvas");
  canvas.width=1600;
  canvas.height=1090;
  const ctx=canvas.getContext("2d");
  const width=canvas.width;
  const total=censusTotal(ward,censusWards);
  const opdTotal=opdCensusTotal(opd);
  function text(value,x,y,size=24,weight=500,color="#17382d",maxWidth=width) {
    ctx.font=weight+" "+size+"px Arial";
    ctx.fillStyle=color;
    ctx.fillText(String(value),x,y,maxWidth);
  }
  function rect(x,y,w,h,fill) {
    ctx.fillStyle=fill;
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,16);
    ctx.fill();
  }
  function cards(items,x,y,w,columns,height=82) {
    const gap=12,cardWidth=(w-gap*(columns-1))/columns;
    items.forEach(([label,value],i)=>{
      const left=x+(i%columns)*(cardWidth+gap),top=y+Math.floor(i/columns)*(height+gap);
      rect(left,top,cardWidth,height,"#eef5ef");
      text(label,left+14,top+27,20,600,"#456458",cardWidth-28);
      text(value??"—",left+14,top+62,30,700);
    });
  }
  ctx.fillStyle="#e6eee7";
  ctx.fillRect(0,0,width,canvas.height);
  ctx.fillStyle="#153d30";
  ctx.fillRect(0,0,width,158);
  ctx.drawImage(logo,40,23,112,112);
  text("VGPMH DAILY CENSUS",182,76,60,800,"#ffffff");
  text("As of "+dateLabel(date)+" · 9:00 AM PHT",184,121,29,500,"#e4f1e7");

  rect(34,180,1532,202,"#ffffff");
  text("Admitted Patients Census",54,219,31,700);
  cards([["Total census",total],["Authorized beds",beds],["Bed occupancy",censusPercent(total,beds)],
    ...censusWards.map(([key,label])=>[label,ward[key]])],54,250,1492,7);

  rect(34,398,1532,306,"#ffffff");
  text("Out-Patient Department",54,437,31,700);
  text("OPD data is from "+dateLabel(opdDate),54,471,22,500,"#456458");
  const opdStatus=opd.noOpd?"No OPD Today":opdTotal==null?"No OPD census recorded":"";
  cards([["Total OPD",opdTotal],...(!opdStatus?censusOpd.map(([key,label])=>[label,opd[key]]):[])],54,490,1492,6);
  if(opdStatus) text(opdStatus,325,542,26,600,"#456458");

  rect(34,720,1532,140,"#ffffff");
  text("ER Patients Catered",54,756,31,700);
  cards([["ER grand total",shifts.reduce((sum,[,count])=>sum+count,0)],...shifts.map(([label,count])=>[label+" shift",count])],54,766,1492,4);
  rect(34,876,1532,145,"#ffffff");
  text("Dengue Cases",54,915,31,700);
  const dengue=censusTotal(ward,censusDailyExtras);
  cards([["Total dengue cases",dengue],...censusDailyExtras.map(([key,label])=>[label,ward[key]])],54,925,1492,4);
  text("This is system generated · Printed "+printedAtPht(),54,1062,19,500,"#456458");

  const image=await toBlob(canvas,"image/png");
  const url=URL.createObjectURL(image);
  const link=document.createElement("a");
  link.href=url;
  link.download="VGPMH-Daily-Census-"+date+".png";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
