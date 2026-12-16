
"use strict";
const holidayStore="WorkingDayHolidays";
let workingCalendarMonth="";
function migrateWorkingDays(db,tx,oldVersion) {
  const holidays=db.createObjectStore(holidayStore,{keyPath:"id"});
  const sources=[];
  if(oldVersion>=9) sources.push(residentMonthsStore);
  if(oldVersion>=10) sources.push(wardMonthStore);
  for(const source of sources) {
    const read=tx.objectStore(source).openCursor();
    read.onsuccess=()=>{
      const cursor=read.result;
      if(!cursor) return;
      for(const date of cursor.value.additionalHolidays||[]) {
        if(!publishedHoliday(date)) holidays.put({id:date,name:"Additional holiday"});
      }
      cursor.continue();
    };
  }
}
const workingDayHours=8;
const isLeaveCode=code=>code==="L"||code==="WL"||code==="FL";
const isCreditedAbsence=code=>isLeaveCode(code)||code==="OB";
const creditedScheduleHours=(code,shiftHours)=>isCreditedAbsence(code)?workingDayHours:(shiftHours||0);
function scheduleWorkingDays(month) {
  const hours=dateGrid(month).filter(Boolean).reduce((total,date)=>{
    const weekday=weekdayForDate(date);
    if(weekday===0||weekday===6) return total;
    if(!holidayName(date)) return total+workingDayHours;
    return total+(holidayIsHalfDay(date)?workingDayHours/2:0);
  },0);
  return {count:hours/workingDayHours,hours};
}
const workingDaysHeading=work=>work.count+" Working "+(work.count===1?"Day":"Days")+" · "+work.hours+" h";
const dutyScheduleTotal=(value,unit)=>unit==="d"&&typeof value==="number"?dutyHoursBalance(value/8,0):value;
const dutyHoursBalance=(hours,required)=>Number((hours-required).toFixed(6));
const excessHours=(hours,work)=>Math.max(0,dutyHoursBalance(hours,work.hours));
const dutyBalanceCell=(balance,kind)=>'<td class="resident-total '+kind+(balance<0?' duty-shortfall':"")+'">'+balance+'</td>';
function drawWorkingDays() {
  const id=workingCalendarMonth||today().slice(0,7);
  const [year,month]=id.split("-").map(Number);
  const record={id,year,month};
  const cells=dateGrid(record).map(date=>{
    if(!date) return '<div class="pad" aria-hidden="true"></div>';
    const name=holidayName(date);
    const holiday=name?dateMark(date).label:"";
    const removed=holidayOverrides.get(date)?.removed;
    return '<button type="button" class="working-date" data-working-date="'+date+'"'+scheduleDateAttributes(date)+
      ' aria-label="'+html(dateLabel(date)+(holiday?" · "+holiday:removed?" · Holiday removed":""))+'">'+
      '<strong>'+Number(date.slice(-2))+'</strong>'+
      (holiday?'<span>'+html(holiday)+'</span>':removed?'<span class="muted">Holiday removed</span>':"")+'</button>';
  }).join("");
  main.innerHTML=page("Working Days","Manage the holiday calendar used by all duty schedules.",
    '<button class="primary" id="add-holiday">＋ Add Holiday</button>')+
    '<div class="tools schedule-tools"><label>Calendar month<input id="working-month" type="month" min="1900-01" max="9999-12" value="'+id+'"></label>'+
    '<div class="tools"><button id="working-prev" '+(id==="1900-01"?"disabled":"")+'>Previous Month</button>'+
    '<button id="working-next" '+(id==="9999-12"?"disabled":"")+'>Next Month</button></div></div>'+
    '<section class="panel"><div class="tools schedule-tools"><h2>'+monthLabel(record)+'</h2>'+
    '<strong id="working-baseline">'+workingDaysHeading(scheduleWorkingDays(record))+'</strong></div>'+
    '<div class="working-key"><span class="working-holiday-key">Non-working holiday</span>'+
    '<span class="working-weekend-key">Weekend</span></div>'+
    '<div class="working-calendar-wrap"><div class="calendar working-calendar" role="group" aria-label="'+html(monthLabel(record))+' working days">'+
    weekdays.map(day=>'<div class="weekday">'+day+'</div>').join("")+cells+'</div></div></section>';
  $("#working-month").onchange=event=>{
    if(event.target.value&&event.target.validity.valid) {
      workingCalendarMonth=event.target.value;
      drawWorkingDays();
    }
  };
  function move(offset) {
    workingCalendarMonth=dateKey(new Date(year,month-1+offset,1)).slice(0,7);
    drawWorkingDays();
  }
  $("#working-prev").onclick=()=>move(-1);
  $("#working-next").onclick=()=>move(1);
  $("#add-holiday").onclick=()=>holidayForm(record);
  for(const button of main.querySelectorAll("[data-working-date]")) button.onclick=()=>holidayForm(record,button.dataset.workingDate);
}
function holidayForm(month,date="") {
  const current=holidayName(date),published=publishedHoliday(date);
  const removed=holidayOverrides.get(date)?.removed;
  const limits=' min="'+month.id+'-01" max="'+dateGrid(month).filter(Boolean).at(-1)+'"';
  const actions=current?'<button type="button" class="danger" id="remove-holiday">Remove Holiday</button>':
    removed&&published?'<button type="button" id="restore-holiday">Restore Published Holiday</button>':"";
  const field=date?'<p>'+html(dateLabel(date))+'</p>':
    '<label>Date<input name="holiday-date" type="date" required'+limits+'></label>';
  modal(current?"Edit Holiday":"Add Holiday",form(field+
    '<label>Holiday name<input name="holiday-name" maxlength="120" required value="'+html(current||published||"")+'"></label>'+
    '<label>Holiday duration<select name="holiday-duration">'+
    option("whole","Whole day (8 hours)",holidayIsHalfDay(date)?"half":"whole")+
    option("half","Half day (4 hours)",holidayIsHalfDay(date)?"half":"whole")+'</select></label>',
    "Save Holiday",false,actions));
  bindForm(async data=>{
    const id=date||data.get("holiday-date"),name=data.get("holiday-name").trim();
    if(!name) throw Error("Enter a holiday name.");
    if(!dateGrid(month).includes(id)) throw Error("Choose a date in this month.");
    if(!date&&holidayName(id)) throw Error("This date already has a holiday. Select it on the calendar to edit.");
    const duration=data.get("holiday-duration");
    if(duration!=="whole"&&duration!=="half") throw Error("Choose whole day or half day.");
    await write(holidayStore,{id,name,duration});
    dialog.close();
    await changed("Holiday saved.");
  });
  if(current) $("#remove-holiday",dialog).onclick=()=>confirmAction("Remove holiday?",
    "Remove "+current+" from the duty calendar on "+dateLabel(date)+"?","Remove Holiday",async()=>{
      if(published) await write(holidayStore,{id:date,removed:true});
      else await write(holidayStore,date,"delete");
      dialog.close();await changed("Holiday removed.");
    });
  if(removed&&published) $("#restore-holiday",dialog).onclick=async event=>{
    event.currentTarget.disabled=true;
    try {await write(holidayStore,date,"delete");dialog.close();await changed("Published holiday restored.");}
    catch(error){report(error);}
  };
}
