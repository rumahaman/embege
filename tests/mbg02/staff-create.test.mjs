import test from "node:test"
import assert from "node:assert/strict"
import {parseStaffCreate} from "../../lib/mbg02-staff-create.mjs"
const fixture={"action":"staff_create","cityCode":"DMK","data":{"name":" Staff Fixture ","email":"FIXTURE@example.com","password":"Fixture-long-123"}}
test("normalizes name and email, retains password",()=>assert.deepEqual(parseStaffCreate(fixture),{action:"staff_create",cityCode:"DMK",data:{name:"Staff Fixture",email:"fixture@example.com",password:"Fixture-long-123"}}))
for(const [n,v] of [["invalid city",{...fixture,cityCode:"XXX"}],["role injection",{...fixture,data:{...fixture.data,role:"admin"}}],["uid injection",{...fixture,userId:"fixture"}],["short password",{...fixture,data:{...fixture.data,password:"abc123"}}],["no number",{...fixture,data:{...fixture.data,password:"longpasswordonly"}}],["bad email",{...fixture,data:{...fixture.data,email:"bad"}}],["empty name",{...fixture,data:{...fixture.data,name:" "}}],["wrong action",{...fixture,action:"login"}]])test(n,()=>assert.equal(parseStaffCreate(v),null))
