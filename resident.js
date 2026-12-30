
"use strict";
const residentStores=["ResidentDoctors","ResidentScheduleCodes","ResidentMonthlySchedules","ResidentRoster","ResidentDutyAssignments"];
const [residentDoctorsStore,residentCodesStore,residentMonthsStore,residentRosterStore,residentAssignmentsStore]=residentStores;
let residentMonth="", residentSearch="";
const residentRowId=(monthId,doctorId)=>monthId+"|"+doctorId;
const residentCellId=(date,doctorId)=>date+"|"+doctorId;
const residentDays=month=>dateGrid(month).filter(Boolean);
const residentHeading=month=>months[month.month-1].toUpperCase()+" 1–"+residentDays(month).length+", "+month.year;
async function residentSnapshot(preferredMonth=residentMonth,exact=false) {
  return transact(residentStores,"readonly",async table=>{
    const [doctors,codes,months]=await Promise.all(residentStores.slice(0,3).map(store=>request(table(store).getAll())));
    months.reverse();
    const month=months.find(item=>item.id===preferredMonth)||(exact?undefined:months[0]);
    const [roster,assignments]=month?await Promise.all([residentRosterStore,residentAssignmentsStore].map(store=>
      request(table(store).index("month").getAll(month.id)))):[[],[]];
    return {doctors:doctors.sort(ordered),codes,months,month,roster,assignments};
  });
}
function newResidentRosterRow(monthId,doctorId,created) {
  return {id:residentRowId(monthId,doctorId),monthId,doctorId,removed:false,created};
}
function fillEmptyJanuaryRoster(tx) {
  const monthId="2027-01";
  const lookup=tx.objectStore(residentMonthsStore).get(monthId);
  lookup.onsuccess=()=>{
    if(!lookup.result) return;
    const roster=tx.objectStore(residentRosterStore);
    const count=roster.index("month").count(monthId);
    count.onsuccess=()=>{
      if(count.result!==0) return;
      const doctors=tx.objectStore(residentDoctorsStore).getAll();
      doctors.onsuccess=()=>{
        for(const doctor of doctors.result.filter(doctor=>doctor.active)) {
          roster.add(newResidentRosterRow(monthId,doctor.id,lookup.result.created));
        }
      };
    };
  };
}
async function setResidentRoster(monthId,doctorId,remove=false) {
  return transact([residentDoctorsStore,residentMonthsStore,residentRosterStore,otLockStore],"readwrite",async table=>{
    const rows=table(residentRosterStore),id=residentRowId(monthId,doctorId);
    const [month,doctor,current]=await Promise.all([
      request(table(residentMonthsStore).get(monthId)),request(table(residentDoctorsStore).get(doctorId)),request(rows.get(id))
    ]);
    if(!month||!doctor) throw Error("This month or doctor is no longer available.");
    if(remove) {
      if(!current||current.removed) throw Error("The doctor is already off this roster.");
      const ids=residentDays(month).map(date=>residentCellId(date,doctorId));
      await Promise.all(ids.map(id=>ensureUnlockedDuty(table,residentAssignmentsStore,id)));
      await request(rows.put({...current,removed:true}));
      return;
    }
    if(!doctor.active) throw Error("Choose an active resident doctor.");
    if(current&&!current.removed) throw Error("This doctor is already on the monthly roster.");
    await request(rows.put(newResidentRosterRow(monthId,doctorId,current?.created||new Date().toISOString())));
  });
}
async function setResidentCell(monthId,date,doctorId,codeId) {
  return transact([...residentStores,otLockStore],"readwrite",async table=>{
    const cells=table(residentAssignmentsStore),id=residentCellId(date,doctorId);
    const [month,doctor,roster,current,shift]=await Promise.all([
      request(table(residentMonthsStore).get(monthId)),request(table(residentDoctorsStore).get(doctorId)),
      request(table(residentRosterStore).get(residentRowId(monthId,doctorId))),request(cells.get(id)),
      codeId?request(table(residentCodesStore).get(codeId)):null
    ]);
    if(!month||!residentDays(month).includes(date)||!doctor||!roster||roster.removed) throw Error("This doctor or date is no longer on the roster.");
    await ensureUnlockedDuty(table,residentAssignmentsStore,id);
    if(!codeId) {
      await request(cells.delete(id));
      return;
    }
    if(codeId&&(!shift||(!shift.active&&current?.codeId!==codeId))) throw Error("Choose an active resident schedule code.");
    if(codeId&&!doctor.active&&current?.codeId!==codeId) throw Error("Activate this resident doctor to assign a new code.");
    const now=new Date().toISOString();
    await request(cells.put({id,monthId,date,doctorId,codeId,created:current?.created||now,updated:now}));
  });
}
async function drawResident(token) {
  const preferred=residentMonth||today().slice(0,7);
  const model=await residentSnapshot(preferred,true);
  const locked=model.month?await lockedDutyIds(residentAssignmentsStore,model.month.id):new Set();
  if(token!==drawId) return;
  residentMonth=preferred;
  main.innerHTML=page("Resident on Duty","Manage monthly resident rosters and duty assignments.",
    '<button id="resident-new" class="primary">＋ New Schedule</button>')+'<div id="resident-content"></div>';
  $("#resident-new").onclick=()=>residentNewMonth(residentMonth);
  drawResidentSchedule(model,locked);
}
function residentNewMonth(monthId) {
  const date=monthId?new Date(monthId+"-01T12:00:00"):new Date();
  modal("New Resident Schedule",form('<div class="pair"><label>Month<select name="month">'+
    months.map((month,i)=>option(i+1,month,date.getMonth()+1)).join("")+'</select></label>'+
    '<label>Year<input required name="year" type="number" min="1900" max="9999" step="1" value="'+date.getFullYear()+'"></label></div>',"Create Schedule"));
  bindForm(async data=>{
    const month=Number(data.get("month")),year=Number(data.get("year")),id=year+"-"+pad(month);
    try {
      await transact([residentMonthsStore,residentDoctorsStore,residentRosterStore],"readwrite",async table=>{
        const created=new Date().toISOString();
        const doctors=await request(table(residentDoctorsStore).getAll());
        await request(table(residentMonthsStore).add({id,month,year,created}));
        const roster=table(residentRosterStore);
        await Promise.all(doctors.filter(doctor=>doctor.active).map(doctor=>
          request(roster.add(newResidentRosterRow(id,doctor.id,created)))));
      });
    }
    catch(error) {
      if(error.name!=="ConstraintError") throw error;
      modal("Resident schedule already exists",form("<p>"+months[month-1]+" "+year+" already has a saved resident roster.</p>","Open existing schedule"));
      bindForm(async()=>{residentMonth=id;dialog.close();await refresh();});
      return;
    }
    residentMonth=id;
    dialog.close();
    await changed("Resident schedule created with the active roster.");
  });
}
const residentSummaryTitle="MONTHLY SUMMARY OF DUTY HOURS";

