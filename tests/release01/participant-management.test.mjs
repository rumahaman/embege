import test from "node:test";
import assert from "node:assert/strict";
import {parseParticipant} from "../../lib/mbg02-participant-contract.mjs";
const call=d=>({action:"participant",data:d});
test("participant contract restricts search and mutations",()=>{
 assert.ok(parseParticipant(call({operation:"search",query:"",city:"ALL",page:0})));
 assert.equal(parseParticipant(call({operation:"search",query:"",city:"SBY",page:0})),null);
 const b={operation:"checkin",code:"MBG02-DMK-001",revision:"a".repeat(32),reason:"STAFF_ERROR",proof:"LOOKUP",sajak:true,stamp:true};
 assert.ok(parseParticipant(call(b)));
 assert.equal(parseParticipant(call({...b,stamp:false})),null);
 assert.equal(parseParticipant(call({...b,admin:true})),null);
 assert.equal(parseParticipant(call({...b,operation:"purge"})),null);
});