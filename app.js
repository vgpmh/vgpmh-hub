
"use strict";
const $=(selector,root=document)=>root.querySelector(selector);
const main=$("#main"), dialog=$("#dialog");
const hubSkeleton=$(".hub-skeleton",main).cloneNode(true);
const hospital="VALENTINA GALIDO PLAZA MEMORIAL HOSPITAL";
const weekdays=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const months=Array.from({length:12},(_,i)=>new Date(2026,i,1).toLocaleString("en",{month:"long"}));
const pad=n=>String(n).padStart(2,"0");
const dateKey=date=>date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate());
const manilaDayFormat=new Intl.DateTimeFormat("sv-SE",{dateStyle:"short",timeZone:"Asia/Manila"});
const today=()=>manilaDayFormat.format(new Date());
const dateLabel=date=>new Date(date+"T12:00:00").toLocaleDateString("en-PH",{weekday:"long",year:"numeric",month:"long",day:"numeric"});
const monthLabel=month=>months[month.month-1]+" "+month.year;
const html=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
const ordered=(a,b)=>a.last.localeCompare(b.last)||a.first.localeCompare(b.first);
const index=items=>new Map(items.map(item=>[item.id,item]));
let view="Dashboard", selectedDate=today(), selectedMonth="", employeeTab="Doctors";
function dailyShiftSummary(days,groups,codeAt) {
  const rows=groups.filter(group=>group.people.length);
  if(!rows.length) return "";
  return '<tfoot class="daily-shift-summary"><tr><th class="resident-name" scope="row">Daily Shift Summary</th>'+
    '<td colspan="'+(days.length+2)+'"></td></tr>'+rows.map(({label,people})=>
      '<tr><th class="resident-name" scope="row">'+html(label)+'</th>'+days.map((date,dayIndex)=>{
        const counts=new Map();
        for(const person of people) {
          const code=codeAt(person,date,dayIndex);
          if(code&&code!=="X") counts.set(code,(counts.get(code)||0)+1);
        }
        const entries=[...counts].sort(([a],[b])=>a.localeCompare(b,undefined,{numeric:true}));
        return '<td aria-label="'+html(dateLabel(date)+(entries.length?", "+entries.map(([code,count])=>count+" "+code).join(", "):", no recorded shifts"))+'">'+
          entries.map(([code,count])=>'<span'+(code==="X"?' class="off-duty-mark"':'')+'>'+count+' '+html(code)+'</span>').join("")+'</td>';
      }).join("")+'<td class="resident-total" colspan="2"></td></tr>').join("")+'</tfoot>';
}
const rosterCellMark=code=>code==="X"?'<span class="off-duty-mark" aria-hidden="true">X</span>':html(code);
let employeeTabPlacements=new Map();
let docList=[], specList=[], codeList=[], monthList=[], docMap, specMap, codeMap, staffList=[], customGroups=[], nurseStations=[], adminSections=[], departments=[], securityPosts=[];
let drawId=0, toastTimer;
const channel=new BroadcastChannel("vgpmh-data");
channel.onmessage=()=>refresh().catch(report);
const report=error=>{console.error(error);notify("Unable to finish the operation. Please try again.");};
function notify(message) {
  $("#toast").textContent=message;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$("#toast").textContent="",3900);
}
function fullName(d){return [d?.first,d?.last].filter(Boolean).join(" ")||"Unknown doctor";}
function displayName(d) {
  if(!d) return "Unknown doctor";
  const sameLast=docList.filter(item=>item.last.toLowerCase()===d.last.toLowerCase());
  if(sameLast.length<2) return d.last;
  const full=fullName(d);
  return sameLast.filter(item=>fullName(item).toLowerCase()===full.toLowerCase()).length>1
    ? full+" ("+d.specialty+")" : full;
}
function dutyKind(shift){return isLeaveCode(shift?.code)?"Leave":shift?.code==="OB"?"Official Business":"On duty";}
function timeLabel(time) {
  if(!time) return "—";
  const [hour,minute]=time.split(":").map(Number);
  return (hour%12||12)+":"+pad(minute)+(hour<12?" AM":" PM");
}
const shiftTimes=s=>s.start ? timeLabel(s.start)+" – "+timeLabel(s.end)+(s.next?" (next day)":"") : "";
const shiftLabel=s=>s.code+" · "+s.description+" · "+s.hours+" h"+(s.start?" · "+shiftTimes(s):"");
const option=(value,label,selected)=>'<option value="'+html(value)+'" '+(value===selected?"selected":"")+'>'+html(label)+'</option>';
const status=active=>'<span class="status '+(active?"":"off")+'">'+(active?"Active":"Inactive")+'</span>';
function page(title,subtitle,tools=""){
  const parent=scheduleParent(view);
  const back=parent?'<button type="button" class="quiet schedule-back" data-open-view="'+parent+'">‹ Back to '+parent+'</button>':"";
  return back+'<div class="pagehead"><div><h1>'+title+'</h1><p>'+subtitle+'</p></div>'+tools+'</div>';
}
function scheduleHeading(month,module) {
  return '<header class="paper-title"><img src="pgas.png" alt="PGAS"><div><small>'+hospital+'</small>'+
    '<strong>SCHEDULE OF DUTIES</strong><p>'+monthLabel(month).toUpperCase()+'</p><small>'+html(module)+
    '</small></div><img src="vgpmh.png" alt="VGPMH"></header>';
}
function dateGrid(month) {
  const leading=new Date(month.year,month.month-1,1).getDay();
  const count=new Date(month.year,month.month,0).getDate();
  return Array.from({length:Math.ceil((leading+count)/7)*7},(_,i)=>{
    const day=i-leading+1;
    return day>0&&day<=count?month.id+"-"+pad(day):"";
  });
}
function groupDates(entries) {
  const days=new Map();
  for(const entry of entries) {
    if(!days.has(entry.date)) days.set(entry.date,[]);
    days.get(entry.date).push(entry);
  }
  for(const day of days.values()) day.sort((a,b)=>ordered(docMap.get(a.doctorId),docMap.get(b.doctorId)));
  return days;
}
function alignCalendar(grid,days) {
  const rowsByDate=new Map();
  const slotsByWeek=[];
  const specialtyOrder=specList.slice().sort((a,b)=>a.name.localeCompare(b.name));
  for(let i=0;i<grid.length;i+=7) {
    const dates=grid.slice(i,i+7).filter(Boolean);
    const assignments=dates.map(date=>days.get(date)||[]);
    const fallbackDepth=Math.max(0,...assignments.map(items=>items.length));
    const groups=assignments.map(items=>{
      const result=new Map();
      for(const item of items) {
        if(!result.has(item.specialtyId)) result.set(item.specialtyId,[]);
        result.get(item.specialtyId).push(item);
      }
      return result;
    });
    const lanes=specialtyOrder.map(({id})=>({id,count:Math.max(0,...groups.map(group=>group.get(id)?.length||0))}));
    const laneDepth=lanes.reduce((total,lane)=>total+lane.count,0);
    const aligned=laneDepth<=Math.max(9,fallbackDepth+4);
    const depth=aligned?laneDepth:fallbackDepth;
    slotsByWeek.push(Math.max(3,depth));
    dates.forEach((date,j)=>{
      const rows=aligned?lanes.flatMap(({id,count})=>
        Array.from({length:count},(_,row)=>groups[j].get(id)?.[row]||null)):assignments[j];
      rowsByDate.set(date,rows);
    });
  }
  return {rowsByDate,slotsByWeek};
}
function summary(entries,required) {
  const totals=new Map();
  for(const item of entries) {
    if(!totals.has(item.doctorId)) totals.set(item.doctorId,{doctor:docMap.get(item.doctorId),specialties:new Set(),hours:0,leave:0});
    const total=totals.get(item.doctorId);
    total.specialties.add(item.specialtyId);
    const shift=codeMap.get(item.codeId);
    if(shift) {
      total.hours+=creditedScheduleHours(shift.code,shift.hours);
      if(isLeaveCode(shift.code)) total.leave+=creditedScheduleHours(shift.code,shift.hours);
    }
  }
  return [...totals.values()].sort((a,b)=>ordered(a.doctor,b.doctor)).map(total=>[
    displayName(total.doctor),[...total.specialties].sort().join(", "),
    ...monthlyHoursColumns(total.hours,total.leave,doctorRequiredHours(total.doctor,required))
  ]);
}
const summaryHeaders=["No.","Name","Specialty","Total Duty hours","Total leave hours","Duty + leave","Total required hours","Excess or lacking"];
const monthlySummaryNumeric=index=>index===0||index>=3;
const monthlySummaryWidths=[40,206,115,106,106,95,120,128];
const doctorRequiredHours=(doctor,calendarHours)=>doctor?.employmentStatus?.trim().replace(/\s+/g," ").toLowerCase()==="contract of service"?192:calendarHours;
function monthlyHoursColumns(credited,leave,required) {
  const round=hours=>Number(hours.toFixed(6));
  const balance=dutyHoursBalance(credited,required);
  return [round(credited-leave),round(leave),round(credited),required,balance>0?"+"+balance:balance];
}
const table=(headers,rows)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+html(h)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>"<tr>"+row.map(cell=>"<td>"+cell+"</td>").join("")+"</tr>").join("")+'</tbody></table></div>';
async function refresh() {
  const token=++drawId;
  const [d,s,c,m,staff,groups,stations,sections,departmentList,holidays,posts]=await catalog();
  if(token!==drawId) return;
  holidayOverrides=index(holidays);
  [docList,specList,codeList,monthList]=[d.sort(ordered),s,c,m.reverse()];
  nurseStations=stations.sort((a,b)=>a.order-b.order);
  securityPosts=posts.sort((a,b)=>a.order-b.order);
  adminSections=withDefaultAdminOffices(sections).sort((a,b)=>a.order-b.order);
  departments=departmentList.sort((a,b)=>a.order-b.order);
  staffList=staff.sort(ordered);
  employeeTabPlacements=new Map(groups.filter(item=>item.employeeTabPlacement).map(item=>[item.employeeTabPlacement,item.destination]));
  customGroups=groups.filter(item=>!item.employeeTabPlacement).sort((a,b)=>a.label.localeCompare(b.label));
  syncGroupSchedules();
  if(view.startsWith("group:")&&!groupSchedules.has(view)) view="Employees";
  docMap=index(docList); specMap=index(specList); codeMap=index(codeList);
  for(const button of document.querySelectorAll("[data-view]")) {
    if(button.dataset.view===(scheduleParent(view)||view)) button.setAttribute("aria-current","page");
    else button.removeAttribute("aria-current");
  }
  if(scheduleHubs.includes(view)){drawScheduleHub(view);return;}
  if(view==="Working Days"){drawWorkingDays();return;}
  if(view===overtimeView){await drawOvertime(token);return;}
  if(view==="Daily Census"||view==="ER Census"){await drawCensus(token,view==="Daily Census");return;}
  if(view==="Leave"){await drawLeave(token);return;}
  if(view==="Employees"){drawEmployees();return;}
  if(view==="Resident on Duty"){await drawResident(token);return;}
  if(view===wardModule||groupSchedules.has(view)){await drawWard(token,groupSchedules.get(view));return;}
  selectedMonth ||= today().slice(0,7);
  const id=view==="Dashboard"?selectedDate.slice(0,7):selectedMonth;
  const onDashboard=view==="Dashboard";
  const wardModels=onDashboard?wardDashboardModels(id):null;
  const [entries,schedules,residentDoctorCount,alerts,census]=await Promise.all([
    id?byMonth(id):[],
    onDashboard?dashboardScheduleGroups(selectedDate,wardModels):[],
    onDashboard?transact([residentDoctorsStore],"readonly",table=>request(table(residentDoctorsStore).count())):0,
    onDashboard?dashboardScheduleAlerts(id,wardModels):[],
    onDashboard?censusHistory():null
  ]);
  if(token!==drawId) return;
  if(onDashboard) drawDashboard(entries,schedules,residentDoctorCount,alerts,census);
  else drawSchedule(entries);
}
const changed=async message=>{channel.postMessage("change");await refresh();notify(message);};
async function navigateView(nextView,month,missingSchedule=false) {
  if(nextView!==view||month) {
    const currentMonth=month||today().slice(0,7);
    switch(nextView) {
      case "Dashboard": expandedDutySections.clear(); break;
      case "Working Days": workingCalendarMonth=currentMonth; break;
      case "Medical Specialists": selectedMonth=currentMonth; break;
      case "Resident on Duty": residentMonth=currentMonth; break;
      case wardModule: wardMonth=currentMonth; break;
      default: if(groupSchedules.has(nextView)) wardMonth=currentMonth;
    }
  }
  if(nextView!==view||month) main.replaceChildren(hubSkeleton.cloneNode(true));
  view=nextView;
  window.scrollTo(0,0);
  const load=refresh();
  const token=drawId;
  try {
    await load;
  } catch(error) {
    if(token===drawId) {
      main.innerHTML='<div class="empty"><h2>Unable to load this page</h2><button type="button" id="retry-view">Try again</button></div>';
      $("#retry-view").onclick=()=>navigateView(nextView,month,missingSchedule).catch(report);
    }
    throw error;
  }
  if(missingSchedule&&view===nextView) {
    if(nextView==="Medical Specialists") newMonth(month);
    else if(nextView==="Resident on Duty") residentNewMonth(month);
    else wardNewMonth(groupSchedules.get(nextView)||wardConfig,month);
  }
}
document.querySelectorAll("nav [data-view]").forEach(button=>button.onclick=()=>navigateView(button.dataset.view).catch(report));
main.addEventListener("click",event=>{
  const button=event.target.closest("[data-open-view]");
  if(button) navigateView(button.dataset.openView,button.dataset.scheduleMonth,button.hasAttribute("data-missing-schedule")).catch(report);
});
function drawDashboard(entries,schedules,residentDoctorCount,alerts,census) {
  const groups=employeeGroups();
  const employeeTotals={Medical:0,Nursing:0,Admin:0};
  const categoryFor=id=>employeeTabPlacements.get(id)||employeeCategory(groups.get(id));
  employeeTotals[categoryFor("Doctors")]+=docList.length;
  employeeTotals[employeeTabPlacements.get("ResidentDoctors")||"Medical"]+=residentDoctorCount;
  for(const person of staffList) employeeTotals[categoryFor(person.group)]++;
  const totalEmployees=staffList.length+docList.length+residentDoctorCount;
  const day=entries.filter(item=>item.date===selectedDate);
  const duty=day.filter(item=>docMap.get(item.doctorId)?.active&&dutyKind(codeMap.get(item.codeId))==="On duty");
  const leave=day.filter(item=>dutyKind(codeMap.get(item.codeId))==="Leave");
  const official=day.filter(item=>dutyKind(codeMap.get(item.codeId))==="Official Business");
  const row=item=>'<li><span>Dr. '+html(displayName(docMap.get(item.doctorId)))+' <small>'+html(item.specialtyId)+'</small></span><strong>'+html(codeMap.get(item.codeId)?.code)+'</strong></li>';
  const sections=specList.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(spec=>{
    const list=duty.filter(item=>item.specialtyId===spec.id);
    if(!list.length) return "";
    return '<section class="panel group"><h3>'+html(spec.name)+'</h3><small>'+list.length+' on duty · '+html(spec.id)+'</small>'+
      (list.length?"<ul>"+list.map(row).join("")+"</ul>":"")+'</section>';
  });
  const personnel=new Set([
    ...duty.map(item=>"specialist:"+item.doctorId),
    ...schedules.flatMap(section=>section.groups.flatMap(group=>group.people.map(person=>person.id)))
  ]);
  const activeSections=schedules.map(section=>({...section,groups:section.groups.filter(group=>group.people.length)}))
    .filter(section=>section.groups.length);
  const standalone=activeSections.filter(section=>section.standalone&&section.groups.length===1);
  const medicalCount=new Set([
    ...duty.map(item=>"specialist:"+item.doctorId),
    ...standalone.flatMap(section=>section.groups.flatMap(group=>group.people.map(person=>person.id)))
  ]).size;
  const cards=standalone.map(section=>dashboardDutyGroup(section.groups[0])).join("");
  const doctorSection=collapsibleDutySection("medical-doctors","Medical Doctors on Duty",
    (!duty.length&&!cards?'<p class="muted">No active doctors are assigned to on-site duty on this date.</p>':"")+
    '<div class="groups">'+sections.join("")+cards+'</div>',medicalCount);
  const metricCards=items=>items.map(([count,label])=>'<div class="metric"><strong>'+count+'</strong><span>'+html(label)+'</span></div>').join("");
  const dutySections=scheduleHubs.map(hub=>{
    const schedulesInHub=activeSections.filter(section=>section.parent===hub&&!standalone.includes(section));
    const content=(hub==="Medical"?doctorSection:"")+schedulesInHub.map(dashboardDutySection).join("");
    const totals=dashboardCategoryTotals(schedules.filter(section=>section.parent===hub));
    if(hub==="Medical") totals.unshift([duty.length,"Total Specialists"]);
    const dutyCards=totals.map(([count,label])=>[count,label.replace(/^Total /,"")+" on duty"]);
    return '<section class="dashboard-hub" aria-label="'+hub+' duty schedules"><h2>'+hub+'</h2>'+
      (dutyCards.length?'<div class="metrics category-metrics">'+metricCards(dutyCards)+'</div>':"")+
      (content||'<p class="muted">No personnel on duty on this date.</p>')+'</section>';
  }).join("");
  const dutyCardsByDepartment=scheduleHubs.map(hub=>{
    const ids=new Set(hub==="Medical"?duty.map(item=>"specialist:"+item.doctorId):[]);
    for(const section of schedules.filter(section=>section.parent===hub)) {
      for(const group of section.groups) for(const person of group.people) ids.add(person.id);
    }
    return [ids.size,hub+" on duty"];
  });
  const censusRecord=census.get("daily:"+selectedDate)??{};
  const beds=authorizedBeds(census,selectedDate);
  window.rememberLoginDashboard?.({
    date:selectedDate,totalEmployees,employeeTotals,onDuty:personnel.size,leave:leave.length,official:official.length,
    beds,census:Object.fromEntries([...censusWards,...censusOpd,["noOpd"]].map(([key])=>[key,censusRecord[key]]))
  });
  const absenceCards=[[leave.length,"On leave"],[official.length,"Official business"]];
  const employeeCards=[[employeeTotals.Medical,"Total Medical"],[employeeTotals.Nursing,"Total Nurses"],[employeeTotals.Admin,"Total Admin"]];


  main.innerHTML=page("Dashboard","Today · "+dateLabel(today()),'<div class="tools"><label>Duty date<input id="duty-date" type="date" value="'+selectedDate+'"></label><button id="today">Today</button><button id="export-public-schedules">Export public schedules</button><button id="export-hub-backup">Export Hub backup</button></div>')+
    renderScheduleAlerts(selectedDate.slice(0,7),alerts)+'<h2>'+dateLabel(selectedDate)+'</h2><div class="metrics workforce-totals">'+metricCards([[totalEmployees,"Total Employees"]])+'</div>'+
    '<div class="metrics category-metrics workforce-departments" role="group" aria-label="Employee totals by category">'+metricCards(employeeCards)+'</div>'+
    '<div class="metrics workforce-totals">'+metricCards([[personnel.size,"Total Personnel on Duty"]])+'</div>'+
    '<div class="metrics category-metrics workforce-departments" role="group" aria-label="Personnel on duty by department">'+metricCards(dutyCardsByDepartment)+'</div>'+
    '<div class="metrics workforce-absences">'+metricCards(absenceCards)+'</div>'+
    dashboardCensus(censusRecord,{beds})+dutySections+
    (official.length?'<div class="groups dash-absence"><section class="panel group"><h3>Official Business</h3><ul>'+
      official.map(row).join("")+'</ul></section></div>':"");
  for(const button of main.querySelectorAll("[data-update-census]")) button.onclick=async()=>{
    censusDate=selectedDate;
    await navigateView("Daily Census");
    if(button.dataset.updateCensus==="opd") $("#census-opd")?.scrollIntoView({block:"center"});
  };
  for(const button of main.querySelectorAll("[data-refresh-census]")) button.onclick=async()=>{
    const buttons=main.querySelectorAll("[data-refresh-census]");
    buttons.forEach(control=>{control.disabled=true;});
    button.textContent="Refreshing…";
    try {
      await window.refreshCloudHub?.();
      await refresh();
      notify("Census refreshed.");
    } catch(error) {
      notify("Could not refresh the census. Please try again.");
    } finally {
      buttons.forEach(control=>{control.disabled=false;});
      button.textContent="Refresh";
    }
  };
  bindDutySections(main);
  $("#duty-date").onchange=e=>{if(e.target.value){selectedDate=e.target.value;refresh().catch(report);}};
  $("#export-hub-backup").onclick=()=>exportHubBackup().catch(report);
  $("#export-public-schedules").onclick=()=>exportPublicSchedules().catch(report);
  $("#today").onclick=()=>{selectedDate=today();refresh().catch(report);};
}
function unscheduledSpecialists(entries) {
  const assigned=new Set(entries.map(item=>item.doctorId));
  const doctors=docList.filter(doctor=>doctor.active&&!assigned.has(doctor.id));
  return '<section class="panel unscheduled-specialists"><h2>Active doctors without assignments</h2>'+
    (doctors.length?'<ul>'+doctors.map(doctor=>'<li>'+html(displayName(doctor))+'</li>').join("")+'</ul>':
      '<p class="muted">Every active doctor has an assignment this month.</p>')+'</section>';
}
function schedulePersonButton(id,name,type) {
  return '<button type="button" class="schedule-person" data-edit-'+type+'="'+html(id)+
    '" aria-label="'+html("Edit "+name)+'"><span class="schedule-person-label">'+html(name)+'</span></button>';
}
function savedSchedulePicker(id,label,saved,selected) {
  const options=saved.map(item=>option(item.id,monthLabel(item),selected));
  if(!saved.some(item=>item.id===selected)) options.unshift(option(selected,monthLabelFromId(selected)+" (no schedule)",selected));
  return '<label>'+label+'<select id="'+id+'">'+options.join("")+'</select></label>';
}
function monthLabelFromId(id) {
  const [year,month]=id.split("-").map(Number);
  return monthLabel({year,month});
}
function missingMonthlySchedule(id) {
  return '<section class="empty"><h2>No schedule for '+html(monthLabelFromId(id))+'</h2><p>Choose New Schedule to start this month, or select a saved month.</p></section>';
}
function drawSchedule(entries) {
  const month=monthList.find(item=>item.id===selectedMonth);
  main.innerHTML=page("Medical Specialists","Create and maintain monthly duty schedules.",'<button id="schedule-add-doctor">＋ Add Doctor</button><button id="new-month" class="primary">＋ New Schedule</button>');
  $("#new-month").onclick=()=>newMonth(selectedMonth);
  $("#schedule-add-doctor").onclick=()=>doctorForm();
  if(!month) {
    main.insertAdjacentHTML("beforeend",'<div class="tools schedule-tools">'+savedSchedulePicker("month-picker","Saved month and year",monthList,selectedMonth)+'</div>'+missingMonthlySchedule(selectedMonth));
    $("#month-picker").onchange=event=>navigateView("Medical Specialists",event.target.value).catch(report);
    return;
  }
  const days=groupDates(entries);
  const totals=summary(entries,scheduleWorkingDays(month).hours);
  const grid=dateGrid(month);
  const {rowsByDate,slotsByWeek}=alignCalendar(grid,days);
  const noDutyDates=new Set(month.noDutyDates||[]);
  const cells=grid.map((date,i)=>{
    const slots=slotsByWeek[Math.floor(i/7)];
    const layout=' style="--slots:'+(slots+1)+'"';
    if(!date) return '<div class="pad"'+layout+' aria-hidden="true"></div>';
    if(noDutyDates.has(date)) return '<div class="day no-duty-day"'+layout+' data-date="'+date+'">'+
      '<button type="button" class="daynum"'+scheduleDateAttributes(date)+' aria-label="'+dateLabel(date)+', No Duty">'+
      Number(date.slice(-2))+'</button><strong>No Duty</strong></div>';
    const list=days.get(date)||[];
    const rows=rowsByDate.get(date);
    return '<div class="day"'+layout+' data-date="'+date+'" '+(date===today()?'aria-current="date"':'')+'>'+
      '<button type="button" class="daynum"'+scheduleDateAttributes(date)+' aria-label="'+dateLabel(date)+', '+list.length+
      ' assignments">'+Number(date.slice(-2))+' <i aria-hidden="true">＋</i></button>'+
      Array.from({length:slots},(_,row)=>{
        const item=rows[row];
        if(!item) return '<span class="empty-slot" aria-hidden="true"></span>';
        const doctor=docMap.get(item.doctorId),name="Dr. "+displayName(doctor);
        return '<span class="assignment" style="background:'+specMap.get(item.specialtyId)?.color+'">'+
          '<span>'+html(name)+'</span>'+'<small>'+html(item.specialtyId)+
          '</small><b>'+(codeMap.get(item.codeId)?.code==="X"?'<span class="off-duty-mark">X</span>':html(codeMap.get(item.codeId)?.code))+'</b></span>';
      }).join("")+'</div>';
  });
  main.insertAdjacentHTML("beforeend",'<div class="tools schedule-tools"><label>Saved month and year<select id="month-picker">'+monthList.map(m=>option(m.id,monthLabel(m),month.id)).join("")+'</select></label>'+
    '<div class="tools"><button id="schedule-pdf">Schedule PDF</button><button id="schedule-pdf-codes">Export PDF with Codes</button><button id="schedule-png">Schedule PNG</button></div></div>'+
     '<section class="paper">'+scheduleHeading(month,"MEDICAL SPECIALISTS")+
    '<p class="working-days-heading">'+workingDaysHeading(scheduleWorkingDays(month))+'</p>'+
    '<div class="calendar-wrap"><div class="calendar">'+weekdays.map(day=>'<div class="weekday">'+day+'</div>').join("")+cells.join("")+'</div></div></section>'+
    unscheduledSpecialists(entries)+
    '<section class="panel"><div class="tools summary-tools"><h2>MONTHLY SUMMARY OF DUTY HOURS</h2>'+
    '<div class="tools"><button id="summary-pdf">Summary PDF</button><button id="summary-png">Summary PNG</button></div></div>'+'<div class="monthly-hours-summary">'+table(summaryHeaders,totals.map((row,i)=>[i+1,...row.map(html)]))+'</div>'+
    (!totals.length?'<p class="muted">No assignments to summarize.</p>':"")+'</section>');
  $("#month-picker").onchange=event=>navigateView("Medical Specialists",event.target.value).catch(report);
  for(const day of main.querySelectorAll(".day[data-date]")) day.onclick=()=>openDay(day.dataset.date).catch(report);
  for(const section of ["schedule","summary"]) {
    for(const type of section==="summary"?["pdf","png"]:["pdf","pdf-codes","png"]) $("#"+section+"-"+type).onclick=async e=>{
      const coded=type==="pdf-codes",format=coded?"pdf":type;
      const button=e.currentTarget;
      button.disabled=true;
      try {
        await exportSchedule(section,format,month,grid,rowsByDate,totals,coded);
        notify((section==="schedule"?"Schedule ":"Summary ")+format.toUpperCase()+" exported.");
      } catch(error){report(error);}
      finally {button.disabled=false;}
    };
  }
}

