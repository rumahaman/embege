import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseEventMaster,fallbackEvents} from "../../lib/mbg02-event-master.ts";
import {publicEventFallbacks} from "../../lib/mbg02-seo.mjs";
const snapshot=()=>({success:true,test_only:false,events:publicEventFallbacks()});
test("master parser preserves city order and correct production environment",()=>{
 const data=snapshot();data.events.reverse();
 assert.deepEqual(parseEventMaster(data,false).map(e=>e.code),fallbackEvents.map(e=>e.code));
 assert.throws(()=>parseEventMaster({...data,test_only:true},false));
 assert.throws(()=>parseEventMaster(data,true));
});
test("master parser fails closed on duplicate, missing, null and unknown cities",()=>{
 const a=snapshot();a.events[1]=a.events[0];assert.throws(()=>parseEventMaster(a,false));
 const b=snapshot();b.events.pop();assert.throws(()=>parseEventMaster(b,false));
 const c=snapshot();c.events[0]=null;assert.throws(()=>parseEventMaster(c,false));
 const d=snapshot();d.events[0].city_code="ZZZ";assert.throws(()=>parseEventMaster(d,false));
});
test("live venue update is parsed and invalid Maps URL excluded",()=>{
 const data=snapshot();const r=data.events.find(e=>e.city_code==="MDN");r.venue_name="Synthetic venue";r.venue_address="Synthetic location";r.registration_status="OPEN";r.maps_url="javascript:alert(1)";
 const mdn=parseEventMaster(data,false).find(e=>e.code==="MDN");assert.equal(mdn.venue,"Synthetic venue");assert.equal(mdn.address,"Synthetic location");assert.equal(mdn.status,"OPEN");assert.equal(mdn.mapsUrl,"");
});
test("background refresh is paused during reservation and when document is hidden",()=>{
 const ui=readFileSync(new URL("../../components/mbg/period02-home.tsx",import.meta.url),"utf8");
 assert.match(ui,/if\(dialogOpen\)return/);
 assert.match(ui,/if\(!document.hidden\)setMasterReload/);
 assert.match(ui,/setInterval\(refresh,60000\)/);
 assert.match(ui,/parseEventMaster\(data,demo\)/);
});
