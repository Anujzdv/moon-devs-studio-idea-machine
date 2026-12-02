import test from 'node:test';
import assert from 'node:assert/strict';
import { handleThumbnail, thumbnailPrompt, extractThumbnail } from '../lib/thumbnail.ts';
import { createGenerationGate } from '../lib/generation.ts';
const brief={brief:'An acoustic song about the last train home and a hopeful return.',type:'music',language:'English',workTitle:'Last Train Home',genre:'Acoustic',mood:'Hopeful',audience:'Night listeners',voice:'Warm',credits:'Secret credit',links:'https://example.org'};
const generated={briefQuality:'usable',titles:[],introduction:'',hashtags:[]};
const json=body=>new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}});
const textBody=quality=>json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({...generated,briefQuality:quality})}]}}]});
const imageData=Buffer.from('\xff\xd8\xffimage','binary').toString('base64');
const imageBody={status:'completed',steps:[{type:'thought',summary:[{type:'image',mime_type:'image/jpeg',data:'invalid'}]},{type:'model_output',content:[{type:'image',mime_type:'image/jpeg',data:imageData}]}]};
const request=(input=brief,origin='https://studio.test')=>new Request('https://studio.test/api/thumbnail',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(input)});
const env={GEMINI_API_KEY:'test-secret'};
test('thumbnail prompt reflects creative context and excludes credits and links',()=>{ const p=thumbnailPrompt(brief); assert.match(p,/Hopeful/);assert.match(p,/16:9/);assert.doesNotMatch(p,/Secret credit|example.org/); });
test('short and semantic nonsense cannot reach image generation',async()=>{
 let calls=0;
 const transport=async()=>{calls++;return textBody('insufficient');};
 let res=await handleThumbnail(request({...brief,brief:'jskf nciohe kjcj'}),env,{transport,gate:createGenerationGate()});assert.equal(res.status,400);assert.equal(calls,0);
 res=await handleThumbnail(request({...brief,brief:'chair lemon window carpet pencil orbit'}),env,{transport,gate:createGenerationGate()});assert.equal(res.status,422);assert.equal(calls,1);
});
test('same-origin boundary and missing configuration block requests',async()=>{
 assert.equal((await handleThumbnail(request(brief,'https://other.test'),env)).status,403);
 assert.equal((await handleThumbnail(request(),{})).status,503);
});
test('valid thumbnail response uses final image, 16:9, no storage and server key',async()=>{
 let calls=0;const transport=async(url,options)=>{calls++;if(calls===1)return textBody('usable');assert.match(url,/interactions$/);const payload=JSON.parse(options.body);assert.equal(payload.response_format.aspect_ratio,'16:9');assert.equal(payload.store,false);assert.equal(options.headers['x-goog-api-key'],'test-secret');return json(imageBody);};
 const response=await handleThumbnail(request(),env,{transport,gate:createGenerationGate()});assert.equal(response.status,200);assert.equal((await response.json()).dataUrl,`data:image/jpeg;base64,${imageData}`);
});
test('missing images, invalid MIME, thought-only and non-image bytes are rejected',()=>{
 assert.throws(()=>extractThumbnail({status:'completed',steps:[]}));
 assert.throws(()=>extractThumbnail({status:'completed',steps:[imageBody.steps[0]]}));
 for(const mime of ['image/svg+xml','image/jpeg']) assert.throws(()=>extractThumbnail({status:'completed',steps:[{type:'model_output',content:[{type:'image',mime_type:mime,data:Buffer.from('<svg/>').toString('base64')}]}]}));
});
test('image quota and timeout fail safely without exposing provider details',async()=>{
 let calls=0;let response=await handleThumbnail(request(),env,{gate:createGenerationGate(),transport:async()=>++calls===1?textBody('usable'):new Response('sensitive-provider-detail',{status:429})});assert.equal(response.status,429);assert.doesNotMatch(await response.text(),/sensitive-provider-detail|test-secret/);
 calls=0;response=await handleThumbnail(request(),env,{gate:createGenerationGate(),imageTimeoutMs:5,transport:async()=>++calls===1?textBody('usable'):new Promise(()=>{})});assert.equal(response.status,504);
});
