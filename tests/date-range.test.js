import assert from 'node:assert/strict';
import test from 'node:test';
import {localDateRange} from '../src/components/date-range.js';

test('local calendar days span the correct elapsed time through DST',()=>{
  const old=process.env.TZ;
  try {
    process.env.TZ='America/New_York';
    const spring=localDateRange('2025-03-09');
    const fall=localDateRange('2025-11-02');
    assert.equal(spring.end-spring.start+1,23*3600000);
    assert.equal(fall.end-fall.start+1,25*3600000);
    assert.throws(()=>localDateRange('2025-03-09','','02:15'),/valid/);
    assert.throws(()=>localDateRange('2025-02-30'),/valid/);
    assert.throws(()=>localDateRange('2025-04-03','2025-04-02'),/ordered/);
    assert.throws(()=>localDateRange('2025-04-03','2025-06-02'),/32 days/);
  } finally {
    if(old===undefined)delete process.env.TZ;
    else process.env.TZ=old;
  }
});
