/** @param {any} b */
export function parseOps(b){
 if(!b||typeof b!=="object"||Array.isArray(b)||b.action!=="ops"||Object.keys(b).some(k=>!["action","cityCode","data"].includes(k))||!b.data||typeof b.data!=="object"||Array.isArray(b.data))return null;
 const {operation,...d}=b.data;
 const spec={
 snapshot:{required:[],optional:["history_city","history_page","after_number"],scoped:false},
 inventory_add:{required:["name","quantity"],optional:["pic"],scoped:false},
 inventory_check:{required:["id","quantity","phase","condition"],optional:["note"],scoped:true},
 merch_add:{required:["name","quantity","price"],optional:["variant"],scoped:false},
 merch_sale:{required:["id","quantity","payment","request_id"],optional:[],scoped:true},
 incident_add:{required:["name","note","severity","pic"],optional:[],scoped:true},
 incident_update:{required:["id","status"],optional:["note"],scoped:true},
 report_save:{required:[],optional:["note"],scoped:true},
 staff_edit:{required:["id","name"],optional:[],scoped:true},
 staff_revoke:{required:["id"],optional:[],scoped:true}
 };
 if(typeof operation!=="string"||!Object.hasOwn(spec,operation))return null;
 const rule=spec[operation];
 if(operation==="snapshot"&&Object.keys(d).length){
  if(Object.hasOwn(d,"after_number")){
   if(Object.keys(d).length!==1||typeof d.after_number!=="string"||!/^MBG02-[A-Z]{3}-[0-9]{3,10}$/.test(d.after_number))return null;
  }else if(!["DMK","MDN","SBY","TSK","SKB","BGR"].includes(d.history_city)||typeof d.history_page!=="string"||!/^[0-9]{1,5}$/.test(d.history_page))return null;
 }
 if(operation!=="snapshot"&&!operation.startsWith("staff_"))rule.optional.push("request_id");
 if(rule.scoped?!["DMK","MDN","SBY","TSK","SKB","BGR"].includes(b.cityCode):Object.hasOwn(b,"cityCode"))return null;
 if(Object.keys(d).some(k=>![...rule.required,...rule.optional].includes(k))||rule.required.some(k=>!Object.hasOwn(d,k)))return null;
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 for(const [k,v] of Object.entries(d)){
  if(k==="quantity"||k==="price"){
   if(typeof v!=="string"&&typeof v!=="number")return null;
   if(!/^[0-9]{1,9}$/.test(String(v))||!Number.isSafeInteger(Number(v)))return null;
   const limits=k==="price"?[0,100000000]:operation==="merch_add"?[0,100000]:operation==="inventory_check"?[0,10000]:[1,10000];
   if(Number(v)<limits[0]||Number(v)>limits[1])return null;
  }else{
   if(typeof v!=="string")return null;
   if(k==="id"&&!uuid.test(v))return null;
   if(k==="request_id"&&!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v))return null;
   if(k==="name"&&(v.trim().length<2||v.trim().length>100||/[\u0000-\u001f\u007f]/.test(v)))return null;
   if(k==="pic"&&v.length>100||k==="variant"&&v.length>60||k==="note"&&v.length>1500)return null;
   if(k==="phase"&&!["LOAD_IN","LOAD_OUT"].includes(v)||k==="condition"&&!["OK","DAMAGED","MISSING"].includes(v)||k==="payment"&&!["CASH","QRIS","TRANSFER"].includes(v)||k==="severity"&&!["LOW","MEDIUM","HIGH"].includes(v)||k==="status"&&!["OPEN","IN_PROGRESS","RESOLVED"].includes(v))return null;
  }
 }
 if(operation==="incident_add"&&(!d.note.trim()||!d.pic.trim())||operation==="incident_update"&&d.status==="RESOLVED"&&!d.note?.trim())return null;
 return b;
}
