
"use strict";
async function loadResidentCatalog(root,doctorTab) {
  const store=doctorTab?residentDoctorsStore:residentCodesStore;
  const list=await transact([store],"readonly",table=>request(table(store).getAll()));
  if(!root.isConnected) return;
  drawResidentCatalog(root,doctorTab,doctorTab?list.sort(ordered):list);
}
function drawResidentCatalog(root,doctorTab,records) {
  root.innerHTML='<section class="panel"><div class="tools table-tools"><h2 class="database-heading">'+
    (doctorTab?"Resident Doctors":"Resident Schedule Codes")+'</h2>'+
    (doctorTab?'<label>Search resident<input id="resident-search" type="search" placeholder="Search by name" value="'+html(residentSearch)+'"></label>':"")+
    '<div class="tools roster-actions"><button class="primary" id="resident-add-record">＋ Add '+
    (doctorTab?"resident doctor":"schedule code")+'</button></div></div><div id="resident-records"></div></section>';
  function edit(item) {if(doctorTab) residentDoctorForm(item);else residentCodeForm(item);}
  function renderRows() {
    const list=doctorTab?records.filter(item=>fullName(item).toLowerCase().includes(residentSearch.trim().toLowerCase())):records;
    const action=item=>'<button class="quiet" data-resident-record="'+html(item.id)+'">Edit</button>';
    const headers=doctorTab?["First Name","Last Name","Full Name","Status","Actions"]:
      ["Code","Time In","Time Out","Hours","Status","Actions"];
    const rows=doctorTab?list.map(item=>[html(item.first||"—"),html(item.last),html(fullName(item)),status(item.active),action(item)]):
      list.map(item=>[html(item.code),timeLabel(item.start),timeLabel(item.end)+(item.next?" (next day)":""),item.hours,status(item.active),action(item)]);
    $("#resident-records").innerHTML=table(headers,rows)+(!list.length?'<p class="muted">No matching records.</p>':"");
    for(const button of root.querySelectorAll("[data-resident-record]")) button.onclick=()=>edit(list.find(item=>item.id===button.dataset.residentRecord));
  }
  if(doctorTab) $("#resident-search").oninput=e=>{residentSearch=e.target.value;renderRows();};
  $("#resident-add-record").onclick=()=>edit();
  renderRows();
}
function residentDoctorForm(item,monthId) {
  modal(item?"Edit resident doctor":"Add resident doctor",
    form('<div class="pair"><label>First name<input name="first" maxlength="90" value="'+html(item?.first)+'"></label>'+
      '<label>Last name<input name="last" maxlength="90" required value="'+html(item?.last)+'"></label></div>'+
      employmentStatusField(item)+(monthId?"":activeInput(item)),monthId?"Save and Add to Roster":"Save Resident Doctor"));
  bindForm(async data=>{
    const first=data.get("first").trim(), last=data.get("last").trim();
    if(!last) throw Error("Enter the resident doctor's last name.");
    const stores=monthId?[residentDoctorsStore,residentMonthsStore,residentRosterStore]:[residentDoctorsStore];
    await transact(stores,"readwrite",async table=>{
      const records=table(residentDoctorsStore), all=await request(records.getAll());
      const key=value=>value.normalize("NFKC").toLowerCase();
      if(all.some(other=>other.id!==item?.id&&key(other.first)===key(first)&&key(other.last)===key(last))) {
        throw Error("A resident doctor with this name already exists.");
      }
      const id=item?.id||crypto.randomUUID();
      if(monthId&&!await request(table(residentMonthsStore).get(monthId))) throw Error("The selected schedule is no longer available.");
      await request(records.put({id,first,last,employmentStatus:selectedEmploymentStatus(data),active:!!monthId||data.has("active")}));
      if(monthId) await request(table(residentRosterStore).add(newResidentRosterRow(monthId,id,new Date().toISOString())));
    });
    dialog.close();await changed(monthId?"Resident doctor saved and added to the roster.":"Resident doctor saved.");
  });
}
function residentCodeForm(item) {
  modal(item?"Edit resident schedule code":"Add resident schedule code",form(
    '<label>Code<input name="code" maxlength="12" required value="'+html(item?.code)+'"></label>'+
    '<div class="pair">'+wholeHourSelect("start","Time in",item?.start)+
    wholeHourSelect("end","Time out",item?.end)+'</div>'+
    '<label class="check"><input name="next" type="checkbox" '+(item?.next?"checked":"")+'> Time out is on the following day</label>'+
    calculatedHoursField+
    activeInput(item),"Save Resident Schedule Code"));
  bindForm(async data=>{
    const code=data.get("code").trim().toUpperCase(),start=data.get("start"),end=data.get("end");
    const next=data.has("next"),hours=calculateScheduleHours(start,end,next,true,item);
    if(!/^[A-Z0-9][A-Z0-9/_-]{0,11}$/.test(code)) throw Error("Enter a code using letters, digits, slashes, dashes, or underscores.");
    try { await write(residentCodesStore,{id:item?.id||crypto.randomUUID(),code,start,end,next,hours,active:data.has("active")},item?"put":"add"); }
    catch(error) {
      if(error.name==="ConstraintError") throw Error("That code already exists in the resident schedule database.");
      throw error;
    }
    dialog.close();await changed("Resident schedule code saved.");
  });
  bindCalculatedHours(item,true);
}
async function residentSnapshotForExport(id,includeSignOff=false) {
  const data=await residentSnapshot(id);
  if(!data.month||data.month.id!==id) throw Error("The selected resident schedule is no longer available.");
  const codes=index(data.codes), cells=index(data.assignments);
  const days=residentDays(data.month);
  const doctors=visibleResidentDoctors(data);
  const totals=residentTotals(doctors,data.assignments,data.codes);
  const working=scheduleWorkingDays(data.month);
  const signOff=includeSignOff?await pdfSignatories("resident"):null;
  return {month:data.month,days,module:"RESIDENT ON DUTY",filename:"VGPMH-Resident-",signOff,working,legendCodes:data.codes,totals:residentSummary(doctors,totals,working.hours),rows:doctors.map(doctor=>{
    return {name:"Dr. "+fullName(doctor),hours:residentHours(totals.get(doctor.id)),excess:dutyHoursBalance(residentHours(totals.get(doctor.id)),doctorRequiredHours(doctor,working.hours)),cells:days.map(date=>{
      const cell=cells.get(residentCellId(date,doctor.id));
      return {code:codes.get(cell?.codeId)?.code||""};
    })};
  })};
}
const residentPrint={header:23,nameWidth:135,lineHeight:12,minRow:29};
function residentPrintRows(rows,nameWidth=residentPrint.nameWidth,minRow=residentPrint.minRow) {
  const ctx=document.createElement("canvas").getContext("2d");
  ctx.font="700 10px Arial";
  const width=nameWidth-15;
  return rows.map(row=>{
    const lines=[];
    let line="";
    for(const word of row.name.split(/\s+/)) {
      const joined=line?line+" "+word:word;
      if(ctx.measureText(joined).width<=width) {line=joined;continue;}
      if(line) lines.push(line);
      line="";
      for(const char of word) {
        if(ctx.measureText(line+char).width>width) {lines.push(line);line="";}
        line+=char;
      }
    }
    if(line) lines.push(line);
    return {...row,lines,height:Math.max(minRow,lines.length*residentPrint.lineHeight+8)};
  });
}
const signOffHeight=78;
function residentPrintPage(data,rows,height,scale,logos,summary=false,signOff=false,legend=null) {
  const canvas=document.createElement("canvas");
  canvas.width=Math.round(printWidth*scale);canvas.height=Math.ceil(height*scale);
  const ctx=canvas.getContext("2d",{alpha:false});
  ctx.scale(scale,scale);
  ctx.fillStyle="#fff";ctx.fillRect(0,0,printWidth,height+1);
  function label(value,x,y,size,{align="center",max=Infinity,color="#18232d"}={}) {
    ctx.font="700 "+size+"px Arial";ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline="middle";
    if(max===Infinity) ctx.fillText(String(value),x,y);
    else ctx.fillText(String(value),x,y,max);
  }
  function box(x,y,w,h,fill) {
    if(fill) {ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);}
    ctx.strokeStyle="#34433b";ctx.lineWidth=.65;ctx.strokeRect(x,y,w,h);
  }
  drawExportHeading(ctx,logos,data.month,data.module,summary);
  const {header,nameWidth,lineHeight,minRow}=residentPrint;
  const full=printWidth-2*margin,totalWidth=49;
  const showExcess=!!data.working&&!summary;
  const excessWidth=showExcess?49:0;
  const width=(full-nameWidth-totalWidth-excessWidth)/data.days.length;
  let y=titleHeight;
  if(showExcess) {
    label(workingDaysHeading(data.working),printWidth/2,y+2,10);
    y+=16;
  }
  if(summary) {
    const widths=monthlySummaryWidths;
    function summaryLine(values,height,isHeader,lines) {
      let x=margin;
      for(const [i,w] of widths.entries()) {
        box(x,y,w,height,isHeader?"#eaf0ed":null);
        if(i===1&&lines) {
          lines.forEach((line,j)=>label(line,x+8,y+height/2+(j-(lines.length-1)/2)*lineHeight,10,{align:"left",max:w-16}));
        } else {
          const centered=monthlySummaryNumeric(i);
          label(values[i],x+(centered?w/2:8),y+height/2,10,{align:centered?"center":"left",max:w-16});
        }
        x+=w;
      }
      y+=height;
    }
    summaryLine(summaryHeaders,header,true);
    for(const row of rows) summaryLine(row.values,row.height,false,row.lines);
    if(!rows.length) {
      box(margin,y,full,minRow);
      label("No assignments to summarize.",margin+8,y+minRow/2,10,{align:"left"});
    }
    return canvas;
  }
  box(margin,y,nameWidth,header,"#eaf0ed");label(data.nameHeading||"DOCTOR",margin+8,y+header/2,10,{align:"left"});
  data.days.forEach((date,i)=>{
    const x=margin+nameWidth+i*width;
    box(x,y,width,header,dateMark(date)?.fill||"#eaf0ed");
    label(Number(date.slice(-2)),x+width/2,y+header/2,10);
  });
  const totalX=margin+full-totalWidth-excessWidth;
  box(totalX,y,totalWidth,header,"#eaf0ed");
  const totalUnit=data.totalUnit||"h";
  label("Total ("+totalUnit+")",totalX+totalWidth/2,y+header/2,9);
  if(showExcess) {
    box(totalX+totalWidth,y,excessWidth,header,"#eaf0ed");
    label("Excess ("+totalUnit+")",totalX+totalWidth+excessWidth/2,y+header/2,9);
  }
  y+=header;
  for(const row of rows) {
    if(row.groupHeading) {
      box(margin,y,full,row.height,"#dce9e1");
      label(row.groupHeading,margin+8,y+row.height/2,10,{align:"left"});
      y+=row.height;
      continue;
    }
    box(margin,y,nameWidth,row.height,"#f0f3f1");
    row.lines.forEach((name,i)=>label(name,margin+8,y+row.height/2+(i-(row.lines.length-1)/2)*lineHeight,10,{align:"left",max:nameWidth-15}));
    row.cells.forEach((cell,i)=>{
      const x=margin+nameWidth+i*width;
      box(x,y,width,row.height,data.dutyRoles?.[cell.dutyRole]?.color);
      label(printedCode(cell.code||(row.record.group==="temporaryCoverage"?"":"X"),data.coded),x+width/2,y+row.height/2,9,{max:width-3,color:!cell.code||cell.code==="X"?"#8c9a92":undefined});
    });
    box(totalX,y,totalWidth,row.height,"#f0f3f1");
    label(dutyScheduleTotal(row.hours,totalUnit),totalX+totalWidth/2,y+row.height/2,10,{max:totalWidth-5});
    if(showExcess) {
      box(totalX+totalWidth,y,excessWidth,row.height,"#f0f3f1");
      label(dutyScheduleTotal(row.excess,totalUnit),totalX+totalWidth+excessWidth/2,y+row.height/2,10,{max:excessWidth-5});
    }
    y+=row.height;
  }
  if(!rows.length) {
    box(margin,y,full,minRow);
    label("No resident doctors on the roster.",margin+8,y+minRow/2,10,{align:"left"});
    y+=minRow;
  }
  if(legend) y=drawSchedulePdfLegend(ctx,legend,y);
  if(signOff) {
    const columnWidth=full/3;
    data.signOff.forEach(([role,name,position,i])=>{
      const left=margin+i*columnWidth+8;
      label(role,left,y+17,11,{align:"left"});
      label(name,left,y+55,11,{align:"left",max:columnWidth-17});
      label(position,left,y+69,10,{align:"left",max:columnWidth-17});
    });
  }
  drawScheduleFooter(ctx,height,data.printedAt);
  return canvas;
}
async function exportHorizontalSchedule(format,data,summary=false) {
  data={...data,printedAt:printedAtPht()};
  const rows=summary?residentPrintRows(data.totals.map(values=>({name:values[1],values})),monthlySummaryWidths[1]):residentPrintRows(data.rows,undefined,format==="pdf"?data.pdfRowHeight:undefined);
  const scale=3508/printWidth;
  const top=titleHeight+residentPrint.header+(data.working&&!summary?16:0);
  const logos=await Promise.all([imageAsset("pgas.png"),imageAsset("vgpmh.png")]);
  let blob;
  if(format==="pdf") {
    const legend=summary?null:(data.coded?codedLegend:schedulePdfLegend)(data.rows.flatMap(row=>row.cells.map(cell=>cell.code)),data.legendCodes);
    const bottom=printHeight-margin-(legend?scheduleLegendHeight(legend):0)-(data.signOff&&!summary?signOffHeight:0);
    const pages=[[]];
    let used=top;
    for(const [index,row] of rows.entries()) {
      const group=row.record.group;
      const heading=!summary&&data.rowGroups?.[group];
      const startsGroup=heading&&(index===0||group!==rows[index-1].record.group);
      if(used+row.height+(startsGroup?residentPrint.header:0)>bottom) {
        pages.push([]);
        used=top;
      }
      if(heading&&(startsGroup||pages.at(-1).length===0)) {
        pages.at(-1).push({groupHeading:heading,height:residentPrint.header});
        used+=residentPrint.header;
      }
      pages.at(-1).push(row);
      used+=row.height;
    }
    const images=[];
    for(const [i,page] of pages.entries()) {
      const signOff=data.signOff&&!summary&&i===pages.length-1;
      const canvas=residentPrintPage(data,page,printHeight,scale,logos,summary,signOff,legend);
      const jpeg=await toBlob(canvas,"image/jpeg",.98);
      images.push({width:canvas.width,height:canvas.height,data:await jpeg.arrayBuffer()});
      canvas.width=1;
    }
    blob=await createPdf(images);
  } else {
    const groups=data.rowGroups||{};
    const pngRows=!summary&&Object.keys(groups).length>1?rows.flatMap((row,index)=>{
      const group=row.record.group;
      return group!==rows[index-1]?.record.group&&groups[group]?
        [{groupHeading:groups[group],height:residentPrint.header},row]:[row];
    }):rows;
    const body=pngRows.length?pngRows.reduce((height,row)=>height+row.height,0):residentPrint.minRow;
    const legend=data.dutyRoles?Object.values(data.dutyRoles):null;
    const height=top+body+margin+(legend?scheduleLegendHeight(legend):0);
    const safeScale=Math.min(scale,32000/height,Math.sqrt(100000000/(height*printWidth)));
    blob=await toBlob(residentPrintPage(data,pngRows,height,safeScale,logos,summary,false,legend),"image/png");
  }
  const url=URL.createObjectURL(blob), link=document.createElement("a");
  link.href=url;link.download=data.filename+(summary?"Summary":"Schedule")+"-"+data.month.id+(data.coded?"-with-codes":"")+"."+format;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
