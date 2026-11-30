import assert from 'node:assert/strict';
import {createScene} from '../dist/mission.js';
import {upperRoutes} from '../dist/upper-routes.js';
for(const level of ['normal','hard']){const start=performance.now(),[fast]=createScene(level,2),fastMs=performance.now()-start;const before=performance.now(),[survey]=createScene(level,2,true),surveyMs=performance.now()-before;assert.deepEqual(upperRoutes(fast.blocks),upperRoutes(survey.blocks));assert.deepEqual(fast.blocks,survey.blocks);assert.deepEqual(fast.parts,survey.parts);assert.deepEqual(fast.lights,survey.lights);assert(fastMs<surveyMs,'fixed plan should avoid placement scan');console.log('UPPER_PLAN_EQUAL '+JSON.stringify({level,fastMs,surveyMs,parts:fast.parts.length,blocks:fast.blocks.length}));}
