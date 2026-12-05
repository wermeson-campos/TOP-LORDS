import {test} from 'node:test';
import assert from 'node:assert/strict';
import {legacyEntries,mergeEntries,toLegacy,validateEntry} from '../sync-core.mjs';
test('migration preserves moves, duplicate notes and stable identities across devices',async()=>{
 const original={version:5,moves:[{i:0,q:-2,date:'2026-12-04T12:00:00.000Z'}],notes:['same','same','<script>bad()</script>']};
 const first=await legacyEntries(original),second=await legacyEntries(original);
 assert.deepEqual(first,second);assert.equal(mergeEntries(first,second).length,4);assert.deepEqual(toLegacy(first),original);
});
test('concurrent devices merge without lost updates and retries are idempotent',()=>{
 const a={id:'device-a-123',type:'note',text:'PC'},b={id:'device-b-123',type:'note',text:'iPhone'};
 assert.equal(mergeEntries([a],[b],[a]).length,2);
 assert.throws(()=>mergeEntries([a],[{...a,text:'changed'}]));
});
test('invalid imports fail before mutating any data',async()=>{
 await assert.rejects(legacyEntries({version:5,moves:[{i:99,q:4,date:'bad'}],notes:[]}));
 assert.throws(()=>validateEntry({id:'test-12345',type:'move',i:0,q:Infinity,date:new Date().toISOString()}));
 assert.throws(()=>validateEntry({id:'test-12345',type:'note',text:''}));
});
