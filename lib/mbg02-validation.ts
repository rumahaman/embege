import {validHandle} from "./mbg02-instagram.mjs"
export type ReservationFields = { name: string; whatsapp: string; instagram: string; email: string }
export type ReservationErrors = Partial<Record<keyof ReservationFields, string>>
export function validate(fields: ReservationFields) {
  const name=fields.name.trim().replace(/\s+/g," ");
  let whatsapp=fields.whatsapp.trim().replace(/[\s().-]/g,"");
  if(whatsapp.startsWith("+")) whatsapp=whatsapp.slice(1);
  if(whatsapp.startsWith("08")) whatsapp="62"+whatsapp.slice(1);
  const instagram=fields.instagram.trim().replace(/^@/,"").toLowerCase();
  const email=fields.email.trim().toLowerCase();
  const errors: ReservationErrors={};
  if(name.length<2||fields.name.length>150||/[\u0000-\u001f\u007f]/.test(fields.name)) errors.name="Isi nama 2–150 karakter.";
  if(fields.whatsapp.length>32||!/^[+0-9(). -]+$/.test(fields.whatsapp)||!/^628[0-9]{7,12}$/.test(whatsapp)) errors.whatsapp="Gunakan nomor Indonesia yang valid (08 atau +628).";
  if(!instagram) errors.instagram="Username Instagram wajib diisi.";
  else if(fields.instagram.length>31||/[\u0000-\u001f\u007f]/.test(fields.instagram)||!validHandle(instagram)) errors.instagram="Masukkan username Instagram maksimal 30 karakter tanpa spasi atau tautan.";
  if(fields.email.length>254||/[\u0000-\u001f\u007f]/.test(fields.email)||(email&&!/^[-a-zA-Z0-9.!#$%&\x27*+/=?^_`{|}~]+@[a-zA-Z0-9.-]+\.[a-zA-Z0-9-]+$/.test(email))) errors.email="Format email belum valid.";
  return {values:{name,whatsapp,instagram,email},errors};
}
