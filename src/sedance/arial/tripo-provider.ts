import { saveMediaBuffer } from "../../media/store.js";

export type TripoAnimationAsset = { name: string; modelUrl: string; assetPath?: string };
export type TripoModelResult = {
  provider: "tripo";
  taskId: string;
  modelUrl: string;
  assetPath?: string;
  rigTaskId?: string;
  rigType?: string;
  animations?: TripoAnimationAsset[];
};
type Envelope<T> = { code?: number; data?: T; message?: string; suggestion?: string };
type Task = {
  task_id?: string;
  status?: string;
  output?: {
    model_url?: string;
    model_urls?: string[];
    riggable?: boolean;
    rig_type?: string;
  };
  message?: string;
};
const API = "https://openapi.tripo3d.ai/v3";
const DEFAULT_MODEL = "v3.5-20261108";
const MAX_MODEL_BYTES = 80 * 1024 * 1024;
const ALLOWED_RIG_TYPES = new Set(["biped","quadruped","hexapod","octopod","avian","serpentine","aquatic","others"]);
const ALLOWED_BIPED_ANIMATIONS = new Set(["idle","walk","run","dive","climb","jump","slash","shoot","hurt","fall","turn"]);
const ALLOWED_CREATURE_ANIMATIONS = new Set(["quadruped:walk","hexapod:walk","octopod:walk","serpentine:march","aquatic:march"]);

