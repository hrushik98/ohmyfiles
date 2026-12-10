import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

// QA for the image effect tools, the local AI tools and the model manager.
// Inputs are built in code so every expected pixel, colour and number is known exactly.

const ORIGIN=process.env.BASE_URL||'http://localhost:4173';
let problems:string[]=[];
test.beforeEach(async({context,page})=>{
  await context.route('**/*',async route=>{const r=route.request();const url=new URL(r.url());if(url.protocol==='http:'||url.protocol==='https:'){expect(url.origin).toBe(ORIGIN);expect(r.method()).toBe('GET');expect(r.postData()).toBeNull();expect(url.search).toBe('');}await route.continue();});
  problems=[];
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')problems.push(`${m.type()}: ${m.text()}`);});
  page.on('pageerror',e=>problems.push(`pageerror: ${e.message}`));
});
test.afterEach(()=>{expect(problems,'unexpected console output').toEqual([]);});

type Rgba=[number,number,number,number];
type Upload={name:string;mimeType:string;buffer:Buffer};
const fixture=(name:string)=>path.resolve('tests/fixtures',name);
/** The em dash, which must never appear in this product. Built from its code so this file does not contain one. */
const EM_DASH=String.fromCharCode(8212);
const RED:Rgba=[255,0,0,255],GREEN:Rgba=[0,255,0,255],BLUE:Rgba=[0,0,255,255],WHITE:Rgba=[255,255,255,255],BLACK:Rgba=[0,0,0,255],CLEAR:Rgba=[0,0,0,0];

function crc32(buf:Buffer){let c=~0;for(const b of buf){c^=b;for(let k=0;k<8;k++)c=c&1?(c>>>1)^0xedb88320:c>>>1;}return(~c)>>>0;}
/** A real RGBA PNG whose every pixel comes from px(x, y). */
function png(name:string,w:number,h:number,px:(x:number,y:number)=>Rgba):Upload{
  const raw=Buffer.alloc((w*4+1)*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw.set(px(x,y),y*(w*4+1)+1+x*4);
  const chunk=(type:string,data:Buffer)=>{const body=Buffer.concat([Buffer.from(type),data]);const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(body));return Buffer.concat([len,body,crc]);};
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=6;
  return{name,mimeType:'image/png',buffer:Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])};
}
const solid=(name:string,w:number,h:number,c:Rgba)=>png(name,w,h,()=>c);
const text=(name:string,body:string,mimeType='text/plain'):Upload=>({name,mimeType,buffer:Buffer.from(body,'utf8')});
const checker=(x:number,y:number):Rgba=>((x>>2)+(y>>2))%2?WHITE:BLACK;

interface Picture{width:number;height:number;at:(x:number,y:number)=>Rgba}
/** Decodes any image the browser can open and gives back its real pixels. */
async function decode(page:Page,bytes:Buffer):Promise<Picture>{
  const out=await page.evaluate(async b64=>{
    const bin=atob(b64);const u8=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
    const bitmap=await createImageBitmap(new Blob([u8]),{premultiplyAlpha:'none',colorSpaceConversion:'none'});
    const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(bitmap,0,0);
    const data=ctx.getImageData(0,0,bitmap.width,bitmap.height).data;let s='';for(let i=0;i<data.length;i+=8192)s+=String.fromCharCode(...data.subarray(i,i+8192));
    return{width:bitmap.width,height:bitmap.height,data:btoa(s)};
  },bytes.toString('base64'));
  const data=Buffer.from(out.data,'base64');
  return{width:out.width,height:out.height,at:(x,y)=>{const o=(y*out.width+x)*4;return[data[o],data[o+1],data[o+2],data[o+3]];}};
}
const near=(a:Rgba,b:Rgba,tolerance=2)=>a.every((v,i)=>Math.abs(v-b[i])<=tolerance);
function expectPixel(p:Picture,x:number,y:number,want:Rgba,tolerance=2){expect(near(p.at(x,y),want,tolerance),`pixel ${x},${y} is ${p.at(x,y)} but should be ${want}`).toBe(true);}

async function open(page:Page,slug:string,files:(Upload|string)|(Upload|string)[]){await page.goto('/'+slug);await page.getByLabel('Select files',{exact:true}).setInputFiles(files as never);await expect(page.locator('.state-label')).toHaveText('ready');}
async function run(page:Page,button:string){await page.getByRole('button',{name:button,exact:true}).click();await expect(page.getByRole('heading',{name:'All done. All yours.'})).toBeVisible({timeout:90000});}
async function fails(page:Page,button:string,message:string|RegExp){await page.getByRole('button',{name:button,exact:true}).click();await expect(page.getByRole('alert')).toContainText(message);await expect(page.getByRole('heading',{name:'All done. All yours.'})).toHaveCount(0);}
async function download(page:Page,index=0){const event=page.waitForEvent('download');await page.getByRole('button',{name:'Download',exact:true}).nth(index).click();const d=await event;return{name:d.suggestedFilename(),bytes:await readFile((await d.path())!)};}
async function again(page:Page){await page.getByRole('button',{name:'Process another'}).click();}
const isPng=(b:Buffer)=>b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
const isJpg=(b:Buffer)=>b[0]===255&&b[1]===216&&b[2]===255;
const isWebp=(b:Buffer)=>b.toString('latin1',0,4)==='RIFF'&&b.toString('latin1',8,12)==='WEBP';

// ---------------------------------------------------------------------------
// Blur and Pixelate
// ---------------------------------------------------------------------------
async function addArea(page:Page,n:number,[x,y,w,h]:number[]){
  await page.getByRole('button',{name:'Add an area'}).click();
  for(const [label,value] of [['left',x],['top',y],['width',w],['height',h]] as const)await page.getByLabel(`Area ${n} ${label} (px)`).fill(String(value));
}
test('blur and pixelate: only the marked areas change, and they really lose their detail',async({page})=>{
  const source=png('plate.png',200,120,checker);
  await open(page,'image/blur-pixelate',source);
  await expect(page.getByLabel('Effect')).toHaveValue('blur');
  await expect(page.getByLabel('Blur strength (px)')).toHaveValue('16');
  await expect(page.getByLabel('Save as')).toHaveValue('same');
  await addArea(page,1,[40,20,80,60]);
  await run(page,'Blur and Pixelate');
  let out=await download(page);
  expect(out.name).toBe('plate-blurred.png');expect(isPng(out.bytes)).toBe(true);
  let p=await decode(page,out.bytes);
  expect([p.width,p.height]).toEqual([200,120]);
  for(let y=0;y<120;y+=3)for(let x=0;x<200;x+=3){
    const inside=x>=40&&x<120&&y>=20&&y<80;
    if(!inside)expectPixel(p,x,y,checker(x,y),0);
    else{const [r,g,b,a]=p.at(x,y);expect(a).toBe(255);expect(r).toBe(g);expect(g).toBe(b);expect(r,`blurred pixel ${x},${y}`).toBeGreaterThan(100);expect(r).toBeLessThan(156);}
  }
  // Pixelate two areas: every block is one flat colour, the rest is untouched.
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(source);
  await page.getByLabel('Effect').selectOption('pixelate');
  await page.getByLabel('Block size (px)').fill('10');
  await addArea(page,1,[10,10,40,30]);
  await addArea(page,2,[150,80,80,80]);
  await run(page,'Blur and Pixelate');
  out=await download(page);expect(out.name).toBe('plate-pixelated.png');
  p=await decode(page,out.bytes);
  for(const [ox,oy,w,h] of [[10,10,40,30],[150,80,50,40]])for(let by=0;by<h;by+=10)for(let bx=0;bx<w;bx+=10){
    const first=p.at(ox+bx,oy+by);expect(first[0]).toBeGreaterThan(60);expect(first[0]).toBeLessThan(195);
    for(let y=0;y<10;y++)for(let x=0;x<10;x++)expect(p.at(ox+bx+x,oy+by+y)).toEqual(first);
  }
  for(const [x,y] of [[0,0],[9,9],[50,10],[10,40],[149,80],[150,79],[100,60]])expectPixel(p,x,y,checker(x,y),0);
});
test('blur and pixelate: areas can be drawn by dragging, removed, and are required',async({page})=>{
  await open(page,'image/blur-pixelate',png('wide.png',400,200,checker));
  await fails(page,'Blur and Pixelate','Mark at least one area to hide');
  const box=(await page.locator('.region-frame').boundingBox())!;
  const scale=box.width/400;
  await page.mouse.move(box.x+100*scale,box.y+50*scale);await page.mouse.down();await page.mouse.move(box.x+300*scale,box.y+150*scale,{steps:5});await page.mouse.up();
  for(const [label,want] of [['left',100],['top',50],['width',200],['height',100]] as const)expect(Math.abs(Number(await page.getByLabel(`Area 1 ${label} (px)`).inputValue())-want)).toBeLessThanOrEqual(2);
  await page.getByRole('button',{name:'Add an area'}).click();
  await expect(page.locator('.region-box')).toHaveCount(2);
  await page.getByRole('button',{name:'Remove area 2'}).click();
  await expect(page.locator('.region-box')).toHaveCount(1);
  await page.getByLabel('Blur strength (px)').fill('4');
  await run(page,'Blur and Pixelate');
  const p=await decode(page,(await download(page)).bytes);
  expectPixel(p,50,25,checker(50,25),0);expectPixel(p,350,180,checker(350,180),0);
  const centre=p.at(200,100);expect(centre[0]).toBeGreaterThan(90);expect(centre[0]).toBeLessThan(166);
});
test('blur and pixelate: keeps JPG as JPG, converts on request, keeps transparency',async({page})=>{
  await open(page,'image/blur-pixelate',fixture('scan.jpg'));
  await addArea(page,1,[0,0,50,50]);
  await run(page,'Blur and Pixelate');
  let out=await download(page);expect(out.name).toBe('scan-blurred.jpg');expect(isJpg(out.bytes)).toBe(true);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(png('glass.png',60,40,(x)=>x<30?CLEAR:RED));
  await page.getByLabel('Save as').selectOption('webp');
  await expect(page.getByText('Quality')).toBeVisible();
  await addArea(page,1,[40,10,500,500]);
  await run(page,'Blur and Pixelate');
  out=await download(page);expect(out.name).toBe('glass-blurred.webp');expect(isWebp(out.bytes)).toBe(true);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(png('glass.png',60,40,(x)=>x<30?CLEAR:RED));
  await page.getByLabel('Save as').selectOption('same');
  await addArea(page,1,[20,10,20,20]);
  await run(page,'Blur and Pixelate');
  const p=await decode(page,(await download(page)).bytes);
  expect(p.at(5,5)[3]).toBe(0);expectPixel(p,55,5,RED,0);
  const edge=p.at(30,20);expect(edge[3]).toBeGreaterThan(60);expect(edge[3]).toBeLessThan(200);expect(edge[0]).toBeGreaterThan(245);expect(edge[1]).toBeLessThan(10);
});

