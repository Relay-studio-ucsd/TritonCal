const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(`${__dirname}/../extension/sites/tss/dashboard.js`,'utf8'),context);
const {columnsFor,rowsFor,contentColumnsFor}=context.TritonCalDashboard;
test('dashboard column choices keep readable widths at narrow, split and wide container sizes',()=>{
 for(const [width,count] of [[0,1],[288,1],[591,1],[592,2],[800,2],[896,3],[1200,4],[1503,4],[1504,5],[1560,5],[2600,5]]) {
  assert.equal(columnsFor(width),count);
  if(count>1) assert.ok((width-16*(count-1))/count>=288);
 }
});
test('masonry row allocation fits content without clipping and rounds at most four pixels',()=>{
 for(const height of [0,1,48,239,436.5,528.35,1280]) {
  const allocated=rowsFor(height)*4;assert.ok(allocated>=height);assert.ok(allocated-height<=4);
 }
});

test('internal columns require sufficient width and tall content, while short Booked Courses stays narrow',()=>{
 assert.equal(contentColumnsFor(403,772,993),1);
 assert.equal(contentColumnsFor(790,772,993),2);
 assert.equal(contentColumnsFor(900,328,740),1);
 assert.equal(contentColumnsFor(900,575,600),1);
 assert.equal(contentColumnsFor(900,576,600),1);
 assert.equal(contentColumnsFor(900,591,600),1);
 assert.equal(contentColumnsFor(900,592,600),2);
});
