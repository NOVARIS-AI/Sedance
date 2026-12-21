import test from "node:test";
import assert from "node:assert/strict";
import { createOpenClawAgenticHubAdapters } from "./openclaw-native-adapters.mjs";

test("routes worker creation and collection through registered native tools", async () => {
 const calls=[];
 const adapters=createOpenClawAgenticHubAdapters({invokeNativeTool:async(name,args)=>{
  calls.push({name,args});
  if(name==="sessions_spawn") return {status:"accepted",runId:"native-run-1"};
  return {completed:[{runId:"native-run-1",status:"done",result:"Verified findings"}],pending:[]};
 }});
 const receipt=await adapters.spawnNative({task:"Research safely",label:"Research",agentId:"researcher",runTimeoutSeconds:90});
 const completion=await adapters.waitForCompletion(receipt);
 assert.equal(receipt.runId,"native-run-1");
 assert.equal(await adapters.verifyResult(completion),true);
 assert.equal(calls[0].name,"sessions_spawn");
 assert.equal(calls[0].args.collect,true);
 assert.equal(calls[0].args.sandbox,"require");
 assert.equal(calls[0].args.context,"isolated");
 assert.equal(calls[1].name,"agents_wait");
 assert.deepEqual(calls[1].args.ids,["native-run-1"]);
 assert.equal(calls[1].args.awaitResults,true);
});

test("rejects failed, missing and empty child completions", async()=>{
 const adapters=createOpenClawAgenticHubAdapters({invokeNativeTool:async(name)=>{
  if(name==="sessions_spawn") return {status:"accepted",runId:"native-run-2"};
  return {completed:[{runId:"native-run-2",status:"failed",result:""}],pending:[]};
 }});
 const receipt=await adapters.spawnNative({task:"Check",label:"Check",agentId:"checker",runTimeoutSeconds:30});
 const completion=await adapters.waitForCompletion(receipt);
 assert.equal(await adapters.verifyResult(completion),false);
});

test("fails closed when native tool dispatcher rejects a spawn", async()=>{
 const adapters=createOpenClawAgenticHubAdapters({invokeNativeTool:async()=>({status:"forbidden",error:"not authorized"})});
 await assert.rejects(()=>adapters.spawnNative({task:"x",label:"x",agentId:"x",runTimeoutSeconds:30}),/not authorized/);
});

test("requires the authorized native dispatcher",()=>{
 assert.throws(()=>createOpenClawAgenticHubAdapters({}),/dispatcher/);
});

test("requests native subagent cancellation when the wait is aborted",async()=>{
 const calls=[];
 const controller=new AbortController();
 const adapters=createOpenClawAgenticHubAdapters({invokeNativeTool:async(name,args)=>{
  calls.push({name,args});
  if(name==="sessions_spawn") return {status:"accepted",runId:"cancel-run"};
  if(name==="agents_wait") {
   controller.abort(new Error("operator stopped"));
   throw controller.signal.reason;
  }
  return {status:"ok"};
 }});
 const receipt=await adapters.spawnNative({task:"Work",label:"Work",agentId:"worker",runTimeoutSeconds:30});
 await assert.rejects(()=>adapters.waitForCompletion(receipt,{signal:controller.signal}),/operator stopped/);
 assert.equal(calls[2].name,"subagents");
 assert.deepEqual(calls[2].args,{action:"cancel",runId:"cancel-run"});
});

test("cancels an accepted child when the signal aborts before collection begins",async()=>{
 const calls=[];
 const controller=new AbortController();
 const adapters=createOpenClawAgenticHubAdapters({invokeNativeTool:async(name,args)=>{
  calls.push({name,args});
  if(name==="sessions_spawn") return {status:"accepted",runId:"pre-abort-run"};
  return {status:"ok"};
 }});
 const receipt=await adapters.spawnNative({task:"Work",label:"Work",agentId:"worker",runTimeoutSeconds:30});
 controller.abort(new Error("stopped before wait"));
 await assert.rejects(()=>adapters.waitForCompletion(receipt,{signal:controller.signal}),/stopped before wait/);
 assert.equal(calls[1].name,"subagents");
 assert.deepEqual(calls[1].args,{action:"cancel",runId:"pre-abort-run"});
});
