import {mirrorStagingEnabled} from "@/lib/mbg02-mirror-staging.mjs"
import {AdminDesk} from "@/components/mbg/admin-desk"
import {headers} from "next/headers"
import {portalEnabled} from "@/lib/mbg02-portal-gates.mjs"
export const dynamic="force-dynamic"
export default async function PortalPage(){
 const enabled=portalEnabled(process.env,(await headers()).get("host"),"admin")
 if(mirrorStagingEnabled(process.env))return <AdminDesk demo={true} enabled={true} participantControls={true} systemControls={true}/>
 return <AdminDesk demo={false} enabled={enabled} participantControls={process.env.MBG_PRODUCTION_PARTICIPANTS_ENABLED==="true"} systemControls={process.env.MBG_PRODUCTION_SYSTEM_CONTROLS_ENABLED==="true"}/>
}
