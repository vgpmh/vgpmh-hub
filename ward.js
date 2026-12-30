
"use strict";
let wardMonth="",wardScroll={id:"",left:0};
const wardStores=["Staff",wardMonthStore,wardRosterStore,wardCellsStore];
const groupSchedules=new Map();
const scheduleHubs=["Medical","Nursing","Admin"];
function scheduleModuleEntries() {
  return [
    {view:"Medical Specialists",id:"specialist",label:"Medical Specialists",parent:"Medical",
      preparer:"",preparerAssignment:"Administrative Aide III"},
    {view:"Resident on Duty",id:"resident",label:"Resident on Duty",parent:"Medical",dashboardCard:true},
    {view:wardModule,id:"ward",label:wardModule,parent:"Nursing"},
    ...groupSchedules.values()
  ];
}
function scheduleParent(viewName) {
  return scheduleModuleEntries().find(module=>module.view===viewName)?.parent;
}
function drawScheduleHub(hub) {
  const schedules=scheduleModuleEntries().filter(module=>module.parent===hub);
  main.innerHTML=page(hub,"Choose a schedule to open.")+(schedules.length?
    '<div class="schedule-hub-grid">'+schedules.map(module=>'<button class="schedule-hub-card" data-open-view="'+html(module.view)+'">'+
      '<strong>'+html(module.label)+'</strong><span aria-hidden="true">›</span></button>').join("")+'</div>':
    '<section class="empty"><h2>No schedules yet</h2></section>');
}
const wardConfig={station:wardStationId,id:"ward",label:wardModule,parent:"Nursing",groups:wardGroups,heading:"MEDICAL / SURGICAL WARD",
  filename:"VGPMH-Medical-Surgical-Ward-",exportLabel:"Ward",eligible:person=>person.stationId===wardStationId&&Object.hasOwn(wardGroups,person.group)};
