import test from 'node:test';
import assert from 'node:assert/strict';
import {RefererRules} from '../extension/referer.js';

const fakeApi=(tab=7,existing=[])=>{
  const calls=[];let rules=[...existing];
  return {calls,rules:()=>rules,api:{runtime:{id:'ext'},tabs:{getCurrent:async()=>tab===null?undefined:{id:tab}},
    declarativeNetRequest:{getSessionRules:async()=>rules,updateSessionRules:async o=>{calls.push(o);rules=rules.filter(r=>!(o.removeRuleIds||[]).includes(r.id)).concat(o.addRules||[]);}}}};
};

test('one Referer rule per file host, limited to the panel tab, set to the page origin',async()=>{
  const f=fakeApi();const r=new RefererRules(f.api);
  assert.equal(await r.ensure('https://files.example/a/1.jpg?s=x','https://images.example/img/abc'),true);
  assert.equal(await r.ensure('https://files.example/a/2.jpg','https://images.example/img/def'),true);
  const [rule]=f.rules();
  assert.equal(f.rules().length,1,'same host and origin reuse the rule');
  assert.deepEqual(rule.condition,{requestDomains:['files.example'],resourceTypes:['xmlhttprequest','image'],tabIds:[7]});
  assert.deepEqual(rule.action,{type:'modifyHeaders',requestHeaders:[{header:'Referer',operation:'set',value:'https://images.example/'}]});
  await r.ensure('https://files.example/a/3.jpg','https://forum.example/threads/x/');
  assert.equal(f.rules().length,1,'a new page origin replaces the rule for that host');
  assert.equal(f.rules()[0].action.requestHeaders[0].value,'https://forum.example/');
  await r.ensure('https://thumbs.example/t.jpg','https://forum.example/threads/x/');
  assert.equal(f.rules().length,2);
});

test('rules from an earlier panel in the same tab are cleared; other tabs are left alone',async()=>{
  const f=fakeApi(7,[{id:8001},{id:8999},{id:9001},{id:3}]);const r=new RefererRules(f.api);
  await r.ensure('https://files.example/1.jpg','https://images.example/img/a');
  assert.deepEqual(f.rules().map(x=>x.id).sort((a,b)=>a-b),[3,8001,9001]);
});

test('non-HTTPS or credentialed addresses and a missing API change nothing',async()=>{
  const f=fakeApi();const r=new RefererRules(f.api);
  assert.equal(await r.ensure('http://files.example/1.jpg','https://images.example/'),false);
  assert.equal(await r.ensure('https://u:p@files.example/1.jpg','https://images.example/'),false);
  assert.equal(await r.ensure('https://files.example/1.jpg','javascript:alert(1)'),false);
  assert.equal(f.calls.length,0);
  assert.equal(await new RefererRules({}).ensure('https://files.example/1.jpg','https://images.example/'),false);
});

test('rule IDs stay within 32-bit integers for the large tab IDs browsers hand out',async()=>{
  const f=fakeApi(1017123091);const r=new RefererRules(f.api);
  assert.equal(await r.ensure('https://files.example/1.jpg','https://images.example/img/a'),true);
  const [rule]=f.rules();
  assert.ok(Number.isInteger(rule.id)&&rule.id>=1&&rule.id<=2147483647,`rule id ${rule.id}`);
  assert.deepEqual(rule.condition.tabIds,[1017123091]);
});
