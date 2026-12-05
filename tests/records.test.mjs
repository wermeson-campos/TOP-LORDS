import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateOperation} from '../records-core.mjs';
const sample={id:'test-operation-001',domain:'research',key:'tower-test',expectedRevision:0,record:{label:'Fictitious tower',observedOn:'2026-01-01',status:'confirmed',data:{speed:12.5}},source:{entryIds:[],note:'Synthetic fixture; local only'}};
test('canonical records preserve fractional speeds and sort fields',()=>{const r=validateOperation(sample);assert.equal(r.record.data.speed,12.5);assert.deepEqual(Object.keys(r.record),['data','label','observedOn','status'])});
test('rejects missing revisions, invalid dates, unsupported domains, prototype keys and nonfinite values',()=>{
 for(const op of [{...sample,expectedRevision:-1},{...sample,domain:'admin'},{...sample,record:{...sample.record,observedOn:'2026-02-30'}},{...sample,record:{...sample.record,data:{speed:Infinity}}},{...sample,record:{...sample.record,data:JSON.parse('{"__proto__":{"bad":true}}')}}])assert.throws(()=>validateOperation(op));
});
