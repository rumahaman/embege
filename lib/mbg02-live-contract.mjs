/** @param {any} b */
export function parseLive(b){
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).length!==2||!["live","staff_reset"].includes(b.action)||!b.data||typeof b.data!=="object"||Array.isArray(b.data))return null;
 const d=b.data,keys=Object.keys(d);
 if(b.action==="staff_reset"){
  if(keys.length!==3||!["id","password","confirmed"].every(k=>Object.hasOwn(d,k))||typeof d.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d.id)||d.confirmed!==true||typeof d.password!=="string"||d.password.length<12||d.password.length>64||!/^[\x20-\x7e]+$/.test(d.password)||!/[A-Za-z]/.test(d.password)||!/[0-9]/.test(d.password))return null;
  return b;
 }
 const op=d.operation;
 if(op==="feed")return keys.length===1?b:null;
 if(!["detail","correct","cancel","restore","soft_delete","purge","undo_checkin"].includes(op)||typeof d.code!=="string"||!/^MBG02TEST-(DMK|MDN|SBY|TSK|SKB|BGR)-[0-9]{3,}$/.test(d.code))return null;
 if(op==="detail")return keys.length===2?b:null;
 const allowed=["operation","code","revision","reason",...(op==="correct"?["name","whatsapp","email","instagram"]:op==="purge"?["confirm"]:[])];
 if(keys.length!==allowed.length||keys.some(k=>!allowed.includes(k))||typeof d.revision!=="string"||!/^[a-f0-9]{32}$/.test(d.revision)||!["DUPLICATE","INPUT_ERROR","PARTICIPANT_REQUEST","STAFF_ERROR","TEST_CLEANUP","OTHER"].includes(d.reason))return null;
 if(op==="purge"&&d.confirm!==d.code)return null;
 if(op==="correct"&&(typeof d.name!=="string"||!/^Peserta Demo( [A-Za-z0-9_-]{1,40})?$/.test(d.name.trim())||d.whatsapp!=="6280000000000"||typeof d.email!=="string"||(d.email!==""&&!/^[a-z0-9._+-]{1,60}@example\.com$/.test(d.email))||typeof d.instagram!=="string"||(d.instagram!==""&&!/^demo[._a-z0-9]{1,25}$/.test(d.instagram))))return null;
 return b;
}
