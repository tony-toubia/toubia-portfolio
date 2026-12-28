// Load the installed kits and starter ideas exactly as library previews show them.
// Shared by the software cards and the offline Blender cards.
import fs from 'node:fs/promises';
import vm from 'node:vm';
import * as THREE from '../../public/studforge/vendor/three.module.js';
import {previewScene} from './preview-scene.mjs';
export const root='public/studforge';
export async function loadLibrary(){
 const context=vm.createContext({console,THREE,setTimeout});context.window=context;
 context.fetch=async url=>{try{const text=await fs.readFile(root+'/'+url,'utf8');return {ok:true,json:async()=>JSON.parse(text)};}catch(e){if(e.code!=='ENOENT')throw e;return {ok:false};}};
 for(const file of ['colors','ldraw-palette','parts-catalog','brick-builder','forge-grid','forge-modules','blueprint','forge-builders','forge-builders-2','forge-builders-3','models-db','generator','omr'])vm.runInContext(await fs.readFile(root+'/js/'+file+'.js','utf8'),context);
 const builder=new context.BrickBuilder({quality:'high'}),generator=new context.BrickGenerator();
 const index=JSON.parse(await fs.readFile(root+'/data/omr/index.json','utf8'));
 const ideas=context.INSPIRATION_MODELS;
 async function modelFor(id){
  const row=index.models.find(r=>r.id===id);
  if(row)return context.FORGE.omr.expand(JSON.parse(await fs.readFile(root+'/data/omr/'+row.file,'utf8')));
  const idea=ideas.find(i=>i.id===id);
  if(!idea)throw new Error('Unknown kit or starter: '+id);
  return generator.generateFromPrompt(idea.prompt,0);
 }
 async function sceneFor(id){
  const model=await modelFor(id);
  if(model.bricks.some(b=>b.baked))await context.BrickBuilder.preload(model.bricks.map(b=>b.geometryId||b.partId));
  const missing=model.bricks.filter(b=>b.baked&&!context.BrickBuilder.isBaseplate(b)&&!context.BrickBuilder.bakedCache.get(context.BrickBuilder.bakedId(b.geometryId||b.partId)));
  const failed=missing.filter(b=>context.BrickBuilder.manifest?.parts[b.geometryId||b.partId]);
  if(failed.length)throw new Error('Preview geometry failed to load for '+id+': '+[...new Set(failed.map(b=>b.geometryId||b.partId))].join(', '));
  // Existing community omissions have no geometry to render. Keep their source
  // inventory intact, but do not bake the viewer's temporary boxes into a card.
  const omitted=new Set(missing);
  const scene=previewScene({...model,bricks:model.bricks.filter(b=>!omitted.has(b))},builder,context.LEGO_PARTS);
  return {scene,parts:model.bricks.length,unavailable:[...new Set(missing.map(b=>b.geometryId||b.partId))],rendered:model.bricks.length-missing.length};
 }
 return {index,ideas,sceneFor};
}