// ---------------------------------------------------------------------------
// Borders & Rounded Corners
// ---------------------------------------------------------------------------
test('borders: the border goes around the picture and corners are really rounded',async({page})=>{
  const NAME='Borders & Rounded Corners';
  await open(page,'image/borders',solid('card.png',100,60,RED));
  await expect(page.getByLabel('Border width (px)')).toHaveValue('16');
  await expect(page.getByLabel('Corner radius (px)')).toHaveValue('24');
  await page.getByLabel('Border width (px)').fill('10');
  await page.getByLabel('Border colour').fill('#0000ff');
  await page.getByLabel('Corner radius (px)').fill('0');
  await run(page,NAME);
  let out=await download(page);expect(out.name).toBe('card-bordered.png');
  let p=await decode(page,out.bytes);
  expect([p.width,p.height]).toEqual([120,80]);
  for(const [x,y] of [[0,0],[5,5],[119,79],[60,9],[9,40],[110,40],[60,70]])expectPixel(p,x,y,BLUE,0);
  for(const [x,y] of [[10,10],[109,69],[60,40],[10,69],[109,10]])expectPixel(p,x,y,RED,0);
  // Rounded corners without a border: the picture keeps its size and the corners become transparent.
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(solid('card.png',100,60,RED));
  await page.getByLabel('Border width (px)').fill('0');
  await page.getByLabel('Corner radius (px)').fill('20');
  await run(page,NAME);
  p=await decode(page,(await download(page)).bytes);
  expect([p.width,p.height]).toEqual([100,60]);
  for(const [x,y] of [[0,0],[99,0],[0,59],[99,59],[4,4],[95,55]])expect(p.at(x,y)[3],`corner ${x},${y}`).toBe(0);
  for(const [x,y] of [[50,30],[50,0],[0,30],[99,30],[50,59],[8,8],[91,51]])expectPixel(p,x,y,RED,0);
  // Border and radius together, with a colour behind the corners.
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(solid('card.png',100,60,RED));
  await page.getByLabel('Border width (px)').fill('10');
  await page.getByLabel('Corner radius (px)').fill('30');
  await page.getByLabel('Keep cut corners transparent').uncheck();
  await page.getByLabel('Corner and background colour').fill('#00ff00');
  await run(page,NAME);
  p=await decode(page,(await download(page)).bytes);
  expect([p.width,p.height]).toEqual([120,80]);
  for(const [x,y] of [[0,0],[119,0],[0,79],[119,79],[3,3]])expectPixel(p,x,y,GREEN,0);
  for(const [x,y] of [[60,4],[4,40],[115,40],[60,75],[12,12]])expectPixel(p,x,y,BLUE,0);
  for(const [x,y] of [[60,40],[20,20],[99,59]])expectPixel(p,x,y,RED,0);
});
test('borders: see-through pictures stay see-through, a huge radius is capped, and no change is refused',async({page})=>{
  const NAME='Borders & Rounded Corners';
  await open(page,'image/borders',png('logo.png',80,80,(x,y)=>x>=30&&x<50&&y>=30&&y<50?CLEAR:RED));
  await page.getByLabel('Border width (px)').fill('8');
  await page.getByLabel('Border colour').fill('#0000ff');
  await page.getByLabel('Corner radius (px)').fill('5000');
  await run(page,NAME);
  const p=await decode(page,(await download(page)).bytes);
  expect([p.width,p.height]).toEqual([96,96]);
  expect(p.at(48,48)[3]).toBe(0);expect(p.at(0,0)[3]).toBe(0);expect(p.at(10,10)[3]).toBe(0);
  expectPixel(p,48,3,BLUE,0);expectPixel(p,3,48,BLUE,0);expectPixel(p,48,20,RED,0);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(solid('card.png',100,60,RED));
  await page.getByLabel('Border width (px)').fill('0');
  await page.getByLabel('Corner radius (px)').fill('0');
  await fails(page,NAME,'Set a border width or a corner radius above 0');
  await page.getByLabel('Border width (px)').fill('3');
  await run(page,NAME);
  expect((await decode(page,(await download(page)).bytes)).width).toBe(106);
});

