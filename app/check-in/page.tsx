import {cities} from "@/lib/mbg02-seo.mjs"
import {wibDay} from "@/lib/mbg02-tour-days.mjs"
import {StaffDesk} from "@/components/mbg/staff-desk"
import {headers} from "next/headers"
import {portalEnabled} from "@/lib/mbg02-portal-gates.mjs"
export const dynamic="force-dynamic"
export default async function PortalPage(){
 const enabled=portalEnabled(process.env,(await headers()).get("host"),"staff")
 const today=wibDay()
 const current=cities.find(c=>c.date>=today&&c.code!=="SBY")
 return <StaffDesk demo={false} enabled={enabled} initialCity={current?.code??"BGR"}/>
}
