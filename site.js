"use strict";
const endpoint="https://sjomyghgawyrtfegfbce.supabase.co/rest/v1/hub_public_schedule?id=eq.true&select=data,published_at";
const publishableKey="sb_publishable_M2Ka_9hWapNgY5vP8X6J6w_Ec2vJrv-";
const $=id=>document.getElementById(id);
const month=$("month"),department=$("department"),day=$("day"),statusLine=$("status"),schedule=$("schedule");
const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const monthFormat=new Intl.DateTimeFormat("en-PH",{timeZone:"UTC",year:"numeric",month:"long"});
const dayFormat=new Intl.DateTimeFormat("en-PH",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric"});
const atDate=id=>new Date(id+"T12:00:00Z");
let months={};
function render() {
  schedule.replaceChildren();
  const modules=months[month.value]||[];
  for(const [index,module] of modules.entries()) {
    if(department.value&&department.value!==String(index)) continue;
    const entries=module.entries.filter(entry=>!day.value||entry[0]===day.value);
    if(!entries.length) continue;
    const section=document.createElement("section"),heading=document.createElement("h2"),table=document.createElement("table");
    heading.textContent=module.label;
    const header=table.createTHead().insertRow();
    for(const label of ["Date","Employee","Shift"]) {
      const th=document.createElement("th");th.scope="col";th.textContent=label;header.append(th);
    }
    const body=table.createTBody();
    entries.sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1]));
    for(const [date,name,code] of entries) {
      const row=body.insertRow();
      for(const value of [dayFormat.format(atDate(date)),name,code]) row.insertCell().textContent=value;
    }
    section.append(heading,table);schedule.append(section);
  }
  statusLine.textContent=schedule.childElementCount?"":"No published duty shifts for this selection.";
}
function selectMonth() {
  const modules=months[month.value]||[];
  department.replaceChildren(new Option("All departments",""),
    ...modules.map((module,index)=>new Option(module.category+" · "+module.label,index)));
  const [year,m]=month.value.split("-").map(Number);
  const dates=Array.from({length:new Date(Date.UTC(year,m,0)).getUTCDate()},(_,index)=>month.value+"-"+String(index+1).padStart(2,"0"));
  day.replaceChildren(new Option("Whole month",""),...dates.map(date=>new Option(dayFormat.format(atDate(date)),date)));
  if(dates.includes(today)) day.value=today;
  render();
}
async function begin() {
  try {
    const response=await fetch(endpoint,{headers:{apikey:publishableKey}});
    if(!response.ok) throw Error("Schedule request failed");
    const [record]=await response.json();
    months=record?.data?.months||{};
    const ids=Object.keys(months).sort().reverse();
    if(!ids.length) {statusLine.textContent="No schedules have been published yet.";return;}
    month.replaceChildren(...ids.map(id=>new Option(monthFormat.format(atDate(id+"-01")),id)));
    if(ids.includes(today.slice(0,7))) month.value=today.slice(0,7);
    for(const control of [month,department,day]) control.disabled=false;
    selectMonth();
  } catch {statusLine.textContent="The published schedule could not load. Check your connection and try again.";}
}
month.onchange=selectMonth;department.onchange=render;day.onchange=render;
begin();
if("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);
const install=$("install"),display=matchMedia("(display-mode: standalone)");
const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
let promptEvent;
function updateInstall() {install.hidden=display.matches||navigator.standalone===true||(!apple&&!promptEvent);}
window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();promptEvent=event;updateInstall();});
window.addEventListener("appinstalled",()=>{promptEvent=null;install.hidden=true;});
display.addEventListener("change",updateInstall);
install.onclick=async()=>{
  if(apple){$("install-help").showModal();return;}
  const pending=promptEvent;promptEvent=null;updateInstall();await pending?.prompt();
};
updateInstall();
