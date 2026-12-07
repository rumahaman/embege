import {AdminDesk} from "@/components/mbg/admin-desk"
export const dynamic="force-dynamic"
export default function AdminPage(){
 const demo=process.env.VERCEL_ENV==="preview"&&process.env.VERCEL_GIT_COMMIT_REF==="development-mbg-002"
 const enabled=demo?process.env.MBG_STAGING_STAFF_ENABLED==="true":process.env.VERCEL_ENV==="production"&&process.env.VERCEL_GIT_COMMIT_REF==="main"&&process.env.MBG_PRODUCTION_ADMIN_ENABLED==="true"
 return <AdminDesk demo={demo} enabled={enabled}/>
}