// ---------------------------------------------------------------------------
// Image Collage
// ---------------------------------------------------------------------------
const NAVY:Rgba=[17,34,51,255];
test('collage: grid size, order, gaps, padding and both fit modes',async({page})=>{
  const files=[solid('a.png',300,100,RED),solid('私密-b.png',50,200,GREEN),solid('c.png',64,64,BLUE)];
  await page.goto('/image/collage');
  await expect(page.locator('.dropzone button.primary')).toHaveText(/Select files/);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(files);
  await expect(page.locator('.state-label')).toHaveText('ready');
  await expect(page.locator('.selected-file')).toHaveCount(3);
  for(const [label,value] of [['Columns (0 = automatic)','0'],['Cell width (px)','800'],['Cell height (px)','800'],['Gap between pictures (px)','16'],['Outer padding (px)','16']])await expect(page.getByLabel(label)).toHaveValue(value);
  await expect(page.getByLabel('Fit each picture')).toHaveValue('cover');
  await expect(page.getByLabel('Save as')).toHaveValue('jpg');
  await page.getByLabel('Columns (0 = automatic)').fill('2');
  await page.getByLabel('Cell width (px)').fill('100');
  await page.getByLabel('Cell height (px)').fill('80');
  await page.getByLabel('Gap between pictures (px)').fill('10');
  await page.getByLabel('Outer padding (px)').fill('20');
  await page.getByLabel('Background colour').fill('#112233');
  await page.getByLabel('Save as').selectOption('png');
  await run(page,'Image Collage');
  let out=await download(page);expect(out.name).toBe('a-collage.png');expect(isPng(out.bytes)).toBe(true);
  let p=await decode(page,out.bytes);
  expect([p.width,p.height]).toEqual([250,210]);
  // Fill the cell: every cell is covered edge to edge by its own picture.
  for(const [x,y] of [[20,20],[119,99],[70,60]])expectPixel(p,x,y,RED,0);
  for(const [x,y] of [[130,20],[229,99],[180,60]])expectPixel(p,x,y,GREEN,0);
  for(const [x,y] of [[20,110],[119,189],[70,150]])expectPixel(p,x,y,BLUE,0);
  for(const [x,y] of [[0,0],[19,19],[125,60],[70,105],[180,150],[249,209],[230,100]])expectPixel(p,x,y,NAVY,0);
  // Show the whole picture, with the order changed by the arrows.
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(files);
  await page.getByRole('button',{name:'Move 私密-b.png up'}).click();
  await page.getByLabel('Fit each picture').selectOption('contain');
  await page.getByLabel('Columns (0 = automatic)').fill('3');
  await page.getByLabel('Cell width (px)').fill('100');
  await page.getByLabel('Cell height (px)').fill('100');
  await page.getByLabel('Gap between pictures (px)').fill('0');
  await page.getByLabel('Outer padding (px)').fill('0');
  await page.getByLabel('Background colour').fill('#112233');
  await page.getByLabel('Save as').selectOption('png');
  await run(page,'Image Collage');
  out=await download(page);expect(out.name).toBe('私密-b-collage.png');
  p=await decode(page,out.bytes);
  expect([p.width,p.height]).toEqual([300,100]);
  // Cell 1: the 50x200 green picture scaled to 25x100 in the middle. Cell 2: the 300x100 red one scaled to 100x33.
  expectPixel(p,50,50,GREEN,0);expectPixel(p,50,2,GREEN,0);expectPixel(p,20,50,NAVY,0);expectPixel(p,80,50,NAVY,0);
  expectPixel(p,150,50,RED,0);expectPixel(p,102,50,RED,0);expectPixel(p,150,20,NAVY,0);expectPixel(p,150,80,NAVY,0);
  expectPixel(p,250,50,BLUE,0);expectPixel(p,201,1,BLUE,0);
});
test('collage: automatic columns, JPG and WebP output, one picture, and a clear size limit',async({page})=>{
  const five=[RED,GREEN,BLUE,WHITE,BLACK].map((c,i)=>solid(`p${i}.png`,40,40,c));
  await open(page,'image/collage',five);
  await page.getByLabel('Cell width (px)').fill('50');
  await page.getByLabel('Cell height (px)').fill('50');
  await page.getByLabel('Gap between pictures (px)').fill('0');
  await page.getByLabel('Outer padding (px)').fill('0');
  await run(page,'Image Collage');
  let out=await download(page);expect(out.name).toBe('p0-collage.jpg');expect(isJpg(out.bytes)).toBe(true);
  let p=await decode(page,out.bytes);
  expect([p.width,p.height]).toEqual([150,100]);
  expectPixel(p,25,25,RED,12);expectPixel(p,75,25,GREEN,12);expectPixel(p,125,25,BLUE,12);expectPixel(p,25,75,WHITE,12);expectPixel(p,75,75,BLACK,12);expectPixel(p,125,75,WHITE,12);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(solid('solo.png',40,40,RED));
  await page.getByLabel('Save as').selectOption('webp');
  await page.getByLabel('Outer padding (px)').fill('16');
  await run(page,'Image Collage');
  out=await download(page);expect(isWebp(out.bytes)).toBe(true);
  p=await decode(page,out.bytes);expect([p.width,p.height]).toEqual([82,82]);expectPixel(p,41,41,RED,12);expectPixel(p,4,4,WHITE,12);
  
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(five);
  await page.getByLabel('Columns (0 = automatic)').fill('5');
  await page.getByLabel('Cell width (px)').fill('8000');
  await fails(page,'Image Collage','The limit is 16384 pixels per side');
  await page.getByLabel('Cell width (px)').fill('60');
  await run(page,'Image Collage');
});

// ---------------------------------------------------------------------------
// Sprite Sheet Generator
// ---------------------------------------------------------------------------
test('sprite sheet: frames, transparent gaps and frame data all agree',async({page})=>{
  const frames=[solid('walk-1.png',32,32,RED),solid('walk-2.png',32,32,GREEN),solid('Jump Up.png',16,24,BLUE),solid('walk-1.png',32,32,WHITE)];
  await open(page,'image/sprite-sheet',frames);
  await expect(page.getByLabel('Columns (0 = automatic)')).toHaveValue('0');
  await expect(page.getByLabel('Frame data')).toHaveValue('json');
  await page.getByLabel('Gap between frames (px)').fill('2');
  await page.getByLabel('Outer padding (px)').fill('1');
  await run(page,'Sprite Sheet Generator');
  await expect(page.locator('.output-file')).toHaveCount(2);
  const sheet=await download(page,0);const data=await download(page,1);
  expect(sheet.name).toBe('walk-1-sprite-sheet.png');expect(data.name).toBe('walk-1-sprite-sheet.json');
  const p=await decode(page,sheet.bytes);
  expect([p.width,p.height]).toEqual([68,68]);
  const json=JSON.parse(data.bytes.toString('utf8'));
  expect(json.meta).toMatchObject({image:'walk-1-sprite-sheet.png',size:{w:68,h:68},columns:2,rows:2,cell:{w:32,h:32},gap:2,padding:1});
  expect(Object.keys(json.frames)).toEqual(['walk-1.png','walk-2.png','Jump Up.png','walk-1-2.png']);
  expect(json.frames['walk-1.png'].frame).toEqual({x:1,y:1,w:32,h:32});
  expect(json.frames['walk-2.png'].frame).toEqual({x:35,y:1,w:32,h:32});
  expect(json.frames['Jump Up.png'].frame).toEqual({x:9,y:39,w:16,h:24});
  expect(json.frames['Jump Up.png'].sourceSize).toEqual({w:16,h:24});
  expect(json.frames['walk-1-2.png'].frame).toEqual({x:35,y:35,w:32,h:32});
  // Every frame rectangle in the data holds exactly that frame, and everything else is transparent.
  const colours=[RED,GREEN,BLUE,WHITE];
  const rects=Object.values(json.frames).map((f:any)=>f.frame);
  for(let y=0;y<68;y++)for(let x=0;x<68;x++){const i=rects.findIndex(r=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h);if(i<0)expect(p.at(x,y)[3],`gap pixel ${x},${y}`).toBe(0);else expect(p.at(x,y)).toEqual(colours[i]);}
});
test('sprite sheet: fixed columns, CSS frame data and image only',async({page})=>{
  const frames=[solid('a.png',20,10,RED),solid('b.png',20,10,GREEN),solid('c.png',20,10,BLUE)];
  await open(page,'image/sprite-sheet',frames);
  await page.getByLabel('Columns (0 = automatic)').fill('3');
  await page.getByLabel('Frame data').selectOption('css');
  await run(page,'Sprite Sheet Generator');
  let sheet=await download(page,0);const css=await download(page,1);
  let p=await decode(page,sheet.bytes);expect([p.width,p.height]).toEqual([60,10]);
  expectPixel(p,10,5,RED,0);expectPixel(p,30,5,GREEN,0);expectPixel(p,50,5,BLUE,0);
  expect(css.name).toBe('a-sprite-sheet.css');
  const sheetCss=css.bytes.toString('utf8');
  expect(sheetCss).toContain("background-image: url('a-sprite-sheet.png')");
  expect(sheetCss).toContain('.sprite-b { width: 20px; height: 10px; background-position: -20px -0px; }');
  expect(sheetCss).toContain('.sprite-c { width: 20px; height: 10px; background-position: -40px -0px; }');
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(frames);
  await page.getByLabel('Columns (0 = automatic)').fill('1');
  await page.getByLabel('Frame data').selectOption('none');
  await run(page,'Sprite Sheet Generator');
  await expect(page.locator('.output-file')).toHaveCount(1);
  sheet=await download(page,0);p=await decode(page,sheet.bytes);
  expect([p.width,p.height]).toEqual([20,30]);expectPixel(p,10,25,BLUE,0);
});