const radiologyConfig={
  id:"group:RadiologicTechnologists",view:"group:RadiologicTechnologists",label:"Radiology Department",
  parent:"Medical",groups:{RadiologicTechnologists:"Radiologic Technologists"},heading:"RADIOLOGY DEPARTMENT",
  filename:"VGPMH-Radiology-Department-",exportLabel:"Radiology",
  eligible:person=>person.group==="RadiologicTechnologists"
};
groupSchedules.set(radiologyConfig.id,radiologyConfig);
const cashierOffices={
  humanResources:"Human Resource Office",supply:"Supply Office",administrativeOfficer:"Administrative Officer",
  medicalSocialServices:"Medical Social Services",disbursement:"Disbursement",bookkeeper:"Bookkeeper",
  liaison:"Liaison",computerOperator:"Computer Operator"
};
const cashierAdminGroups={cashier:"Cashier",...cashierOffices,otherAdmin:"Other Admin"};
const defaultAdminOffices=Object.entries(cashierOffices).map(([key,name],order)=>({id:"admin-office-"+key,name,order}));
function withDefaultAdminOffices(sections) {
  const names=new Set(sections.map(section=>section.name.trim().toLowerCase()));
  const ids=new Set(sections.map(section=>section.id));
  return [...sections,...defaultAdminOffices.filter(section=>!ids.has(section.id)&&!names.has(section.name.toLowerCase()))];
}
function cashierOfficeChoices() {
  const names=new Set(Object.values(cashierAdminGroups).map(name=>name.toLowerCase()));
  return adminSections.filter(section=>section.cashierOffice||names.has(section.name.trim().toLowerCase()));
}
async function saveDefaultAdminOffice(table,person) {
  const office=defaultAdminOffices.find(section=>section.id===person.sectionId);
  if(office&&!await request(table("AdminSections").get(office.id))) {
    await request(table("AdminSections").add(office));
  }
}
function cashierRosterRows(roster,staff) {
  const people=index(staff);
  return roster.map(row=>({...row,group:cashierAdminGroup(people.get(row.staffId))||row.group}));
}
function adminRosterGroup(person,groups) {
  if(person?.group!=="Admin") return;
  const name=adminSections.find(section=>section.id===person.sectionId)?.name.trim().toLowerCase();
  return Object.keys(groups).find(key=>groups[key].toLowerCase()===name);
}
function cashierAdminGroup(person) {
  if(person?.group!=="Admin") return;
  const preset=adminRosterGroup(person,cashierAdminGroups);
  if(preset) return preset;
  return adminSections.find(section=>section.id===person.sectionId&&section.cashierOffice)?.id;
}
const cashierAdminConfig={
  id:"group:CashierAdminOffice",view:"group:CashierAdminOffice",label:"Cashier/Admin Office",
  parent:"Admin",groups:cashierAdminGroups,heading:"CASHIER / ADMIN OFFICE",
  filename:"VGPMH-Cashier-Admin-Office-",exportLabel:"Cashier/Admin Office",
  preparerAssignment:"Administrative Aide IV",
  eligible:person=>!!cashierAdminGroup(person),rosterGroup:cashierAdminGroup
};
groupSchedules.set(cashierAdminConfig.id,cashierAdminConfig);
const pharmacyGroups={Permanent:"Permanent",Casual:"Casual","Job Order":"Job Order",Unspecified:"Unspecified"};
const pharmacyConfig={
  staffGroup:"Pharmacists",id:"group:Pharmacy",view:"group:Pharmacy",label:"Pharmacy",parent:"Medical",groups:pharmacyGroups,
  heading:"PHARMACY",filename:"VGPMH-Pharmacy-",exportLabel:"Pharmacy",
  eligible:person=>person.group==="Pharmacists",
  rosterGroup:person=>Object.hasOwn(pharmacyGroups,person.employmentStatus)?person.employmentStatus:"Unspecified",
  dashboardCategory:"Pharmacists"
};
groupSchedules.set(pharmacyConfig.id,pharmacyConfig);
const obGynConfig={
  station:"ob-gyn",id:"group:ObGynWard",view:"group:ObGynWard",label:"OB-Gyn Ward",parent:"Nursing",groups:wardGroups,
  heading:"OB-GYN WARD",filename:"VGPMH-OB-Gyn-Ward-",exportLabel:"OB-Gyn Ward",
  eligible:person=>person.stationId==="ob-gyn"&&Object.hasOwn(wardGroups,person.group)
};
groupSchedules.set(obGynConfig.id,obGynConfig);
const recordsBillingClaimsGroups={records:"Records Section",billing:"Billing Section",claims:"Claims Section"};
const recordsBillingClaimsGroup=person=>adminRosterGroup(person,recordsBillingClaimsGroups);
const recordsBillingClaimsConfig={
  id:"group:RecordsBillingClaims",view:"group:RecordsBillingClaims",label:"Records / Billing / Claims Section",
  parent:"Admin",groups:recordsBillingClaimsGroups,heading:"RECORDS / BILLING / CLAIMS SECTION",
  filename:"VGPMH-Records-Billing-Claims-",exportLabel:"Records / Billing / Claims",
  preparer:"",preparerAssignment:"Administrative Aide IV",
  eligible:person=>!!recordsBillingClaimsGroup(person),rosterGroup:recordsBillingClaimsGroup
};
groupSchedules.set(recordsBillingClaimsConfig.id,recordsBillingClaimsConfig);
const pediatricConfig={
  station:"pediatrics",id:"group:PediatricWard",view:"group:PediatricWard",label:"Pediatric Ward",parent:"Nursing",groups:wardGroups,
  heading:"PEDIATRIC WARD",filename:"VGPMH-Pediatric-Ward-",exportLabel:"Pediatric Ward",
  eligible:person=>person.stationId==="pediatrics"&&Object.hasOwn(wardGroups,person.group)
};
groupSchedules.set(pediatricConfig.id,pediatricConfig);
const driversConfig={
  id:"group:Drivers",view:"group:Drivers",label:"Drivers",parent:"Admin",groups:{Drivers:"Drivers"},
  heading:"AMBULANCE / TRAVIS DRIVERS",filename:"VGPMH-Drivers-",exportLabel:"Drivers",
  eligible:person=>person.group==="Drivers"
};
groupSchedules.set(driversConfig.id,driversConfig);
const additionalScheduleModules=[
  {key:"NursingSupervisors",label:"Nursing Supervisors",station:"Nursing Supervisors",preparer:""},
  {key:"RespiratoryWard",label:"Respiratory Ward",station:"respiratory",preparer:""},
  {key:"EmergencyRoom",label:"Emergency Room",station:"Emergency Room",preparer:""},
  {key:"OperationDeliveryRoom",label:"Operation / Delivery Room",station:"operating-delivery",preparer:""},
  {key:"LaboratoryDepartment",label:"Laboratory Department",staffGroup:"MedicalTechnologists",
    staffLabel:"Medical Technologists",preparer:"",preparerAssignment:"MedTech II"},
  {key:"NutritionAndDietaryDepartment",label:"Nutrition and Dietary Department",staffGroup:"NutritionAndDietary",
    staffLabel:"Nutrition and Dietary",preparer:"",preparerAssignment:"Nutrition Dietician III"}
].map(({key,label,station,staffGroup,staffLabel,preparer,preparerAssignment=station?"Nurse I":""})=>{
  const id="group:"+key;
  const groups=key==="OperationDeliveryRoom"?{...wardGroups,UtilityWorkers:"Utility Workers"}:
    station?wardGroups:{[staffGroup]:staffLabel};
  return {
    id,view:id,label,preparer,preparerAssignment,station,parent:station?"Nursing":"Medical",
    groups,heading:label.toUpperCase(),
    filename:"VGPMH-"+label.replace(/[^a-z]+/gi,"-")+"-",exportLabel:label,
    eligible:person=>station?
      Object.hasOwn(groups,person.group)&&(
        person.stationId===station||nurseStations.some(item=>item.id===person.stationId&&item.name===station)
      ):person.group===staffGroup
  };
});
for(const config of additionalScheduleModules) {
  groupSchedules.set(config.id,config);
  registerDashboardSchedule(config.id,(date,models)=>wardDashboardFeed(date,config,models));
}
const securityConfig={
  id:"group:SecurityGuards",view:"group:SecurityGuards",label:"Security Guards",parent:"Admin",
  groups:{station:"Station Posts",teamA:"Team A",teamB:"Team B",guards:"Security Guards"},
  heading:"SECURITY GUARDS",filename:"VGPMH-Security-Guards-",exportLabel:"Security Guards",
  eligible:person=>person.group==="SecurityGuards",
  rosterGroup:person=>person.securityTeam||"guards",
  post:(person,row)=>securityPosts.find(post=>post.id===(row.postId??person?.postId))?.name
};
groupSchedules.set(securityConfig.id,securityConfig);
const institutionalGroups={
  Laundry:"Laundry",ER:"ER",Maintenance:"Building/Ground Maintenance",OPD:"OPD",
  Electrician:"Electrician",Crasher:"Crasher",Plumber:"Plumber",Unassigned:"Institutional Workers"
};
const institutionalWardGroups={
  wardA:"Ward A / Lab / X-Ray / Pharmacy",wardB:"Ward B",respiratory:"Respiratory Ward",pediatrics:"Pedia"
};
const staffAssignedArea=person=>person?.assignedArea??person?.position??"";
const institutionalAreaChoices=Object.values({...institutionalGroups,...institutionalWardGroups}).filter(label=>label!=="Institutional Workers");
const institutionalWardConfig={
  id:"group:InstitutionalWorkersWards",view:"group:InstitutionalWorkersWards",
  label:"Institutional Workers – Ward Assignments",parent:"Admin",groups:institutionalWardGroups,
  heading:"INSTITUTIONAL WORKERS – WARD ASSIGNMENTS",filename:"VGPMH-Institutional-Workers-Wards-",
  exportLabel:"Institutional Workers – Ward Assignments",
  eligible:person=>person.group==="InstitutionalWorkers"&&Object.values(institutionalWardGroups).includes(staffAssignedArea(person)),
  rosterGroup:person=>Object.keys(institutionalWardGroups).find(key=>institutionalWardGroups[key]===staffAssignedArea(person))
};
groupSchedules.set(institutionalWardConfig.id,institutionalWardConfig);
const institutionalConfig={
  id:"group:InstitutionalWorkers",view:"group:InstitutionalWorkers",label:"Institutional Workers",parent:"Admin",
  groups:institutionalGroups,heading:"INSTITUTIONAL WORKERS",filename:"VGPMH-Institutional-Workers-",
  exportLabel:"Institutional Workers",eligible:person=>person.group==="InstitutionalWorkers"&&!institutionalWardConfig.eligible(person),
  rosterGroup:person=>Object.keys(institutionalGroups).find(key=>institutionalGroups[key]===staffAssignedArea(person))||"Unassigned"
};
groupSchedules.set(institutionalConfig.id,institutionalConfig);
function isRespiratoryAssignment(config,person) {
  return person.group==="RespiratoryTherapist"&&staffAssignedArea(person)===config.id&&
    (config===wardConfig||config.parent==="Nursing");
}
function eligibleWardStaff(config,person) {
  return config.eligible(person)||isRespiratoryAssignment(config,person);
}
function rosterGroup(config,person) {
  if(isRespiratoryAssignment(config,person)) return "RespiratoryTherapist";
  return config.rosterGroup?config.rosterGroup(person):person.group;
}
function wardRosterGroups(config,roster) {
  if(config===cashierAdminConfig) {
    const used=new Set(roster.map(row=>row.group));
    const offices=adminSections.filter(section=>section.cashierOffice&&used.has(section.id));
    return {...cashierAdminGroups,...Object.fromEntries(offices.map(section=>[section.id,section.name]))};
  }
  return roster.some(row=>row.group==="RespiratoryTherapist")?
    {...config.groups,RespiratoryTherapist:"Respiratory Therapists"}:config.groups;
}
function respiratoryAssignmentChoices() {
  return [
    ...scheduleModuleEntries().filter(module=>module.parent==="Nursing").map(module=>({id:module.id,name:module.label})),
    ...encoderAreaChoices.map(name=>({id:name,name}))
  ];
}
const wardStoredId=(config,id)=>config.id==="ward"?id:config.id+"|"+id;
const wardMonthKey=month=>month.storageId||month.id;
function newWardRosterRow(config,monthId,person,order) {
  return {id:wardRosterId(monthId,person.id),monthId,staffId:person.id,
    group:rosterGroup(config,person),order,
    ...(config===securityConfig?{postId:person.postId||""}:{})};
}
const encoderGroups={er:"ER Encoders",opd:"OPD/Ward Encoders",unassigned:"Encoders"};
const encoderAreaChoices=[encoderGroups.er,encoderGroups.opd];
const isEncoderGroup=group=>/^encoders?$/i.test(group.label?.trim()||"");
function encoderScheduleConfig(group) {
  const id="group:"+group.id;
  return {id,view:id,label:"Encoders",parent:employeeCategory(group),groups:encoderGroups,encoder:true,
    preparer:"",preparerAssignment:"Respiratory Therapist I",
    heading:"ENCODERS",filename:"VGPMH-Encoders-",exportLabel:"Encoders",
    eligible:person=>person.group===group.id||
      (person.group==="RespiratoryTherapist"&&encoderAreaChoices.includes(staffAssignedArea(person))),
    rosterGroup:person=>Object.keys(encoderGroups).find(key=>encoderGroups[key]===staffAssignedArea(person))||"unassigned"};
}
function syncGroupSchedules() {
  const groups=customGroups.filter(group=>group.scheduleModule&&!Object.hasOwn(builtInGroups,group.id));
  const wanted=new Set([radiologyConfig.id,cashierAdminConfig.id,pharmacyConfig.id,obGynConfig.id,recordsBillingClaimsConfig.id,pediatricConfig.id,driversConfig.id,securityConfig.id,institutionalConfig.id,institutionalWardConfig.id,...additionalScheduleModules.map(config=>config.id),...groups.map(group=>"group:"+group.id)]);
  for(const id of groupSchedules.keys()) if(!wanted.has(id)) {
    groupSchedules.delete(id);
    dashboardScheduleFeeds.delete(id);
  }
  for(const group of groups) {
    const id="group:"+group.id;
    const config=isEncoderGroup(group)?encoderScheduleConfig(group):{id,view:id,label:group.label,parent:employeeCategory(group),groups:{[group.id]:group.label},heading:group.label.toUpperCase(),
      filename:"VGPMH-"+(group.label.replace(/[^\p{L}\p{N}]+/gu,"-").replace(/^-+|-+$/g,"")||"Staff")+"-",
      exportLabel:group.label,eligible:person=>person.group===group.id};
    // OPD was created as a custom module. Keep its ID and existing roster group.
    if(config.parent==="Nursing"&&/^(?:opd|out[ -]?patient department)$/i.test(group.label.trim())) {
      const station=nurseStations.find(item=>/^(?:opd|out[ -]?patient department)$/i.test(item.name.trim()));
      if(station) {
        config.station=station.id;
        config.groups={...wardGroups,...config.groups};
        config.eligible=person=>person.group===group.id||
          (Object.hasOwn(wardGroups,person.group)&&person.stationId===station.id);
      }
    }
    groupSchedules.set(id,config);
    registerDashboardSchedule(id,(date,models)=>wardDashboardFeed(date,config,models));
  }
}
function wardOrder(a,b) {
  return (a.group==="NursingAttendants")-(b.group==="NursingAttendants")||ordered(a,b);
}
function assignedWardStaff(staff,config,month=today().slice(0,7)) {
  return staff.filter(item=>item.active&&eligibleWardStaff(config,{...item,stationId:staffStationForMonth(item,month)})).sort(wardOrder);
}
async function wardSnapshot(preferred=wardMonth,config=wardConfig,exact=false) {
  return transact(wardStores,"readonly",async table=>{
    const [staff,savedMonths]=await Promise.all([request(table("Staff").getAll()),request(table(wardMonthStore).getAll())]);
    const months=savedMonths.filter(item=>(item.moduleId||"ward")===config.id).map(item=>({...item,storageId:item.id,id:item.calendarId||item.id})).sort((a,b)=>b.id.localeCompare(a.id));
    const month=months.find(item=>item.id===preferred)||(exact?undefined:months[0]);
    const [roster,cells]=month?await Promise.all([wardRosterStore,wardCellsStore].map(store=>
      request(table(store).index("month").getAll(wardMonthKey(month))))):[[],[]];
    const incoming=month&&config.parent==="Nursing"?
      (await Promise.all(savedMonths.filter(item=>item.id!==wardMonthKey(month)&&(item.calendarId||item.id)===month.id)
        .map(item=>request(table(wardCellsStore).index("month").getAll(item.id)))))
        .flat().concat(cells).filter(cell=>cell.coveringModule===config.id&&cell.date.slice(0,7)===month.id):[];
    return {staff,months,month,roster,cells,config,incoming,sourceMonths:index(savedMonths)};
  });
}
const wardDutyOrder={A12:0,A:1,P12:2};
function wardShiftHours(code) {
  if(code==="X"||isCreditedAbsence(code)) return 0;
  return codeList.find(shift=>shift.code===code)?.hours??wardCodes[code]??0;
}
function wardDutyForDate(model,date) {
  if(model.month?.id!==date.slice(0,7)) return [];
  const roster=index(model.roster.map(row=>({...row,id:row.staffId})));
  const staff=index(model.staff);
  return [...model.cells.filter(cell=>!cell.coveringModule),...model.incoming].filter(cell=>cell.date===date&&wardShiftHours(cell.code)>0).map(cell=>({
    person:staff.get(cell.staffId),group:cell.coveringModule?"temporaryCoverage":roster.get(cell.staffId)?.group,record:roster.get(cell.staffId),code:cell.code
  })).filter(row=>row.person?.active&&row.group).sort((a,b)=>(wardDutyOrder[a.code]??3)-(wardDutyOrder[b.code]??3)||wardOrder(a.person,b.person));
}
const hasWardDutyRoles=config=>[wardConfig.id,obGynConfig.id,pediatricConfig.id,"group:RespiratoryWard"].includes(config.id);
const wardDutyRoles={
  escort:{label:"Escort Nurse",color:"#f5c4db"},
  medicating:{label:"Medicating Nurse",color:"#ffd2a4"},
  charge:{label:"Charge Nurse",color:"#d3edbe"},
  training:{label:"Training/Seminar",color:"#d9dde0"},
  woundCare:{label:"Wound Care Nurse",color:"#d9c9f4"}
};
function visibleWardRoster(model) {
  const staff=index(model.staff);
  const visible=record=>staff.get(record.staffId)?.active!==false;
  return {...model,roster:model.roster.filter(visible),cells:model.cells.filter(visible),incoming:model.incoming.filter(visible)};
}
function wardSchedule(model) {
  const days=dateGrid(model.month).filter(Boolean);
  const staff=index(model.staff), cells=index(model.cells);
  const working=scheduleWorkingDays(model.month);
  const roster=model.config===cashierAdminConfig?cashierRosterRows(model.roster,model.staff):model.roster;
  const rowGroups={...wardRosterGroups(model.config,roster)};
  if(model.incoming.length) rowGroups.temporaryCoverage="Temporary Coverage";
  const groupOrder=Object.keys(rowGroups);
  const rows=roster.slice().sort((a,b)=>
    groupOrder.indexOf(a.group)-groupOrder.indexOf(b.group)||
    compareEmploymentStatus(staff.get(a.staffId),staff.get(b.staffId))||a.order-b.order).map(record=>{
    const item=staff.get(record.staffId);
    const name=fullName(item)+(item?.teamLead?" (TL)":"");
    const assignments=days.map(date=>{
      const cell=cells.get(wardCellId(date,record.staffId,model.config.id));
      return {code:cell?.code||"",dutyRole:cell?.dutyRole,coveringModule:cell?.coveringModule};
    });
    const hours=assignments.reduce((sum,cell)=>sum+creditedScheduleHours(cell.code,wardShiftHours(cell.code)),0);
    return {record,name,post:model.config.post?.(item,record),cells:assignments,hours,excess:dutyHoursBalance(hours,working.hours)};
  });
  const coverageRows=Map.groupBy(model.incoming,cell=>cell.monthId+"|"+cell.staffId);
  for(const coverage of coverageRows.values()) {
    const id=coverage[0].staffId;
    const incoming=new Map(coverage.map(cell=>[cell.date,cell]));
    rows.push({record:{staffId:id,group:"temporaryCoverage"},name:fullName(staff.get(id)),cells:days.map(date=>({
      code:incoming.get(date)?.code||"",dutyRole:incoming.get(date)?.dutyRole,sourceId:incoming.get(date)?.id
    })),hours:"—",excess:"—"});
  }
  const totalUnit=[securityConfig,institutionalConfig,institutionalWardConfig].includes(model.config)?"d":"h";
  return {month:model.month,days,rows,working,rowGroups,totalUnit,module:model.config.heading,nameHeading:"NAME",filename:model.config.filename,pdfRowHeight:26};
}
async function drawWard(token,config=wardConfig) {
  const preferred=wardMonth||today().slice(0,7);
  const model=visibleWardRoster(await wardSnapshot(preferred,config,true));
  const locked=model.month?await lockedDutyIds(wardCellsStore,model.month.id):new Set();
  if(token!==drawId) return;
  wardMonth=preferred;
  main.innerHTML=page(html(config.label),"Manage the monthly staff duty schedule.",
    '<button id="ward-new" class="primary">＋ New Schedule</button>')+'<div id="ward-content"></div>';
  $("#ward-new").onclick=()=>wardNewMonth(config,wardMonth);
  const root=$("#ward-content");
  const {month,months,staff,roster}=model;
  if(!month) {
    root.innerHTML='<div class="tools schedule-tools">'+savedSchedulePicker("ward-month","Saved month and year",months,wardMonth)+'</div>'+missingMonthlySchedule(wardMonth);
    $("#ward-month").onchange=event=>navigateView(config.view||wardModule,event.target.value).catch(report);
    return;
  }
  const staffById=index(staff), cells=index(model.cells), groups=employeeGroups();
  const incomingById=index(model.incoming);
  const {days,rows,working,rowGroups,totalUnit}=wardSchedule(model);
  const borderRows=Object.keys(rowGroups).map(group=>{
    const people=rows.filter(row=>row.record.group===group);
    if(!people.length) return "";
    const groupRow='<tr class="ward-group"><th scope="rowgroup" class="resident-name">'+html(rowGroups[group])+'</th><td colspan="'+(days.length+2)+'"></td></tr>';
    return '<tbody>'+groupRow+people.map(row=>{
      const id=row.record.staffId;
      const name=html(row.name);
      const heading=group!=="temporaryCoverage"&&groups.has(staffById.get(id)?.group)?
        '<button type="button" class="schedule-person" data-edit-staff="'+html(id)+'" aria-label="'+
        html('Edit '+row.name+(row.post?', '+row.post:''))+'"><span class="schedule-person-label">'+name+'</span>'+
        (row.post?'<small>'+html(row.post)+'</small>':'')+'</button>':name;
      return '<tr><th scope="row" class="resident-name">'+heading+'</th>'+
        row.cells.map((cell,i)=>{
          const date=days[i],isLocked=locked.has(cell.sourceId||wardCellId(date,id,config.id));
          const role=hasWardDutyRoles(config)?wardDutyRoles[cell.dutyRole]:null;
          const destination=scheduleModuleEntries().find(module=>module.id===cell.coveringModule)?.label;
          const mark=rosterCellMark(cell.code)+(destination?'<small class="ward-coverage-destination">→ '+html(destination)+'</small>':"");
          const label=[role?.label,destination&&"Covering "+destination].filter(Boolean).join(" · ");
          const background=role?' style="background-color:'+role.color+'"':"";
          if(group==="temporaryCoverage") {
            if(!cell.sourceId) return "<td></td>";
            const coverageLabel=[row.name,dateLabel(date),cell.code,role?.label,isLocked?"OT locked":null].filter(Boolean).join(", ");
            return '<td'+background+(isLocked?' class="ot-duty-locked" title="'+otLockedMessage+'"':'')+
              '><button type="button" data-coverage-source="'+html(cell.sourceId)+'" aria-label="'+html(coverageLabel)+'"'+
              (isLocked?" disabled":"")+'>'+mark+'</button></td>';
          }
          return '<td'+background+(isLocked?' class="ot-duty-locked" title="'+otLockedMessage+'"':'')+'><button type="button" data-ward-staff="'+html(id)+'" data-ward-date="'+date+
            '" aria-label="'+html(row.name+", "+dateLabel(date)+(cell.code?", "+cell.code:"")+(label?", "+label:"")+(isLocked?", OT locked":""))+
            '"'+(isLocked?" disabled":"")+'>'+mark+'</button></td>';
        }).join("")+
        '<td class="resident-total">'+dutyScheduleTotal(row.hours,totalUnit)+'</td>'+dutyBalanceCell(dutyScheduleTotal(row.excess,totalUnit),"ward-excess")+'</tr>';
    }).join("")+'</tbody>';
  }).join("");
  root.innerHTML='<div class="tools schedule-tools"><label>Saved month and year<select id="ward-month">'+
    months.map(item=>option(item.id,monthLabel(item),month.id)).join("")+'</select></label>'+
    '<div class="tools"><button id="ward-add" class="primary">＋ Add Staff</button>'+
    '<button id="ward-pdf">Export '+html(config.exportLabel)+' Schedule PDF</button><button id="ward-pdf-codes">Export PDF with Codes</button><button id="ward-png">Export '+html(config.exportLabel)+' Schedule PNG</button></div></div>'+
    '<section class="paper">'+scheduleHeading(month,config.heading)+
    '<p class="working-days-heading">'+workingDaysHeading(working)+'</p>'+
    '<div class="table-wrap resident-scroll" tabindex="0" role="region" aria-label="Scrollable duty schedule">'+
    '<table class="resident-grid ward-grid" aria-label="'+html(monthLabel(month))+' duty roster"><thead><tr>'+
    '<th scope="col" class="resident-name">NAME</th>'+days.map(date=>'<th scope="col" data-schedule-date="'+date+'"'+scheduleDateAttributes(date)+'>'+
    Number(date.slice(-2))+'</th>').join("")+'<th scope="col" class="resident-total">Total <small>('+totalUnit+')</small></th><th scope="col" class="resident-total">Excess <small>('+totalUnit+')</small></th></tr></thead>'+
    borderRows+dailyShiftSummary(days,Object.entries(rowGroups).map(([group,label])=>({
      label,people:rows.filter(row=>row.record.group===group)
    })),(row,date,index)=>row.cells[index].coveringModule?"":row.cells[index].code)+'</table></div>'+
    (!rows.length?'<p class="muted resident-empty">Choose Add Staff to select or create an employee.</p>':"")+
    (hasWardDutyRoles(config)?'<ul class="ward-role-legend" aria-label="Duty role colors">'+
      Object.values(wardDutyRoles).map(role=>'<li><span style="background-color:'+role.color+'"></span>'+html(role.label)+'</li>').join("")+'</ul>':"")+
    (config.parent==="Nursing"?wardCoverageNotice(model,days):"")+
    '</section>';
  const scroll=$(".resident-scroll",root);
  if(wardScroll.id===wardMonthKey(month)) scroll.scrollLeft=wardScroll.left;
  scroll.onscroll=()=>{wardScroll={id:wardMonthKey(month),left:scroll.scrollLeft};};
  $("#ward-month").onchange=event=>navigateView(config.view||wardModule,event.target.value).catch(report);
  $("#ward-add").onclick=()=>wardAddStaff(month,staff,roster,config);
  for(const button of root.querySelectorAll("[data-edit-staff]")) button.onclick=()=>{
    const id=button.dataset.editStaff, person=staffById.get(id);
    if(config===securityConfig||config.encoder) editWardRosterStaff(config,groups.get(person.group),person,roster.find(row=>row.staffId===id));
    else if(config===cashierAdminConfig) staffForm({...groups.get(person.group),cashierOffice:true},person,{editing:true});
    else staffForm(groups.get(person.group),person,{editing:true,month:month.id,station:wardRosterStation(config)});
  };
  for(const button of root.querySelectorAll("[data-ward-date]")) button.onclick=()=>{
    const {wardStaff:id,wardDate:date}=button.dataset;
    wardEditCell(month,date,staffById.get(id),cells.get(wardCellId(date,id,config.id)),config);
  };
  for(const button of root.querySelectorAll("[data-coverage-source]")) button.onclick=()=>{
    const assignment=incomingById.get(button.dataset.coverageSource);
    const source=model.sourceMonths.get(assignment.monthId);
    const sourceId=source?.moduleId||"ward";
    const sourceConfig=sourceId==="ward"?wardConfig:groupSchedules.get(sourceId);
    if(!source||!sourceConfig) {
      report(Error("The nurse’s original schedule is unavailable."));
      return;
    }
    wardEditCell({...source,storageId:source.id,id:source.calendarId||assignment.date.slice(0,7)},
      assignment.date,staffById.get(assignment.staffId),assignment,sourceConfig,config);
  };
  for(const type of ["pdf","pdf-codes","png"]) $("#ward-"+type).onclick=async event=>{
      const coded=type==="pdf-codes",format=coded?"pdf":type;
    const button=event.currentTarget;
    button.disabled=true;
    try {
      const saved=await wardSnapshot(month.id,config);
      if(saved.month?.id!==month.id) throw Error("This schedule is no longer available.");
      const signOff=format==="pdf"?await pdfSignatories(config.id):null;
      const schedule=wardSchedule(visibleWardRoster(saved));
      const rows=schedule.rows.map(row=>{
        const coverage=row.cells.flatMap((cell,i)=>{
          const target=scheduleModuleEntries().find(module=>module.id===cell.coveringModule);
          return target?[Number(schedule.days[i].slice(-2))+" → "+target.label]:[];
        });
        const name=[row.name,row.post,coverage.length?"Covering "+coverage.join(", "):""].filter(Boolean).join(" · ");
        return {...row,name};
      });
      const dutyRoles=format==="png"&&hasWardDutyRoles(config)?wardDutyRoles:null;
      await exportHorizontalSchedule(format,{...schedule,rows,signOff,coded,dutyRoles});
      notify(config.label+" schedule "+format.toUpperCase()+" exported.");
    } catch(error){report(error);}
    finally{button.disabled=false;}
  };
}
function editWardRosterStaff(config,group,person,row) {
  const security=config===securityConfig;
  const fields=security?group:{...group,encoderArea:true,grouper:"assignedArea"};
  const item=security?{...person,postId:row.postId??person.postId}:person;
  staffForm(fields,item,{editing:true,team:security?row.group:undefined,async save(record) {
    await transact(["Staff",wardRosterStore],"readwrite",async table=>{
      const staff=table("Staff"), roster=table(wardRosterStore);
      const [current,assignment]=await Promise.all([
        request(staff.get(record.id)),request(roster.get(row.id))
      ]);
      if(!current||!assignment) throw Error("This employee is no longer on the roster.");
      await request(staff.put(record));
      await request(roster.put({...assignment,group:eligibleWardStaff(config,record)?rosterGroup(config,record):assignment.group,...(security?{postId:record.postId||""}:{})}));
    });
  }});
}
function wardNewMonth(config,monthId) {
  const date=monthId?new Date(monthId+"-01T12:00:00"):new Date();
  modal("New Schedule",form('<div class="pair"><label>Month<select name="month">'+
    months.map((month,i)=>option(i+1,month,date.getMonth()+1)).join("")+'</select></label>'+
    '<label>Year<input required name="year" type="number" min="1900" max="9999" step="1" value="'+date.getFullYear()+'"></label></div>',
    "Create Schedule"));
  bindForm(async data=>{
    const month=Number(data.get("month")),year=Number(data.get("year")),id=year+"-"+pad(month),storageId=wardStoredId(config,id);
    try {
      await transact(["Staff",wardMonthStore,wardRosterStore],"readwrite",async table=>{
        const all=assignedWardStaff(await request(table("Staff").getAll()),config,id);
        await request(table(wardMonthStore).add({id:storageId,calendarId:id,moduleId:config.id,month,year,created:new Date().toISOString()}));
        await Promise.all(all.map((staff,order)=>request(table(wardRosterStore).add(newWardRosterRow(config,storageId,staff,order)))));
      });
    } catch(error) {
      if(error.name!=="ConstraintError") throw error;
      modal("Schedule already exists",form("<p>"+months[month-1]+" "+year+" already has a saved roster.</p>",
        "Open existing schedule"));
      bindForm(async()=>{wardMonth=id;dialog.close();await refresh();});
      return;
    }
    wardMonth=id;
    dialog.close();
    await changed("Schedule created with the active roster.");
  });
}
function wardAddStaff(month,staff,roster,config) {
  const current=new Set(roster.map(record=>record.staffId));
  const available=assignedWardStaff(staff,config,month.id).filter(item=>!current.has(item.id));
  modal("Add Staff to Roster",form(available.length?
    '<label>Staff member<select name="staff" required><option value="">Select staff member</option>'+
      available.map(item=>option(item.id,fullName(item)+" · "+(config.groups[rosterGroup(config,item)]||"Respiratory Therapists"))).join("")+'</select></label>':
    '<p class="muted">No eligible employees are available to add.</p>',"Add Staff",!available.length,
    '<button type="button" id="ward-create-staff">＋ Create New Employee</button>'));
  $("#ward-create-staff",dialog).onclick=()=>wardCreateStaff(month,config);
  bindForm(async data=>{
    const staffId=data.get("staff");
    await transact(["Staff",wardMonthStore,wardRosterStore],"readwrite",async table=>{
      const [person,schedule,rows]=await Promise.all([
        request(table("Staff").get(staffId)),request(table(wardMonthStore).get(wardMonthKey(month))),
        request(table(wardRosterStore).index("month").getAll(wardMonthKey(month)))
      ]);
      if(!schedule||!assignedWardStaff(person?[person]:[],config,month.id).length) throw Error("Choose an active staff member eligible for this schedule.");
      if(rows.some(row=>row.staffId===staffId)) throw Error("This staff member is already on the roster.");
      const order=Math.max(-1,...rows.map(row=>row.order))+1;
      await request(table(wardRosterStore).add(newWardRosterRow(config,wardMonthKey(month),person,order)));
    });
    dialog.close();await changed("Staff member added to the roster.");
  });
}
function wardCreateStaff(month,config) {
  const groups=employeeGroups(), choices=[];
  function add(id,label,preset={},fixed) {
    const group=groups.get(id);
    if(group&&config.eligible({group:id,...preset})) {
      choices.push({label:label||group.label,group:fixed?{...group,grouper:fixed}:group,preset,fixed});
    }
  }
  if(config.station) {
    const stationId=wardRosterStation(config);
    for(const [id,label] of Object.entries(config.groups)) add(id,label,{stationId},"stationId");
  } else if(config===cashierAdminConfig||config===recordsBillingClaimsConfig) {
    for(const section of adminSections) add("Admin",section.name,{sectionId:section.id},"sectionId");
  } else if(config===institutionalConfig||config===institutionalWardConfig) {
    for(const assignedArea of institutionalAreaChoices) {
      add("InstitutionalWorkers",assignedArea,{assignedArea},"assignedArea");
    }
    if(config===institutionalConfig) add("InstitutionalWorkers","Unassigned",{assignedArea:""},"assignedArea");
  } else if(config===securityConfig) {
    for(const [securityTeam,label] of Object.entries(config.groups)) add("SecurityGuards",label,{securityTeam});
  } else {
    const id=config.staffGroup||config.id.slice("group:".length);
    if(groups.has(id)&&isEncoderGroup(groups.get(id))) {
      add(id,encoderGroups.er,{assignedArea:encoderGroups.er},"assignedArea");
      add(id,encoderGroups.opd,{assignedArea:encoderGroups.opd},"assignedArea");
      add("RespiratoryTherapist","Respiratory Therapist",{assignedArea:encoderGroups.er},"assignedArea");
    } else {
      for(const key of new Set([id,...Object.keys(config.groups)])) add(key);
    }
  }
  function open(choice) {
    staffForm(choice.group,choice.preset,{fixed:choice.fixed,async save(person) {
      const monthId=wardMonthKey(month);
      const stores=["Staff",wardMonthStore,wardRosterStore];
      if(config===cashierAdminConfig) stores.push("AdminSections");
      await transact(stores,"readwrite",async table=>{
        const staff=table("Staff"), roster=table(wardRosterStore);
        const [schedule,rows,employees]=await Promise.all([
          request(table(wardMonthStore).get(monthId)),request(roster.index("month").getAll(monthId)),request(staff.getAll())
        ]);
        if(!schedule||!config.eligible(person)) throw Error("This employee or schedule is no longer eligible.");
        if(matchingStaffRecord(person,employees)) {
          throw Error("An employee with this name already exists in this employee group.");
        }
        if(config===cashierAdminConfig) await saveDefaultAdminOffice(table,person);
        await request(staff.add(person));
        await request(roster.add(newWardRosterRow(config,monthId,person,Math.max(-1,...rows.map(row=>row.order))+1)));
      });
    }});
  }
  if(choices.length===1) return open(choices[0]);
  modal("Create New Employee",form(choices.length?
    '<label>Roster group<select name="group" required><option value="">Select roster group</option>'+
      choices.map((choice,i)=>option(i,choice.label)).join("")+'</select></label>':
    '<p class="muted">This schedule has no configured employee groups.</p>',"Continue",!choices.length));
  bindForm(data=>open(choices[Number(data.get("group"))]));
}
function wardEditCell(month,date,person,assignment,config,receivingConfig) {
  const showRoles=hasWardDutyRoles(config)||(receivingConfig&&hasWardDutyRoles(receivingConfig));
  const days=dateGrid(month).filter(Boolean);
  const nextDate=receivingConfig?null:days[days.indexOf(date)+1];
  const shifts=codeList.filter(shift=>shift.code!=="X"&&(shift.active||shift.code===assignment?.code))
    .sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}));
  const destinations=config.parent==="Nursing"&&person.group==="Nurses"?
    scheduleModuleEntries().filter(module=>module.parent==="Nursing"&&module.id!==config.id):[];
  const choices=new Map(shifts.map(shift=>[
    shift.code,shift.code+" · "+(isCreditedAbsence(shift.code)?(wardCodeLabels[shift.code]||shift.description+" · "+creditedScheduleHours(shift.code,shift.hours)+" credited hours"):
      shift.description+" · "+shift.hours+" h")+(shift.active?"":" (inactive)")
  ]));
  choices.set("X","X · Off duty");
  if(assignment?.code&&!choices.has(assignment.code)) {
    choices.set(assignment.code,assignment.code+" · Previously assigned");
  }
  modal(fullName(person),'<p class="muted">'+dateLabel(date)+'</p>'+
    form('<label>Schedule code<select name="code">'+option("","No schedule code",assignment?.code||"")+
      [...choices].map(([code,label])=>option(code,Object.hasOwn(exportCodes,code)?label+" · PDF code "+exportCodes[code]:label,assignment?.code)).join("")+
      '</select></label>'+(showRoles?
        '<label>Duty role (PNG export)<select name="dutyRole">'+option("","No color",assignment?.dutyRole||"")+
        Object.entries(wardDutyRoles).map(([id,role])=>option(id,role.label,assignment?.dutyRole)).join("")+
        '</select></label>':"")+(destinations.length?
        '<label>Temporary coverage for this shift<select name="coveringModule">'+
        option("","Home station",assignment?.coveringModule||"")+
        destinations.map(module=>option(module.id,module.label,assignment?.coveringModule)).join("")+
        '</select></label>':""),"Save Assignment",false,nextDate?
        '<button type="submit" data-next-day>Save and Next Day</button>':""));
  const nextButton=$("[data-next-day]",dialog);
  if(nextButton) $(".dialog-actions",dialog).append(nextButton);
  bindForm(async (data,submitter)=>{
    const code=data.get("code");
    const dutyRole=showRoles?data.get("dutyRole"):assignment?.dutyRole||"";
    const coveringModule=destinations.length?data.get("coveringModule"):"";
    if(coveringModule&&!destinations.some(module=>module.id===coveringModule)) throw Error("Choose a nursing station from the list.");
    if(coveringModule&&!wardShiftHours(code)) throw Error("Choose a working shift for temporary coverage.");
    if(dutyRole&&!Object.hasOwn(wardDutyRoles,dutyRole)) throw Error("Choose a duty role from the list.");
    if(dutyRole&&!code) throw Error("Choose a schedule code before assigning a duty role.");
    if(code&&!choices.has(code)) throw Error("Choose a schedule code from the list.");
    await transact([wardRosterStore,wardCellsStore,wardMonthStore,otLockStore],"readwrite",async table=>{
      const roster=await request(table(wardRosterStore).get(wardRosterId(wardMonthKey(month),person.id)));
      if(!roster||!dateGrid(month).includes(date)) throw Error("This staff member or date is not on the roster.");
      const cells=table(wardCellsStore), id=wardCellId(date,person.id,config.id);
      await ensureUnlockedDuty(table,wardCellsStore,id);
      if(!code){await request(cells.delete(id));return;}
      if(coveringModule) {
        const receiving=await request(table(wardMonthStore).get(wardStoredId({id:coveringModule},month.id)));
        if(!receiving) throw Error("Create the receiving station’s schedule for this month first.");
      }
      if(wardShiftHours(code)>0&&destinations.length) {
        const all=await request(cells.getAll());
        const overlaps=all.some(other=>other.id!==id&&other.staffId===person.id&&
          (coveringModule||other.coveringModule)&&wardShiftsOverlap({date,code},other));
        if(overlaps) throw Error("This nurse already has an overlapping shift. Edit the original shift to transfer its coverage.");
      }
      const current=await request(cells.get(id));
      if(current?.code===code&&(current.dutyRole||"")===dutyRole&&(current.coveringModule||"")===coveringModule) return;
      const now=new Date().toISOString();
      await request(cells.put({id,monthId:wardMonthKey(month),staffId:person.id,date,code,...(dutyRole?{dutyRole}:{}),...(coveringModule?{coveringModule}:{}),created:current?.created||now,updated:now}));
    });
    const advance=nextDate&&submitter===nextButton&&dialog.open;
    dialog.close();
    await changed(code?"Assignment saved.":"Assignment cleared.");
    if(advance&&!dialog.open) {
      const nextCell=[...main.querySelectorAll("[data-ward-date]")].find(button=>
        button.dataset.wardDate===nextDate&&button.dataset.wardStaff===person.id);
      nextCell?.click();
      if(nextCell) $('select[name="code"]',dialog)?.focus();
    }
  });
}

