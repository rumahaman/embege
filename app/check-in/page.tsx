import {StaffDesk} from "@/components/mbg/staff-desk"
export const dynamic="force-dynamic"
export default function CheckInPage(){
 const demo=process.env.VERCEL_ENV==="preview"&&process.env.VERCEL_GIT_COMMIT_REF==="development-mbg-002"
 const enabled=demo?process.env.MBG_STAGING_STAFF_ENABLED==="true":process.env.VERCEL_ENV==="production"&&process.env.VERCEL_GIT_COMMIT_REF==="main"&&process.env.MBG_PRODUCTION_STAFF_ENABLED==="true"
 return <StaffDesk demo={demo} enabled={enabled}/>
}