let leaveDate="",leaveSortAscending=true,leaveWholeMonth=false;
async function drawLeave(token) {
  leaveDate ||= today();
  const date=leaveDate,monthId=date.slice(0,7);
  const [year,month]=monthId.split("-").map(Number);
  const heading=leaveWholeMonth?monthLabel({year,month}):dateLabel(date);
  main.innerHTML=page("Leave","Employees with an L assignment.",
    '<div class="tools"><label class="check"><input type="checkbox" id="leave-whole-month" '+(leaveWholeMonth?"checked":"")+'> Whole month</label>'+
    (leaveWholeMonth?'<label>Leave month<input id="leave-date" type="month" value="'+html(monthId)+'"></label>':
      '<label>Leave date<input id="leave-date" type="date" value="'+html(date)+'"></label>')+'</div>')+
    '<section class="panel" id="leave-results" aria-live="polite">Loading leave entries…</section>';
  $("#leave-date").onchange=event=>{
    if(!event.target.value) return;
    leaveDate=leaveWholeMonth?event.target.value+"-01":event.target.value;
    refresh().catch(report);
  };
  $("#leave-whole-month").onchange=event=>{
    leaveWholeMonth=event.target.checked;
    refresh().catch(report);
  };
  const schedules=await overtimeSchedules(monthId);
  if(token!==drawId) return;
  const people=new Map();
  for(const schedule of schedules.filter(item=>item.available)) {
    for(const cell of schedule.cells) {
      if(cell.shift?.code!=="L"||(!leaveWholeMonth&&cell.date!==date)) continue;
      const person=schedule.staff.get(cell.staffId);
      if(!person) continue;
      const id=(schedule.doctor?schedule.id:"staff")+":"+person.id;
      if(!people.has(id)) people.set(id,{person,dates:new Set()});
      people.get(id).dates.add(cell.date);
    }
  }
  const results=$("#leave-results");
  const pageSize=10;
  let pageIndex=0;
  function render() {
    if(!people.size) {
      results.innerHTML='<h2>'+html(heading)+'</h2><p class="muted">No leave entries for this selection.</p>';
      return;
    }
    const sorted=[...people.values()].sort((a,b)=>(leaveSortAscending?1:-1)*ordered(a.person,b.person));
    const pageCount=Math.ceil(sorted.length/pageSize),start=pageIndex*pageSize;
    results.innerHTML='<h2>'+html(heading)+'</h2><div class="table-wrap"><table class="leave-table"><colgroup>'+
      '<col'+(leaveWholeMonth?' class="leave-name-column"':'')+'>'+(leaveWholeMonth?'<col>':'')+
      '<col class="leave-code-column"></colgroup><thead><tr>'+
      '<th scope="col" aria-sort="'+(leaveSortAscending?"ascending":"descending")+'"><button type="button" class="quiet" id="leave-name-sort">Name '+
      (leaveSortAscending?"↑":"↓")+'</button></th>'+(leaveWholeMonth?'<th scope="col">Leave dates</th>':' ')+'<th scope="col">Code</th></tr></thead><tbody>'+
      sorted.slice(start,start+pageSize).map(({person,dates})=>'<tr><td>'+html(fullName(person))+'</td>'+
        (leaveWholeMonth?'<td>'+html(months[month-1]+" "+[...dates].sort().map(day=>Number(day.slice(-2))).join(", "))+'</td>':"")+
        '<td>L</td></tr>').join("")+
      '</tbody></table></div>'+
      (pageCount>1?'<div class="tools" role="group" aria-label="Leave pagination">'+
        '<button type="button" id="leave-prev" '+(pageIndex===0?"disabled":"")+'>Previous</button>'+
        '<span>Page '+(pageIndex+1)+' of '+pageCount+'</span>'+
        '<button type="button" id="leave-next" '+(pageIndex===pageCount-1?"disabled":"")+'>Next</button></div>':"");
    for(const [id,step] of [["leave-prev",-1],["leave-next",1]]) {
      const button=$("#"+id);
      if(button) button.onclick=()=>{
        pageIndex+=step;
        render();
        const next=$("#"+id);
        (next.disabled?$("#"+(step===1?"leave-prev":"leave-next")):next).focus();
      };
    }
    $("#leave-name-sort").onclick=()=>{
      leaveSortAscending=!leaveSortAscending;
      pageIndex=0;
      render();
      $("#leave-name-sort").focus();
    };
  }
  render();
}