async function wardDashboardModels(monthId) {
  const staff=staffList;
  return transact([wardMonthStore,wardRosterStore,wardCellsStore],"readonly",async table=>{
    const months=(await request(table(wardMonthStore).getAll())).filter(month=>(month.calendarId||month.id)===monthId);
    const models=await Promise.all(months.map(async month=>{
      const [roster,cells]=await Promise.all([wardRosterStore,wardCellsStore].map(store=>
        request(table(store).index("month").getAll(month.id))));
      return [month.moduleId||"ward",{staff,month:{...month,id:monthId},roster,cells}];
    }));
    const incoming=Map.groupBy(models.flatMap(([,model])=>model.cells).filter(cell=>cell.coveringModule),cell=>cell.coveringModule);
    for(const [id,model] of models) model.incoming=incoming.get(id)||[];
    return new Map(models);
  });
}

async function wardDashboardFeed(date,config,models) {
  const model=models?(models.get(config.id)||{roster:[],cells:[],incoming:[]}):await wardSnapshot(date.slice(0,7),config);
  const schedule=config===cashierAdminConfig&&model.staff?{...model,roster:cashierRosterRows(model.roster,model.staff)}:model;
  const duty=wardDutyForDate(schedule,date);
  return Object.entries({...wardRosterGroups(config,schedule.roster),...(duty.some(item=>item.group==="temporaryCoverage")?{temporaryCoverage:"Temporary Coverage"}:{})}).map(([group,label])=>({
    hideMetric:(config.encoder&&group==="unassigned")||(config===institutionalConfig&&group==="Unassigned"),
    label:(config===institutionalWardConfig||config===institutionalConfig)&&group!=="Unassigned"?
      "Institutional Worker "+label:label,category:config.dashboardCategory,totalLabel:config.dashboardCategory?"Total "+config.dashboardCategory:undefined,people:duty.filter(item=>item.group===group).map(({person,code,record})=>({
      id:"staff:"+person.id,name:fullName(person),code,post:config.post?.(person,record)
    }))
  }));
}
registerDashboardSchedule("ward",(date,models)=>wardDashboardFeed(date,wardConfig,models));
registerDashboardSchedule(radiologyConfig.id,(date,models)=>wardDashboardFeed(date,radiologyConfig,models));
registerDashboardSchedule(cashierAdminConfig.id,(date,models)=>wardDashboardFeed(date,cashierAdminConfig,models));
registerDashboardSchedule(pharmacyConfig.id,(date,models)=>wardDashboardFeed(date,pharmacyConfig,models));

