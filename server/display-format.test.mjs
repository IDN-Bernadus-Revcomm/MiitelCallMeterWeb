import {test} from 'node:test';
import assert from 'node:assert/strict';
import {durationMMSS} from '../src/display-format.ts';

test('CDR durations switch to elapsed hours at sixty minutes',()=>{
  for(const [seconds,expected] of [[0,'00:00'],[3599,'59:59'],[3600,'01:00:00'],[3661,'01:01:01'],['90061','25:01:01'],[null,'—']])assert.equal(durationMMSS(seconds),expected);
});
