import test from "node:test";
import assert from "node:assert/strict";
import { setCatalogApproval } from "./catalog-governance.mjs";
import { buildAgenticHubPlan } from "./native-dispatch.mjs";
import { executeAgenticHubPlan } from "./native-execution-coordinator.mjs";

const agent={id:"agency-agents:agent:researcher",kind:"agent",name:"Researcher",description:"Research",contentSha256:"d".repeat(64),trust:"untrusted",reviewRequired:true};
const governance=setCatalogApproval({approvals:{}},agent,{action:"approve",reviewer:"maintainer"});
const makePlan=()=>buildAgenticHubPlan({planId:"execution-test",catalog:{schemaVersion:1,entries:[agent]},governance,agentMappings:{[agent.id]:{runtimeAgentId:"researcher",enabled:true}},maxParallel:2,tasks:[
 {id:"one",agentEntryId:agent.id,objective:"Find sources"},
 {id:"two",agentEntryId:agent.id,objective:"Cross-check sources",dependsOn:["one"]},
]});

test("dispatches through injected native adapters and verifies before dependent work",async()=>{
 const plan=makePlan(), order=[], requests=[];
 const result=await executeAgenticHubPlan({plan,
  spawnNative:async(args)=>{order.push("spawn:"+args.label);requests.push(args);return {status:"accepted",runId:args.label};},
  waitForCompletion:async(receipt)=>{order.push("wait:"+receipt.runId);return {result:"Collected evidence with two sources.",sourceCount:2};},
  verifyResult:async(value)=>value.sourceCount>=2,
 });
 assert.equal(result.status,"succeeded");
 assert.equal(result.deliverable.status,"verified");
 assert.equal(result.deliverable.specialistCount,2);
 assert.deepEqual(order,["spawn:Agentic Hub: one","wait:Agentic Hub: one","spawn:Agentic Hub: two","wait:Agentic Hub: two"]);
 assert.match(requests[1].task,/Verified dependency outputs/);
 assert.match(requests[1].task,/Collected evidence with two sources/);
 assert.ok(requests[1].task.includes("\n\nVerified dependency outputs"));
 assert.ok(requests[1].task.includes("### Verified result from one\nCollected evidence with two sources."));
});
test("does not dispatch dependent tasks after failed verification",async()=>{
 const plan=makePlan(); let spawned=0;
 const result=await executeAgenticHubPlan({plan,
  spawnNative:async()=>{spawned++;return {status:"accepted"};},
  waitForCompletion:async()=>({result:"Unverified result"}),
  verifyResult:async()=>false,
 });
 assert.equal(result.status,"failed");
 assert.equal(spawned,1);
 assert.deepEqual(result.blockedTaskIds,["two"]);
});
test("requires all three host adapters",async()=>{
 await assert.rejects(()=>executeAgenticHubPlan({plan:makePlan()}),/adapters are required/);
});
test("returns blocked when dependency is pending but not runnable",async()=>{
 const plan=makePlan();
 plan.tasks[0].status="failed";
 const result=await executeAgenticHubPlan({plan,spawnNative:async()=>({status:"accepted"}),waitForCompletion:async()=>({result:""}),verifyResult:async()=>true});
 assert.equal(result.status,"blocked");
 assert.deepEqual(result.blockedTaskIds,["two"]);
});

test("marks aborted native work cancelled and never releases dependent tasks",async()=>{
 const plan=makePlan();
 const controller=new AbortController();
 const result=await executeAgenticHubPlan({plan,signal:controller.signal,
  spawnNative:async()=>({status:"accepted",runId:"cancel-me"}),
  waitForCompletion:async()=>{controller.abort(new Error("operator cancelled"));return {result:"partial"};},
  verifyResult:async()=>true,
 });
 assert.equal(result.status,"cancelled");
 assert.equal(plan.tasks[0].status,"cancelled");
 assert.equal(plan.tasks[1].status,"pending");
 assert.deepEqual(result.blockedTaskIds,["two"]);
});