registerDashboardSchedule(obGynConfig.id,(date,models)=>wardDashboardFeed(date,obGynConfig,models));
registerDashboardSchedule(recordsBillingClaimsConfig.id,(date,models)=>wardDashboardFeed(date,recordsBillingClaimsConfig,models));
registerDashboardSchedule(pediatricConfig.id,(date,models)=>wardDashboardFeed(date,pediatricConfig,models));
registerDashboardSchedule(driversConfig.id,(date,models)=>wardDashboardFeed(date,driversConfig,models));
registerDashboardSchedule(securityConfig.id,async (date,models)=>{
  const groups=await wardDashboardFeed(date,securityConfig,models);
  return groups.map(group=>({
    ...group,
    hideMetric:group.label===securityConfig.groups.guards,
    totalLabel:group.label===securityConfig.groups.teamA||group.label===securityConfig.groups.teamB?
      "Total Security Guards - "+group.label:group.totalLabel
  }));
});
registerDashboardSchedule(institutionalConfig.id,(date,models)=>wardDashboardFeed(date,institutionalConfig,models));
registerDashboardSchedule(institutionalWardConfig.id,(date,models)=>wardDashboardFeed(date,institutionalWardConfig,models));

function wardShiftInterval(cell) {
  if(!wardShiftHours(cell.code)) return null;
  const shift=codeList.find(item=>item.code===cell.code);
  const start=Date.parse(cell.date+"T"+(shift?.start||"00:00")+":00Z");
  if(!shift?.end) return [start,start+86400000];
  const end=Date.parse(cell.date+"T"+shift.end+":00Z")+(shift.next?86400000:0);
  return [start,end];
}
function wardShiftsOverlap(first,second) {
  const a=wardShiftInterval(first),b=wardShiftInterval(second);
  return a&&b&&a[0]<b[1]&&b[0]<a[1];
}
function wardCoverageNotice(model,days) {
  const gaps=days.flatMap(date=>{
    const home=model.cells.filter(cell=>cell.date===date);
    if(!home.length||home.some(cell=>!cell.coveringModule&&wardShiftHours(cell.code)>0)) return [];
    const incoming=model.incoming.filter(cell=>wardShiftHours(cell.code)&&
      ["A12","P12"].some(code=>wardShiftsOverlap({date,code},cell)));
    if(!incoming.length) return [dateLabel(date)+" · No duty coverage"];
    const intervals=incoming.map(wardShiftInterval).filter(Boolean).sort((a,b)=>a[0]-b[0]);
    return [["A12","Day"],["P12","Night"]].flatMap(([code,label])=>{
      const [start,end]=wardShiftInterval({date,code});
      let coveredUntil=start;
      for(const [from,to] of intervals) {
        if(from>coveredUntil) break;
        coveredUntil=Math.max(coveredUntil,to);
      }
      return coveredUntil>=end?[]:[dateLabel(date)+" · "+label+" shift has uncovered hours"];
    });
  });
  return gaps.length?'<details class="ward-coverage-gaps"><summary>Coverage gaps ('+gaps.length+')</summary><ul>'+
    gaps.map(gap=>'<li>'+html(gap)+'</li>').join("")+'</ul></details>':"";
}