function modal(title,body) {
  dialog.innerHTML='<div class="dialog-head"><h2 id="dialog-title">'+html(title)+'</h2><button class="quiet" type="button" aria-label="Close dialog" data-close>✕</button></div>'+body;
  for(const button of dialog.querySelectorAll("[data-close]")) button.onclick=()=>dialog.close();
  if(!dialog.open) dialog.showModal();
}
const errorLine='<p class="error" role="alert" hidden></p>';
function form(body,save,disabled=false,extraAction="") {
  return '<form class="formgrid">'+body+errorLine+
    '<div class="dialog-actions">'+extraAction+'<button type="button" data-close>Cancel</button><button class="primary" type="submit" '+(disabled?"disabled":"")+'>'+save+'</button></div></form>';
}
function bindForm(action) {
  const node=$("form",dialog);
  node.onsubmit=async event=>{
    event.preventDefault();
    if(node.hasAttribute("aria-busy")) return;
    const message=$(":scope > .error:not([data-time-error])",node), buttons=[...node.querySelectorAll('button[type="submit"]:not(:disabled)')];
    message.hidden=true;buttons.forEach(button=>button.disabled=true);node.setAttribute("aria-busy","true");
    try {await action(new FormData(node),event.submitter);}
    catch(error) {
      message.textContent=error.name==="ConstraintError"?"A record with this value already exists.":error.message;
      message.hidden=false;
    } finally {buttons.forEach(button=>button.disabled=false);node.removeAttribute("aria-busy");}
  };
}
function confirmAction(title,text,label,action) {
  modal(title,form("<p>"+html(text)+"</p>",label));
  $('[type="submit"]',dialog).className="danger";
  bindForm(action);
}
function newMonth(monthId) {
  const date=monthId?new Date(monthId+"-01T12:00:00"):new Date();
  modal("New Schedule",form('<div class="pair"><label>Month<select name="month">'+months.map((month,i)=>option(i+1,month,date.getMonth()+1)).join("")+'</select></label>'+
    '<label>Year<input required name="year" type="number" min="1900" max="9999" step="1" value="'+date.getFullYear()+'"></label></div>',"Create Schedule"));
  bindForm(async data=>{
    const month=Number(data.get("month")),year=Number(data.get("year"));
    const id=year+"-"+pad(month);
    try { await write("MonthlySchedules",{id,month,year,created:new Date().toISOString()},"add"); }
    catch(error) {
      if(error.name!=="ConstraintError") throw error;
      modal("Schedule already exists",form("<p>"+months[month-1]+" "+year+" already has a saved calendar.</p>","Open existing schedule"));
      bindForm(async()=>{selectedMonth=id;dialog.close();await refresh();});
      return;
    }
    selectedMonth=id;dialog.close();await changed("Blank monthly schedule created.");
  });
}
async function openDay(date,editing=null,draft=null) {
  const entries=(await byMonth(date.slice(0,7))).filter(item=>item.date===date).sort((a,b)=>ordered(docMap.get(a.doctorId),docMap.get(b.doctorId)));
  const noDuty=monthList.find(month=>month.id===date.slice(0,7))?.noDutyDates?.includes(date);
  const statusField=!entries.length?'<label>Day status<select id="specialist-day-status">'+
    option("open","Open for assignments",noDuty?"none":"open")+option("none","No Duty",noDuty?"none":"open")+
    '</select></label><p class="error" id="specialist-status-error" role="alert" hidden></p>':"";
  function bindDayStatus() {
    const select=$("#specialist-day-status",dialog);
    if(!select) return;
    select.onchange=async()=>{
      select.disabled=true;
      try {
        await setSpecialistNoDuty(date,select.value==="none");
        await changed(select.value==="none"?"Day marked No Duty.":"Day opened for assignments.");
        if(dialog.open) await openDay(date);
      } catch(error) {
        const message=$("#specialist-status-error",dialog);
        if(message) {message.textContent=error.message;message.hidden=false;}
        select.value=noDuty?"none":"open";
      } finally {select.disabled=false;}
    };
  }
  if(noDuty) {
    modal(dateLabel(date),statusField);
    bindDayStatus();
    return;
  }
  const locked=await lockedDutyIds("DutyAssignments",date.slice(0,7));
  const list=entries.length?'<div class="dialog-list" aria-label="Saved assignments">'+entries.map(item=>
    '<div class="dialog-item"><span>'+
    (docMap.has(item.doctorId)?schedulePersonButton(item.doctorId,displayName(docMap.get(item.doctorId)),"specialist"):
      '<strong>'+html(displayName(docMap.get(item.doctorId)))+'</strong>')+' · '+html(item.specialtyId)+' · '+html(codeMap.get(item.codeId)?.code)+'</span>'+
    (locked.has(item.id)?'<span class="status" title="'+otLockedMessage+'">OT locked</span>':
      '<button type="button" class="quiet" data-edit="'+item.id+'">Edit</button><button type="button" class="quiet danger" data-remove="'+item.id+'">Remove</button>')+'</div>').join("")+'</div>':'<p class="muted">No assignments yet.</p>';
  const activeDoctors=docList.filter(d=>d.active||editing?.doctorId===d.id);
  const activeCodes=codeList.filter(s=>s.active||editing?.codeId===s.id);
  const doctorSelect='<label>Doctor<select name="doctor" required><option value="">Select doctor</option>'+
    activeDoctors.map(d=>option(d.id,displayName(d)+(d.active?"":" (inactive)"),editing?.doctorId)).join("")+'</select></label>';
  const codeSelect='<label>Schedule<select name="code" required><option value="">Select schedule</option>'+
    activeCodes.map(s=>option(s.id,shiftLabel(s)+(s.active?"":" (inactive)"),editing?.codeId)).join("")+'</select></label>';
  modal(dateLabel(date),statusField+list+(editing?'<h3>Edit assignment</h3>':'<h3>Add assignment</h3>')+
    (!activeDoctors.length||!activeCodes.length?'<p class="muted">Add or activate a doctor and a schedule code in Employees to create an assignment.</p>':"")+
    form(doctorSelect+'<label>Specialty<input name="specialty" readonly></label>'+codeSelect+
    '<button type="button" class="quiet" id="edit-duplicate" hidden>Edit existing assignment</button>'+
    (editing?'<button type="button" class="quiet" id="add-another">Add another doctor</button>':""),"Save Assignment",!activeDoctors.length||!activeCodes.length,
    '<button type="button" id="next-day">Next Day <span aria-hidden="true">→</span></button>'));
  bindDayStatus();
  for(const button of dialog.querySelectorAll("[data-edit]")) button.onclick=()=>openDay(date,entries.find(item=>item.id===button.dataset.edit)).catch(report);
  for(const button of dialog.querySelectorAll("[data-remove]")) button.onclick=()=>{
    const item=entries.find(entry=>entry.id===button.dataset.remove);
    confirmAction("Remove assignment?","Remove "+displayName(docMap.get(item.doctorId))+" from "+dateLabel(date)+"?","Remove assignment",async()=>{
      await transact(["DutyAssignments",otLockStore],"readwrite",async table=>{
        await ensureUnlockedDuty(table,"DutyAssignments",item.id);
        await request(table("DutyAssignments").delete(item.id));
      });
      await changed("Assignment removed.");
      await openDay(date);
    });
    for(const cancel of dialog.querySelectorAll("[data-close]")) cancel.onclick=()=>openDay(date,editing).catch(report);
  };
  const select=$('[name="doctor"]',dialog), duplicateButton=$("#edit-duplicate",dialog);
  function showSpecialty() {
    const id=editing?.doctorId===select.value?editing?.specialtyId:docMap.get(select.value)?.specialty;
    $('[name="specialty"]',dialog).value=specMap.get(id)?.name||"";
    duplicateButton.hidden=true;
    $(".error",select.form).hidden=true;
  }
  const scheduleSelect=$('[name="code"]',dialog);
  if(draft) {
    if([...select.options].some(option=>option.value===draft.doctor)) select.value=draft.doctor;
    if([...scheduleSelect.options].some(option=>option.value===draft.code)) scheduleSelect.value=draft.code;
  }
  select.onchange=showSpecialty; showSpecialty();
  for(const button of dialog.querySelectorAll("[data-edit-specialist]")) button.onclick=()=>{
    const doctor=docMap.get(button.dataset.editSpecialist);
    const values={doctor:select.value,code:scheduleSelect.value};
    doctorForm(doctor,()=>openDay(date,editing,values).catch(report));
  };
  const nextButton=$("#next-day",dialog);
  nextButton.onclick=async()=>{
    const node=nextButton.closest("form");
    if(node.getAttribute("aria-busy")==="true") return;
    const following=new Date(date+"T12:00:00");
    following.setDate(following.getDate()+1);
    const nextDate=dateKey(following);
    const nextMonth=nextDate.slice(0,7);
    if(nextMonth!==date.slice(0,7)&&!monthList.some(month=>month.id===nextMonth)) {
      if(node.hasAttribute("aria-busy")) return;
    const message=$(":scope > .error:not([data-time-error])",node);
      message.textContent="Create a schedule for "+months[following.getMonth()]+" "+following.getFullYear()+" to continue to the next day.";
      message.hidden=false;
      return;
    }
    const dirty=select.value!==(editing?.doctorId||"")||scheduleSelect.value!==(editing?.codeId||"");
    if(dirty&&!window.confirm("Move to the next day and discard the unsaved assignment changes?")) return;
    nextButton.disabled=true;
    try {
      if(selectedMonth!==nextMonth){selectedMonth=nextMonth;await refresh();}
      await openDay(nextDate);
    } catch(error){report(error);}
    finally{nextButton.disabled=false;}
  };
  if(editing) $("#add-another",dialog).onclick=()=>openDay(date).catch(report);
  bindForm(async data=>{
    const result=await saveDuty(date.slice(0,7),date,data.get("doctor"),data.get("code"),editing?.id);
    if(result.duplicate) {
      duplicateButton.hidden=false;
      duplicateButton.onclick=()=>openDay(date,result.duplicate).catch(report);
      throw Error("This doctor already has an assignment on the selected date.");
    }
    await changed(editing?"Assignment updated.":"Assignment saved.");
    await openDay(date);
  });
}
const builtInGroups={
  Doctors:{category:"Medical",label:"Medical Specialists",single:"doctor",grouper:"specialty"},
  Nurses:{category:"Nursing",label:"Nurses",single:"nurse",grouper:"stationId"},
  InstitutionalWorkers:{category:"Admin",label:"Institutional Workers",single:"institutional worker",grouper:"assignedArea"},
  SecurityGuards:{category:"Admin",label:"Security Guards",single:"security guard",grouper:"postId"},
  Drivers:{category:"Admin",label:"Drivers",single:"driver",grouper:"none"},
  Admin:{category:"Admin",label:"Admin Staff",single:"admin staff member",grouper:"sectionId"},
  NutritionAndDietary:{category:"Medical",label:"Nutrition and Dietary",single:"nutrition or dietary staff member",grouper:"none"},
  Pharmacists:{category:"Medical",label:"Pharmacists",single:"pharmacist",grouper:"none"},
  MedicalTechnologists:{category:"Medical",label:"Medical Technologists",single:"medical technologist",grouper:"none"},
  RadiologicTechnologists:{category:"Medical",label:"Radiologic Technologists",single:"radiologic technologist",grouper:"none"},
  RespiratoryTherapist:{category:"Admin",label:"Respiratory Therapist",single:"respiratory therapist",grouper:"assignedArea"},
  UtilityWorkers:{category:"Nursing",label:"Utility Workers",single:"utility worker",grouper:"stationId"},
  NursingAttendants:{category:"Nursing",label:"Nursing Attendants",single:"nursing attendant",grouper:"stationId"}
};
const staffFields={
  assignedArea:{name:"Assigned Area",records:group=>group.id==="RespiratoryTherapist"?respiratoryAssignmentChoices():
    (group.encoderArea?encoderAreaChoices:institutionalAreaChoices).map(name=>({id:name,name}))},
  position:{name:"Position"},
  stationId:{store:"NurseStations",title:"Nurse Stations",name:"Nurse Station",records:()=>nurseStations},
  departmentId:{store:"Departments",title:"Departments",name:"Department",records:()=>departments},
  postId:{store:"SecurityPosts",title:"Security Posts",name:"Post",records:()=>securityPosts},
  sectionId:{store:"AdminSections",title:"Admin Sections",name:"Admin Section",records:()=>adminSections}
};
function employeeCategory(group) {
  return group?.category||(scheduleHubs.includes(group?.scheduleHub)?group.scheduleHub:"Admin");
}
function employeeGroups() {
  const groups=new Map(Object.entries(builtInGroups).map(([id,group])=>[id,{id,...group}]));
  for(const item of customGroups) {
    const builtIn=groups.get(item.id);
    const encoderArea=isEncoderGroup(item);
    groups.set(item.id,{single:"staff member",...builtIn,...item,encoderArea,grouper:["InstitutionalWorkers","RespiratoryTherapist"].includes(item.id)||encoderArea?"assignedArea":item.grouper||builtIn?.grouper||"position"});
  }
  return groups;
}
const employeeFilters=new Map();
function drawEmployees() {
  const doctorsTab=employeeTab==="Doctors";
  const groups=employeeGroups();
  const group=groups.get(employeeTab);
  const isPersonnel=!!group;
  const isResidentCatalog=employeeTab==="ResidentDoctors"||employeeTab==="ResidentScheduleCodes";
  const field=group&&staffFields[group.grouper];
  const references=field?.records?index(field.records(group)):null;
  const detailColumn=doctorsTab?"Specialty":field?.name;
  function detail(item) {
    if(doctorsTab) return specMap.get(item.specialty)?.name;
    const value=group.grouper==="assignedArea"?staffAssignedArea(item):item[group.grouper];
    return references?references.get(value)?.name||(group.grouper==="assignedArea"?value:""):value;
  }
  if(!employeeFilters.has(employeeTab)) employeeFilters.set(employeeTab,{search:"",specialty:"",status:"All"});
  const filters=employeeFilters.get(employeeTab);
  const tabs=Object.fromEntries(scheduleHubs.map(hub=>[hub,[]]));
  for(const [id,group] of groups) tabs[employeeCategory(group)].push([id,id==="Doctors"?builtInGroups.Doctors.label:group.label]);
  tabs.Medical.splice(1,0,["ResidentDoctors","Resident on Duty"]);
  tabs.Databases=[["ScheduleCodes","Database"],["ResidentScheduleCodes","Resident Schedule Database"],["Signatories","Signatories"]];
  const defaultPlacements=Object.entries(tabs).flatMap(([category,items])=>items.map(([id,name])=>({id,name,category})));
  const selectedTab=defaultPlacements.find(item=>item.id===employeeTab);
  const destinations=selectedTab?.category==="Databases"?[...scheduleHubs,"Databases"]:scheduleHubs;
  for(const {id,name,category} of defaultPlacements) {
    const destination=employeeTabPlacements.get(id);
    if(!Object.hasOwn(tabs,destination)||destination===category) continue;
    tabs[category]=tabs[category].filter(([tabId])=>tabId!==id);
    tabs[destination].push([id,name]);
  }
  const tabGroups=Object.entries(tabs).map(([label,items])=>
    '<div class="employee-tab-group" role="group" aria-label="'+label+' employee tabs"><strong>'+label+'</strong>'+
    '<div class="tools">'+items.map(([id,name])=>'<button data-employee-tab="'+id+'" aria-pressed="'+(employeeTab===id)+'">'+
    html(name)+'</button>').join("")+'</div></div>').join("");
  const statusButtons=["Active","Inactive","All"].map(label=>'<button type="button" data-status="'+label+'" aria-pressed="'+
    (filters.status===label)+'">'+label+'</button>').join("");
  main.innerHTML=page("Employees","Manage personnel and duty schedule codes.",'<div class="tools">'+
    (selectedTab?'<label>Move to<select id="employee-tab-placement">'+destinations.map(value=>
      option(value,value,employeeTabPlacements.get(employeeTab)||selectedTab.category)).join("")+'</select></label>':"")+
    (group?.id?'<button id="edit-group">Edit Group</button>':"")+'<button class="primary" id="add-group">＋ Add Group</button></div>')+
    '<div class="tabs employee-tabs">'+tabGroups+'</div>';
  main.insertAdjacentHTML("beforeend",'<div id="employee-content"></div>');
  for(const button of main.querySelectorAll("[data-employee-tab]")) button.onclick=()=>{
    employeeTab=button.dataset.employeeTab;
    drawEmployees();
    main.querySelector('[data-employee-tab][aria-pressed="true"]').focus();
  };
  if(selectedTab) $("#employee-tab-placement").onchange=async event=>{
    const select=event.currentTarget,destination=select.value;
    select.disabled=true;
    try {
      await write("EmployeeGroups",{id:"tab-placement:"+selectedTab.id,employeeTabPlacement:selectedTab.id,destination});
      await changed(selectedTab.name+" moved to "+destination+".");
    } catch(error) {
      select.value=employeeTabPlacements.get(selectedTab.id)||selectedTab.category;
      report(error);
    } finally {
      select.disabled=false;
    }
  };
  $("#add-group").onclick=()=>employeeGroupForm();
  const content=$("#employee-content");
  if(employeeTab==="Signatories") {drawSignatories(content).catch(report);return;}
  if(isResidentCatalog) {
    loadResidentCatalog(content,employeeTab==="ResidentDoctors").catch(report);
    return;
  }
  content.innerHTML=
    '<section class="panel"><div class="tools table-tools">'+(!isPersonnel?'<h2 class="database-heading">Schedule Codes</h2>':"")+(isPersonnel?
      '<label>Search '+(doctorsTab?"doctor":"staff")+'<input id="search" type="search" placeholder="Search by name" value="'+html(filters.search)+'"></label>':"")+
    (doctorsTab?'<label>Specialty<select id="filter">'+option("","All specialties",filters.specialty)+
      specList.map(s=>option(s.id,s.name,filters.specialty)).join("")+'</select></label>':"")+
    '<div class="tools roster-actions">'+(isPersonnel?'<div class="tools status-filters" role="group" aria-label="'+html(group.label)+' status">'+statusButtons+'</div>':"")+
    '<button id="add-record" class="primary">＋ Add '+(doctorsTab?"Doctor":group?.single||"schedule code")+'</button></div></div>'+
    '<div id="records"></div></section>'+
    (!isPersonnel?'<div id="database-lists"></div>':"");
  function editRecord(item) {
    if(doctorsTab) doctorForm(item);
    else if(isPersonnel) staffForm(group,item);
    else codeForm(item);
  }
  $("#add-record").onclick=()=>editRecord();
  if(group?.id) $("#edit-group").onclick=()=>employeeGroupForm(group);
  function rows() {
    let list=codeList;
    if(isPersonnel) {
      const roster=doctorsTab?docList:staffList.filter(item=>item.group===employeeTab);
      const query=filters.search.toLowerCase().trim();
      list=roster.filter(item=>(filters.status==="All"||item.active===(filters.status==="Active"))&&
        (!filters.specialty||item.specialty===filters.specialty)&&fullName(item).toLowerCase().includes(query));
    }
    const edit=item=>'<button class="quiet" data-id="'+item.id+'">Edit</button>';
    const headers=isPersonnel?["First Name","Last Name","Full Name",...(detailColumn?[detailColumn]:[]),...(doctorsTab?["Employment Status"]:[]),"Status","Actions"]:
      ["Code","Time In","Time Out","Description","Hours","Status","Actions"];
    const data=isPersonnel?list.map(item=>[
      html(item.first||"—"),html(item.last),html(fullName(item)),
      ...(detailColumn?[html(detail(item)||"—")]:[]),
      ...(doctorsTab?[html(item.employmentStatus||"Unspecified")]:[]),status(item.active),edit(item)
    ]):list.map(s=>[
      html(s.code),timeLabel(s.start),timeLabel(s.end)+(s.next?" (next day)":""),html(s.description),s.hours,status(s.active),edit(s)
    ]);
    $("#records").innerHTML=table(headers,data)+(!list.length?'<p class="muted">No matching records.</p>':"");
    for(const button of main.querySelectorAll("[data-id]")) button.onclick=()=>
      editRecord(list.find(item=>item.id===button.dataset.id));
  }
  if(isPersonnel) $("#search").oninput=e=>{filters.search=e.target.value;rows();};
  if(doctorsTab) $("#filter").onchange=e=>{filters.specialty=e.target.value;rows();};
  const buttons=main.querySelectorAll("[data-status]");
  for(const button of buttons) button.onclick=()=>{
    filters.status=button.dataset.status;
    for(const option of buttons) option.setAttribute("aria-pressed",String(option===button));
    rows();
  };
  rows();
  if(!isPersonnel) drawDatabaseLists();
}
function employeeGroupForm(item) {
  const doctors=item?.id==="Doctors";
  const assignedArea=item?.grouper==="assignedArea";
  const choices=Object.entries(staffFields).filter(([id])=>id!=="assignedArea").map(([id,field])=>[id,field.name]);
  if(item&&Object.hasOwn(builtInGroups,item.id)) choices.push(["none","No grouping field"]);
  const field=doctors?'<label>Group by<input readonly value="Specialty"></label>':
    assignedArea?'<label>Group by<input readonly value="Assigned Area"></label>':
    '<label>Group by<select name="grouper" required><option value="">Choose a field</option>'+
    choices.map(([id,label])=>option(id,label,item?.grouper)).join("")+'</select></label>';
  const custom=!item||!Object.hasOwn(builtInGroups,item.id);
  modal(item?"Edit Group":"Add Group",form('<label>Group name<input name="label" required maxlength="70" value="'+html(item?.label)+'"></label>'+
    field+(custom?'<label>Category<select name="scheduleHub" required>'+
      scheduleHubs.map(hub=>option(hub,hub,employeeCategory(item))).join("")+'</select></label>'+
      '<label class="check"><input type="checkbox" name="scheduleModule" '+(item?.scheduleModule?"checked":"")+'> Add as New Module</label>':
      '<label>Category<input readonly value="'+employeeCategory(item)+'"></label>'),"Save Group"));
  bindForm(async data=>{
    const label=data.get("label").trim().replace(/\s+/g," ");
    if(!label) throw Error("Enter a group name.");
    const groupKey=name=>name.normalize("NFKC").toLowerCase();
    const key=groupKey(label);
    const reserved=[
      ...Object.entries(builtInGroups).filter(([id])=>id!==item?.id).map(([,group])=>group.label),
      "Schedule Database","Database","Resident Database","Resident Schedule Database","Signatories",...scheduleModuleEntries().filter(module=>!module.view.startsWith("group:")).map(module=>module.label),...Array.from(document.querySelectorAll("nav [data-view]:not([data-group-schedule])"),b=>b.dataset.view)
    ];
    if(reserved.some(name=>groupKey(name)===key)) throw Error("A group with that name already exists.");
    const grouper=doctors?"specialty":assignedArea?"assignedArea":data.get("grouper");
    if(!doctors&&!assignedArea&&!choices.some(([id])=>id===grouper)) throw Error("Choose a Group by field.");
    const id=item?.id||crypto.randomUUID();
    const scheduleModule=data.has("scheduleModule");
    const scheduleHub=data.get("scheduleHub");
    if(custom&&!scheduleHubs.includes(scheduleHub)) throw Error("Choose a category.");
    try {await write("EmployeeGroups",{id,label,key,grouper,scheduleModule,scheduleHub:custom?scheduleHub:undefined},item?"put":"add");}
    catch(error) {
      if(error.name==="ConstraintError") throw Error("A group with that name already exists.");
      throw error;
    }
    if(!item||employeeTab!=="ScheduleCodes") employeeTab=id;
    dialog.close();
    await changed("Employee group saved.");
  });
}
const employmentStatuses=["Permanent","Casual","Job Order","Contract of Service"];
function compareEmploymentStatus(a,b) {
  const rank=person=>{
    const index=employmentStatuses.indexOf(person?.employmentStatus);
    return index<0?employmentStatuses.length:index;
  };
  return rank(a)-rank(b);
}
function employmentStatusField(item) {
  return '<label>Employment Status<select name="employmentStatus">'+option("","Select employment status",item?.employmentStatus||"")+
    employmentStatuses.map(status=>option(status,status,item?.employmentStatus)).join("")+'</select></label>';
}
function selectedEmploymentStatus(data) {
  const status=data.get("employmentStatus")||"";
  if(status&&!employmentStatuses.includes(status)) throw Error("Choose an employment status from the list.");
  return status;
}
function staffNameKey(person) {
  return fullName(person).normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
}
function matchingStaffRecord(person,employees) {
  const name=staffNameKey(person);
  return employees.some(employee=>employee.id!==person.id&&employee.group===person.group&&staffNameKey(employee)===name);
}
function staffForm(group,item,roster) {
  const effectiveMonth=roster?.month||today().slice(0,7);
  const stationTransfer=!!item&&group.grouper==="stationId"&&!roster?.fixed;
  const key=group.id||employeeTab;
  const addingToRoster=roster&&!roster.editing;
  const field=group.cashierOffice?{...staffFields.sectionId,name:"Office",records:cashierOfficeChoices,office:true}:staffFields[group.grouper];
  const inlineReference=!roster?.fixed&&["sectionId","postId"].includes(group.grouper);
  const choices=field?.records?.(group);
  const inputName=({stationId:"station",sectionId:"section",departmentId:"department",postId:"post",position:"position",assignedArea:"assignedArea"})[group.grouper];
  const selectedValue=group.grouper==="assignedArea"?staffAssignedArea(item):stationTransfer?(roster?.station||staffStationForMonth(item,effectiveMonth)):item?.[group.grouper];
  const input=choices?'<label>'+field.name+'<select name="'+inputName+'">'+option("","Select "+field.name,selectedValue||"")+
    choices.map(choice=>option(choice.id,choice.name,selectedValue)).join("")+'</select></label>'+
    (group.grouper==="assignedArea"&&selectedValue&&!choices.some(choice=>choice.id===selectedValue)?
      '<small class="muted">Previous area: '+html(selectedValue)+'. Choose a listed area to update it.</small>':"")+
    (!choices.length?'<small class="muted">Add choices under Database → '+field.title+'.</small>':""):
    field?'<label>Position<input name="position" maxlength="100" value="'+html(item?.position)+'"></label>':"";
  modal((item&&!addingToRoster?"Edit ":"Add ")+group.single,form('<div class="pair"><label>First name<input name="first" maxlength="90" value="'+html(item?.first)+'"></label>'+
    '<label>Last name<input name="last" maxlength="90" required value="'+html(item?.last)+'"></label></div>'+
    (roster?.team!==undefined?'<label>Team<select name="team">'+Object.entries(securityConfig.groups).map(([id,label])=>
      option(id,label,roster.team)).join("")+'</select></label>':"")+
    (roster?.fixed?"":input)+(inlineReference?'<div><button type="button" data-add-admin-section aria-expanded="false" aria-controls="new-admin-section">＋ Add '+field.name+'</button></div>'+
      '<div id="new-admin-section" hidden><label>New '+field.name+'<input maxlength="100"></label>'+
      '<button type="button" data-save-admin-section>Save '+field.name+'</button><p class="error" role="alert" hidden></p></div>':"")+
    (stationTransfer?'<label>Station change effective month<input name="stationMonth" type="month" required value="'+html(effectiveMonth)+'"></label>':"")+
    employmentStatusField(item)+(addingToRoster?"":activeInput(item)),addingToRoster?"Save and Add to Roster":"Save employee",false,
    item||roster?"":'<button type="submit" data-save-and-add>Save and Add</button>'));
  if(inlineReference) bindInlineReference(field,inputName);
  bindForm(async (data,submitter)=>{
    const last=data.get("last").trim();
    if(!last) throw Error("Enter the employee’s last name.");
    const value=(roster?.fixed?item[group.grouper]:data.get(inputName)||"").trim();
    if(choices&&value&&!field.records(group).some(choice=>choice.id===value)) throw Error("Select a "+field.name+" from the list.");
    const record={...item,id:item?.id||crypto.randomUUID(),group:key,first:data.get("first").trim(),last,active:!!addingToRoster||data.has("active")};
    record.employmentStatus=selectedEmploymentStatus(data);
    if(field) record[group.grouper]=value;
    if(roster?.team!==undefined) {
      const team=data.get("team");
      if(!Object.hasOwn(securityConfig.groups,team)) throw Error("Choose a team from the list.");
      record.securityTeam=team;
    }
    if(stationTransfer&&value!==selectedValue) {
      await saveStaffStationTransfer(item,record,data.get("stationMonth"),value,roster?.station);
    } else {
      if(stationTransfer) record.stationId=item.stationId;
      if(roster?.save) await roster.save(record);
      else if(group.grouper==="stationId"&&(!item||staffNameKey(item)!==staffNameKey(record))) {
        await transact(["Staff"],"readwrite",async table=>{
          const staff=table("Staff");
          if(matchingStaffRecord(record,await request(staff.getAll()))) {
            throw Error("An employee with this name already exists. Open the existing employee to change their station.");
          }
          await request(staff.put(record));
        });
      } else if(group.grouper==="sectionId"&&defaultAdminOffices.some(office=>office.id===record.sectionId)) {
        await transact(["Staff","AdminSections"],"readwrite",async table=>{
          await saveDefaultAdminOffice(table,record);
          await request(table("Staff").put(record));
        });
      } else await write("Staff",record);
    }
    const addAnother=submitter?.hasAttribute("data-save-and-add")&&dialog.open;
    dialog.close();
    await changed(addingToRoster?"Employee saved and added to the roster.":"Employee saved.");
    if(addAnother&&employeeTab===key) staffForm(group);
  });
}
const activeInput=item=>'<label class="check"><input type="checkbox" name="active" '+(item?.active===false?"":"checked")+'> Active</label>';
function doctorForm(item,returnToDay) {
  modal(item?"Edit doctor":"Add doctor",form('<div class="pair"><label>First name<input name="first" maxlength="90" value="'+html(item?.first)+'"></label>'+
    '<label>Last name<input name="last" maxlength="90" required value="'+html(item?.last)+'"></label></div>'+
    '<label>Specialty<select name="specialty" required><option value="">Select specialty</option>'+specList.map(s=>option(s.id,s.name,item?.specialty)).join("")+'</select></label>'+
    employmentStatusField(item)+activeInput(item),"Save doctor"));
  if(returnToDay) {
    for(const button of dialog.querySelectorAll("[data-close]")) button.onclick=returnToDay;
  }
  bindForm(async data=>{
    const first=data.get("first").trim(),last=data.get("last").trim(),specialty=data.get("specialty");
    if(!last) throw Error("Enter the doctor's last name.");
    await transact(["Doctors"],"readwrite",async table=>{
      const records=table("Doctors"), all=await request(records.getAll());
      if(all.some(d=>d.id!==item?.id&&d.specialty===specialty&&d.first.toLowerCase()===first.toLowerCase()&&d.last.toLowerCase()===last.toLowerCase())) {
        throw Error("A doctor with this name and specialty already exists.");
      }
      await request(records.put({...item,id:item?.id||crypto.randomUUID(),first,last,specialty,employmentStatus:selectedEmploymentStatus(data),active:data.has("active")}));
    });
    if(!returnToDay) dialog.close();
    await changed("Doctor saved.");
    if(returnToDay&&dialog.open) await returnToDay();
  });
}
function drawDatabaseLists() {
  const lists=[staffFields.stationId,staffFields.sectionId,staffFields.departmentId,staffFields.postId].map(field=>
    ({...field,records:field.records()}));
  const root=$("#database-lists");
  root.innerHTML=lists.map(list=>'<section class="panel database-list" data-database="'+list.store+'"><div class="tools table-tools">'+
    '<h2 class="database-heading">'+list.title+'</h2><button class="primary" data-add-reference>＋ Add '+list.name+'</button></div>'+
    table([list.name,"Actions"],list.records.map(record=>[html(record.name),'<button class="quiet" data-reference="'+record.id+'">Edit</button>']))+
    (!list.records.length?'<p class="muted">No entries yet.</p>':"")+'</section>').join("");
  const groups=employeeGroups();
  const rows=[...groups.values()].map(group=>[
    html(group.label),employeeCategory(group),group.id==="Doctors"?"Specialty":staffFields[group.grouper]?.name||"—",
    '<button class="quiet" data-edit-employee-group="'+group.id+'">Edit</button>'
  ]);
  root.insertAdjacentHTML("beforeend",'<section class="panel database-list" data-database="EmployeeGroups">'+
    '<div class="tools table-tools"><h2 class="database-heading">Employee Groups</h2>'+
    '<button class="primary" data-add-employee-group>＋ Add Group</button></div>'+
    table(["Group Name","Category","Group by","Actions"],rows)+'</section>');
  $("[data-add-employee-group]",root).onclick=()=>employeeGroupForm();
  for(const button of root.querySelectorAll("[data-edit-employee-group]")) button.onclick=()=>
    employeeGroupForm(groups.get(button.dataset.editEmployeeGroup));
  for(const list of lists) {
    const section=root.querySelector('[data-database="'+list.store+'"]');
    $("[data-add-reference]",section).onclick=()=>referenceForm(list);
    for(const button of section.querySelectorAll("[data-reference]")) button.onclick=()=>
      referenceForm(list,list.records.find(record=>record.id===button.dataset.reference));
  }
}
function saveReference(store,input,item,properties={}) {
  const name=input.trim().replace(/\s+/g," ");
  if(!name) throw Error("Enter a name.");
  const key=value=>value.normalize("NFKC").toLowerCase();
  if(properties.cashierOffice&&cashierOfficeChoices().some(office=>key(office.name)===key(name))) {
    throw Error("That name is already in the list.");
  }
  return transact([store],"readwrite",async table=>{
    const records=table(store),all=await request(records.getAll());
    if(all.some(record=>record.id!==item?.id&&key(record.name)===key(name))) throw Error("That name is already in the list.");
    const order=item?.order??Math.max(-1,...all.map(record=>record.order??0))+1;
    const record={...item,...properties,id:item?.id||crypto.randomUUID(),name,order};
    await request(records.put(record));
    return record;
  });
}
function bindInlineReference(field,inputName) {
  const node=$("form",dialog);
  const toggle=$("[data-add-admin-section]",node);
  const panel=$("#new-admin-section",node);
  const name=$("input",panel),save=$("[data-save-admin-section]",panel),error=$(".error",panel);
  toggle.onclick=()=>{
    panel.hidden=!panel.hidden;
    toggle.setAttribute("aria-expanded",String(!panel.hidden));
    if(!panel.hidden) name.focus();
  };
  const addSection=async()=>{
    if(node.hasAttribute("aria-busy")) return;
    node.setAttribute("aria-busy","true");
    save.disabled=true;
    error.hidden=true;
    try {
      const record=await saveReference(field.store,name.value,undefined,field.office?{cashierOffice:true}:{});
      (field.office?adminSections:field.records()).push(record);
      const select=node.elements[inputName];
      select.add(new Option(record.name,record.id,true,true));
      name.value="";
      panel.hidden=true;
      toggle.setAttribute("aria-expanded","false");
      select.focus();
      notify(field.name+" saved.");
    } catch(failure) {
      error.textContent=failure.message;
      error.hidden=false;
    } finally {
      node.removeAttribute("aria-busy");
      save.disabled=false;
    }
  };
  name.onkeydown=event=>{
    if(event.key==="Enter") {
      event.preventDefault();
      addSection();
    }
  };
  save.onclick=addSection;
}
function referenceForm(list,item) {
  modal((item?"Edit ":"Add ")+list.name,form('<label>Name<input name="name" maxlength="100" required value="'+html(item?.name)+'"></label>',"Save "+list.name));
  bindForm(async data=>{
    await saveReference(list.store,data.get("name"),item);
    dialog.close();
    await changed(list.name+" saved.");
  });
}
function wholeHourSelect(name,label,value="",disabled=false,required=false) {
  const hours=Array.from({length:24},(_,hour)=>pad(hour)+":00");
  if(value&&!hours.includes(value)) hours.push(value);
  return '<label>'+label+'<select name="'+name+'" '+(disabled?"disabled":required?"required":"")+'>'+
    option("","Select hour",value)+hours.map(hour=>option(hour,timeLabel(hour),value)).join("")+'</select></label>';
}
function validScheduleHour(value,previous) {
  return !value||value===previous||/^(?:[01][0-9]|2[0-3]):00$/.test(value);
}
function calculateScheduleHours(start,end,next,allowUntimed=false,item) {
  if(!validScheduleHour(start,item?.start)||!validScheduleHour(end,item?.end)) {
    throw Error("Choose whole hours for the shift times.");
  }
  if(!start&&!end&&!next&&allowUntimed) return 0;
  if(!start||!end) throw Error("Choose both Time in and Time out.");
  const minutes=time=>{
    const [hour,minute]=time.split(":").map(Number);
    return hour*60+minute;
  };
  const elapsed=minutes(end)-minutes(start)+(next?24*60:0);
  if(!Number.isFinite(elapsed)||elapsed<=0) throw Error("Time out must be after Time in. Select following day for overnight shifts.");
  return Number((elapsed/60).toFixed(6));
}
const calculatedHoursField='<label>Hours<input name="hours" type="number" readonly></label><p class="error calculation-error" data-time-error role="alert" hidden></p>';
function bindCalculatedHours(item,allowUntimed) {
  const node=$("form",dialog),start=node.elements.start,end=node.elements.end,next=node.elements.next;
  const field=node.elements.hours, submit=node.querySelector('[type="submit"]'),error=node.querySelector("[data-time-error]");
  function update() {
    try {
      field.value=calculateScheduleHours(start.value,end.value,next.checked,allowUntimed,item);
      buttons.forEach(button=>button.disabled=false);
      error.hidden=true;
    } catch(reason) {
      field.value="";
      buttons.forEach(button=>button.disabled=true);
      error.textContent=reason.message;
      error.hidden=!start.value&&!end.value&&!next.checked;
    }
  }
  for(const input of [start,end,next]) input.addEventListener("change",update);
  update();
}
function codeForm(item) {
  const absence=item&&dutyKind(item)!=="On duty";
  modal(item?"Edit schedule code":"Add schedule code",form('<label>Code<input name="code" maxlength="18" required pattern="[A-Za-z0-9_\\-]+" '+(item?"readonly":"")+' value="'+html(item?.code)+'"></label>'+
    '<label>Description<input name="description" maxlength="110" required value="'+html(item?.description)+'"></label>'+
    '<div class="pair">'+wholeHourSelect("start","Time in",item?.start,absence,true)+
    wholeHourSelect("end","Time out",item?.end,absence,true)+'</div>'+
    '<label class="check"><input name="next" type="checkbox" '+(item?.next?"checked":"")+' '+(absence?"disabled":"")+'> Time out is on the following day</label>'+
    calculatedHoursField+activeInput(item),"Save schedule code"));
  bindForm(async data=>{
    const code=data.get("code").trim().toUpperCase(),description=data.get("description").trim();
    const start=data.get("start")||"",end=data.get("end")||"",next=data.has("next");
    const hours=calculateScheduleHours(start,end,next,absence,item);
    if(!description) throw Error("Enter a schedule description.");
    try {
      await write("ScheduleCodes",{id:item?.id||crypto.randomUUID(),code,start,end,next,description,hours,active:data.has("active")},item?"put":"add");
    } catch(error) {
      if(error.name==="ConstraintError") throw Error("That schedule code is already in the database.");
      throw error;
    }
    dialog.close();await changed("Schedule code saved.");
  });
  bindCalculatedHours(item,absence);
}

