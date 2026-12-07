import assert from 'node:assert/strict';
import {
 enterFree,launchDesk,newRuntime,reviewShot,screenshotDirectory,withArtifacts,writeConfigJson,
} from './helpers.mjs';

const cases=[
 ['free-promote-dialog','#free-empty-promote'],
 ['tutor-pdf-dialog','#free-empty-tutor'],
 ['free-pdf-dialog'],
 ['free-add-dialog'],
 ['pi-dialog'],
 ['end-day-dialog'],
 ['bookmark-dialog'],
 ['review-dialog'],
];

async function openDialog(page,id,trigger){
 if(trigger){
  await page.locator(trigger).click();
  return;
 }
 await page.locator(`#${id}`).evaluate(async dialog=>{
  if(dialog.id==='pi-dialog'){
   const {renderPiDialog}=await import('./src/dialogs.mjs');
   renderPiDialog({title:'Tutor confirmation'});
  }
  if(dialog.id==='bookmark-dialog'){
   const {renderBookmark}=await import('./src/dialogs.mjs');
   renderBookmark();
  }
  if(dialog.id==='review-dialog'){
   const {renderReview}=await import('./src/review-dialog.mjs');
   renderReview();
  }
  dialog.showModal();
 });
}

async function readDialog(cdp,page,id){
 const dialog=page.locator(`#${id}[open]`);
 const heading=dialog.locator('h2');
 await heading.waitFor({state:'visible'});
 const title=(await heading.innerText()).trim();
 assert.ok(title,`${id}: título visível não vazio`);
 const {root}=await cdp.send('DOM.getDocument');
 const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:`#${id}`});
 const {nodes:[node]}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
 return {id,heading:title,role:node?.role?.value,name:node?.name?.value};
}

await withArtifacts('explore-dialog-names-ui',async ctx=>{
 const runtime=ctx.runtime=newRuntime('explore-dialog-names');
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[],desk:{panels:[]}});
 ctx.app=await launchDesk({runtime,env:{LEARNING_DESK_LOCALE:'en-US',LEARNING_DESK_VISIBLE_ENGINES:'opencode'}});
 const page=await ctx.app.firstWindow();
 await enterFree(page);
 await page.locator('#free-empty').waitFor({state:'visible'});
 const cdp=await page.context().newCDPSession(page);
 const out=process.env.MESA_REVIEW_SHOTS?screenshotDirectory('explore-dialog-names-ui'):'';
 const rows=[];
 for(const [id,trigger] of cases){
  await openDialog(page,id,trigger);
  rows.push(await readDialog(cdp,page,id));
  if(trigger)await reviewShot(page,out,`${id}.png`);
  await page.locator(`#${id}`).evaluate(dialog=>dialog.close());
 }
 console.log(JSON.stringify(rows,null,2));
 assert.deepEqual(rows,rows.map(row=>({...row,role:'dialog',name:row.heading})),
  'cada diálogo deve expor o título visível como nome acessível');
});
