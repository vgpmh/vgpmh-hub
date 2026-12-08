
"use strict";
// Nationwide regular and special non-working dates, Proclamations 1006, 1189,
// 1264 (2026) and 1427 (2027). Special working days are excluded.
const philippineHolidays={
  2026:{
    "01-01":"New Year's Day","02-17":"Chinese New Year","03-20":"Eid’l Fitr",
    "04-02":"Maundy Thursday","04-03":"Good Friday","04-04":"Black Saturday","04-09":"Araw ng Kagitingan",
    "05-01":"Labor Day","05-27":"Eid’l Adha","06-12":"Independence Day",
    "08-21":"Ninoy Aquino Day","08-31":"National Heroes Day","11-01":"All Saints’ Day","11-02":"All Souls’ Day",
    "11-30":"Bonifacio Day","12-08":"Feast of the Immaculate Conception of Mary","12-24":"Christmas Eve",
    "12-25":"Christmas Day","12-30":"Rizal Day","12-31":"Last Day of the Year"
  },
  2027:{
    "01-01":"New Year's Day","02-06":"Chinese New Year",
    "03-25":"Maundy Thursday","03-26":"Good Friday","03-27":"Black Saturday","04-09":"Araw ng Kagitingan",
    "05-01":"Labor Day","06-12":"Independence Day","08-21":"Ninoy Aquino Day","08-30":"National Heroes Day",
    "11-01":"All Saints’ Day","11-02":"All Souls’ Day","11-30":"Bonifacio Day",
    "12-08":"Feast of the Immaculate Conception of Mary","12-24":"Christmas Eve","12-25":"Christmas Day",
    "12-30":"Rizal Day","12-31":"Last Day of the Year"
  }
};
const scheduleDateColors={holiday:"#b5dbf6",weekend:"#fae78c"};
let holidayOverrides=new Map();
function publishedHoliday(date) {
  return philippineHolidays[date.slice(0,4)]?.[date.slice(5)]||"";
}
function holidayName(date) {
  const override=holidayOverrides.get(date);
  return override?override.removed?"":override.name:publishedHoliday(date);
}
const holidayIsHalfDay=date=>holidayOverrides.get(date)?.duration==="half";
const weekdayForDate=date=>new Date(date+"T12:00:00").getDay();
function dateMark(date) {
  const holiday=holidayName(date);
  if(holiday) return {kind:"holiday",label:holiday+(holidayIsHalfDay(date)?" (Half day)":""),fill:scheduleDateColors.holiday};
  const day=weekdayForDate(date);
  return day===0||day===6?{kind:"weekend",label:day===0?"Sunday":"Saturday",fill:scheduleDateColors.weekend}:null;
}
function scheduleDateAttributes(date) {
  const mark=dateMark(date);
  return mark?' data-day-kind="'+mark.kind+'" title="'+html(mark.label)+'" style="background-color:'+mark.fill+'"':"";
}
