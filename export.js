
"use strict";
const printWidth=960, printHeight=960*210/297, margin=22, titleHeight=91;
const scheduleBaselineHeight=16;
const weekdaysHeight=20, dayHeight=17, entryHeight=13, summaryRow=17;
const cellWidth=(printWidth-2*margin)/7;
function printedAtPht() {
  return new Intl.DateTimeFormat("en-PH",{
    dateStyle:"medium",timeStyle:"medium",timeZone:"Asia/Manila"
  }).format(new Date())+" PHT";
}
function drawScheduleFooter(ctx,height,printedAt) {
  if(!printedAt) return;
  ctx.save();
  ctx.font="9px Arial";
  ctx.fillStyle="#4d6259";
  ctx.textAlign="left";
  ctx.textBaseline="middle";
  ctx.fillText("This is system generated · Printed "+printedAt,margin,height-10);
  ctx.restore();
}
function imageAsset(url) {
  const image=new Image();
  image.src=url;
  return image.decode().then(()=>image);
}
function weekRows(grid,days,limit) {
  const rows=[];
  for(let i=0;i<grid.length;i+=7) {
    const dates=grid.slice(i,i+7);
    const depth=Math.max(3,...dates.map(date=>days.get(date)?.length||0));
    for(let offset=0;offset<depth;offset+=limit) {
      rows.push({dates,offset,count:Math.min(depth-offset,limit)});
    }
  }
  return rows;
}
const weekHeight=row=>dayHeight+row.count*entryHeight;
function calendarPages(grid,days,reserve=0) {
  const pages=[{weeks:[],rows:[],summary:false}];
  const capacity=printHeight-titleHeight-scheduleBaselineHeight-margin-reserve;
  const maxEntries=Math.floor((capacity-weekdaysHeight-dayHeight)/entryHeight);
  let page=pages[0], used=weekdaysHeight;
  function nextCalendarPage() {
    page={weeks:[],rows:[],summary:false};
    pages.push(page);
    used=weekdaysHeight;
  }
  for(const week of weekRows(grid,days,Infinity)) {
    const wholeWeekFits=week.count<=maxEntries;
    if(wholeWeekFits&&used+weekHeight(week)>capacity) nextCalendarPage();
    let offset=0;
    while(offset<week.count) {
      const space=Math.floor((capacity-used-dayHeight)/entryHeight);
      if(space<1) {nextCalendarPage();continue;}
      const count=Math.min(week.count-offset,space);
      const segment={dates:week.dates,offset,count};
      page.weeks.push(segment);
      used+=weekHeight(segment);
      offset+=count;
    }
  }
  return pages;
}
function summaryPages(rows) {
  const capacity=Math.floor((printHeight-titleHeight-margin-summaryRow)/summaryRow);
  const pages=[];
  for(let offset=0;offset<Math.max(rows.length,1);offset+=capacity) {
    pages.push({weeks:[],rows:rows.slice(offset,offset+capacity),summary:true});
  }
  return pages;
}
function drawExportHeading(ctx,logos,month,module,summary) {
  const mid=printWidth/2;
  ctx.drawImage(logos[0],mid-204,15,60,60);
  ctx.drawImage(logos[1],mid+144,15,60,60);
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.fillStyle="#151b19";
  ctx.font="700 12px Arial";
  ctx.fillText(hospital,mid,23,278);
  ctx.font="700 14px Arial";
  ctx.fillText(summary?"MONTHLY SUMMARY OF DUTY HOURS":"SCHEDULE OF DUTIES",mid,40,278);
  ctx.font="12px Arial";
  ctx.fillText(monthLabel(month).toUpperCase(),mid,56);
  ctx.font="700 11px Arial";
  ctx.fillText(module,mid,72);
}
const scheduleLegendColumns=4;
const exportCodes={A8:"14",A:"22",P:"23",N:"24",A12:"33",P12:"34",A16:"27",P16:"32",X:"1"};
const printedCode=(code,coded)=>coded?(exportCodes[code]??code):code;
function codedLegend(used,definitions) {
  return schedulePdfLegend([...Object.keys(exportCodes),"A24","OB",...used],definitions)
    .map(entry=>{
      const [code,...label]=entry.label.split(" = ");
      if(code==="A8") return {label:"14 = 8 AM – 5 PM"};
      return Object.hasOwn(exportCodes,code)?{label:exportCodes[code]+" = "+label.join(" = ")}:entry;
    });
}
function schedulePdfLegend(used,definitions=codeList) {
  const shifts=new Map(definitions.map(shift=>[shift.code,shift]));
  const defaults=new Map(codes.map(shift=>[shift.code,shift]));
  const entries=[{label:"Blue = Holiday",color:scheduleDateColors.holiday},
    {label:"Yellow = Weekend",color:scheduleDateColors.weekend}];
  for(const code of [...new Set(["A","L","X",...used.filter(Boolean)])].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))) {
    const shift=shifts.get(code)||defaults.get(code);
    const description=code==="X"?"Off duty":shift?.start&&shift?.end?
      timeLabel(shift.start)+" – "+timeLabel(shift.end)+(shift.next?" (next day)":""):
      shift?.description||(code==="L"?"Leave":"Schedule code");
    entries.push({label:code+" = "+description});
  }
  return entries;
}
const scheduleLegendHeight=legend=>20+Math.ceil(legend.length/scheduleLegendColumns)*14;
function drawSchedulePdfLegend(ctx,legend,y) {
  ctx.save();
  ctx.textAlign="left";ctx.textBaseline="middle";ctx.fillStyle="#151b19";
  ctx.font="bold 10px Arial";ctx.fillText("LEGEND",margin,y+11);
  ctx.font="10px Arial";
  const width=(printWidth-2*margin)/scheduleLegendColumns;
  legend.forEach(({label,color},i)=>{
    let x=margin+i%scheduleLegendColumns*width;
    const lineY=y+24+Math.floor(i/scheduleLegendColumns)*14;
    if(color) {ctx.fillStyle=color;ctx.fillRect(x,lineY-4,9,8);x+=14;}
    ctx.fillStyle="#151b19";ctx.fillText(label,x,lineY,width-18);
  });
  ctx.restore();
  return y+scheduleLegendHeight(legend);
}
function renderPage(month,days,page,logos,height,scale) {
  const canvas=document.createElement("canvas");
  canvas.width=Math.round(printWidth*scale);
  canvas.height=Math.ceil(height*scale);
  const ctx=canvas.getContext("2d",{alpha:false});
  ctx.scale(scale,scale);
  ctx.fillStyle="#fff";ctx.fillRect(0,0,printWidth,height+1);
  function text(value,x,y,{size=11,bold=false,align="left",width=Infinity,color="#151b19"}={}) {
    ctx.font=(bold?"700 ":"")+size+"px Arial";
    const measured=ctx.measureText(String(value)).width;
    if(measured>width) ctx.font=(bold?"700 ":"")+(size*width/measured)+"px Arial";
    ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline="middle";
    ctx.fillText(String(value),x,y);
  }
  function box(x,y,w,h,fill) {
    if(fill) {ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);}
    ctx.strokeStyle="#26332d";ctx.lineWidth=.55;ctx.strokeRect(x,y,w,h);
  }
  drawExportHeading(ctx,logos,month,"MEDICAL SPECIALISTS",page.summary);
  let y=titleHeight;
  if(page.weeks.length) {
    text(workingDaysHeading(scheduleWorkingDays(month)),printWidth/2,y+2,{size:10,bold:true,align:"center"});
    y+=scheduleBaselineHeight;
    weekdays.forEach((day,i)=>{
      const x=margin+i*cellWidth;
      box(x,y,cellWidth,weekdaysHeight,"#edf2ed");
      text(day.toUpperCase(),x+cellWidth/2,y+weekdaysHeight/2,{size:10,bold:true,align:"center"});
    });
    y+=weekdaysHeight;
    for(const week of page.weeks) {
      week.dates.forEach((date,i)=>{
        const x=margin+i*cellWidth;
        const rows=(days.get(date)||[]).slice(week.offset,week.offset+week.count);
        if(date&&(!week.offset||rows.some(Boolean))) {
          const mark=dateMark(date);
          if(mark) {ctx.fillStyle=mark.fill;ctx.fillRect(x,y,cellWidth,dayHeight);}
          text(Number(date.slice(-2))+(week.offset?" (continued)":""),x+4,y+8,{bold:true});
          rows.forEach((entry,j)=>{
            if(!entry) return;
            const top=y+dayHeight+j*entryHeight;
            ctx.fillStyle=specMap.get(entry.specialtyId)?.color||"#eee";
            ctx.fillRect(x,top,cellWidth,entryHeight);
            text("Dr. "+displayName(docMap.get(entry.doctorId)),x+3,top+6.5,{size:9,width:65});
            text(entry.specialtyId,x+88,top+6.5,{size:9,width:32,align:"center"});
            text(printedCode(codeMap.get(entry.codeId)?.code||"",page.coded),x+cellWidth-4,top+6.5,{size:9,width:22,align:"right",bold:true,color:codeMap.get(entry.codeId)?.code==="X"?"#8c9a92":undefined});
          });
        }
        box(x,y,cellWidth,weekHeight(week));
      });
      y+=weekHeight(week);
    }
  }
  if(page.summary) {
    const totalWidth=printWidth-2*margin;
    const widths=monthlySummaryWidths;
    function summaryLine(values,header) {
      let x=margin;
      values.forEach((value,i)=>{
        box(x,y,widths[i],summaryRow,header?"#edf2ed":null);
        const centered=monthlySummaryNumeric(i);
        text(value,x+(centered?widths[i]/2:6),y+summaryRow/2,{size:10,bold:header,width:widths[i]-12,align:centered?"center":"left"});
        x+=widths[i];
      });
      y+=summaryRow;
    }
    summaryLine(summaryHeaders,true);
    if(page.rows.length) for(const row of page.rows) summaryLine(row,false);
    else {
      box(margin,y,totalWidth,summaryRow);
      text("No assignments to summarize.",margin+6,y+summaryRow/2,{size:10});
    }
  }
  if(page.legend) y=drawSchedulePdfLegend(ctx,page.legend,y);
  if(page.signOff) {
    const columnWidth=(printWidth-2*margin)/3;
    for(const [role,name,position,index] of page.signOff) {
      const left=margin+index*columnWidth+8;
      text(role,left,y+17);
      text(name,left,y+55,{width:columnWidth-17});
      text(position,left,y+69,{size:10,width:columnWidth-17});
    }
  }
  drawScheduleFooter(ctx,height,page.printedAt);
  return canvas;
}
const toBlob=(canvas,type,quality)=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Could not render export.")),type,quality));
async function createPdf(images) {
  // A4 landscape, in typographic points. Each page uses an independent 300 dpi layout.
  const enc=new TextEncoder(), chunks=[], offsets=[0];
  let bytes=0;
  function append(value) {
    const part=typeof value==="string"?enc.encode(value):value;
    chunks.push(part); bytes+=part.byteLength;
  }
  function object(id,contents,stream) {
    offsets[id]=bytes;
    append(id+" 0 obj\n"+contents);
    if(stream) {append("\nstream\n");append(stream);append("\nendstream");}
    append("\nendobj\n");
  }
  append("%PDF-1.4\n");
  object(1,"<< /Type /Catalog /Pages 2 0 R >>");
  object(2,"<< /Type /Pages /Count "+images.length+" /Kids ["+images.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
  const width=841.8898,height=595.2756;
  for(const [i,image] of images.entries()){
    const id=3+i*3;
    const stream=enc.encode("q "+width+" 0 0 "+height+" 0 0 cm /Layout Do Q");
    object(id,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+width+" "+height+"] /Resources << /XObject << /Layout "+(id+2)+" 0 R >> >> /Contents "+(id+1)+" 0 R >>");
    object(id+1,"<< /Length "+stream.length+" >>",stream);
    object(id+2,"<< /Type /XObject /Subtype /Image /Width "+image.width+" /Height "+image.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+image.data.byteLength+" >>",image.data);
  }
  const xref=bytes;
  append("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
  for(const offset of offsets.slice(1)) append(String(offset).padStart(10,"0")+" 00000 n \n");
  append("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  return new Blob(chunks,{type:"application/pdf"});
}
async function exportSchedule(section,format,month,grid,days,totals,coded=false) {
  const logos=await Promise.all([imageAsset("pgas.png"),imageAsset("vgpmh.png")]);
  const scale=3508/printWidth;
  const isSummary=section==="summary";
  const printedAt=printedAtPht();
  const rows=isSummary?totals.map((row,i)=>[i+1,...row]):[];
  let blob;
  if(format==="pdf") {
    const images=[];
    const signOff=isSummary?[]:await pdfSignatories("specialist");
    const legend=isSummary?null:(coded?codedLegend:schedulePdfLegend)([...days.values()].flat().map(entry=>codeMap.get(entry?.codeId)?.code));
    const pages=isSummary?summaryPages(rows):calendarPages(grid,days,scheduleLegendHeight(legend)+(signOff.length?signOffHeight:0));
    if(legend) for(const page of pages) Object.assign(page,{legend,coded});
    if(signOff.length) pages[pages.length-1].signOff=signOff;
    for(const page of pages) {
      const canvas=renderPage(month,days,{...page,printedAt},logos,printHeight,scale);
      const jpeg=await toBlob(canvas,"image/jpeg",.98);
      images.push({data:await jpeg.arrayBuffer(),width:canvas.width,height:canvas.height});
      canvas.width=1;
    }
    blob=await createPdf(images);
  } else {
    const weeks=isSummary?[]:weekRows(grid,days,Infinity);
    const bodyHeight=isSummary?summaryRow*(1+Math.max(rows.length,1)):
      scheduleBaselineHeight+weekdaysHeight+weeks.reduce((sum,week)=>sum+weekHeight(week),0);
    const height=titleHeight+bodyHeight+margin;
    const safeScale=Math.min(scale,32000/height,Math.sqrt(100000000/(height*printWidth)));
    blob=await toBlob(renderPage(month,days,{weeks,rows,summary:isSummary,printedAt},logos,height,safeScale),"image/png");
  }
  const url=URL.createObjectURL(blob), link=document.createElement("a");
  const name=isSummary?"VGPMH-Duty-Summary-":"VGPMH-Duty-Schedule-";
  link.href=url;link.download=name+month.id+(coded?"-with-codes":"")+"."+format;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

