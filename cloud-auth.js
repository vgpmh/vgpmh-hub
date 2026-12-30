"use strict";
const cloudProject="https://sjomyghgawyrtfegfbce.supabase.co";
const cloudKey="sb_publishable_M2Ka_9hWapNgY5vP8X6J6w_Ec2vJrv-";
const superadminEmail="vgpmh@admin.com";
let cloudBase,hubPatchAvailable=true;
let accessToken="",refreshToken="",tokenExpiresAt=0,refreshInFlight;
let revision=0,cloudQueue=Promise.resolve(),cloudReady=false,cloudWritable=false;

async function cloudRequest(path,options,token="") {
  const response=await fetch(cloudProject+path,{...options,cache:"no-store",headers:{
    apikey:cloudKey,"Content-Type":"application/json",
    ...(token?{Authorization:"Bearer "+token}:{}),...options.headers
  }});
  const data=await response.json().catch(()=>null);
  if(!response.ok) {
    const error=Error(data?.msg||data?.message||data?.error_description||"Supabase could not complete this request.");
    error.code=data?.code||data?.error_code;
    error.status=response.status;
    throw error;
  }
  return data;
}
function setCloudSession(session) {
  accessToken=session?.access_token||"";
  refreshToken=session?.refresh_token||"";
  tokenExpiresAt=session?.expires_in?Date.now()+session.expires_in*1000:(session?.expires_at||0)*1000;
}
const sessionEnded=()=>Error("Your session ended. Note any unsaved changes, then sign out and sign in again.");
function refreshCloudSession() {
  if(refreshInFlight) return refreshInFlight;
  if(!refreshToken) throw sessionEnded();
  refreshInFlight=(async()=>{
    try {
      const session=await cloudRequest("/auth/v1/token?grant_type=refresh_token",{
        method:"POST",body:JSON.stringify({refresh_token:refreshToken})
      });
      if(!session?.access_token||!session.refresh_token) throw sessionEnded();
      setCloudSession(session);
    } catch(error) {
      if([400,401,403].includes(error.status)&&error.code!=="request_timeout") {
        setCloudSession(null);
        throw sessionEnded();
      }
      throw error;
    } finally {
      refreshInFlight=undefined;
    }
  })();
  return refreshInFlight;
}
function expiredCloudToken(error) {
  return error.status===401&&/\b(?:jwt|token)\b.*\bexpired\b|\bexpired\b.*\b(?:jwt|token)\b/i.test(error.message);
}
async function cloudFetch(path,options={}) {
  if(path.startsWith("/auth/")) return cloudRequest(path,options);
  if(!accessToken) throw sessionEnded();
  if(refreshInFlight||(tokenExpiresAt&&Date.now()+30000>=tokenExpiresAt)) await refreshCloudSession();
  const token=accessToken;
  try {
    return await cloudRequest(path,options,token);
  } catch(error) {
    if(!expiredCloudToken(error)) throw error;
    if(accessToken===token||refreshInFlight) await refreshCloudSession();
    if(!accessToken) throw sessionEnded();
    try {return await cloudRequest(path,options,accessToken);}
    catch(retryError) {if(expiredCloudToken(retryError)) throw sessionEnded();throw retryError;}
  }
}
const readCloudState=async()=>{
  const rows=await cloudFetch("/rest/v1/hub_state?id=eq.true&select=revision,data");
  const record=Array.isArray(rows)?rows[0]:undefined;
  if(!record) throw Error("This account does not have superadmin access.");
  return record;
};
async function restoreHub(data) {
  const names=Array.from(database.objectStoreNames);
  if(!names.every(name=>Array.isArray(data[name])||(name===censusStore&&data[name]===undefined))) throw Error("The backup does not contain every Hub database table.");
  const cleaned=Object.fromEntries(names.map(name=>[name,(data[name]??[]).map(record=>{
    if(name!==otRequestStore||typeof record.pdf!=="string") return record;
    const prefix="data:application/pdf;base64,";
    if(!record.pdf.startsWith(prefix)) throw Error("An overtime PDF in the backup is invalid.");
    return {...record,pdf:new Blob([Uint8Array.from(atob(record.pdf.slice(prefix.length)),char=>char.charCodeAt(0))],{type:"application/pdf"})};
  })]));
  await localTransact(names,"readwrite",async table=>{
    await Promise.all(names.map(name=>request(table(name).clear())));
    await Promise.all(names.flatMap(name=>cleaned[name].map(record=>request(table(name).add(record)))));
  });
  cloudBase=data;
}
async function saveHub(data) {
  revision=await cloudFetch("/rest/v1/rpc/save_hub_state",{method:"POST",body:JSON.stringify({expected_revision:revision,next_data:data})});
}
function cloudRecordEqual(a,b) {
  if(a===b) return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b)) return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(key=>Object.hasOwn(b,key)&&cloudRecordEqual(a[key],b[key]));
}
async function saveHubChanges(previous,changes,next) {
  if(hubPatchAvailable) {
    const patch={};
    for(const [name,records] of Object.entries(changes)) {
      const before=new Map((previous[name]??[]).map(record=>[record.id,record]));
      const after=new Set(records.map(record=>record.id));
      const upsert=records.filter(record=>!cloudRecordEqual(before.get(record.id),record));
      const remove=[...before.keys()].filter(id=>!after.has(id));
      if(upsert.length||remove.length) patch[name]={upsert,remove};
    }
    if(!Object.keys(patch).length) return;
    try {
      revision=await cloudFetch("/rest/v1/rpc/patch_hub_state",{
        method:"POST",body:JSON.stringify({expected_revision:revision,changes:patch})
      });
      return;
    } catch(error) {
      if(error.code!=="PGRST202") throw error;
      hubPatchAvailable=false;
    }
  }
  await saveHub(next);
}
function mergeCloudChanges(base,changes,latest,keyPaths) {
  const merged={...latest};
  for(const [name,records] of Object.entries(changes)) {
    const key=record=>JSON.stringify(keyPaths[name].map(field=>record[field]));
    const before=new Map((base[name]??[]).map(record=>[key(record),record]));
    const after=new Map(records.map(record=>[key(record),record]));
    const remote=new Map((latest[name]??[]).map(record=>[key(record),record]));
    for(const id of new Set([...before.keys(),...after.keys()])) {
      const old=before.get(id),next=after.get(id),current=remote.get(id);
      if(cloudRecordEqual(old,next)||cloudRecordEqual(current,next)) continue;
      if(!cloudRecordEqual(old,current)) throw Error("This record was changed on another device. Review the refreshed schedule and try again.");
      if(next===undefined) remote.delete(id);
      else remote.set(id,next);
    }
    merged[name]=[...remote.values()];
  }
  return merged;
}
function cloudTransaction(names,mode,action) {
  if(mode!=="readwrite") return localTransact(names,mode,action);
  const run=cloudQueue.then(async()=>{
    if(!cloudReady||!cloudWritable) throw Error("Sign in to save changes.");
    const base=cloudBase;
    const keyPaths=Object.fromEntries(names.map(name=>[name,[].concat(database.transaction(name).objectStore(name).keyPath)]));
    let result=await localTransact(names,mode,action);
    try {
      let changes=await hubSnapshot(names);
      let previous=base;
      let next={...base,...changes};
      const patchable=Object.values(keyPaths).every(keys=>keys.length===1&&keys[0]==="id");
      for(let attempt=0;;attempt++) {
        try {
          if(patchable) await saveHubChanges(previous,changes,next);
          else await saveHub(next);
          break;
        }
        catch(error) {
          if(error.code!=="40001"||attempt>=2) throw error;
          const latest=await readCloudState();
          await restoreHub(latest.data);
          revision=latest.revision;
          mergeCloudChanges(previous,changes,latest.data,keyPaths);
          previous=latest.data;
          result=await localTransact(names,mode,action);
          changes=await hubSnapshot(names);
          next={...previous,...changes};
        }
      }
      cloudBase=next;
    } catch(error) {
      try {
        const latest=await readCloudState();
        await restoreHub(latest.data);
        revision=latest.revision;
      } catch {
        await restoreHub(cloudBase);
      }
      await refresh();
      throw error;
    }
    return result;
  });
  cloudQueue=run.catch(()=>{});
  return run;
}
window.refreshCloudHub=()=>{
  const run=cloudQueue.then(async()=>{
    const latest=await readCloudState();
    if(latest.revision===revision) return;
    await restoreHub(latest.data);
    revision=latest.revision;
  });
  cloudQueue=run.catch(()=>{});
  return run;
};
const cloudLogin=document.getElementById("cloud-login");
const loginSnapshotKey="vgpmh-login-dashboard";
const manilaDate=()=>new Intl.DateTimeFormat("sv-SE",{dateStyle:"short",timeZone:"Asia/Manila"}).format(new Date());
function renderLoginDashboard() {
  const date=manilaDate();
  let snapshot;
  try { snapshot=JSON.parse(localStorage.getItem(loginSnapshotKey)); } catch {}
  document.getElementById("login-staffing-date").textContent=dateLabel(date);
  const counts=document.getElementById("login-staffing-counts");
  const census=document.getElementById("login-census");
  if(snapshot?.date!==date) {
    counts.textContent="Sign in to load today’s staffing and census.";
    census.replaceChildren();
    return;
  }
  const cards=(items)=>items.map(([label,value])=>'<div class="metric"><strong>'+value+'</strong><span>'+html(label)+'</span></div>').join("");
  counts.innerHTML='<div class="metrics workforce-totals">'+cards([["Total Employees",snapshot.totalEmployees]])+'</div>'+
    '<div class="metrics category-metrics">'+cards([["Total Medical",snapshot.employeeTotals.Medical],["Total Nurses",snapshot.employeeTotals.Nursing],["Total Admin",snapshot.employeeTotals.Admin]])+'</div>'+
    '<div class="metrics workforce-totals">'+cards([["Total Personnel on Duty",snapshot.onDuty]])+'</div>'+
    '<div class="metrics workforce-absences">'+cards([["On leave",snapshot.leave],["Official business",snapshot.official]])+'</div>';
  census.innerHTML=dashboardCensus(snapshot.census,{showLink:false,beds:snapshot.beds});
}
window.rememberLoginDashboard=(snapshot)=>{
  if(snapshot.date!==manilaDate()) return;
  try {localStorage.setItem(loginSnapshotKey,JSON.stringify(snapshot));} catch {}
};
renderLoginDashboard();
setInterval(()=>{if(!cloudLogin.hidden) renderLoginDashboard();},60000);
const passwordInput=document.getElementById("cloud-password");
const passwordToggle=document.getElementById("toggle-password");
function showPassword(visible) {
  passwordInput.type=visible?"text":"password";
  const label=visible?"Hide password":"Show password";
  passwordToggle.setAttribute("aria-label",label);
  passwordToggle.title=label;
}
passwordToggle.onclick=()=>showPassword(passwordInput.type==="password");
cloudLogin.addEventListener("reset",()=>showPassword(false));
const cloudImport=document.getElementById("cloud-import");
const cloudShell=document.querySelector(".shell");
const cloudMessage=document.getElementById("cloud-login-message");
const importMessage=document.getElementById("cloud-import-message");

