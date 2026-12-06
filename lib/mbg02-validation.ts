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
  if(name.length<2||name.length>150||/[\u0000-\u001f\u007f]/.test(name)) errors.name="Isi nama 2–150 karakter.";
  if(!/^628[0-9]{7,12}$/.test(whatsapp)) errors.whatsapp="Gunakan nomor Indonesia yang valid (08 atau +628).";
  if(instagram&&!/^[a-z0-9._]{1,30}$/.test(instagram)) errors.instagram="Gunakan username Instagram, bukan tautan.";
  if(email&&(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) errors.email="Format email belum valid.";
  return {values:{name,whatsapp,instagram,email},errors};
}
