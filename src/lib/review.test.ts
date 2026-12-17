import {test} from 'node:test';
import assert from 'node:assert/strict';
import {territoryApproved} from '../shared/reviewTerritory.ts';
import {reviewSteps} from './districtFlow.ts';
test('lists require exact state and district with safe normalization',()=>{
  assert(territoryApproved({state:'CA',district:' ABC   Unified School District '}));
  assert(territoryApproved({state:'TX',district:'Abbott ISD'}));
  assert(!territoryApproved({state:'CA',district:'Abbott ISD'}));
  for(const district of ['Calvert ISD','La Pryor Independent School District','Unknown','']) assert(!territoryApproved({state:'TX',district}));
  for(const district of ['Hot Springs Elementary','Washington Unified School District']) assert(!territoryApproved({state:'CA',district}));
  for(const bad of [null,{},'TX',{state:'NY',district:'Abbott ISD'}]) assert(!territoryApproved(bad));
});
test('only drafts on days one, three and five, with no advisor identifiers',()=>{
 const steps=reviewSteps();
 assert.deepEqual(steps.flatMap((s,i)=>s.detail.includes('Appointment Coordinator')?[i]:[]),[1,3,5]);
 assert(!steps.some(s=>s.kind==='Email'||/alberto|crespo|cahill|https?:|@/i.test(s.detail)));
});
