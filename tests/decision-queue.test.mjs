import test from "node:test";
import assert from "node:assert/strict";
import { priorityQueue } from "../apps/runtime/ui/decision-queue.mjs";
const data={
 ready:true,pendingPosReviews:0,
 tasks:[{kind:"date_review"},{kind:"review_hold"},{kind:"replenish"},{kind:"receipt_review"}],
 campaigns:[{status:"pending",n:2},{status:"approved",n:1}],
 counts:[{id:"count"}]
};
test("manager queue orders safety and count decisions before routine work",()=>{
 const q=priorityQueue(data,()=>true);
 assert.deepEqual(q.map(x=>x.key),["safety","count","approve","confirm","receipt","shelf"]);
 assert.equal(q[0].count,2);
 assert.deepEqual(priorityQueue(data,()=>false),[]);
});
test("unreliable POS blocks campaign action suggestions without hiding safety tasks",()=>{
 const q=priorityQueue({...data,ready:false,pendingPosReviews:3},()=>true);
 assert.deepEqual(q.map(x=>x.key),["pos","safety","count","receipt","shelf"]);
 assert.equal(q[0].count,3);
});
test("no pending records never invents a queue item",()=>{
 assert.deepEqual(priorityQueue({ready:true,pendingPosReviews:0,tasks:[],campaigns:[],counts:[]},()=>true),[]);
});