// ---------------------------------------------------------------------------
// Palette Extraction
// ---------------------------------------------------------------------------
const flag=png('flag.png',100,100,x=>x<60?RED:x<90?BLUE:GREEN);
test('palette: exact colours and shares of a known picture, in every format',async({page})=>{
  await open(page,'image/palette',flag);
  await expect(page.getByLabel('Number of colours')).toHaveValue('5');
  await expect(page.getByLabel('Save as')).toHaveValue('json');
  await run(page,'Palette Extraction');
  let out=await download(page);expect(out.name).toBe('flag-palette.json');
  const json=JSON.parse(out.bytes.toString('utf8'));
  expect(json).toMatchObject({source:'flag.png',width:100,height:100,palette:['#ff0000','#0000ff','#00ff00']});
  expect(json.colors).toEqual([{hex:'#ff0000',rgb:[255,0,0],percent:60},{hex:'#0000ff',rgb:[0,0,255],percent:30},{hex:'#00ff00',rgb:[0,255,0],percent:10}]);
  for(const [format,name] of [['txt','flag-palette.txt'],['css','flag-palette.css'],['png','flag-palette.png']]){
    await again(page);
    await page.getByLabel('Select files',{exact:true}).setInputFiles(flag);
    await page.getByLabel('Number of colours').fill('2');
    await page.getByLabel('Save as').selectOption(format);
    await run(page,'Palette Extraction');
    out=await download(page);expect(out.name).toBe(name);
    if(format==='txt')expect(out.bytes.toString('utf8')).toBe('#ff0000\n#0000ff\n');
    if(format==='css')expect(out.bytes.toString('utf8')).toBe(':root {\n  --color-1: #ff0000;\n  --color-2: #0000ff;\n}\n');
    if(format==='png'){const p=await decode(page,out.bytes);expect([p.width,p.height]).toEqual([320,160]);expectPixel(p,80,80,RED,0);expectPixel(p,240,80,BLUE,0);await expect(page.locator('.result-preview')).toBeVisible();}
  }
});
test('palette: true colours (not rounded), merged shades, transparency ignored, big photo sampled',async({page})=>{
  // (200,30,30) and (204,30,30) are one colour to the eye. Half of the picture is transparent and must not count.
  await open(page,'image/palette',png('shades.png',40,40,(x,y)=>y>=20?CLEAR:x<20?[200,30,30,255]:[204,30,30,255]));
  await run(page,'Palette Extraction');
  let json=JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(json.colors).toEqual([{hex:'#ca1e1e',rgb:[202,30,30],percent:100}]);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(fixture('私密-image.png'));
  await run(page,'Palette Extraction');
  json=JSON.parse((await download(page)).bytes.toString('utf8'));
  expect(json.source).toBe('私密-image.png');expect([json.width,json.height]).toEqual([1920,1080]);
  expect(json.palette.slice(0,2).sort()).toEqual(['#7439a7','#a5c859']);
  expect(json.colors[0].percent).toBeCloseTo(50,0);expect(json.colors[1].percent).toBeCloseTo(50,0);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(solid('nothing.png',10,10,CLEAR));
  await fails(page,'Palette Extraction','fully transparent');
});

// ---------------------------------------------------------------------------
// SVG Rasterizer
// ---------------------------------------------------------------------------
const svg=(name:string,body:string):Upload=>({name,mimeType:'image/svg+xml',buffer:Buffer.from(body,'utf8')});
const TWO_HALVES='<rect width="50" height="50" fill="#ff0000"/><rect x="50" width="50" height="50" fill="#0000ff"/>';
const sized=svg('halves.svg',`<?xml version="1.0" encoding="UTF-8"?>\n<!-- drawn by hand -->\n<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50">${TWO_HALVES}</svg>`);
test('svg rasterizer: sharp output at the requested width, height or scale',async({page})=>{
  await open(page,'image/svg-rasterizer',sized);
  await expect(page.getByLabel('Set the size by')).toHaveValue('width');
  await expect(page.getByLabel('Width (px)')).toHaveValue('1024');
  await expect(page.getByLabel('Save as')).toHaveValue('png');
  await page.getByLabel('Width (px)').fill('400');
  await run(page,'SVG Rasterizer');
  let out=await download(page);expect(out.name).toBe('halves-400x200.png');expect(isPng(out.bytes)).toBe(true);
  let p=await decode(page,out.bytes);
  expect([p.width,p.height]).toEqual([400,200]);
  // A stretched 100 pixel bitmap would smear the colour change over several pixels. Vector drawing keeps it exact.
  for(const y of [0,100,199]){expectPixel(p,0,y,RED,0);expectPixel(p,199,y,RED,0);expectPixel(p,200,y,BLUE,0);expectPixel(p,399,y,BLUE,0);}
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(sized);
  await page.getByLabel('Set the size by').selectOption('height');
  await page.getByLabel('Height (px)').fill('25');
  await run(page,'SVG Rasterizer');
  p=await decode(page,(await download(page)).bytes);expect([p.width,p.height]).toEqual([50,25]);expectPixel(p,24,12,RED,0);expectPixel(p,25,12,BLUE,0);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(sized);
  await page.getByLabel('Set the size by').selectOption('scale');
  await expect(page.getByLabel('Scale (1 = original size)')).toHaveValue('2');
  await page.getByLabel('Scale (1 = original size)').fill('3');
  await run(page,'SVG Rasterizer');
  out=await download(page);expect(out.name).toBe('halves-300x150.png');
  p=await decode(page,out.bytes);expect([p.width,p.height]).toEqual([300,150]);
});
test('svg rasterizer: viewBox-only drawings, transparency, backgrounds, JPG and WebP',async({page})=>{
  // No width or height at all: the shape comes from the viewBox. The right half is left empty.
  const open_=svg('图标 icon.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><rect width="10" height="10" fill="#00ff00"/></svg>');
  await open(page,'image/svg-rasterizer',open_);
  await run(page,'SVG Rasterizer');
  let out=await download(page);expect(out.name).toBe('图标 icon-1024x512.png');
  let p=await decode(page,out.bytes);
  expect([p.width,p.height]).toEqual([1024,512]);expectPixel(p,256,256,GREEN,0);expect(p.at(768,256)[3]).toBe(0);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(open_);
  await page.getByLabel('Width (px)').fill('200');
  await page.getByLabel('Keep the background transparent').uncheck();
  await page.getByLabel('Background colour').fill('#0000ff');
  await run(page,'SVG Rasterizer');
  p=await decode(page,(await download(page)).bytes);expectPixel(p,50,50,GREEN,0);expectPixel(p,150,50,BLUE,0);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(open_);
  await page.getByLabel('Width (px)').fill('200');
  await page.getByLabel('Save as').selectOption('jpg');
  await expect(page.getByLabel('Keep the background transparent')).toHaveCount(0);
  await expect(page.getByText('Quality')).toBeVisible();
  await run(page,'SVG Rasterizer');
  out=await download(page);expect(out.name).toBe('图标 icon-200x100.jpg');expect(isJpg(out.bytes)).toBe(true);
  // JPG has no transparency, so the empty half takes the background colour chosen above.
  p=await decode(page,out.bytes);expectPixel(p,50,50,GREEN,12);expectPixel(p,150,50,BLUE,12);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(open_);
  await page.getByLabel('Width (px)').fill('200');
  await page.getByLabel('Save as').selectOption('webp');
  await page.getByLabel('Keep the background transparent').check();
  await run(page,'SVG Rasterizer');
  out=await download(page);expect(isWebp(out.bytes)).toBe(true);
  p=await decode(page,out.bytes);expect([p.width,p.height]).toEqual([200,100]);expect(p.at(150,50)[3]).toBe(0);
});
test('svg rasterizer: physical units, linked files never fetched, bad files and bad sizes explained',async({page})=>{
  // 1in = 96px. The linked picture points at another site and must not be requested (the route guard would fail the test).
  await open(page,'image/svg-rasterizer',svg('inch.svg','<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1in" height="0.5in"><rect width="100%" height="100%" fill="#ff0000"/><image href="https://example.com/tracker.png" width="10" height="10"/></svg>'));
  await page.getByLabel('Set the size by').selectOption('scale');
  await page.getByLabel('Scale (1 = original size)').fill('1');
  await run(page,'SVG Rasterizer');
  const p=await decode(page,(await download(page)).bytes);expect([p.width,p.height]).toEqual([96,48]);expectPixel(p,90,40,RED,0);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(sized);
  await page.getByLabel('Set the size by').selectOption('width');
  await page.getByLabel('Width (px)').fill('20000');
  await fails(page,'SVG Rasterizer','The limit is 16384 pixels per side');
  await page.getByLabel('Width (px)').fill('64');
  await run(page,'SVG Rasterizer');
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(svg('broken.svg','<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" </svg>'));
  await fails(page,'SVG Rasterizer','broken.svg is not a valid SVG file');
  await page.getByRole('button',{name:'Clear files'}).click();
  await page.getByLabel('Select files',{exact:true}).setInputFiles({name:'fake.svg',mimeType:'image/svg+xml',buffer:solid('x.png',4,4,RED).buffer});
  await expect(page.getByRole('alert')).toContainText('This does not look like an SVG file');
  await expect(page.getByRole('button',{name:'SVG Rasterizer',exact:true})).toBeDisabled();
});

