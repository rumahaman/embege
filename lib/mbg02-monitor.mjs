/** @param {Record<string,number>} internal @param {Record<string,number>} external @param {boolean} hourly */
export function series(internal,external,hourly) {
  const buckets=new Map()
  for(const [source,values] of [internal,external].entries()){
    for(const [key,n] of Object.entries(values)){
      if(!/^\d{4}-\d{2}-\d{2} \d{2}$/.test(key)||!Number.isSafeInteger(n)||n<0)continue
      const label=hourly?key:key.slice(0,10)
      const row=buckets.get(label)||[0,0]
      row[source]+=n
      buckets.set(label,row)
    }
  }
  return [...buckets.keys()].sort().reverse().map(key=>{
    const [internalCount,externalCount]=buckets.get(key)
    return {key,local:Number(internalCount),venue:Number(externalCount),total:Number(internalCount)+Number(externalCount)}
  })
}
/** @param {{failed:boolean,synced_at:string|null,responses:number|null}|null} snapshot @param {number} now */
export function venueStatus(snapshot,now) {
  if(!snapshot?.synced_at || !Number.isInteger(snapshot.responses) || !Number.isFinite(Date.parse(snapshot.synced_at)))return "Belum tersedia"
  if(snapshot.failed)return "Sinkronisasi gagal · data terakhir"
  const stop=Date.parse("2026-12-20T00:00:00+07:00")
  if(now>=stop)return Date.parse(snapshot.synced_at)>=stop-600000?"Arsip tur":"Arsip belum terverifikasi"
  if(now-Date.parse(snapshot.synced_at)>=900000)return "Data lebih dari 15 menit"
  return "Tersinkron"
}
/** @param {{failed:number,oldest_seconds:number,overdue:number}} m */
export function mailLevel(m) {
  return m.failed>0||m.oldest_seconds>=3600?"Segera periksa":m.overdue>0||m.oldest_seconds>=300?"Terlambat":"Normal"
}
