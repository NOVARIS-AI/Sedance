import test from "node:test";
import assert from "node:assert/strict";
import { runAgenticHubPlan } from "./native-subagent-orchestrator.mjs";

const makeEntry = (slug) => ({ id:"agency-agents:agent:"+slug, contentSha256:"a".repeat(64), trust:"untrusted", reviewRequired:true });
const governance = { approvals: Object.fromEntries(["researcher","writer","reviewer"].map(slug => ["agency-agents:agent:"+slug,{enabled:true,contentSha256:"a".repeat(64)}])) };
const verifyResult = async ({result}) => ({ok:result.includes("done"),summary:"checked"});
const task = (id, slug, extra={}) => ({id,entry:makeEntry(slug),prompt:"Complete the assigned research task.",allowedTools:["web_search"],...extra});

test("runs independent tasks in parallel and respects dependency ordering", async () => {
  const order=[];
  const result=await runAgenticHubPlan({
    plan:{tasks:[task("research","researcher"),task("draft","writer",{dependsOn:["research"]}),task("review","reviewer",{dependsOn:["draft"]})]},
    governance,maxParallel:3,
    executeAgent:async ({taskId})=>{order.push(taskId);return {status:"completed",runId:taskId,result:taskId+" done"};},
    verifyResult,
  });
  assert.equal(result.status,"succeeded");
  assert.deepEqual(order,["research","draft","review"]);
  assert.equal(result.counts.succeeded,3);
});
test("bounds parallel execution", async () => {
  let active=0, peak=0;
  const tasks=["research","writer","reviewer"].map((slug,i)=>task("t"+i,slug));
  const result=await runAgenticHubPlan({
    plan:{tasks},governance,maxParallel:2,
    executeAgent:async ({taskId})=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,8));active--;return {status:"completed",result:taskId+" done"};},
    verifyResult,
  });
  assert.equal(result.status,"succeeded");
  assert.equal(peak,2);
});
test("rejects unapproved or changed agent definitions before execution", async () => {
  let calls=0;
  await assert.rejects(()=>runAgenticHubPlan({
    plan:{tasks:[task("x","researcher",{entry:{...makeEntry("researcher"),contentSha256:"b".repeat(64) }})]},
    governance,executeAgent:async()=>{calls++;return {status:"completed",result:"done"};},verifyResult,
  }),/not approved/);
  assert.equal(calls,0);
});
test("blocks dependants after a failed task and continues independent work", async () => {
  const result=await runAgenticHubPlan({
    plan:{tasks:[task("bad","researcher"),task("dependent","writer",{dependsOn:["bad"]}),task("independent","reviewer")]},
    governance,maxParallel:2,
    executeAgent:async ({taskId})=>taskId==="bad"?{status:"failed"}:{status:"completed",result:"done"},
    verifyResult:async()=>({ok:true}),
  });
  assert.equal(result.tasks.bad.status,"failed");
  assert.equal(result.tasks.dependent.status,"blocked");
  assert.equal(result.tasks.independent.status,"succeeded");
  assert.equal(result.status,"partial");
});
test("rejects unsafe tool grants and cyclic task graphs", async () => {
  const executeAgent=async()=>({status:"completed",result:"done"});
  await assert.rejects(()=>runAgenticHubPlan({plan:{tasks:[task("x","researcher",{allowedTools:["terminal"]})]},governance,executeAgent,verifyResult}),/not permitted/);
  await assert.rejects(()=>runAgenticHubPlan({plan:{tasks:[task("x","researcher",{dependsOn:["y"]}),task("y","writer",{dependsOn:["x"]})]},governance,executeAgent,verifyResult}),/cycle/);
});
test("requires independent verification before a result is accepted", async () => {
  const result=await runAgenticHubPlan({
    plan:{tasks:[task("x","researcher")]},governance,
    executeAgent:async()=>({status:"completed",result:"unverified"}),
    verifyResult:async()=>({ok:false,reason:"sources disagree"}),
  });
  assert.equal(result.tasks.x.status,"failed");
});