function visibleResidentDoctors(model) {
  const doctors=index(model.doctors);
  return model.roster.filter(row=>!row.removed).map(row=>doctors.get(row.doctorId)).filter(Boolean).sort((a,b)=>compareEmploymentStatus(a,b)||ordered(a,b));
}
function isResidentDuty(shift) {
  return !!shift&&!isCreditedAbsence(shift.code)&&shift.hours>0;
}
function residentDutyForDate(model,date) {
  if(model.month?.id!==date.slice(0,7)) return [];
  const codes=index(model.codes);
  const cells=new Map(model.assignments.filter(cell=>cell.date===date).map(cell=>[cell.doctorId,cell]));
  return visibleResidentDoctors(model).filter(doctor=>doctor.active).map(doctor=>({
    doctor,shift:codes.get(cells.get(doctor.id)?.codeId)
  })).filter(({shift})=>isResidentDuty(shift));
}
function residentTotals(doctors,assignments,codes) {
  const codeById=index(codes), visible=new Set(doctors.map(item=>item.id)), totals=new Map();
  for(const assignment of assignments) {
    const shift=codeById.get(assignment.codeId);
    if(!shift||!visible.has(assignment.doctorId)) continue;
    if(!totals.has(assignment.doctorId)) totals.set(assignment.doctorId,{hours:0,leave:0});
    const entry=totals.get(assignment.doctorId);
    entry.hours+=creditedScheduleHours(shift.code,shift.hours);
    if(isLeaveCode(shift.code)) entry.leave+=creditedScheduleHours(shift.code,shift.hours);
  }
  return totals;
}
const residentHours=total=>Number((total?.hours||0).toFixed(6));
function residentSummary(doctors,totals,required) {
  const statuses=["permanent","contract of service"];
  const rank=doctor=>{
    const status=doctor.employmentStatus?.trim().replace(/\s+/g," ").toLowerCase();
    const index=statuses.indexOf(status);
    return index<0?statuses.length:index;
  };
  return doctors.filter(doctor=>totals.has(doctor.id))
    .sort((a,b)=>rank(a)-rank(b)||ordered(a,b)).map((doctor,i)=>{
    const total=totals.get(doctor.id);
    return [i+1,fullName(doctor),"General Practitioner",...monthlyHoursColumns(total.hours,total.leave,doctorRequiredHours(doctor,required))];
  });
}
function drawResidentSchedule(model,locked) {
  const root=$("#resident-content");
  const {month,months,doctors,codes,assignments}=model;
  if(!month) {
    root.innerHTML='<div class="tools schedule-tools">'+savedSchedulePicker("resident-month","Saved resident month and year",months,residentMonth)+'</div>'+missingMonthlySchedule(residentMonth);
    $("#resident-month").onchange=event=>navigateView("Resident on Duty",event.target.value).catch(report);
    return;
  }
  const days=residentDays(month), codeById=index(codes), docById=index(doctors), cellById=index(assignments);
  const rows=visibleResidentDoctors(model);
  const totals=residentTotals(rows,assignments,codes);
  const working=scheduleWorkingDays(month);
  const summaryRows=residentSummary(rows,totals,working.hours);
  const doctorName=doctor=>"Dr. "+fullName(doctor);
  const cellLabel=(doctor,date,code)=>doctorName(doctor)+", "+dateLabel(date)+(code?", "+code:"");
  const heading=residentHeading(month);
  root.innerHTML='<div class="tools schedule-tools"><label>Saved resident month and year<select id="resident-month">'+
    months.map(item=>option(item.id,monthLabel(item),month.id)).join("")+'</select></label>'+
    '<div class="tools"><button id="resident-add" class="primary">＋ Add Doctor</button>'+
    '<button id="resident-pdf">Export Resident Schedule PDF</button><button id="resident-pdf-codes">Export PDF with Codes</button><button id="resident-png">Export Resident Schedule PNG</button></div></div>'+
     '<section class="paper">'+scheduleHeading(month,"RESIDENT ON DUTY")+
    '<p class="working-days-heading">'+workingDaysHeading(working)+'</p>'+
    '<div class="table-wrap resident-scroll" tabindex="0" role="region" aria-label="Scrollable resident duty schedule">'+
    '<table class="resident-grid" aria-label="'+heading+' resident roster"><thead><tr><th scope="col" class="resident-name">DOCTOR</th>'+
    days.map(date=>'<th scope="col" data-schedule-date="'+date+'"'+scheduleDateAttributes(date)+'>'+Number(date.slice(-2))+'</th>').join("")+
    '<th scope="col" class="resident-total">Total <small>(h)</small></th><th scope="col" class="resident-total">Excess <small>(h)</small></th></tr></thead><tbody>'+rows.map(doctor=>'<tr><th scope="row" class="resident-name">'+schedulePersonButton(doctor.id,doctorName(doctor),"resident")+
      '<button class="quiet" data-remove-resident="'+doctor.id+'" aria-label="Remove '+html(doctorName(doctor))+' from roster" title="Remove from roster">×</button></th>'+
      days.map(date=>{
        const cell=cellById.get(residentCellId(date,doctor.id)), code=codeById.get(cell?.codeId)?.code||"";
        const isLocked=locked.has(residentCellId(date,doctor.id));
        return '<td'+(isLocked?' class="ot-duty-locked" title="'+otLockedMessage+'"':'')+'><button type="button" data-resident-doctor="'+doctor.id+
          '" data-resident-date="'+date+'" aria-label="'+html(cellLabel(doctor,date,code)+(isLocked?", OT locked":""))+
          '"'+(isLocked?" disabled":"")+'>'+rosterCellMark(code)+'</button></td>';
      }).join("")+'<td class="resident-total">'+residentHours(totals.get(doctor.id))+'</td>'+
      dutyBalanceCell(dutyHoursBalance(residentHours(totals.get(doctor.id)),doctorRequiredHours(doctor,working.hours)),"resident-excess")+'</tr>').join("")+'</tbody>'+
    dailyShiftSummary(days,[{label:"Resident Doctors",people:rows}],(doctor,date)=>
      codeById.get(cellById.get(residentCellId(date,doctor.id))?.codeId)?.code)+'</table></div>'+
    (!rows.length?'<p class="muted resident-empty">Add a resident doctor to begin assigning duty.</p>':"")+'</section>'+
    '<section class="panel"><div class="tools summary-tools"><h2>'+residentSummaryTitle+'</h2>'+
    '<div class="tools"><button id="resident-summary-pdf">Export Resident Summary PDF</button>'+
    '<button id="resident-summary-png">Export Resident Summary PNG</button></div></div>'+
    '<div class="monthly-hours-summary">'+table(summaryHeaders,summaryRows.map(row=>row.map(html)))+'</div>'+
    (!summaryRows.length?'<p class="muted">No assignments to summarize.</p>':"")+'</section>';
  $("#resident-month").onchange=event=>navigateView("Resident on Duty",event.target.value).catch(report);
  $("#resident-add").onclick=()=>residentAddDoctor(model);
  for(const button of root.querySelectorAll("[data-edit-resident]")) {
    button.onclick=()=>residentDoctorForm(docById.get(button.dataset.editResident));
  }
  for(const button of root.querySelectorAll("[data-remove-resident]")) button.onclick=()=>{
    const doctor=docById.get(button.dataset.removeResident);
    confirmAction("Remove "+doctorName(doctor)+" from this roster?",
      "Their saved assignments will be kept and will reappear if you add this doctor back.","Remove from roster",async()=>{
        await setResidentRoster(month.id,doctor.id,true);
        dialog.close();
        await changed("Resident removed from the monthly roster.");
      });
  };
  // Keep the scroll position when a cell is saved so consecutive edits stay in view.
  const scroll=$(".resident-scroll",root);
  if(residentScroll.month===month.id) scroll.scrollLeft=residentScroll.left;
  scroll.onscroll=()=>{residentScroll={month:month.id,left:scroll.scrollLeft};};
  for(const button of root.querySelectorAll("[data-resident-date]")) button.onclick=()=>{
    const doctor=docById.get(button.dataset.residentDoctor),date=button.dataset.residentDate;
    openResidentCell(month,date,doctor,codes,cellById.get(residentCellId(date,doctor.id)));
  };
  for(const section of ["schedule","summary"]) {
    for(const type of section==="summary"?["pdf","png"]:["pdf","pdf-codes","png"]) {
      const slug=section==="summary"?"resident-summary-":"resident-";
      $("#"+slug+type).onclick=async e=>{
      const coded=type==="pdf-codes",format=coded?"pdf":type;
        const button=e.currentTarget;button.disabled=true;
        try {
          const saved=await residentSnapshotForExport(month.id,format==="pdf"&&section==="schedule");
          await exportHorizontalSchedule(format,{...saved,coded},section==="summary");
          notify("Resident "+section+" "+format.toUpperCase()+" exported.");
        } catch(error){report(error);}
        finally{button.disabled=false;}
      };
    }
  }
}
let residentScroll={month:"",left:0};
function residentAddDoctor(model) {
  const current=new Set(model.roster.filter(row=>!row.removed).map(row=>row.doctorId));
  const available=model.doctors.filter(doctor=>doctor.active&&!current.has(doctor.id));
  const body=available.length?'<label>Resident doctor<select name="doctor" required><option value="">Select resident doctor</option>'+
    available.map(doctor=>option(doctor.id,fullName(doctor))).join("")+'</select></label>':
    '<p class="muted">No eligible resident doctors are available to add.</p>';
  modal("Add Resident Doctor",form(body,"Add Doctor",!available.length,
    '<button type="button" id="create-resident-doctor">＋ Create New Doctor</button>'));
  $("#create-resident-doctor",dialog).onclick=()=>residentDoctorForm(undefined,model.month.id);
  bindForm(async data=>{
    await setResidentRoster(model.month.id,data.get("doctor"));
    dialog.close();await changed("Resident added to the monthly roster.");
  });
}
function openResidentCell(month,date,doctor,codes,cell) {
  const shifts=codes.filter(shift=>shift.active||shift.id===cell?.codeId);
  const label=shift=>shift.code+" · "+creditedScheduleHours(shift.code,shift.hours)+" h"+(shift.start?" · "+shiftTimes(shift):"")+(shift.active?"":" (inactive)");
  const clear=cell?'<button id="clear-resident-cell" type="button" class="danger">Clear Assignment</button>':"";
  modal("Dr. "+fullName(doctor),'<p class="muted">'+dateLabel(date)+'</p>'+
    form('<label>Resident schedule code<select name="code">'+option("","No schedule code",cell?.codeId||"")+
      shifts.map(shift=>option(shift.id,label(shift),cell?.codeId)).join("")+'</select></label>',
      "Save Assignment",false,clear));
  bindForm(async data=>{
    await setResidentCell(month.id,date,doctor.id,data.get("code"));
    dialog.close();await changed("Resident assignment saved.");
  });
  if(cell) $("#clear-resident-cell",dialog).onclick=()=>{
    confirmAction("Clear this assignment?","Clear the schedule code for "+dateLabel(date)+"?","Clear Assignment",async()=>{
      await setResidentCell(month.id,date,doctor.id,"");
      dialog.close();await changed("Resident assignment cleared.");
    });
    for(const button of dialog.querySelectorAll("[data-close]")) button.onclick=()=>openResidentCell(month,date,doctor,codes,cell);
  };
}

registerDashboardSchedule("resident",async date=>{
  const model=await residentSnapshot(date.slice(0,7));
  return [{label:"Residents on Duty",people:residentDutyForDate(model,date).map(({doctor,shift})=>({
    id:"resident:"+doctor.id,name:"Dr. "+fullName(doctor),code:shift.code
  }))}];
});
