/** @param {any} b */
export function parseParticipant(b){
 if(!b||b.action!=="participant"||Object.keys(b).length!==2||!b.data||typeof b.data!=="object"||Array.isArray(b.data))return null;
 const d=b.data,op=d.operation;
 const spec={search:["operation","query","city","page"],export:["operation","query","city","page"],detail:["operation","code"],correct:["operation","code","revision","reason","name","phone","email","instagram"],cancel:["operation","code","revision","reason"],restore:["operation","code","revision","reason"],checkin:["operation","code","revision","reason","proof","sajak","stamp"],undo_checkin:["operation","code","revision","reason"]};
 if(typeof op!=="string"||!Object.hasOwn(spec,op)||Object.keys(d).length!==spec[op].length||spec[op].some(k=>!Object.hasOwn(d,k)))return null;
 if(op==="search"||op==="export")return typeof d.query==="string"&&d.query.length<=100&&!/[\x00-\x1f\x7f]/.test(d.query)&&["ALL","DMK","MDN","TSK","SKB","BGR"].includes(d.city)&&Number.isInteger(d.page)&&d.page>=0&&d.page<=100?b:null;
 if(typeof d.code!=="string"||!/^MBG02-(DMK|MDN|TSK|SKB|BGR)-[0-9]{3,}$/.test(d.code))return null;
 if(op==="detail")return b;
 if(typeof d.revision!=="string"||! /^[a-f0-9]{32}$/.test(d.revision)||!["INPUT_ERROR","DUPLICATE","PARTICIPANT_REQUEST","STAFF_ERROR","OTHER"].includes(d.reason))return null;
 if(op==="correct"&&(typeof d.name!=="string"||d.name.trim().length<2||d.name.length>150||/[\x00-\x1f\x7f]/.test(d.name)||typeof d.phone!=="string"||!/^628[0-9]{7,12}$/.test(d.phone)||typeof d.email!=="string"||d.email.length>254||(d.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email))||typeof d.instagram!=="string"||!/^([a-z0-9._]{1,30})?$/.test(d.instagram)))return null;
 if(op==="checkin"&&(!["EMAIL","SCREENSHOT","LOOKUP"].includes(d.proof)||d.sajak!==true||d.stamp!==true))return null;
 return b;
}