function wardRosterStation(config) {
  return nurseStations.find(station=>station.id===config.station||station.name===config.station)?.id||config.station;
}

function staffStationForMonth(person,month) {
  return Object.keys(person.stationHistory||{}).sort().reduce((station,effective)=>
    effective<=month?person.stationHistory[effective]:station,person.stationId);
}
async function saveStaffStationTransfer(original,record,effective,stationId,rosterStation) {
  const configs=[wardConfig,...groupSchedules.values()].filter(config=>config.station);
  const findStation=id=>configs.find(config=>config.station===id||nurseStations.some(station=>station.id===id&&station.name===config.station));
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(effective)||!findStation(stationId)) {
    throw Error("Choose a destination station and effective month.");
  }
  await transact(["Staff",wardMonthStore,wardRosterStore,wardCellsStore,otLockStore],"readwrite",async table=>{
    const staff=table("Staff"), roster=table(wardRosterStore), cells=table(wardCellsStore);
    const current=await request(staff.get(original.id));
    if(JSON.stringify(current)!==JSON.stringify(original)) throw Error("The employee record changed. Reopen the editor and try again.");
    const updated={...record,stationId:current.stationId,stationHistory:{...current.stationHistory,[effective]:stationId}};
    const [months,employees]=await Promise.all([
      request(table(wardMonthStore).getAll()),request(staff.getAll())
    ]);
    const staffById=index(employees);
    if(staffNameKey(updated)!==staffNameKey(current)&&matchingStaffRecord(updated,employees)) {
      throw Error("An employee with this name already exists. Open the existing employee to change their station.");
    }
    const byMonth=new Map(months.map(month=>[month.id,month]));
    for(const month of months) {
      const calendar=month.calendarId||month.id;
      if(calendar<effective) continue;
      const previous=staffStationForMonth(current,calendar),next=staffStationForMonth(updated,calendar);
      const source=findStation(rosterStation||previous);
      const destination=findStation(next);
      if(!source||!destination||source.id===destination.id||(month.moduleId||"ward")!==source.id) continue;
      const sourceRows=(await request(roster.index("month").getAll(month.id))).filter(row=>row.staffId===current.id);
      const [row]=sourceRows;
      if(!row) continue;
      const target=byMonth.get(wardStoredId(destination,calendar));
      const shifts=(await request(cells.index("month").getAll(month.id))).filter(cell=>cell.staffId===current.id);
      if(!target&&shifts.length) throw Error("Create the destination schedule for "+calendar+" before transferring existing shifts.");
      if(target) {
        const targetRows=await request(roster.index("month").getAll(target.id));
        if(matchingStaffRecord(updated,targetRows.map(row=>staffById.get(row.staffId)).filter(Boolean))) {
          throw Error("The destination roster has a different employee record with this name for "+calendar+". Review both employee records before transferring.");
        }
        const existingRows=targetRows.filter(row=>row.staffId===current.id);
        if(existingRows.length>1) throw Error("The destination has multiple roster rows for this employee in "+calendar+". Review them before transferring.");
        if(!existingRows.length) {
          const order=Math.max(-1,...targetRows.map(item=>item.order??-1))+1;
          await request(roster.add(newWardRosterRow(destination,target.id,updated,order)));
        }
        const movedShifts=await Promise.all(shifts.map(async shift=>{
          const id=wardCellId(shift.date,current.id,destination.id);
          const [,existing]=await Promise.all([
            ensureUnlockedDuty(table,wardCellsStore,shift.id),
            request(cells.get(id))
          ]);
          if(existing) throw Error("The destination already has a shift on "+dateLabel(shift.date)+".");
          const moved={...shift,id,monthId:target.id};
          if(moved.coveringModule===destination.id) delete moved.coveringModule;
          return moved;
        }));
        await Promise.all([
          ...movedShifts.map(shift=>request(cells.add(shift))),
          ...shifts.map(shift=>request(cells.delete(shift.id)))
        ]);
      }
      await Promise.all(sourceRows.map(row=>request(roster.delete(row.id))));
    }
    await request(staff.put(updated));
  });
}
