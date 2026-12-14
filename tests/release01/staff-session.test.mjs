import test from "node:test";
import assert from "node:assert/strict";
import {staffCookieMaxAge} from "../../lib/mbg02-staff-session.mjs";
const now=Date.parse("2026-12-14T10:00:00Z");
test("staff cookie matches authorized expiry and is capped at one hour",()=>{
 assert.equal(staffCookieMaxAge("2026-12-14T11:00:00Z",now),3600);
 assert.equal(staffCookieMaxAge("2026-12-14T12:00:00Z",now),3600);
 assert.equal(staffCookieMaxAge("2026-12-14T10:15:00Z",now),900);
 assert.equal(staffCookieMaxAge("2026-12-14T09:59:59Z",now),0);
 assert.equal(staffCookieMaxAge("invalid",now),0);
 assert.equal(staffCookieMaxAge(undefined,now),0);
 assert.equal(staffCookieMaxAge("2026-12-14T10:00:00.900Z",now),0);
 assert.equal(staffCookieMaxAge("2026-12-14T11:00:00Z",NaN),0);
});