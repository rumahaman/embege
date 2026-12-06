/** @param {any} b */
export function parseStaffCreate(b){
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).length!==3||Object.keys(b).some(k=>!["action","cityCode","data"].includes(k))||b.action!=="staff_create"||!["DMK","MDN","SBY","TSK","SKB","BGR"].includes(b.cityCode))return null;
 const d=b.data;
 if(!d||typeof d!=="object"||Array.isArray(d)||Object.keys(d).length!==3||Object.keys(d).some(k=>!["name","email","password"].includes(k))||typeof d.name!=="string"||typeof d.email!=="string"||typeof d.password!=="string")return null;
 const name=d.name.trim(),email=d.email.trim().toLowerCase(),password=d.password;
 if(name.length<2||name.length>100||/[\u0000-\u001f\u007f]/.test(name)||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12||password.length>64||!/^[\x20-\x7e]+$/.test(password)||!/[A-Za-z]/.test(password)||!/[0-9]/.test(password))return null;
 return {action:"staff_create",cityCode:b.cityCode,data:{name,email,password}};
}
