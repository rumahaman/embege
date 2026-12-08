import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOps} from '../../lib/mbg02-ops-contract.mjs';
const call=(gate,enabled=false,expected=true)=>({action:'ops',data:{operation:'gate_set',gate,enabled,expected}});
test('only four allowlisted boolean controls',()=>{
 for(const g of ['registration_enabled','staff_enabled','email_worker_enabled','sheets_worker_enabled'])assert.ok(parseOps(call(g)));
 for(const g of ['admin_enabled','ots_enabled','privacy_version','__proto__'])assert.equal(parseOps(call(g)),null);
 assert.equal(parseOps(call('registration_enabled','false')),null);
 assert.equal(parseOps({...call('registration_enabled'),cityCode:'DMK'}),null);
 assert.equal(parseOps({...call('registration_enabled'),data:{...call('registration_enabled').data,extra:true}}),null);
 assert.equal(parseOps({action:'ops',data:{operation:'gate_set',gate:'registration_enabled',enabled:true}}),null);
});