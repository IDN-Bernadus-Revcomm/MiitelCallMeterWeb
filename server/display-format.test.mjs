import {test} from 'node:test';
import assert from 'node:assert/strict';
import {durationMMSS,durationSeconds} from '../src/display-format.ts';

test('CDR durations switch to elapsed hours at sixty minutes',()=>{
  for(const [seconds,expected] of [[0,'00:00'],[3599,'59:59'],[3600,'01:00:00'],[3661,'01:01:01'],['90061','25:01:01'],[null,'—']])assert.equal(durationMMSS(seconds),expected);
});

test('CDR duration filters accept displayed times, zero and open bounds',()=>{
  for(const [value,expected] of [['',''],['  ',''],['0','0'],['00:00','0'],[' 47 ','47'],['03:17','197'],['1:01:01','3661'],['90:00','5400']])
    assert.equal(durationSeconds(value),expected);
  for(const n of [0,59,60,3599,3600,86400])assert.equal(durationSeconds(durationMMSS(n)),String(n));
  for(const value of ['1:60','01:60:00','-1','1.5','10s','1:2','2147483648'])assert.throws(()=>durationSeconds(value));
});