function safeHttpsUrl(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length > 4096) throw new Error(label + " must be an HTTPS URL.");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(label + " is not a valid URL."); }
  if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443") {
    throw new Error(label + " must be a public HTTPS URL without credentials.");
  }
  if (["localhost","127.0.0.1","::1"].includes(url.hostname.toLowerCase()) || url.hostname.endsWith(".local")) {
    throw new Error(label + " cannot point to a local address.");
  }
  return url.toString();
}
async function envelope<T>(response: Response): Promise<T> {
  let body: Envelope<T>;
  // SAFETY: The provider response is validated by envelope fields before use.
  try { body = await response.json() as Envelope<T>; }
  catch { throw new Error("Tripo returned an unreadable response."); }
  if (!response.ok || body.code !== 0 || !body.data) {
    throw new Error((body.message || "Tripo request failed.") + (body.suggestion ? " " + body.suggestion : ""));
  }
  return body.data;
}
function authHeaders(key: string) { return { Authorization: "Bearer " + key, "Content-Type": "application/json" }; }
async function createTask(path: string, body: Record<string, unknown>, key: string, fetcher: typeof fetch, signal?: AbortSignal): Promise<string> {
  const data = await envelope<{task_id?:string}>(await fetcher(API + path, {
    method:"POST", headers:authHeaders(key), body:JSON.stringify(body), signal
  }));
  if (!data.task_id) throw new Error("Tripo did not return a task ID.");
  return data.task_id;
}
async function waitTask(taskId: string, key: string, fetcher: typeof fetch, signal?: AbortSignal, timeoutMs=300_000, pollIntervalMs=2_000): Promise<Task> {
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<=deadline) {
    signal?.throwIfAborted();
    const task=await envelope<Task>(await fetcher(API+"/tasks/"+encodeURIComponent(taskId),{
      method:"GET",headers:{Authorization:"Bearer "+key},signal
    }));
    if(task.status==="success") return task;
    if(["failed","cancelled","banned","expired"].includes(task.status||"")) throw new Error(task.message||"Tripo task "+task.status+".");
    if(task.status!=="queued" && task.status!=="running") throw new Error("Tripo returned an unknown task status.");
    await new Promise<void>((resolve,reject)=>{
      let onAbort:(()=>void)|undefined;
      const timer=setTimeout(()=>{if(onAbort)signal?.removeEventListener("abort",onAbort);resolve();},pollIntervalMs);
      onAbort=()=>{clearTimeout(timer);if(onAbort)signal?.removeEventListener("abort",onAbort);reject(signal?.reason??new Error("Generation cancelled."));};
      signal?.addEventListener("abort",onAbort,{once:true});
    });
  }
  throw new Error("Tripo task timed out. The provider may still be processing it.");
}
async function archiveModel(urlValue: unknown, fetcher: typeof fetch, signal?: AbortSignal): Promise<{url:string;path:string}> {
  const safeUrl=safeHttpsUrl(urlValue,"Generated model URL");
  const host=new URL(safeUrl).hostname.toLowerCase();
  if (!(host === "tripo3d.ai" || host.endsWith(".tripo3d.ai"))) {
    throw new Error("Generated model URL came from an untrusted host.");
  }
  const response=await fetcher(safeUrl,{method:"GET",signal,redirect:"error"});
  if(!response.ok) throw new Error("Could not download the generated GLB for permanent storage.");
  const declared=Number(response.headers.get("content-length")||0);
  if(declared>MAX_MODEL_BYTES) throw new Error("Generated model exceeds the 80 MB archive limit.");
  if (!response.body) throw new Error("Tripo model response has no readable body.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_MODEL_BYTES) {
        await reader.cancel();
        throw new Error("Generated model exceeds the 80 MB archive limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes=Buffer.concat(chunks,totalBytes);
  if(bytes.byteLength===0) throw new Error("Generated model is empty.");
  if(bytes.byteLength<4 || bytes.subarray(0,4).toString("ascii")!=="glTF") throw new Error("Tripo returned a file that is not a binary GLB model.");
  const saved=await saveMediaBuffer(bytes,"model/gltf-binary","arial-models",MAX_MODEL_BYTES,"sedance-model.glb");
  return {url:safeUrl,path:saved.path};
}
async function uploadTripoImage(input:{buffer:Buffer;mimeType:string;fileName?:string},key:string,fetcher:typeof fetch,signal?:AbortSignal):Promise<string>{
  if(!["image/png","image/jpeg","image/webp"].includes(input.mimeType)) throw new Error("Arial references must be PNG, JPEG or WebP images.");
  if(input.buffer.byteLength===0||input.buffer.byteLength>20*1024*1024) throw new Error("Each reference image must be between 1 byte and 20 MB.");
  const form=new FormData();
  form.append("file",new Blob([new Uint8Array(input.buffer)],{type:input.mimeType}),input.fileName||"arial-reference.png");
  const response=await fetcher(API+"/files",{method:"POST",headers:{Authorization:"Bearer "+key},body:form,signal});
  const data=await envelope<{file_token?:string}>(response);
  if(!data.file_token) throw new Error("Tripo did not return an image upload token.");
  return data.file_token;
}
function readKey(options:{apiKey?:string}) {
  const key=options.apiKey??process.env.TRIPO_API_KEY;
  if(!key?.trim()) throw new Error("Arial's Tripo provider is not configured. Set TRIPO_API_KEY on the Sedance server.");
  return key.trim();
}
export async function generateTripoTextModel(options:{
  prompt:string;apiKey?:string;model?:string;signal?:AbortSignal;fetchImpl?:typeof fetch;timeoutMs?:number;pollIntervalMs?:number;
}):Promise<TripoModelResult>{
  const prompt=options.prompt.trim();
  if(!prompt||prompt.length>2000) throw new Error("Prompt must contain 1-2000 characters.");
  const key=readKey(options), fetcher=options.fetchImpl??fetch;
  const taskId=await createTask("/generation/text-to-model",{prompt,model:options.model??process.env.TRIPO_MODEL??DEFAULT_MODEL,texture:true,pbr:true},key,fetcher,options.signal);
  const task=await waitTask(taskId,key,fetcher,options.signal,options.timeoutMs,options.pollIntervalMs);
  const asset=await archiveModel(task.output?.model_url,fetcher,options.signal);
  return {provider:"tripo",taskId,modelUrl:asset.url,assetPath:asset.path};
}
export type TripoImageInput={buffer:Buffer;mimeType:string;fileName?:string};
async function resolveTripoImageSource(options:{url?:string;image?:TripoImageInput},key:string,fetcher:typeof fetch,signal?:AbortSignal):Promise<string>{
  if(options.image) return uploadTripoImage(options.image,key,fetcher,signal);
  if(options.url) return safeHttpsUrl(options.url,"Reference image");
  throw new Error("Provide a reference image.");
}
export async function generateTripoImageModel(options:{
  imageUrl?:string;image?:TripoImageInput;prompt?:string;apiKey?:string;model?:string;signal?:AbortSignal;fetchImpl?:typeof fetch;timeoutMs?:number;pollIntervalMs?:number;
}):Promise<TripoModelResult>{
  const key=readKey(options),fetcher=options.fetchImpl??fetch;
  const input=await resolveTripoImageSource({url:options.imageUrl,image:options.image},key,fetcher,options.signal);
  const taskId=await createTask("/generation/image-to-model",{
    input,model:options.model??process.env.TRIPO_MODEL??DEFAULT_MODEL,texture:true,pbr:true,
    ...(options.prompt?.trim()?{prompt:options.prompt.trim().slice(0,2000)}:{})
  },key,fetcher,options.signal);
  const task=await waitTask(taskId,key,fetcher,options.signal,options.timeoutMs,options.pollIntervalMs);
  const asset=await archiveModel(task.output?.model_url,fetcher,options.signal);
  return {provider:"tripo",taskId,modelUrl:asset.url,assetPath:asset.path};
}
export async function generateTripoMultiviewModel(options:{
  views:Partial<Record<"front"|"left"|"back"|"right",string|TripoImageInput>>;prompt?:string;apiKey?:string;model?:string;signal?:AbortSignal;fetchImpl?:typeof fetch;timeoutMs?:number;pollIntervalMs?:number;
}):Promise<TripoModelResult>{
  const entries=Object.entries(options.views).filter((entry)=>Boolean(entry[1]));
  if(!options.views.front||entries.length<2||entries.length>4) throw new Error("Multi-view generation requires a front image and at least one additional view (up to four).");
  const key=readKey(options),fetcher=options.fetchImpl??fetch;
  const inputs=[];
  for(const [view,source] of entries){
    if(!source) continue;
    const resolved=typeof source==="string"
      ? safeHttpsUrl(source,"Reference "+view+" image")
      : await uploadTripoImage(source,key,fetcher,options.signal);
    inputs.push({[view]:resolved});
  }
  const taskId=await createTask("/generation/multiview-to-model",{
    inputs,model:options.model??process.env.TRIPO_MODEL??DEFAULT_MODEL,texture:true,pbr:true,
    ...(options.prompt?.trim()?{prompt:options.prompt.trim().slice(0,2000)}:{})
  },key,fetcher,options.signal);
  const task=await waitTask(taskId,key,fetcher,options.signal,options.timeoutMs,options.pollIntervalMs);
  const asset=await archiveModel(task.output?.model_url,fetcher,options.signal);
  return {provider:"tripo",taskId,modelUrl:asset.url,assetPath:asset.path};
}
export async function rigAndAnimateTripoModel(options:{
  taskId:string;animations?:string[];apiKey?:string;signal?:AbortSignal;fetchImpl?:typeof fetch;timeoutMs?:number;pollIntervalMs?:number;
}):Promise<Pick<TripoModelResult,"modelUrl"|"assetPath"|"rigTaskId"|"rigType"|"animations">>{
  const key=readKey(options),fetcher=options.fetchImpl??fetch;
  if(!options.taskId.trim()) throw new Error("A completed generation task ID is required for rigging.");
  const checkId=await createTask("/animations/rig-check",{input:options.taskId},key,fetcher,options.signal);
  const check=await waitTask(checkId,key,fetcher,options.signal,options.timeoutMs,options.pollIntervalMs);
  if(check.output?.riggable!==true) throw new Error("Arial could not rig this model. Try a clear, neutral-pose character model.");
  const rigType=check.output.rig_type;
  if(!rigType||!ALLOWED_RIG_TYPES.has(rigType)) throw new Error("Tripo returned an unsupported rig type.");
  const rigModel=rigType==="biped"?"v3.0-20260909":"v2.5-20260210";
  const rigTaskId=await createTask("/animations/rig",{
    input:options.taskId,model:rigModel,rig_type:rigType,spec:"tripo",out_format:"glb"
  },key,fetcher,options.signal);
  const rigged=await waitTask(rigTaskId,key,fetcher,options.signal,options.timeoutMs,options.pollIntervalMs);
  const base=await archiveModel(rigged.output?.model_url,fetcher,options.signal);
  const requested=(options.animations??["idle","walk"]).slice(0,5);
  if(requested.length===0) return {modelUrl:base.url,assetPath:base.path,rigTaskId,rigType,animations:[]};
  const animationIds=requested.map((name)=>{
    const normalized=name.trim().replace(/^preset:/,"");
    if(rigType==="biped" && ALLOWED_BIPED_ANIMATIONS.has(normalized)) return "preset:"+normalized;
    if(ALLOWED_CREATURE_ANIMATIONS.has(normalized) && normalized.startsWith(rigType+":")) return "preset:"+normalized;
    throw new Error("Animation '"+name+"' is not supported for rig type "+rigType+".");
  });
  const animationTaskId=await createTask("/animations/retarget",{
    input:rigTaskId,animations:animationIds,out_format:"glb",export_with_geometry:true
  },key,fetcher,options.signal);
  const animated=await waitTask(animationTaskId,key,fetcher,options.signal,options.timeoutMs,options.pollIntervalMs);
  const urls=animated.output?.model_urls??(animated.output?.model_url?[animated.output.model_url]:[]);
  const animations:TripoAnimationAsset[]=[];
  for(const [index,url] of urls.entries()){
    const asset=await archiveModel(url,fetcher,options.signal);
    animations.push({name:requested[index]??animationIds[index]??"animation-"+(index+1),modelUrl:asset.url,assetPath:asset.path});
  }
  return {modelUrl:animations[0]?.modelUrl??base.url,assetPath:base.path,rigTaskId,rigType,animations};
}