if("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);

const installButton=$("#install-hub");
const standaloneDisplay=window.matchMedia("(display-mode: standalone)");
const appleMobile=/iPhone|iPad|iPod/.test(navigator.userAgent)||
  (navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
let installPrompt=null;
function updateInstallButton() {
  installButton.hidden=!window.isSecureContext||standaloneDisplay.matches||navigator.standalone===true||
    (!installPrompt&&!appleMobile);
}
window.addEventListener("beforeinstallprompt",event=>{
  event.preventDefault();
  installPrompt=event;
  updateInstallButton();
});
window.addEventListener("appinstalled",()=>{
  installPrompt=null;
  installButton.hidden=true;
});
standaloneDisplay.addEventListener("change",updateInstallButton);
installButton.onclick=async()=>{
  if(appleMobile||!installPrompt) {
    modal("Install VGPMH Hub",'<p>In Safari, tap Share, then Add to Home Screen. Turn on Open as Web App if that option appears.</p>');
    return;
  }
  const prompt=installPrompt;
  installPrompt=null;
  updateInstallButton();
  try {await prompt.prompt();} catch(error) {report(error);}
};
updateInstallButton();


const dailyVerses=[
  ["Isaiah 40:3","A voice of one calling: “In the wilderness prepare the way for the LORD; make straight in the desert a highway for our God.”"],
  ["Romans 12:12","Be joyful in hope, patient in affliction, faithful in prayer."],
  ["Psalm 119:105","Your word is a lamp for my feet, a light on my path."],
  ["Philippians 4:4","Rejoice in the Lord always. I will say it again: Rejoice!"],
  ["Proverbs 3:5","Trust in the LORD with all your heart and lean not on your own understanding;"],
  ["Psalm 23:4","Even though I walk through the darkest valley, I will fear no evil, for you are with me; your rod and your staff, they comfort me."],
  ["1 Thessalonians 5:16","Rejoice always,"]
];
const verseDay=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"});
let loadedVerseDay="";
function refreshDailyVerse() {
  const day=verseDay.format(new Date());
  if(day===loadedVerseDay) return;
  const offset=(Date.parse(day)-Date.UTC(2026,11,8))/86400000;
  const [reference,verse]=dailyVerses[((offset%dailyVerses.length)+dailyVerses.length)%dailyVerses.length];
  $("#daily-verse-text").textContent=verse;
  const link=$("#daily-verse-reference");
  link.textContent=reference+" (NIV)";
  link.href="https://www.biblegateway.com/passage/?version=NIV&search="+encodeURIComponent(reference);
  loadedVerseDay=day;
}
refreshDailyVerse();
setInterval(refreshDailyVerse,60000);
document.addEventListener("visibilitychange",()=>{
  if(!document.hidden) refreshDailyVerse();
});


async function exportPublicSchedules() {
  const [resident,wards]=await transact([residentMonthsStore,wardMonthStore],"readonly",table=>Promise.all([
    request(table(residentMonthsStore).getAll()),request(table(wardMonthStore).getAll())
  ]));
  const ids=[...new Set([...monthList.map(month=>month.id),...resident.map(month=>month.id),
    ...wards.map(month=>month.calendarId||month.id)])].sort();
  const data={months:{}};
  for(const id of ids) {
    const modules=await overtimeSchedules(id);
    data.months[id]=modules.filter(module=>module.available).map(module=>({
      label:module.label,category:module.parent,
      entries:module.cells.flatMap(cell=>{
        const person=module.staff.get(cell.staffId),code=cell.shift?.code||cell.code;
        return person&&cell.date?.startsWith(id+"-")&&code&&code!=="X"&&!isCreditedAbsence(code)&&code!=="CTO"?
          [[cell.date,fullName(person),code]]:[];
      })
    }));
  }
  const json=JSON.stringify(data).replaceAll("'","''");
  const sql="insert into public.hub_public_schedule (id, data) values (true, '"+json+
    "'::jsonb) on conflict (id) do update set data=excluded.data, published_at=now();";
  const url=URL.createObjectURL(new Blob([sql],{type:"text/plain;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url;link.download="VGPMH-Public-Schedules.sql";
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

async function hubSnapshot(names=Array.from(database.objectStoreNames)) {
  const records=await transact(names,"readonly",table=>Promise.all(names.map(name=>request(table(name).getAll()))));
  for(const list of records) for(const record of list) if(record.pdf instanceof Blob) {
    record.pdf=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(record.pdf);
    });
  }
  return Object.fromEntries(names.map((name,i)=>[name,records[i]]));
}

async function exportHubBackup() {
  const data=await hubSnapshot();
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:"VGPMH-Hub",data})],{type:"application/json"}));
  const link=document.createElement("a");
  link.href=url;
  link.download="VGPMH-Hub-backup-"+today()+".json";
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

const sidebarToggle=document.getElementById("toggle-sidebar");
sidebarToggle.onclick=()=>{
  const sidebar=document.getElementById("hub-sidebar");
  sidebar.hidden=!sidebar.hidden;
  sidebar.closest(".shell").classList.toggle("menu-collapsed",sidebar.hidden);
  sidebarToggle.setAttribute("aria-expanded",String(!sidebar.hidden));
  sidebarToggle.textContent=sidebar.hidden?"Show menu":"Hide menu";
};
