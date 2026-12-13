
"use strict";
const specialties = [
  ["Anesth","Anesthesiology","#f8e8a0"], ["GS","General Surgery","#b7dec3"],
  ["FamMed","Family Medicine","#d9ebba"], ["IM","Internal Medicine","#dedee3"],
  ["OB-Gyn","Obstetrics and Gynecology","#eac6e6"], ["Ortho","Orthopedics","#fbdb8d"],
  ["Pedia","Pediatrics","#f5d0bc"], ["Radio","Radiology","#c4e6f0"]
].map(([id,name,color])=>({id,name,color}));
const codes = [
  ["A","08:00","16:00",0,"Morning Duty",8],["P","16:00","00:00",1,"Afternoon Duty",8],
  ["N","00:00","08:00",0,"Night Duty",8],["A12","08:00","20:00",0,"12-Hour Day Duty",12],
  ["P12","20:00","08:00",1,"12-Hour Night Duty",12],["A16","08:00","00:00",1,"16-Hour Day Duty",16],
  ["P16","16:00","08:00",1,"16-Hour Night Duty",16],["A24","08:00","08:00",1,"24-Hour Duty",24],
  ["L","","",0,"Leave",0],["OB","","",0,"Official Business",0],["A8","08:00","16:00",0,"8-Hour Duty",8]
].map(([code,start,end,next,description,hours])=>({id:"shift-"+code,code,start,end,next:!!next,description,hours,active:true}));
const stores=["Doctors","Specialties","ScheduleCodes","MonthlySchedules","DutyAssignments"];
const usesNurseStation=group=>group==="Nurses"||group==="NursingAttendants";
let database;
function request(op) {
  return new Promise((resolve,reject)=>{op.onsuccess=()=>resolve(op.result);op.onerror=()=>reject(op.error);});
}
function openDatabase() {
  const op=indexedDB.open("VGPMH Hub online "+crypto.randomUUID(),1);
  op.onupgradeneeded=()=>{
    const db=op.result,tx=op.transaction;
    for(const name of [...stores,"Staff","EmployeeGroups","NurseStations","AdminSections","Departments","SecurityPosts",
      ...residentStores,wardMonthStore,wardRosterStore,wardCellsStore,signatoryStore,holidayStore,otRequestStore,otLockStore,censusStore]) {
      db.createObjectStore(name,{keyPath:"id"});
    }
    for(const name of ["DutyAssignments",residentRosterStore,residentAssignmentsStore,wardRosterStore,wardCellsStore,otRequestStore,otLockStore]) {
      tx.objectStore(name).createIndex("month","monthId");
    }
    tx.objectStore("DutyAssignments").createIndex("doctorDate",["date","doctorId"],{unique:true});
    tx.objectStore("ScheduleCodes").createIndex("code","code",{unique:true});
    tx.objectStore(residentCodesStore).createIndex("code","code",{unique:true});
    tx.objectStore("EmployeeGroups").createIndex("key","key",{unique:true});
  };
  op.onblocked=()=>alert("Close other VGPMH windows, then reopen the application to finish the database update.");
  return request(op).then(db=>{
    database=db;
    db.onversionchange=()=>{db.close();location.reload();};
  });
}
function transact(names,mode,action) { return cloudTransaction(names,mode,action); }
async function localTransact(names,mode,action) {
  const tx=database.transaction(names,mode);
  const done=new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error || Error("The change was cancelled."));
  });
  const table=name=>tx.objectStore(name);
  try {
    const [result]=await Promise.all([action(table),done]);
    return result;
  } catch(error) {
    try {tx.abort();} catch {}
    throw error;
  }
}
const catalogStores=[...stores.slice(0,4),"Staff","EmployeeGroups","NurseStations","AdminSections","Departments",holidayStore,"SecurityPosts"];
const catalog=()=>transact(catalogStores,"readonly",table=>
  Promise.all(catalogStores.map(name=>request(table(name).getAll()))));
const byMonth=id=>transact(["DutyAssignments"],"readonly",table=>
  request(table("DutyAssignments").index("month").getAll(id)));
const write=(name,record,method="put")=>transact([name],"readwrite",table=>request(table(name)[method](record)));
function setSpecialistNoDuty(date,noDuty) {
  return transact(["MonthlySchedules","DutyAssignments"],"readwrite",async table=>{
    const monthId=date.slice(0,7), months=table("MonthlySchedules");
    const month=await request(months.get(monthId));
    if(!month||!dateGrid(month).includes(date)) throw Error("This date is no longer available.");
    if(noDuty) {
      const entries=await request(table("DutyAssignments").index("month").getAll(monthId));
      if(entries.some(entry=>entry.date===date)) throw Error("Remove the saved assignments before marking this date No Duty.");
    }
    const dates=new Set(month.noDutyDates||[]);
    if(noDuty) dates.add(date);
    else dates.delete(date);
    await request(months.put({...month,noDutyDates:[...dates]}));
  });
}
function saveDuty(monthId,date,doctorId,codeId,editId) {
  return transact(["MonthlySchedules","DutyAssignments","Doctors","ScheduleCodes",otLockStore],"readwrite",async table=>{
    const assignments=table("DutyAssignments");
    const [month,doctor,shift,previous,duplicate]=await Promise.all([
      request(table("MonthlySchedules").get(monthId)),request(table("Doctors").get(doctorId)),
      request(table("ScheduleCodes").get(codeId)), editId ? request(assignments.get(editId)) : null,
      request(assignments.index("doctorDate").get([date,doctorId]))
    ]);
    if(!month || date.slice(0,7)!==monthId) throw Error("The selected month is no longer available.");
    if(month.noDutyDates?.includes(date)) throw Error("Change the day status before assigning duty.");
    if(editId && (!previous || previous.date!==date)) throw Error("This assignment was removed. Reopen the date to continue.");
    if(previous) await ensureUnlockedDuty(table,"DutyAssignments",previous.id);
    if(duplicate && duplicate.id!==editId) return {duplicate};
    if(!doctor || (!doctor.active && previous?.doctorId!==doctorId)) throw Error("Choose an active doctor.");
    if(!shift || (!shift.active && previous?.codeId!==codeId)) throw Error("Choose an active schedule code.");
    const now=new Date().toISOString();
    const record={id:editId || crypto.randomUUID(),monthId,date,doctorId,codeId,
      specialtyId:previous?.doctorId===doctorId ? previous.specialtyId : doctor.specialty,
      created:previous?.created || now,updated:now};
    await request(assignments[editId?"put":"add"](record));
    return {record};
  });
}
