
"use strict";
const dashboardScheduleFeeds=new Map();
const expandedDutySections=new Set();
function registerDashboardSchedule(id,load) {
  dashboardScheduleFeeds.set(id,load);
}
async function dashboardScheduleGroups(date,wardModels) {
  const models=await wardModels;
  const schedules=scheduleModuleEntries().filter(module=>module.id);
  const sections=await Promise.all(schedules.map(async module=>{
    const load=dashboardScheduleFeeds.get(module.id);
    if(!load) return null;
    const groups=await load(date,models);
    return groups.length?{id:module.id,label:module.label,parent:module.parent,standalone:module.dashboardCard,groups}:null;
  }));
  return sections.filter(Boolean);
}
function dashboardDutyGroup(group) {
  return '<section class="panel group"><h3>'+html(group.label)+'</h3><small>'+group.people.length+' on duty</small><ul>'+
    group.people.map(({name,code,post})=>'<li><span>'+html(name)+
      (post?' <small class="guard-duty-post">'+html(post)+'</small>':"")+'</span><strong>'+html(code)+'</strong></li>').join("")+'</ul></section>';
}
function collapsibleDutySection(id,title,content,count=null) {
  const badge=count===null?"":'<span class="status">'+count+' on duty</span>';
  return '<details class="dashboard-schedule" data-duty-section="'+html(id)+'" '+(expandedDutySections.has(id)?"open":"")+'>'+
    '<summary><h3>'+html(title)+badge+'</h3></summary>'+content+'</details>';
}
function dashboardDutySection(section) {
  const people=new Set(section.groups.flatMap(group=>group.people.map(row=>row.id)));
  const title=/ on duty$/i.test(section.label)?section.label:section.label+" on Duty";
  return collapsibleDutySection(section.id,title,
    '<div class="groups">'+section.groups.map(dashboardDutyGroup).join("")+'</div>',people.size);
}
function bindDutySections(root) {
  for(const details of root.querySelectorAll("[data-duty-section]")) details.ontoggle=()=>{
    if(!details.isConnected) return;
    if(details.open) expandedDutySections.add(details.dataset.dutySection);
    else expandedDutySections.delete(details.dataset.dutySection);
  };
}
function dashboardCategoryTotals(schedules) {
  const categories=new Map();
  for(const section of schedules) {
    for(const group of section.groups) {
      if(group.hideMetric) continue;
      const key=group.category||group.label.toLowerCase();
      if(!categories.has(key)) categories.set(key,{label:group.totalLabel||"Total "+group.label,ids:new Set()});
      const category=categories.get(key);
      for(const person of group.people) category.ids.add(person.id);
    }
  }
  return [...categories.values()].map(({label,ids})=>[ids.size,label]);
}

async function dashboardScheduleAlerts(monthId,wardModels) {
  const [year,month]=monthId.split("-").map(Number);
  const allDates=new Set(dateGrid({id:monthId,year,month}).filter(Boolean));
  const schedules=await overtimeSchedules(monthId,wardModels);
  return schedules.flatMap(schedule=>{
    if(!schedule.available) return [{...schedule,status:"No schedule"}];
    const scheduledDates=new Set(schedule.cells.filter(cell=>
      allDates.has(cell.date)&&schedule.staff.has(cell.staffId)&&(cell.shift?.code||cell.code)).map(cell=>cell.date));
    if(schedule.id==="specialist") {
      const month=monthList.find(item=>item.id===monthId);
      for(const date of month?.noDutyDates||[]) if(allDates.has(date)) scheduledDates.add(date);
    }
    const missing=allDates.size-scheduledDates.size;
    return missing?[{view:schedule.view,label:schedule.label,
      status:"Incomplete schedule · "+missing+" "+(missing===1?"day":"days")+" without entries"}]:[];
  });
}
function renderScheduleAlerts(monthId,alerts) {
  if(!alerts.length) return "";
  const [year,month]=monthId.split("-").map(Number);
  return '<section class="schedule-alerts panel" aria-labelledby="schedule-alert-title">'+
    '<h2 id="schedule-alert-title">No / Incomplete Schedule for '+html(monthLabel({year,month}))+'</h2>'+
    '<ul>'+alerts.map(alert=>'<li><button type="button" data-open-view="'+html(alert.view)+'" data-schedule-month="'+
      html(monthId)+'" '+(alert.status==="No schedule"?'data-missing-schedule':'')+'><strong>'+html(alert.label)+
      '</strong><span>'+html(alert.status)+'</span></button></li>').join("")+'</ul></section>';
}
