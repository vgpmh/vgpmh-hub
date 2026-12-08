"use strict";
const signatoryStore="ScheduleSignatories";
const standardApprovalName="MARIA VIRGINIA FUENTES-ABACAJEN, MD, MAHA, FPCHA";
function standardizeSignatoryName(name) {
  return /\bmaria\s+virginia\b/i.test(name)&&/\babacajen\b/i.test(name)?standardApprovalName:name;
}
function migrateApprovalName(tx) {
  const read=tx.objectStore(signatoryStore).openCursor();
  read.onsuccess=()=>{
    const cursor=read.result;
    if(!cursor) return;
    const item=cursor.value,name=standardizeSignatoryName(item.name||"");
    if(name!==item.name) cursor.update({...item,name});
    cursor.continue();
  };
}
const signatoryRoles={
  preparer:{name:"Preparer",pdf:"Prepared by:"},
  noted:{name:"Noted",pdf:"Noted by:"},
  approval:{name:"Approval",pdf:"Approved by:"}
};
const categorySignatories={
  Medical:{noted:["SHERYN MIGNOTTE A. TAPSIRUL, MD","Chief of Clinics"],approval:[standardApprovalName,"Chief of Hospital I"]},
  Nursing:{noted:["ROLANDO P. LAGAPA, RN, MAN, MaEd, PhD, FPCHA","Chief Nurse"],approval:[standardApprovalName,"Chief of Hospital"]},
  Admin:{noted:["CLARYN C. ELORDE, MPA, FPCHA, PhD",""],approval:[standardApprovalName,"Chief of Hospital"]}
};
const signatoryId=(module,role)=>module+"|"+role;
let signatoryCategory="Medical";
const selectedSignatorySchedule={Medical:"resident"};
async function readSignatories(module,category) {
  return transact([signatoryStore],"readonly",table=>Promise.all(Object.keys(signatoryRoles).map(async role=>{
    const scope=role==="preparer"?module:"category:"+category;
    const id=scope?signatoryId(scope,role):null;
    const schedule=role==="preparer"?scheduleModuleEntries().find(entry=>entry.id===module):null;
    const [name,assignment]=categorySignatories[category][role]||[schedule?.preparer||"",schedule?.preparerAssignment||""];
    const saved=id?await request(table(signatoryStore).get(id)):null;
    if(saved&&schedule&&assignment&&!saved.assignment?.trim()&&
      (!schedule.preparer||saved.name?.trim().toLowerCase()===name.toLowerCase())) {
      return {...saved,assignment};
    }
    return saved||{id,module:scope,role,name,assignment};
  })));
}
async function pdfSignatories(module) {
  const schedule=scheduleModuleEntries().find(entry=>entry.id===module);
  if(!schedule) return [];
  const records=await readSignatories(module,schedule.parent);
  return records.filter(item=>item.name).map(item=>[signatoryRoles[item.role].pdf,item.name,item.assignment,
    Object.keys(signatoryRoles).indexOf(item.role)]);
}
let signatoryDraw=0;
async function drawSignatories(root) {
  const category=signatoryCategory;
  const schedules=scheduleModuleEntries().filter(module=>module.id&&module.parent===category);
  const selected=selectedSignatorySchedule[category];
  const module=schedules.find(item=>item.id===selected)?.id||schedules[0]?.id;
  const draw=++signatoryDraw;
  const records=await readSignatories(module,category);
  if(!root.isConnected||draw!==signatoryDraw) return;
  root.innerHTML='<section class="panel"><div class="tools table-tools"><h2 class="database-heading">Signatories</h2>'+
    '<label>Category<select id="signatory-category">'+Object.keys(categorySignatories).map(value=>option(value,value,category)).join("")+
    '</select></label><label>Schedule (Preparer)<select id="signatory-module"'+(module?'':' disabled')+'>'+
    (module?schedules.map(item=>option(item.id,item.label,module)).join(""):'<option>No schedules available</option>')+
    '</select></label></div>'+table(["Role","Name","Designation","Actions"],records.map(item=>[
      html(signatoryRoles[item.role].name),html(item.name||"—"),html(item.assignment||"—"),
      item.id?'<button class="quiet" data-signatory-role="'+item.role+'">Edit</button>':'—'
    ]))+'</section>';
  $("#signatory-category",root).onchange=event=>{
    signatoryCategory=event.target.value;
    drawSignatories(root).catch(report);
  };
  $("#signatory-module",root).onchange=event=>{
    selectedSignatorySchedule[category]=event.target.value;
    drawSignatories(root).catch(report);
  };
  for(const button of root.querySelectorAll("[data-signatory-role]")) button.onclick=()=>
    editSignatory(records.find(item=>item.role===button.dataset.signatoryRole));
}
function editSignatory(item) {
  modal("Edit "+signatoryRoles[item.role].name,form('<label>Name<input name="name" required maxlength="140" value="'+html(item.name)+'"></label>'+
    '<label>Designation<input name="assignment" maxlength="100" value="'+html(item.assignment)+'"></label>',"Save Signatory"));
  bindForm(async data=>{
    const name=standardizeSignatoryName(data.get("name").trim()),assignment=data.get("assignment").trim();
    if(!name) throw Error("Enter the signatory name.");
    await write(signatoryStore,{...item,name,assignment});
    dialog.close();
    await changed("Signatory saved.");
  });
}