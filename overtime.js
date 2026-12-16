"use strict";
const overtimeView="Request for OT Pay";
let overtimeMonth="";
const otRequestStore="OvertimeRequests",otLockStore="OvertimeDutyLocks";
const dutyLockKey=(store,id)=>store+"|"+id;
const otLockedMessage="This shift is locked by a generated OT request. Use Undo Generate in Request for OT Pay to unlock it.";
async function ensureUnlockedDuty(table,store,id) {
  if(await request(table(otLockStore).get(dutyLockKey(store,id)))) throw Error(otLockedMessage);
}
function otRecordsByMonth(store,monthId) {
  return transact([store],"readonly",table=>request(table(store).index("month").getAll(monthId)));
}
async function lockedDutyIds(store,monthId) {
  const locks=await otRecordsByMonth(otLockStore,monthId);
  return new Set(locks.filter(lock=>lock.store===store).map(lock=>lock.cellId));
}
async function saveGeneratedOvertime(record,sources) {
  const stores=[otRequestStore,otLockStore,...new Set(sources.map(source=>source.store))];
  await transact(stores,"readwrite",async table=>{
    for(const {store,cell} of sources) {
      const current=await request(table(store).get(cell.id));
      if(!current||current.updated!==cell.updated||current.code!==cell.code||current.codeId!==cell.codeId) {
        throw Error("A selected shift changed while generating the request. Generate it again.");
      }
      if(await request(table(otLockStore).get(dutyLockKey(store,cell.id)))) {
        throw Error("One or more selected shifts are already in a generated request. Undo that request before generating again.");
      }
    }
    await request(table(otRequestStore).add(record));
    await Promise.all(sources.map(({store,cell})=>request(table(otLockStore).add({
      id:dutyLockKey(store,cell.id),store,cellId:cell.id,requestId:record.id,monthId:record.monthId
    }))));
  });
}
async function undoGeneratedOvertime(record) {
  await transact([otRequestStore,otLockStore],"readwrite",async table=>{
    const locks=table(otLockStore);
    const monthLocks=await request(locks.index("month").getAll(record.monthId));
    await Promise.all(monthLocks.filter(lock=>lock.requestId===record.id).map(lock=>request(locks.delete(lock.id))));
    await request(table(otRequestStore).delete(record.id));
  });
}
function downloadGeneratedOvertime(record) {
  const url=URL.createObjectURL(record.pdf), link=document.createElement("a");
  link.href=url;
  link.download=record.filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const otGeneratedDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"});
const otGeneratedTime=new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",dateStyle:"medium",timeStyle:"short"});
function drawGeneratedOvertime(root,records) {
  if(!records.length) {root.innerHTML="";return;}
  root.innerHTML='<section class="panel"><h2>Generated Requests</h2>'+table(["Generated (PHT)","Departments","Actions"],
    records.sort((a,b)=>b.generatedAt.localeCompare(a.generatedAt)).map(record=>[
      html(otGeneratedTime.format(new Date(record.generatedAt))),html(record.departments.join(", ")),
      '<div class="tools"><button data-ot-download="'+html(record.id)+'">Download PDF</button>'+
      '<button data-ot-undo="'+html(record.id)+'">Undo Generate</button></div>'
    ]))+'</section>';
  const byId=index(records);
  for(const button of root.querySelectorAll("[data-ot-download]")) {
    button.onclick=()=>downloadGeneratedOvertime(byId.get(button.dataset.otDownload));
  }
  for(const button of root.querySelectorAll("[data-ot-undo]")) button.onclick=()=>{
    const record=byId.get(button.dataset.otUndo);
    confirmAction("Undo generated request?","Remove this saved PDF and unlock the shifts used by this request.","Undo Generate",async()=>{
      await undoGeneratedOvertime(record);
      dialog.close();
      await changed("Request removed and its shifts unlocked.");
    });
  };
}
const overtimeRoles={
  Nurses:["NURSE","NURSING SERVICES"],
  NursingAttendants:["NURSING ATTENDANT","NURSING SERVICES"],
  UtilityWorkers:["UTILITY WORKER","HOSPITAL MAINTENANCE SERVICES"],
  MedicalTechnologists:["MEDTECH","LABORATORY SERVICES"],
  RadiologicTechnologists:["RADTECH","RADIOLOGIC SERVICES"],
  Pharmacists:["PHARMACIST","PHARMACY SERVICES"],
  InstitutionalWorkers:["UTILITY WORKER","HOSPITAL MAINTENANCE SERVICES"],
  SecurityGuards:["SECURITY GUARD","SECURITY SERVICES"],
  Drivers:["DRIVER","REFERRAL SERVICES"],
  NutritionAndDietary:["DIETARY STAFF","DIETARY SERVICES"],
  Doctors:["MEDICAL OFFICER","MEDICAL SERVICES"]
};
const overtimeDefaultOutput={Admin:"ADMINISTRATIVE SERVICES",Nursing:"NURSING SERVICES",Medical:"MEDICAL SERVICES"};
async function overtimeSchedules(monthId,wardModels) {
  return Promise.all(scheduleModuleEntries().map(async module=>{
    if(module.id==="specialist") {
      const month=monthList.find(item=>item.id===monthId);
      if(!month) return {...module,available:false};
      return {...module,available:true,assignmentStore:"DutyAssignments",staff:index(docList),cells:(await byMonth(monthId)).map(cell=>({...cell,staffId:cell.doctorId,shift:codeMap.get(cell.codeId)})),doctor:true};
    }
    if(module.id==="resident") {
      const model=await residentSnapshot(monthId);
      if(model.month?.id!==monthId) return {...module,available:false};
      const roster=new Set(model.roster.filter(row=>!row.removed).map(row=>row.doctorId));
      const shifts=index(model.codes);
      return {...module,available:true,assignmentStore:residentAssignmentsStore,staff:index(model.doctors),cells:model.assignments.filter(cell=>roster.has(cell.doctorId))
        .map(cell=>({...cell,staffId:cell.doctorId,shift:shifts.get(cell.codeId)})),doctor:true};
    }
    const model=wardModels?(await wardModels).get(module.id):await wardSnapshot(monthId,groupSchedules.get(module.view));
    if(model?.month?.id!==monthId) return {...module,available:false};
    const shifts=new Map(codeList.map(shift=>[shift.code,shift]));
    return {...module,available:true,assignmentStore:wardCellsStore,staff:index(model.staff),cells:model.cells.map(cell=>({...cell,shift:shifts.get(cell.code)||{code:cell.code,hours:wardShiftHours(cell.code)}}))};
  }));
}
function overtimeRows(schedules,working) {
  const people=new Map();
  for(const schedule of schedules) for(const cell of schedule.cells) {
    const person=schedule.staff.get(cell.staffId),shift=cell.shift;
    if(!person||!shift||!["Permanent","Regular","Casual"].includes(person.employmentStatus)) continue;
    const id=(schedule.doctor?schedule.id:"staff")+":"+person.id;
    if(!people.has(id)) people.set(id,{person,schedule,dates:new Map()});
    const dates=people.get(id).dates;
    if(!dates.has(cell.date)) dates.set(cell.date,{shift,sources:[{store:schedule.assignmentStore,cell}]});
    else if(dates.get(cell.date)?.shift.code!==shift.code) dates.set(cell.date,null);
    else dates.get(cell.date).sources.push({store:schedule.assignmentStore,cell});
  }
  return [...people.values()].flatMap(({person,schedule,dates})=>{
    const shifts=[...dates].filter(([,shift])=>shift).sort(([a],[b])=>a.localeCompare(b));
    const hours=shifts.reduce((total,[,{shift}])=>total+(shift.code==="X"?0:creditedScheduleHours(shift.code,shift.hours)),0);
    const excess=excessHours(hours,working);
    if(!excess&&!([...dates.values()].includes(null))) return [];
    const eligible=shifts.filter(([, {shift}])=>!["X","L","OB"].includes(shift.code)&&
      (schedule.doctor?shift.hours===24:[8,12].includes(shift.hours))&&shift.start&&shift.end);
    let requested=0;
    const selected=[];
    while(requested<excess&&eligible.length) {
      const [date,{shift,sources}]=eligible.shift();
      const credit=schedule.doctor?12:shift.hours;
      selected.push({date,shift,credit,sources});
      requested+=credit;
    }
    selected.sort((a,b)=>a.date.localeCompare(b.date));
    const remainder=Math.max(0,excess-requested);
    const role=overtimeRoles[schedule.doctor?"Doctors":person.group];
    const designation=role?.[0]||(person.position?.trim()||"Administrative Aide").toUpperCase();
    return [{name:[person.last,person.first].filter(Boolean).join(", ").toUpperCase(),designation,
      output:role?.[1]||overtimeDefaultOutput[schedule.parent],excess,requested,remainder,selected,conflict:[...dates.values()].includes(null)}];
  }).sort((a,b)=>a.name.localeCompare(b.name));
}
function overtimePeriod(row) {
  const periods=new Map();
  for(const {date,shift,credit} of row.selected) {
    const time=timeLabel(shift.start)+" – "+timeLabel(shift.end)+(credit===shift.hours?" ("+credit+"HRS)":" (24H DUTY)");
    if(!periods.has(time)) periods.set(time,[]);
    periods.get(time).push(date);
  }
  return [...periods].map(([time,dates])=>{
    const [year,month]=dates[0].split("-").map(Number);
    return months[month-1]+" "+dates.map(date=>Number(date.slice(-2))).join(", ")+", "+year+"\n"+time;
  }).join("\n");
}
async function drawOvertime(token) {
  overtimeMonth ||= today().slice(0,7);
  const monthId=overtimeMonth;
  main.innerHTML=page(overtimeView,"Select departments with a saved schedule to prepare Overtime Form No. 1.")+
    '<section class="panel"><label>Request month <input type="month" id="ot-month" value="'+html(monthId)+'" required></label><div id="ot-departments" aria-live="polite">Loading departments…</div></section><div id="ot-generated"></div><div id="ot-results"></div>';
  $("#ot-month").onchange=event=>{
    if(!/^\d{4}-\d{2}$/.test(event.target.value)) return;
    overtimeMonth=event.target.value;
    refresh().catch(report);
  };
  const [schedules,records]=await Promise.all([overtimeSchedules(monthId),otRecordsByMonth(otRequestStore,monthId)]);
  if(token!==drawId) return;
  const history=$("#ot-generated");
  drawGeneratedOvertime(history,records);
  $("#ot-departments").innerHTML='<form id="ot-selection" class="ot-selection">'+scheduleHubs.map(hub=>
    '<fieldset><legend>'+hub+'</legend>'+schedules.filter(item=>item.parent===hub).map(({id,label,available})=>
      '<label class="check ot-department"><input type="checkbox" name="department" value="'+html(id)+'" '+(available?"":"disabled")+
      '> '+html(label)+(available?"":" · No saved schedule")+'</label>').join("")+'</fieldset>').join("")+
    '<button type="submit" class="primary" disabled>Generate Request</button></form>';
  const form=$("#ot-selection"),result=$("#ot-results"),generate=$('button[type="submit"]',form);
  const chosen=()=>new Set(new FormData(form).getAll("department"));
  let generating=false;
  form.onchange=()=>{generate.disabled=generating||!chosen().size;result.innerHTML="";};
  form.onsubmit=async event=>{
    event.preventDefault();
    if(generating||generate.disabled) return;
    generating=true;
    generate.disabled=true;
    const ids=chosen();
    const [year,month]=monthId.split("-").map(Number),date={id:monthId,year,month};
    try {
      const selectedSchedules=(await overtimeSchedules(monthId)).filter(item=>ids.has(item.id)&&item.available);
      const rows=overtimeRows(selectedSchedules,scheduleWorkingDays(date));
      const exportable=rows.filter(row=>row.selected.length&&!row.conflict);
      if(exportable.length) {
        const now=new Date(), generatedDate=otGeneratedDate.format(now), id=crypto.randomUUID();
        const pdf=await buildOvertimePdf(date,exportable,generatedDate);
        const record={id,monthId,generatedAt:now.toISOString(),departments:selectedSchedules.map(schedule=>schedule.label),
          filename:"VGPMH-OT-Request-"+monthId+"-Generated-"+generatedDate+"-"+id.slice(0,8)+".pdf",pdf};
        const sources=new Map();
        for(const row of exportable) for(const shift of row.selected) for(const source of shift.sources) {
          sources.set(dutyLockKey(source.store,source.cell.id),source);
        }
        await saveGeneratedOvertime(record,[...sources.values()]);
        channel.postMessage("change");
        records.push(record);
        drawGeneratedOvertime(history,records);
        notify("Request saved. Its selected shifts are locked.");
      }
      result.innerHTML='<section class="panel"><div class="tools summary-tools"><h2>'+html(monthLabel(date))+' overtime request</h2>'+
        (exportable.length?'<button type="button" id="export-ot">Export Excel</button>':"")+'</div>'+
        (rows.some(row=>row.remainder>0&&!row.conflict)?'<p class="muted">A shortfall means every eligible shift was used and the request still falls short of the calculated excess.</p>':"")+
        (rows.length?table(["Name","Designation","Specific Period of Overtime","Excess (h)","Requested (h)","Shortfall (h)","Expected Output"],
          rows.map(row=>[html(row.name),html(row.designation),row.conflict?"Conflicting assignments. Review schedules.":html(overtimePeriod(row)).replaceAll("\n","<br>")||"No eligible shift available",row.excess,row.conflict?0:row.requested,row.conflict?"Review assignments":row.remainder||"—",html(row.output)])):
          '<p class="muted">No Permanent, Regular, or Casual employees with excess hours in the selected schedules.</p>')+'</section>';
      if(exportable.length) {
        $("#export-ot").onclick=()=>exportOvertime(date,exportable).catch(report);

      }
    } catch(error) {
      console.error(error);
      notify(error instanceof Error?error.message:"Unable to generate the OT request.");
    }
    finally {
      generating=false;
      generate.disabled=!chosen().size;
    }
  };
}
