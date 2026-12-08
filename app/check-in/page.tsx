import {StaffDesk} from "@/components/mbg/staff-desk"
import {headers} from "next/headers"
import {portalEnabled} from "@/lib/mbg02-portal-gates.mjs"
export const dynamic="force-dynamic"
export default async function PortalPage(){
 const enabled=portalEnabled(process.env,(await headers()).get("host"),"staff")
 return <StaffDesk demo={false} enabled={enabled}/>
}
