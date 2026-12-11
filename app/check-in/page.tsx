import {mirrorStagingEnabled} from "@/lib/mbg02-mirror-staging.mjs"
import {StaffDesk} from "@/components/mbg/staff-desk"
import {headers} from "next/headers"
import {portalEnabled} from "@/lib/mbg02-portal-gates.mjs"
export const dynamic="force-dynamic"
export default async function PortalPage(){
 const enabled=portalEnabled(process.env,(await headers()).get("host"),"staff")
 if(mirrorStagingEnabled(process.env))return <StaffDesk demo={true} enabled={true}/>
 return <StaffDesk demo={false} enabled={enabled}/>
}
