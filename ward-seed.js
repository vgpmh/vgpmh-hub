const wardModule="Medical/Surgical Ward";
const wardStationId="medical-surgical";
const wardMonthStore="WardMonthlySchedules",wardRosterStore="WardRoster",wardCellsStore="WardDutyAssignments";
const wardCodes={A:8,A12:12,P12:12,L:0,OB:0,X:0};
const wardCodeLabels={A:"8-hour day duty",A12:"12-hour day duty",P12:"12-hour night duty",L:"Leave · 8 credited hours",OB:"Official Business · 8 credited hours",X:"Off duty"};
const wardGroups={Nurses:"Nurses",NursingAttendants:"Nursing Attendants"};
const wardRosterId=(monthId,staffId)=>monthId+"|"+staffId;
const wardCellId=(date,staffId,module="ward")=>(module==="ward"?"":module+"|")+date+"|"+staffId;
