"use strict";
const otSpreadsheetNamespace="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const otOfficeRelationships="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const otPackageRelationships="http://schemas.openxmlformats.org/package/2006/relationships";
const otFormInstructions=[
  "Instruction:",
  "1. Form No. 1 should be accomplished in three (3) copies (1-PHRMO,1-Requesting Office, 1-to be attached in the compensation claim)",
  "2. All Request for Overtime shall be approved prior to actual service, unless deemed meritorious (Memorandum dated June 11, 2008)",
  "3. Approved Form No. 1. (Request for Overtime) shall be attached to the overtime claim (monetary or CTO)"
].join("\n");
const otXml=value=>String(value).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
function overtimeSheet(date,employees) {
  const rows=[];
  const makeRow=(number,values=[],styles=[],height=15)=>{
    rows.push('<row r="'+number+'" ht="'+height+'" customHeight="1">'+values.map((value,index)=>{
      const cell=String.fromCharCode(68+index)+number;
      return '<c r="'+cell+'" s="'+(styles[index]||0)+'" t="inlineStr"><is><t xml:space="preserve">'+otXml(value)+'</t></is></c>';
    }).join("")+'</row>');
  };
  makeRow(1,["","","","","","Overtime Form No. 1\nRevised 2016"],[0,0,0,0,0,8],29);
  makeRow(2,["Republic of the Philippines"],[22]);
  makeRow(3,["PROVINCE OF AGUSAN DEL SUR"],[23]);
  makeRow(4,["Gov. D.O.P. Government Center, Prosperidad, Agusan del Sur"],[22]);
  makeRow(6,["REQUEST FOR AUTHORITY TO RENDER OVERTIME PAY"],[24],18.5);
  makeRow(8,["OFFICE","VALENTINA GALIDO PLAZA MEMORIAL HOSPITAL"],[0,2]);
  makeRow(9,["DIVISION/ UNIT","ADMIN / NURSING / ANCILLARY / MEDICAL SERVICES"],[0,2]);
  makeRow(10,["DATE",monthLabel(date).toUpperCase()],[0,3]);
  makeRow(12,["NAME","POSITION/ DESIGNATION","SPECIFIC PERIOD OF OVERTIME","REMUNERATION FOR OVERTIME SERVICES","PURPOSE","EXPECTED OUTPUT"],[25,25,19,19,19,25],29);
  makeRow(13,["","","(Date & Time Reference)","(CTO/Overtime Pay)","(State the reason why there’s a need for overtime)",""],[25,25,11,11,11,25],16);
  employees.forEach((person,i)=>makeRow(14+i,[person.name,person.designation,overtimePeriod(person),"OVERTIME PAY","Excess Duty & Augment of Personnel",person.output],
    [13,6,7,6,14,14],Math.max(31,overtimePeriod(person).split("\n").reduce((lines,line)=>lines+Math.max(1,Math.ceil(line.length/31)),0)*15+6)));
  const footer=15+employees.length;
  makeRow(footer,["Requested by:","","Recommending Approval:","","Approved:",""],[10,0,10,0,17,0],54.75);
  makeRow(footer+1,["","CLARYN C. ELORDE, MPA, FPCHA, PhD","","MARIA VIRGINIA FUENTES-ABACAJEN, MD","",""],[0,18,0,18,16,9]);
  makeRow(footer+2,["","Division/ Unit Head","","Head of Office","","Provincial Governor / Authorized Representative"],[0,1,0,1,16,20]);
  makeRow(footer+3);
  makeRow(footer+4,[otFormInstructions],[21],66.75);
  const merges=["D2:I2","D3:I3","D4:I4","D6:I6","D12:D13","E12:E13","I12:I13","I"+(footer+2)+":I"+(footer+3),"D"+(footer+4)+":I"+(footer+4)];
  return {lastRow:footer+4,xml:'<worksheet xmlns="'+otSpreadsheetNamespace+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'+
    '<sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>'+
    '<cols><col min="1" max="3" width="2" customWidth="1"/><col min="4" max="9" width="35.453125" customWidth="1"/></cols>'+
    '<sheetData>'+rows.join("")+'</sheetData><mergeCells count="'+merges.length+'">'+merges.map(ref=>'<mergeCell ref="'+ref+'"/>').join("")+'</mergeCells>'+
    '<pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.1" footer="0.1"/>'+
    '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><drawing xmlns:r="'+otOfficeRelationships+'" r:id="rId1"/></worksheet>'};
}
function overtimeZip(files) {
  const encoder=new TextEncoder(),parts=[],directory=[];
  let offset=0, directorySize=0;
  const crcTable=Array.from({length:256},(_,value)=>{
    for(let bit=0;bit<8;bit++) value=(value&1)?(value>>>1)^0xedb88320:value>>>1;
    return value;
  });
  const header=(size,fields)=>{
    const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);
    for(const [position,value,long] of fields) {
      if(long) view.setUint32(position,value,true);
      else view.setUint16(position,value,true);
    }
    return bytes;
  };
  for(const [name,content] of Object.entries(files)) {
    const filename=encoder.encode(name),data=typeof content==="string"?encoder.encode(content):content;
    let crc=0xffffffff;
    for(const byte of data) crc=(crc>>>8)^crcTable[(crc^byte)&255];
    crc=(crc^0xffffffff)>>>0;
    const local=header(30,[[0,0x04034b50,true],[4,20],[12,33],[14,crc,true],[18,data.length,true],[22,data.length,true],[26,filename.length]]);
    const central=header(46,[[0,0x02014b50,true],[4,20],[6,20],[14,33],[16,crc,true],[20,data.length,true],[24,data.length,true],[28,filename.length],[42,offset,true]]);
    parts.push(local,filename,data);
    directory.push(central,filename);
    offset+=local.length+filename.length+data.length;
    directorySize+=central.length+filename.length;
  }
  const count=Object.keys(files).length;
  parts.push(...directory,header(22,[[0,0x06054b50,true],[8,count],[10,count],[12,directorySize,true],[16,offset,true]]));
  return new Blob(parts,{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
async function exportOvertime(date,employees) {
  const [styles,theme,drawing,logo]=await Promise.all(["ot-form-styles.xml","ot-form-theme.xml","ot-form-drawing.xml","ot-form-logo.png"].map(async path=>{
    const response=await fetch(path);
    if(!response.ok) throw Error("The overtime form formatting could not be loaded.");
    return path.endsWith(".png")?new Uint8Array(await response.arrayBuffer()):response.text();
  }));
  const sheet=overtimeSheet(date,employees);
  const relationship=(id,type,target)=>'<Relationship Id="'+id+'" Type="'+otOfficeRelationships+'/'+type+'" Target="'+target+'"/>';
  const blob=overtimeZip({
    "[Content_Types].xml":'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+
      [["/xl/workbook.xml","spreadsheetml.sheet.main"],["/xl/worksheets/sheet1.xml","spreadsheetml.worksheet"],["/xl/styles.xml","spreadsheetml.styles"],["/xl/theme/theme1.xml","theme"],["/xl/drawings/drawing1.xml","drawing"]]
        .map(([part,type])=>'<Override PartName="'+part+'" ContentType="application/vnd.openxmlformats-officedocument.'+type+'+xml"/>').join("")+'</Types>',
    "_rels/.rels":'<Relationships xmlns="'+otPackageRelationships+'">'+relationship("rId1","officeDocument","xl/workbook.xml")+'</Relationships>',
    "xl/workbook.xml":'<workbook xmlns="'+otSpreadsheetNamespace+'" xmlns:r="'+otOfficeRelationships+'"><sheets><sheet name="OT Request" sheetId="1" r:id="rId1"/></sheets><definedNames>'+
      '<definedName name="_xlnm.Print_Area" localSheetId="0">\'OT Request\'!$D$1:$I$'+sheet.lastRow+'</definedName>'+
      '<definedName name="_xlnm.Print_Titles" localSheetId="0">\'OT Request\'!$12:$13</definedName></definedNames></workbook>',
    "xl/_rels/workbook.xml.rels":'<Relationships xmlns="'+otPackageRelationships+'">'+
      relationship("rId1","worksheet","worksheets/sheet1.xml")+relationship("rId2","styles","styles.xml")+relationship("rId3","theme","theme/theme1.xml")+'</Relationships>',
    "xl/styles.xml":styles.replace(/<fonts\b[\s\S]*?<\/fonts>/,fonts=>fonts.replace(/<sz val="[^"]*"\s*\/>/g,'<sz val="12"/>').replace(/<name val="[^"]*"\s*\/>/g,'<name val="Times New Roman"/>').replace(/<scheme[^>]*\/>/g,"")),"xl/theme/theme1.xml":theme,"xl/worksheets/sheet1.xml":sheet.xml,
    "xl/drawings/drawing1.xml":drawing,"xl/media/ot-logo.png":logo,
    "xl/worksheets/_rels/sheet1.xml.rels":'<Relationships xmlns="'+otPackageRelationships+'">'+
      relationship("rId1","drawing","../drawings/drawing1.xml")+'</Relationships>',
    "xl/drawings/_rels/drawing1.xml.rels":'<Relationships xmlns="'+otPackageRelationships+'">'+
      relationship("rId1","image","../media/ot-logo.png")+'</Relationships>'
  });
  const url=URL.createObjectURL(blob),link=document.createElement("a");
  link.href=url;link.download="VGPMH-OT-Request-"+date.id+".xlsx";
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

async function buildOvertimePdf(date,employees,generatedDate) {
  const logo=await imageAsset("ot-form-logo.png");
  const widths=[150,133,190,128,145,170];
  const headers=["NAME","POSITION / DESIGNATION","SPECIFIC PERIOD OF OVERTIME\n(Date & Time Reference)",
    "REMUNERATION FOR OVERTIME SERVICES\n(CTO / Overtime Pay)","PURPOSE","EXPECTED OUTPUT"];
  const pages=[],scale=1.5,lineHeight=16;
  const bodyFont=(12*printWidth/841.8898)+"px \"Times New Roman\", serif";
  let canvas,ctx,y;
  function center(value,top,bold=false) {
    ctx.font=(bold?"bold ":"")+bodyFont;
    ctx.textAlign="center";
    ctx.fillText(value,printWidth/2,top);
    ctx.textAlign="left";
  }
  function wrap(text,width) {
    return text.split("\n").flatMap(paragraph=>{
      const lines=[];
      let line="";
      for(const word of paragraph.split(" ")) {
        if(line&&ctx.measureText(line+" "+word).width>width){lines.push(line);line="";}
        line+=(line?" ":"")+word;
      }
      return [...lines,line];
    });
  }
  function row(values,bold=false) {
    ctx.font=(bold?"bold ":"")+bodyFont;
    const contents=values.map((value,i)=>wrap(value,widths[i]-12));
    const height=Math.max(30,...contents.map(lines=>lines.length*lineHeight+10));
    if(!bold&&y+height>printHeight-margin) {
      nextPage();
      ctx.font=bodyFont;
    }
    let x=margin;
    widths.forEach((width,i)=>{
      if(bold){ctx.fillStyle="#e8e8e8";ctx.fillRect(x,y,width,height);}
      ctx.fillStyle="#18232d";
      ctx.strokeRect(x,y,width,height);
      contents[i].forEach((line,j)=>ctx.fillText(line,x+6,y+6+j*lineHeight,width-12));
      x+=width;
    });
    y+=height;
  }
  function nextPage() {
    canvas=document.createElement("canvas");
    canvas.width=Math.round(printWidth*scale);
    canvas.height=Math.round(printHeight*scale);
    ctx=canvas.getContext("2d");
    ctx.scale(scale,scale);
    ctx.fillStyle="#fff";ctx.fillRect(0,0,printWidth,printHeight);
    ctx.drawImage(logo,margin+95,14,73,66);
    ctx.fillStyle="#18232d";ctx.strokeStyle="#3f4543";ctx.lineWidth=.6;ctx.textBaseline="top";
    ctx.font=bodyFont;ctx.textAlign="right";
    ctx.fillText("Overtime Form No. 1",printWidth-margin,20);
    ctx.fillText("Revised 2016",printWidth-margin,36);
    ctx.textAlign="left";
    center("Republic of the Philippines",24);
    center("PROVINCE OF AGUSAN DEL SUR",39,true);
    center("Gov. D.O.P. Government Center, Prosperidad, Agusan del Sur",56);
    center("REQUEST FOR AUTHORITY TO RENDER OVERTIME PAY",78,true);
    ctx.font=bodyFont;
    ctx.fillText("OFFICE     VALENTINA GALIDO PLAZA MEMORIAL HOSPITAL",margin,103);
    ctx.fillText("DIVISION / UNIT     ADMIN / NURSING / ANCILLARY / MEDICAL SERVICES",margin,119);
    ctx.fillText("DATE     "+monthLabel(date).toUpperCase(),margin,135);
    if(generatedDate) {
      ctx.textAlign="right";
      ctx.fillText("Generated "+generatedDate,printWidth-margin,135);
      ctx.textAlign="left";
    }
    y=155;
    pages.push(canvas);
    row(headers,true);
  }
  nextPage();
  for(const employee of employees) row([employee.name,employee.designation,overtimePeriod(employee),
    "OVERTIME PAY","Excess Duty & Augment of Personnel",employee.output]);
  if(y+168>printHeight-margin) nextPage();
  ctx.font=bodyFont;
  const signatures=[
    ["Requested by:","CLARYN C. ELORDE, MPA, FPCHA, PhD","Division / Unit Head"],
    ["Recommending Approval:","MARIA VIRGINIA FUENTES-ABACAJEN, MD","Head of Office"],
    ["Approved:","","Provincial Governor / Authorized Representative"]
  ];
  signatures.forEach(([role,name,title],i)=>{
    const x=margin+i*305;
    ctx.fillText(role,x,y+17);
    ctx.fillText(name,x,y+49,294);
    ctx.fillText(title,x,y+63,294);
  });
  wrap(otFormInstructions,printWidth-2*margin).forEach((line,index)=>ctx.fillText(line,margin,y+85+index*lineHeight));
  const images=[];
  for(const page of pages){
    const jpeg=await toBlob(page,"image/jpeg",.78);
    images.push({width:page.width,height:page.height,data:await jpeg.arrayBuffer()});
    page.width=1;
  }
  return createPdf(images);
}
