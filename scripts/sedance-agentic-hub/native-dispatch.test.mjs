import test from "node:test";
import assert from "node:assert/strict";
import { setCatalogApproval } from "./catalog-governance.mjs";
import { buildAgenticHubPlan, getReadyAgenticHubTasks, transitionAgenticHubTask } from "./native-dispatch.mjs";

const agent = { id:"agency-agents:agent:frontend-developer", kind:"agent", name:"Frontend Developer", description:"Build accessible interfaces", contentSha256:"c".repeat(64), trust:"untrusted", reviewRequired:true };
const catalog={schemaVersion:1,entries:[agent]};
const governance=setCatalogApproval({approvals:{}},agent,{action:"approve",reviewer:"reviewer"});
const mappings={ [agent.id]:{runtimeAgentId:"frontend-specialist",enabled:true} };
const make=(tasks,extra={})=>buildAgenticHubPlan({planId:"demo-plan",catalog,governance,agentMappings:mappings,tasks,...extra});

test("requires a current hash approval and an enabled native mapping",()=>{
 assert.throws(()=>buildAgenticHubPlan({planId:"x",catalog,governance:{approvals:{}},agentMappings:mappings,tasks:[{id:"a",agentEntryId:agent.id,objective:"Do work"}]}),/not approved/);
 assert.throws(()=>buildAgenticHubPlan({planId:"x",catalog,governance,agentMappings:{[agent.id]:{runtimeAgentId:"frontend-specialist",enabled:false}},tasks:[{id:"a",agentEntryId:agent.id,objective:"Do work"}]}),/disabled/);
});
test("rejects catalog entries that are not quarantined as untrusted review-required content",()=>{
 const trusted={...agent,trust:"trusted",reviewRequired:false};
 assert.throws(()=>buildAgenticHubPlan({planId:"x",catalog:{schemaVersion:1,entries:[trusted]},governance,agentMappings:mappings,tasks:[{id:"a",agentEntryId:trusted.id,objective:"x"}]}),/quarantined untrusted entry/);
});
test("rejects skill entries, missing mappings, cycles and unsafe bounds",()=>{
 const skill={...agent,id:"agency-agents:skill:design",kind:"skill"};
 assert.throws(()=>buildAgenticHubPlan({planId:"x",catalog:{schemaVersion:1,entries:[skill]},governance,agentMappings:mappings,tasks:[{id:"a",agentEntryId:skill.id,objective:"x"}]}),/agent definition/);
 assert.throws(()=>make([{id:"a",agentEntryId:agent.id,objective:"x",dependsOn:["b"]}]),/invalid dependency/);
 assert.throws(()=>make([{id:"a",agentEntryId:agent.id,objective:"x",dependsOn:["b"]},{id:"b",agentEntryId:agent.id,objective:"y",dependsOn:["a"]}]),/cycle/);
 assert.throws(()=>make([{id:"a",agentEntryId:agent.id,objective:"x"}],{maxParallel:99}),/maxParallel/);
});
test("creates isolated sandbox-required native subagent requests and respects DAG readiness",()=>{
 const plan=make([
  {id:"research",agentEntryId:agent.id,objective:"Gather evidence"},
  {id:"review",agentEntryId:agent.id,objective:"Review evidence",dependsOn:["research"]},
 ]);
 const ready=getReadyAgenticHubTasks(plan);
 assert.equal(ready.length,1);
 assert.equal(ready[0].taskId,"research");
 assert.equal(ready[0].spawn.runtime,"subagent");
 assert.equal(ready[0].spawn.sandbox,"require");
 assert.equal(ready[0].spawn.context,"isolated");
 assert.equal(ready[0].spawn.agentId,"frontend-specialist");
 assert.match(ready[0].spawn.task,/Objective \(user task data\)/);
 assert.doesNotMatch(ready[0].spawn.task,/Build accessible interfaces/);
 assert.equal(ready[0].spawn.label,"Agentic Hub: research");
 transitionAgenticHubTask(plan,"research","started");
 transitionAgenticHubTask(plan,"research","succeeded");
 assert.equal(getReadyAgenticHubTasks(plan)[0].taskId,"review");
});
test("bounds concurrency and validates state transitions",()=>{
 const plan=make([{id:"a",agentEntryId:agent.id,objective:"A"},{id:"b",agentEntryId:agent.id,objective:"B"}],{maxParallel:1});
 assert.equal(getReadyAgenticHubTasks(plan,1).length,0);
 assert.throws(()=>transitionAgenticHubTask(plan,"a","succeeded"),/Invalid task transition/);
 assert.throws(()=>transitionAgenticHubTask(plan,"missing","started"),/Unknown/);\n transitionAgenticHubTask(plan,"a","started");\n transitionAgenticHubTask(plan,"a","cancelled");\n assert.equal(plan.tasks[0].status,"cancelled");
});