// ---------------------------------------------------------------------------
// Upscale Image
// ---------------------------------------------------------------------------
/** A PNG in any colour type (0 grey, 2 RGB, 4 grey+alpha, 6 RGBA), to exercise the tool's own PNG reader. */
function rawPng(name:string,w:number,h:number,colorType:number,channels:number,px:(x:number,y:number)=>number[]):Upload{
  const raw=Buffer.alloc((w*channels+1)*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw.set(px(x,y),y*(w*channels+1)+1+x*channels);
  const chunk=(type:string,data:Buffer)=>{const body=Buffer.concat([Buffer.from(type),data]);const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(body));return Buffer.concat([len,body,crc]);};
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=colorType;
  return{name,mimeType:'image/png',buffer:Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])};
}
// Four 8x6 quadrants: red, green, blue and fully transparent.
const quad=(x:number,y:number):Rgba=>y<6?(x<8?RED:GREEN):(x<8?BLUE:CLEAR);
test('upscale: 2x and 4x with both methods keep flat colour, transparency and exact size',async({page})=>{
  const source=png('icon.png',16,12,quad);
  await open(page,'ai/upscale',source);
  await expect(page.getByLabel('Scale factor')).toHaveValue('2');
  await expect(page.getByLabel('Interpolation')).toHaveValue('bicubic');
  for(const [scale,method] of [['2','bicubic'],['2','bilinear'],['4','bicubic'],['4','bilinear']] as const){
    await page.getByLabel('Scale factor').selectOption(scale);
    await page.getByLabel('Interpolation').selectOption(method);
    await run(page,'Upscale Image');
    const out=await download(page);const k=Number(scale);
    expect(out.name).toBe(`icon-upscaled-${scale}x.png`);expect(isPng(out.bytes)).toBe(true);
    const p=await decode(page,out.bytes);
    expect([p.width,p.height]).toEqual([16*k,12*k]);
    // Away from the quadrant borders the colours are untouched.
    for(const [x,y] of [[1,1],[6,4],[9,1],[14,4],[1,7],[6,10],[9,7],[14,10]])expect(p.at(x*k,y*k),`${scale}x ${method} at ${x},${y}`).toEqual(quad(x,y));
    // Across the red to green border the new pixels are a blend of the two, which is what interpolation means.
    const blend=p.at(8*k-1,3*k);expect(blend[0]).toBeGreaterThan(60);expect(blend[1]).toBeGreaterThan(20);expect(blend[2]).toBeLessThan(8);expect(blend[3]).toBe(255);
    await again(page);
    await page.getByLabel('Select files',{exact:true}).setInputFiles(source);
  }
});
test('upscale: grey, RGB and large real PNGs are read correctly, and wrong files are explained',async({page})=>{
  await open(page,'ai/upscale',rawPng('grey.png',10,10,0,1,x=>[x<5?40:200]));
  await run(page,'Upscale Image');
  let p=await decode(page,(await download(page)).bytes);
  expect([p.width,p.height]).toEqual([20,20]);expect(p.at(2,10)).toEqual([40,40,40,255]);expect(p.at(17,10)).toEqual([200,200,200,255]);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(rawPng('rgb.png',10,10,2,3,(x,y)=>y<5?[10,20,30]:[250,128,0]));
  await run(page,'Upscale Image');
  p=await decode(page,(await download(page)).bytes);expect(p.at(10,2)).toEqual([10,20,30,255]);expect(p.at(10,17)).toEqual([250,128,0,255]);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(rawPng('ga.png',10,10,4,2,x=>x<5?[90,255]:[90,0]));
  await run(page,'Upscale Image');
  p=await decode(page,(await download(page)).bytes);expect(p.at(2,10)).toEqual([90,90,90,255]);expect(p.at(17,10)[3]).toBe(0);
  // A real 1920x1080 PNG written by another encoder (all PNG filter types), upscaled to 4K.
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(fixture('私密-image.png'));
  await run(page,'Upscale Image');
  const big=await download(page);expect(big.name).toBe('私密-image-upscaled-2x.png');
  expect([big.bytes.readUInt32BE(16),big.bytes.readUInt32BE(20)]).toEqual([3840,2160]);
  await expect(page.locator('.result-preview')).toBeVisible();
  expect(await page.locator('.result-preview').evaluate(async(el:HTMLImageElement)=>{await el.decode();const c=document.createElement('canvas');c.width=el.naturalWidth;c.height=el.naturalHeight;const x=c.getContext('2d',{willReadFrequently:true})!;x.drawImage(el,0,0);return[Array.from(x.getImageData(500,1000,1,1).data),Array.from(x.getImageData(3300,1000,1,1).data)];})).toEqual([[165,200,89,255],[116,57,167,255]]);
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles({name:'photo.png',mimeType:'image/png',buffer:await readFile(fixture('scan.jpg'))});
  await expect(page.getByRole('alert')).toContainText('PNG only');
  await expect(page.getByRole('button',{name:'Upscale Image',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Clear files'}).click();
  await page.getByLabel('Select files',{exact:true}).setInputFiles(rawPng('huge.png',4100,4000,0,1,()=>[7]));
  await page.getByRole('button',{name:'Upscale Image',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('4100x4000');
});

// ---------------------------------------------------------------------------
// Remove Object
// ---------------------------------------------------------------------------
const SKY:Rgba=[40,120,200,255];
const scene=png('beach.png',1600,1200,(x,y)=>x>=600&&x<800&&y>=400&&y<600?RED:SKY);
/** Drags the mouse across the painting area. Coordinates are in painting-surface pixels. */
async function paint(page:Page,from:[number,number],to:[number,number]){
  const canvas=page.getByLabel('Mask painting area');const box=(await canvas.boundingBox())!;const width=await canvas.evaluate((c:HTMLCanvasElement)=>c.width);const k=box.width/width;
  await page.mouse.move(box.x+from[0]*k,box.y+from[1]*k);await page.mouse.down();await page.mouse.move(box.x+to[0]*k,box.y+to[1]*k,{steps:8});await page.mouse.up();
}
const marked=(page:Page)=>page.locator('.mask-editor [role=status]');
test('remove object: a painted object is filled from its surroundings, on a picture larger than the editor',async({page})=>{
  await open(page,'ai/object-remove',scene);
  await expect(marked(page)).toHaveText('Nothing is marked yet.');
  // The 1600x1200 picture is painted on an 800x600 surface, so the red square sits at 300-400 x 200-300 there.
  await page.getByLabel('Brush size in pixels').fill('40');
  for(const y of [205,235,265,295])await paint(page,[295,y],[405,y]);
  await expect(marked(page)).toHaveText(/^[2-5](\.\d)?% of the picture is marked\.$/);
  await run(page,'Remove Object');
  const out=await download(page);expect(out.name).toBe('beach-object-removed.png');
  const p=await decode(page,out.bytes);
  expect([p.width,p.height]).toEqual([1600,1200]);
  for(let y=380;y<620;y+=7)for(let x=580;x<820;x+=7)expectPixel(p,x,y,SKY,0);
  for(const [x,y] of [[0,0],[1599,1199],[100,500],[1500,500]])expectPixel(p,x,y,SKY,0);
});
test('remove object: eraser, undo, redo, clear, shortcuts and the no-mask message',async({page})=>{
  await open(page,'ai/object-remove',png('small.png',200,100,(x,y)=>(x>=90&&x<110&&y>=40&&y<60)||(x>=150&&x<160&&y>=40&&y<50)?RED:SKY));
  await page.getByRole('button',{name:'Remove Object',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Paint over the part you want to remove first');
  const percent=async()=>Number(((await marked(page).textContent())!.match(/^([\d.]+)%/)??['','0'])[1]);
  await expect(page.getByRole('button',{name:'Undo'})).toBeDisabled();
  await page.getByLabel('Brush size in pixels').fill('30');
  await paint(page,[80,50],[120,50]);
  await expect(marked(page)).toHaveText(/% of the picture is marked/);
  const full=await percent();expect(full).toBeGreaterThan(8);expect(full).toBeLessThan(12);
  await page.getByLabel('Eraser').check();
  await paint(page,[80,50],[100,50]);
  await expect.poll(percent).toBeLessThan(full-2);
  const erased=await percent();expect(erased).toBeGreaterThan(1);
  await page.getByRole('button',{name:'Undo'}).click();await expect.poll(percent).toBe(full);
  await page.getByRole('button',{name:'Undo'}).click();await expect(marked(page)).toHaveText('Nothing is marked yet.');
  await page.getByRole('button',{name:'Redo'}).click();await expect.poll(percent).toBe(full);
  await page.getByRole('button',{name:'Clear mask'}).click();await expect(marked(page)).toHaveText('Nothing is marked yet.');
  await page.getByRole('button',{name:'Undo'}).click();await expect.poll(percent).toBe(full);
  // Shortcuts work on the page but never while typing in a field.
  await page.locator('.mask-editor h3').click();
  await page.keyboard.press(']');await expect(page.getByLabel('Brush size in pixels')).toHaveValue('34');
  await page.keyboard.press('[');await expect(page.getByLabel('Brush size in pixels')).toHaveValue('30');
  await page.keyboard.press('e');await expect(page.getByLabel('Eraser')).not.toBeChecked();
  await page.getByText('Rename output files').click();
  await page.getByLabel('Name template').pressSequentially('e]');
  await expect(page.getByLabel('Eraser')).not.toBeChecked();await expect(page.getByLabel('Brush size in pixels')).toHaveValue('30');
  await run(page,'Remove Object');
  const p=await decode(page,(await download(page)).bytes);
  expect([p.width,p.height]).toEqual([200,100]);
  for(const [x,y] of [[92,50],[100,45],[108,55]])expectPixel(p,x,y,SKY,0);
  // The second red mark was never painted over, so it is still there.
  expectPixel(p,155,45,RED,0);expectPixel(p,5,5,SKY,0);
});
test('remove object: mask files are scaled to the picture, fills stay within the surrounding colours, bad masks are explained',async({page})=>{
  // A left to right grey ramp with a transparent corner. The mask is half the size of the picture.
  const ramp=png('ramp.png',64,64,(x,y)=>x<8&&y<8?CLEAR:[x*4,x*4,x*4,255]);
  const mask=png('mask.png',32,32,(x,y)=>x>=10&&x<20&&y>=10&&y<20?WHITE:BLACK);
  await page.goto('/ai/object-remove');
  await page.getByLabel('Select files',{exact:true}).setInputFiles([ramp,mask]);
  await expect(page.locator('.state-label')).toHaveText('ready');
  await expect(page.locator('.mask-editor')).toContainText('Using mask.png as the mask');
  await expect(page.getByLabel('Mask painting area')).toHaveCount(0);
  await run(page,'Remove Object');
  const p=await decode(page,(await download(page)).bytes);
  expect([p.width,p.height]).toEqual([64,64]);
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const inside=x>=20&&x<40&&y>=20&&y<40;const [r,g,b,a]=p.at(x,y);
    if(x<8&&y<8)expect(a).toBe(0);
    else if(!inside)expect([r,g,b,a]).toEqual([x*4,x*4,x*4,255]);
    else{expect(a).toBe(255);expect(r).toBe(g);expect(g).toBe(b);expect(r,`fill ${x},${y}`).toBeGreaterThanOrEqual(19*4);expect(r).toBeLessThanOrEqual(40*4);}
  }
  // The fill follows the ramp: its left edge is darker than its right edge.
  expect(p.at(21,30)[0]).toBeLessThan(p.at(38,30)[0]);
  for(const [bad,message] of [[png('wide.png',40,20,()=>WHITE),'Use a mask with the same shape as the picture'],[solid('black.png',64,64,BLACK),'The mask is empty'],[solid('white.png',64,64,WHITE),'The mask covers the whole picture']] as const){
    await page.getByRole('button',{name:/^(Process another|Clear files)$/}).click();
    await page.getByLabel('Select files',{exact:true}).setInputFiles([ramp,bad]);
    await fails(page,'Remove Object',message);
  }
  await page.getByRole('button',{name:'Clear files'}).click();
  await page.getByLabel('Select files',{exact:true}).setInputFiles([ramp,mask,mask]);
  await fails(page,'Remove Object','at most one mask picture');
});

// ---------------------------------------------------------------------------
// Search Documents
// ---------------------------------------------------------------------------
const NOTES=text('notes-笔记.txt','Invoice 4471 was sent on Monday.\nThe party paid the invoice in part.\n\nArt supplies: INVOICE pending, see invoice-2.\n');
const LEDGER=text('ledger.csv','id,note\n1,invoice ok\n2,café receipt\n','text/csv');
async function searchReport(page:Page){const out=await download(page);return{name:out.name,report:JSON.parse(out.bytes.toString('utf8'))};}
test('search documents: every match with its file, line and column, and every option',async({page})=>{
  await open(page,'ai/doc-search',[NOTES,LEDGER]);
  await page.getByRole('button',{name:'Search Documents',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Type a search term first.');
  await page.getByLabel('Search term').fill('invoice');
  await run(page,'Search Documents');
  let {name,report}=await searchReport(page);
  expect(name).toBe('notes-笔记-search.json');
  expect(report).toMatchObject({query:'invoice',caseSensitive:false,wholeWord:false,matchCount:5,cappedAt:null});
  expect(report.filesScanned).toEqual([{file:'notes-笔记.txt',encoding:'utf-8',uncertain:false},{file:'ledger.csv',encoding:'utf-8',uncertain:false}]);
  expect(report.hits.map((h:any)=>[h.file,h.line,h.column])).toEqual([['notes-笔记.txt',1,1],['notes-笔记.txt',2,20],['notes-笔记.txt',4,15],['notes-笔记.txt',4,36],['ledger.csv',2,3]]);
  expect(report.hits[1].excerpt).toContain('The party paid the invoice in part.');
  // Case-sensitive: only the lower-case ones.
  await again(page);await page.getByLabel('Select files',{exact:true}).setInputFiles([NOTES,LEDGER]);
  await page.getByLabel('Case-sensitive').check();
  await run(page,'Search Documents');
  ({report}=await searchReport(page));
  expect(report.caseSensitive).toBe(true);
  expect(report.hits.map((h:any)=>[h.file,h.line,h.column])).toEqual([['notes-笔记.txt',2,20],['notes-笔记.txt',4,36],['ledger.csv',2,3]]);
  // Whole words: "art" must not match "party" or "part".
  await again(page);await page.getByLabel('Select files',{exact:true}).setInputFiles([NOTES,LEDGER]);
  await page.getByLabel('Case-sensitive').uncheck();
  await page.getByLabel('Search term').fill('art');
  await run(page,'Search Documents');
  ({report}=await searchReport(page));expect(report.matchCount).toBe(3);
  await again(page);await page.getByLabel('Select files',{exact:true}).setInputFiles([NOTES,LEDGER]);
  await page.getByLabel('Whole words only').check();
  await run(page,'Search Documents');
  ({report}=await searchReport(page));
  expect(report.wholeWord).toBe(true);expect(report.hits.map((h:any)=>[h.line,h.column])).toEqual([[4,1]]);
  // Non-ASCII terms and no match at all.
  await again(page);await page.getByLabel('Select files',{exact:true}).setInputFiles([NOTES,LEDGER]);
  await page.getByLabel('Search term').fill('café');
  await run(page,'Search Documents');
  ({report}=await searchReport(page));expect(report.hits.map((h:any)=>[h.file,h.line,h.column])).toEqual([['ledger.csv',3,3]]);
  await again(page);await page.getByLabel('Select files',{exact:true}).setInputFiles([NOTES,LEDGER]);
  await page.getByLabel('Search term').fill('zebra');
  await run(page,'Search Documents');
  ({report}=await searchReport(page));expect(report.matchCount).toBe(0);expect(report.hits).toEqual([]);
});
test('search documents: 1000 match cap, other encodings, JSON and Markdown input, wrong files',async({page})=>{
  await open(page,'ai/doc-search',text('big.log','error here\n'.repeat(1500)));
  await page.getByLabel('Search term').fill('error');
  await run(page,'Search Documents');
  let {report}=await searchReport(page);
  expect(report.matchCount).toBe(1000);expect(report.cappedAt).toBe(1000);expect(report.hits[999]).toMatchObject({line:1000,column:1});
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles([{name:'latin.txt',mimeType:'text/plain',buffer:Buffer.from('caf\xe9 error\n','latin1')},text('data.json','{"error":"none"}','application/json'),text('readme.md','# Error list\n','text/markdown')]);
  await run(page,'Search Documents');
  ({report}=await searchReport(page));
  expect(report.matchCount).toBe(3);
  expect(report.filesScanned[0]).toEqual({file:'latin.txt',encoding:'windows-1252 (fallback)',uncertain:true});
  expect(report.hits[0].excerpt).toBe('café error ');
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles({name:'binary.txt',mimeType:'text/plain',buffer:Buffer.from([80,75,3,4,0,0,0,0,1,2,3])});
  await fails(page,'Search Documents','binary.txt is not a text file');
  await page.getByRole('button',{name:'Clear files'}).click();
  await page.getByLabel('Select files',{exact:true}).setInputFiles(fixture('one.pdf'));
  await expect(page.getByRole('alert')).toContainText('Choose a valid TXT, MD, CSV, LOG, JSON file');
  await page.getByRole('button',{name:'Clear files'}).click();
  await page.getByLabel('Select files',{exact:true}).setInputFiles(text('empty.txt',''));
  await expect(page.getByRole('alert')).toContainText('empty file');
});

// ---------------------------------------------------------------------------
// Summarize Document
// ---------------------------------------------------------------------------
const SOLAR=['Solar panels turn sunlight into electricity for homes and factories.','My neighbour once painted his fence a strange shade of green.','Cheaper solar panels have made solar electricity the fastest growing source of power.','Lunch on Tuesday was a rather ordinary cheese sandwich.','Storing solar electricity in batteries lets homes use solar power after sunset.','The meeting room on the third floor has a broken chair.'];
test('summarize: keeps the asked number of real sentences, in order, with sources',async({page})=>{
  const doc=text('solar report.txt',SOLAR.join(' ')+'\n');
  await open(page,'ai/doc-summarize',doc);
  await expect(page.getByLabel('Sentences to keep')).toHaveValue('5');
  await page.getByLabel('Sentences to keep').fill('3');
  await run(page,'Summarize Document');
  let out=await download(page);expect(out.name).toBe('solar report-summary.md');
  let md=out.bytes.toString('utf8');
  const picked=(s:string)=>[...s.matchAll(/^\d+\. (.+)$/gm)].map(m=>m[1]);
  // The three sentences about solar power share the frequent words, the three off-topic ones do not.
  expect(picked(md)).toEqual([SOLAR[0],SOLAR[2],SOLAR[4]]);
  expect(md).toContain('# Extractive summary (local, top 3)');
  expect((md.match(/source: solar report\.txt sentence #/g)??[]).length).toBe(3);
  expect(md).toContain('source: solar report.txt sentence #3');
  expect(md).toContain('- solar report.txt (utf-8)');
  expect(md).not.toContain(EM_DASH);
  // More sentences asked for than exist: all of them, still in source order.
  await again(page);await page.getByLabel('Select files',{exact:true}).setInputFiles(doc);
  await page.getByLabel('Sentences to keep').fill('20');
  await run(page,'Summarize Document');
  md=(await download(page)).bytes.toString('utf8');expect(picked(md)).toEqual(SOLAR);
  // Two files: each sentence names the file it came from.
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles([text('a.md',`# Notes\n\n${SOLAR[0]} ${SOLAR[1]}\n`,'text/markdown'),text('b.txt',`${SOLAR[2]} ${SOLAR[3]}\n`)]);
  await page.getByLabel('Sentences to keep').fill('2');
  await run(page,'Summarize Document');
  md=(await download(page)).bytes.toString('utf8');
  expect(picked(md)).toEqual([SOLAR[0],SOLAR[2]]);expect(md).toContain('source: a.md sentence #');expect(md).toContain('source: b.txt sentence #');
  await again(page);
  await page.getByLabel('Select files',{exact:true}).setInputFiles(text('tiny.txt','ok\nyes\n'));
  await fails(page,'Summarize Document','No full sentences were found');
});

// ---------------------------------------------------------------------------
// Classify Document
// ---------------------------------------------------------------------------
test('classify: labels follow the keyword rules and list the matched terms',async({page})=>{
  const classify=async(files:Upload|Upload[])=>{await page.getByLabel('Select files',{exact:true}).setInputFiles(files);await run(page,'Classify Document');const out=await download(page);await again(page);return{name:out.name,report:JSON.parse(out.bytes.toString('utf8'))};};
  await page.goto('/ai/doc-classify');
  let {name,report}=await classify(text('bill.txt','INVOICE\nInvoice number: 4471\nBilled to: Asha Rao\nDue date: 1 March\nAmount due: 1,200\n'));
  expect(name).toBe('bill-classification.json');
  expect(report.method).toBe('keyword rules only (not machine learning)');
  expect(report.labels[0]).toMatchObject({label:'invoice',hitCount:5,matchedTerms:['invoice','invoice number','billed to','due date','amount due']});
  expect(report.labels[0].confidence).toBeGreaterThan(0.5);expect(report.labels[0].confidence).toBeLessThanOrEqual(0.95);
  ({report}=await classify(text('cv.md','# Curriculum Vitae\n\n## Work experience\nEngineer\n\n## Education\nBSc\n\n## Skills\nWelding\n','text/markdown')));
  expect(report.labels[0].label).toBe('resume');expect(report.labels[0].matchedTerms).toEqual(['curriculum vitae','work experience','education','skills']);
  ({report}=await classify(text('deal.txt','This Agreement is made today. Each party shall hereby indemnify the other. Governing law: India. Termination needs notice.\n')));
  expect(report.labels[0].label).toBe('contract');
  ({report}=await classify(text('poem.txt','Roses are red and violets are blue.\n')));
  expect(report.labels).toEqual([{label:'unknown',matchedTerms:[],hitCount:0,confidence:0}]);expect(report.notice).toContain('No rule matched');
  ({report}=await classify([text('one.txt','Patient shows symptoms.\n'),text('two.txt','Diagnosis and dosage follow. Prescription attached.\n')]));
  expect(report.files).toEqual(['one.txt','two.txt']);expect(report.labels[0]).toMatchObject({label:'medical',hitCount:5});
});

// ---------------------------------------------------------------------------
// Tool pages: text, layout and descriptions
// ---------------------------------------------------------------------------
const PAGES:[string,Upload|Upload[]][]=[['image/blur-pixelate',solid('a.png',300,200,RED)],['image/borders',solid('a.png',300,200,RED)],['image/collage',[solid('a.png',300,200,RED),solid('b.png',300,200,BLUE)]],['image/sprite-sheet',[solid('a.png',32,32,RED),solid('b.png',32,32,BLUE)]],['image/palette',solid('a.png',300,200,RED)],['image/svg-rasterizer',sized],['ai/upscale',solid('a.png',30,20,RED)],['ai/object-remove',solid('a.png',300,200,RED)],['ai/doc-search',NOTES],['ai/doc-summarize',NOTES],['ai/doc-classify',NOTES]];
test('tool pages: no sideways scroll on a phone, no em dash, related tools listed, only real options shown',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  for(const [slug,files] of PAGES){
    await open(page,slug,files);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),`${slug} overflows sideways`).toBeLessThanOrEqual(0);
    expect(await page.evaluate(()=>[...document.querySelectorAll('.processing-workspace input:not(.visually-hidden),.processing-workspace select,.processing-workspace canvas,.processing-workspace img')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&(r.left<0||r.right>innerWidth+0.5);}).length),`${slug} has a control off screen`).toBe(0);
    expect(await page.locator('body').innerText()).not.toContain(EM_DASH);
    await expect(page.locator('.related .tool-link'),`${slug} related tools`).toHaveCount(3);
    if(slug.startsWith('image/')){await expect(page.getByLabel('Output format',{exact:true})).toHaveCount(0);await expect(page.getByText('Select your file.')).toHaveCount(0);}
  }
});

// ---------------------------------------------------------------------------
// Model manager
// ---------------------------------------------------------------------------
const MODELS:[string,string,string,string][]=[['Speech to text','transcription','whisper-transcribe','Transcribe Audio'],['Background removal','background_removal','imgly-background','Remove Background'],['Text recognition (OCR)','ocr','tesseract-ocr','OCR PDF']];
const card=(page:Page,name:string)=>page.getByRole('region',{name,exact:true});
const mbText=(bytes:number)=>`${(bytes/1048576).toFixed(1)} MB`;
async function pack(page:Page){return page.evaluate(async()=>(await fetch('/offline-pack.json')).json()) as Promise<{cacheName:string;groups:Record<string,{assets:string[];bytes:number}>}>;}
const cachedCount=(page:Page,assets:string[])=>page.evaluate(async list=>(await Promise.all(list.map(a=>caches.match(a)))).filter(Boolean).length,assets);
test('model manager: lists exactly the models the tools use, with true sizes, and fetches nothing on its own',async({page})=>{
  const engineRequests:string[]=[];
  page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/engines/'))engineRequests.push(r.url());});
  await page.goto('/models');
  await expect(page.getByRole('heading',{name:'Model manager.'})).toBeVisible();
  const manifest=await pack(page);
  await expect(page.locator('.model-card')).toHaveCount(3);
  for(const [name,group,id,tool] of MODELS){
    const c=card(page,name);
    await expect(c.locator('.model-status')).toHaveText('Not downloaded');
    await expect(c).toContainText(`${mbText(manifest.groups[group].bytes)} in ${manifest.groups[group].assets.length} files`);
    await expect(c.locator('code')).toHaveText(id);
    await expect(c.getByRole('link',{name:tool,exact:true})).toBeVisible();
    await expect(c.getByRole('button',{name:'Download',exact:true})).toBeEnabled();
    await expect(c.getByRole('button',{name:'Delete',exact:true})).toBeDisabled();
  }
  await expect(page.locator('.category-heading [role=status]')).toHaveText('No models on this device yet.');
  // Every linked tool exists, and each of those tools really loads files from the pack its card downloads.
  for(const [name,,,tool] of MODELS){const href=await card(page,name).getByRole('link',{name:tool,exact:true}).getAttribute('href');expect((await page.request.get(href!)).status()).toBe(200);}
  expect(manifest.groups.transcription.assets.some(a=>a.includes('whisper'))).toBe(true);
  expect(manifest.groups.ocr.assets.some(a=>a.includes('traineddata'))).toBe(true);
  expect(manifest.groups.background_removal.assets.every(a=>a.includes('imgly')||a.includes('ort'))).toBe(true);
  // The five local AI tools are named as needing no model.
  const notes=page.locator('.model-notes');
  for(const tool of ['Upscale Image','Remove Object','Search Documents','Summarize Document','Classify Document'])await expect(notes.getByRole('link',{name:tool,exact:true})).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain(EM_DASH);
  expect(engineRequests).toEqual([]);
});
test('model manager: cards keep a gap in every layout and fit a phone',async({page})=>{
  for(const [width,columns] of [[1280,3],[800,2],[390,1]] as const){
    await page.setViewportSize({width,height:844});
    await page.goto('/models');
    await expect(card(page,'Text recognition (OCR)').locator('.model-status')).toHaveText('Not downloaded');
    const boxes=await page.locator('.model-card').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,bottom:r.bottom};}));
    expect(new Set(boxes.map(b=>Math.round(b.left))).size).toBe(columns);
    for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
      const a=boxes[i],b=boxes[j];
      const gapX=Math.max(b.left-a.right,a.left-b.right),gapY=Math.max(b.top-a.bottom,a.top-b.bottom);
      expect(Math.max(gapX,gapY),`cards ${i} and ${j} at ${width}px`).toBeGreaterThanOrEqual(16);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
  }
});
test('model manager: download stores the files the tools load, they work offline, delete removes them',async({page,context})=>{
  test.setTimeout(300000);
  await page.goto('/models');
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.reload();
  expect(await page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
  const manifest=await pack(page);
  let total=0;
  for(const [name,group] of MODELS){
    const c=card(page,name);const {assets,bytes}=manifest.groups[group];total+=bytes;
    await c.getByRole('button',{name:'Download',exact:true}).click();
    await expect(c.locator('.model-status')).toHaveText(`Downloaded (${mbText(bytes)}). Ready offline.`,{timeout:120000});
    await expect(c.getByRole('button',{name:'Download',exact:true})).toBeDisabled();
    expect(await cachedCount(page,assets)).toBe(assets.length);
    await expect(page.locator('.category-heading [role=status]')).toHaveText(`Models on this device: ${mbText(total)}.`);
  }
  // Offline, the service worker serves the very URLs the tool workers request.
  const samples=MODELS.map(([,group])=>manifest.groups[group].assets.reduce((a,b)=>a.length>=b.length?a:b));
  await context.setOffline(true);
  const offlineSizes=await page.evaluate(async list=>Promise.all(list.map(async a=>{const r=await fetch(a);return r.ok?(await r.blob()).size:-1;})),samples);
  for(const size of offlineSizes)expect(size).toBeGreaterThan(0);
  await page.reload();
  for(const [name] of MODELS){await expect(card(page,name).locator('.model-status')).toHaveText(/^Downloaded/);await expect(card(page,name).getByRole('button',{name:'Download',exact:true})).toBeDisabled();}
  await expect(page.getByText('You are offline.')).toBeVisible();
  // Delete works offline too, one model at a time, and leaves the others alone.
  for(const [name,group] of MODELS){
    const c=card(page,name);const {assets,bytes}=manifest.groups[group];total-=bytes;
    await c.getByRole('button',{name:'Delete',exact:true}).click();
    await expect(c.locator('.model-status')).toHaveText('Not downloaded');
    expect(await cachedCount(page,assets)).toBe(0);
    await expect(page.locator('.category-heading [role=status]')).toHaveText(total>1000?`Models on this device: ${mbText(total)}.`:'No models on this device yet.');
    await expect(c.getByRole('button',{name:'Delete',exact:true})).toBeDisabled();
  }
  const gone=await page.evaluate(async list=>Promise.all(list.map(a=>fetch(a).then(r=>r.ok,()=>false))),samples);
  expect(gone).toEqual([false,false,false]);
  problems=problems.filter(p=>!/Failed to load resource|net::ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(p));
  await context.setOffline(false);
});
test('model manager: partial downloads are shown honestly and finished by Download',async({page})=>{
  await page.goto('/models');
  const manifest=await pack(page);const {assets,bytes,}=manifest.groups.ocr;
  const firstSize=await page.evaluate(async({cacheName,asset})=>{const cache=await caches.open(cacheName);await cache.add(asset);return(await(await cache.match(asset))!.blob()).size;},{cacheName:manifest.cacheName,asset:assets[0]});
  await page.reload();
  const c=card(page,'Text recognition (OCR)');
  await expect(c.locator('.model-status')).toHaveText(`Partly downloaded: 1 of ${assets.length} files (${mbText(firstSize)}). Press Download to finish.`);
  await expect(c.getByRole('button',{name:'Delete',exact:true})).toBeEnabled();
  await c.getByRole('button',{name:'Download',exact:true}).click();
  await expect(c.locator('.model-status')).toHaveText(`Downloaded (${mbText(bytes)}). Ready offline.`,{timeout:120000});
  await c.getByRole('button',{name:'Delete',exact:true}).click();
  await expect(c.locator('.model-status')).toHaveText('Not downloaded');
});
test.describe('model manager without a service worker',()=>{
  // Requests that a service worker makes cannot be paused from a test, so this one runs without it.
  // The page itself does not need the service worker to download, cancel or delete.
  test.use({serviceWorkers:'block'});
  test('model manager: a running download can be cancelled and leaves nothing half-saved',async({page})=>{
  await page.goto('/models');
  const manifest=await pack(page);
  // Hold every file of the pack back (model files and the worker bundle) so the download is still running when Cancel is pressed.
  let release=()=>{};const held=new Promise<void>(r=>{release=r;});
  const packFiles=new Set<string>(manifest.groups.transcription.assets);
  await page.route(url=>packFiles.has(url.pathname),async route=>{await held;await route.continue().catch(()=>{});});
  const w=card(page,'Speech to text');
  await w.getByRole('button',{name:'Download',exact:true}).click();
  await expect(w.locator('.model-status')).toHaveText(/^Downloading: 0 of \d+ files$/);
  await expect(card(page,'Background removal').getByRole('button',{name:'Download',exact:true})).toBeDisabled();
  await w.getByRole('button',{name:'Cancel download'}).click();
  await expect(w.locator('.model-status')).toHaveText('Not downloaded');
  await expect(page.getByRole('alert')).toHaveCount(0);
  release();
  await expect(w.getByRole('button',{name:'Download',exact:true})).toBeEnabled();
  expect(await cachedCount(page,manifest.groups.transcription.assets)).toBe(0);
  // The only expected console lines: the cancelled requests, and Playwright saying it blocked the service worker.
  problems=problems.filter(p=>!/Failed to load resource|ERR_ABORTED|ERR_FAILED|Service Worker registration blocked by Playwright/.test(p));
  // After cancelling, Download starts again from the beginning and finishes.
  await w.getByRole('button',{name:'Download',exact:true}).click();
  await expect(w.locator('.model-status')).toHaveText(`Downloaded (${mbText(manifest.groups.transcription.bytes)}). Ready offline.`,{timeout:120000});
  await w.getByRole('button',{name:'Delete',exact:true}).click();
  await expect(w.locator('.model-status')).toHaveText('Not downloaded');
  });
});
