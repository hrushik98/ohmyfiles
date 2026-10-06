import {engine} from './engine-registry';
import type {FileJob} from './types';
let queue:Promise<unknown>=Promise.resolve();
export function pdfPreview(file:File,id:string,isActive:()=>boolean){const task=queue.catch(()=>{}).then(async()=>{if(!isActive())return null;const job:FileJob={id,toolId:'pdf-to-jpg',inputs:[file],options:{dpi:72,preview:true}};const result=await engine.process(job,()=>{});return result.files[0].blob;});queue=task;return task;}