async function showCloudHub(data) {
  await restoreHub(data);
  cloudReady=true;
  cloudWritable=true;
  await refresh();
  cloudLogin.hidden=true;
  cloudImport.hidden=true;
  cloudShell.hidden=false;
}
cloudLogin.onsubmit=async event=>{
  event.preventDefault();
  const button=cloudLogin.querySelector("button.primary");
  button.disabled=true;
  cloudMessage.textContent="";
  const skeleton=hubSkeleton.cloneNode(true);
  cloudLogin.append(skeleton);
  try {
    const password=new FormData(cloudLogin).get("password");
    const session=await cloudFetch("/auth/v1/token?grant_type=password",{method:"POST",body:JSON.stringify({email:superadminEmail,password})});
    setCloudSession(session);
    const record=await readCloudState();
    revision=record.revision;
    await openDatabase();
    cloudLogin.reset();
    if(Object.keys(record.data).length) await showCloudHub(record.data);
    else {
      cloudLogin.hidden=true;
      cloudImport.hidden=false;
    }
  } catch(error) {
    setCloudSession(null);
    cloudMessage.textContent=error.message;
  } finally {skeleton.remove();button.disabled=false;}
};
cloudImport.onsubmit=async event=>{
  event.preventDefault();
  const button=cloudImport.querySelector("button");
  button.disabled=true;
  importMessage.textContent="";
  try {
    const file=cloudImport.elements.backup.files[0];
    const backup=JSON.parse(await file.text());
    if(backup.format!=="VGPMH-Hub") throw Error("Choose a VGPMH Hub backup.");
    await restoreHub(backup.data);
    await saveHub(backup.data);
    await showCloudHub(backup.data);
  } catch(error) {importMessage.textContent=error.message;}
  finally {button.disabled=false;}
};
document.getElementById("cloud-signout").onclick=async()=>{
  await cloudQueue;
  if(database) {
    await localTransact(Array.from(database.objectStoreNames),"readwrite",table=>Promise.all(
      Array.from(database.objectStoreNames).map(name=>request(table(name).clear()))
    ));
    database.close();
  }
  setCloudSession(null);
  location.reload();
};
