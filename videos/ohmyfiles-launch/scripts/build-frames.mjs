import { mkdir, writeFile } from 'node:fs/promises';

const out = new URL('../compositions/frames/', import.meta.url);
await mkdir(out, { recursive: true });

const fontFaces = `
@font-face{font-family:"DM Sans";src:url("assets/fonts/captured-dm-sans-latin-400-normal-CW0RaeGs.woff2") format("woff2");font-weight:400;font-style:normal;font-display:block}
@font-face{font-family:"DM Sans";src:url("assets/fonts/captured-dm-sans-latin-600-normal-Aqo67rzb.woff2") format("woff2");font-weight:600;font-style:normal;font-display:block}
@font-face{font-family:"Manrope";src:url("assets/fonts/captured-manrope-latin-600-normal-4f0koTD-.woff2") format("woff2");font-weight:600;font-style:normal;font-display:block}
`;

function frame(id, duration, markup, css, motion) {
  return `<template>
<style>
${fontFaces}
*{box-sizing:border-box}
#root{position:relative;width:100%;height:100%;overflow:hidden;color:#292C26;font-family:"DM Sans",sans-serif}
.clip{position:absolute;inset:0}
.f-bg{background:#F8F9F5}
.eyebrow{font:600 26px/1.15 "Manrope",sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#4A581C}
.display{font:600 106px/.96 "DM Sans",sans-serif;letter-spacing:-.055em;color:#292C26}
.body-copy{font:400 40px/1.22 "DM Sans",sans-serif;color:#4c5148}
.rule{height:3px;background:#4A581C;transform-origin:left center}
.pill{display:flex;align-items:center;justify-content:center;border:2px solid #4A581C;border-radius:12px;background:#E1EAC0;color:#3A4516;font:600 28px/1 "Manrope",sans-serif;letter-spacing:.04em}
.product-window{position:absolute;overflow:hidden;border:3px solid #dfe3d8;border-radius:28px;background:#fff}
.product-window img{display:block;width:100%;height:100%;object-fit:cover;object-position:center 48%}
.captured-label{position:absolute;padding:14px 18px;border:2px solid #dfe3d8;border-radius:8px;background:#F8F9F5;color:#292C26;font:600 24px/1 "Manrope",sans-serif}
${css}
</style>
<div id="root" data-composition-id="${id}" data-start="0" data-duration="${duration}" data-width="1080" data-height="1920">
<div id="bg-${id}" class="clip f-bg" data-start="0" data-duration="${duration}" data-track-index="0"></div>
${markup}
</div>
<script>
const tl=gsap.timeline({paused:true});
${motion}
window.__timelines["${id}"]=tl;
</script>
</template>`;
}

const frames = [
  ['01-hook', 2.879, `
<div class="f01-top eyebrow">YOUR FILE. YOUR BROWSER.</div>
<div class="f01-question"><span class="f01-word">NEED</span><span class="f01-word">A FILE</span></div>
<div class="f01-fixed eyebrow">FIXED FAST, WITHOUT THE UPLOAD</div>
<div class="f01-token f01-pdf">.pdf</div><div class="f01-token f01-jpg">.jpg</div><div class="f01-token f01-mp4">.mp4</div>
<div class="f01-rule rule"></div>
<div class="f01-stays display">STAYS HERE.</div>
`, `
.f01-top{position:absolute;left:84px;top:200px}
.f01-question{position:absolute;left:84px;top:400px;display:flex;flex-direction:column;font:600 142px/.88 "DM Sans",sans-serif;letter-spacing:-.07em}
.f01-word{display:block}
.f01-fixed{position:absolute;left:92px;top:790px;color:#62685e}
.f01-token{position:absolute;left:84px;top:895px;font:600 210px/.9 "DM Sans",sans-serif;letter-spacing:-.07em;color:#4A581C}
.f01-jpg{color:#70548E}.f01-mp4{color:#386783}
.f01-rule{position:absolute;left:86px;top:1240px;width:900px}
.f01-stays{position:absolute;left:84px;top:1370px;font-size:112px;color:#4A581C}
`, `
tl.fromTo(".f01-question",{y:34,opacity:0},{y:0,opacity:1,duration:.46,ease:"power3.out"},.06);
tl.fromTo(".f01-pdf",{scale:.9,opacity:0},{scale:1,opacity:1,duration:.25,ease:"power3.out"},.73);
tl.to(".f01-pdf",{opacity:0,duration:.01},1.03);tl.fromTo(".f01-jpg",{opacity:0},{opacity:1,duration:.01},1.03);
tl.to(".f01-jpg",{opacity:0,duration:.01},1.20);tl.fromTo(".f01-mp4",{opacity:0},{opacity:1,duration:.01},1.20);
tl.fromTo(".f01-rule",{scaleX:0},{scaleX:1,duration:.42,ease:"power3.out"},1.38);
tl.fromTo(".f01-stays",{y:24,opacity:0},{y:0,opacity:1,duration:.52,ease:"power3.out"},1.55);
tl.fromTo(".f01-fixed,.f01-foot",{opacity:0},{opacity:1,duration:.3,ease:"power2.out"},1.78);
`],
  ['02-product', 3.994, `
<div class="f02-top eyebrow">OHMYFILES / A PRIVATE FILE WORKBENCH</div>
<div class="f02-mark"><img src="assets/logo-7827bd6c.svg" alt=""></div>
<div class="f02-name">ohmyfiles<span>.</span></div>
<div class="f02-tagline body-copy">Good things. Smaller files. <strong>All yours.</strong></div>
<div class="f02-window product-window"><img src="assets/mobile-home.png" alt="Captured OhMyFiles home screen"></div>
<div class="f02-chip f02-pdf">PDF</div><div class="f02-chip f02-image">IMAGES</div><div class="f02-chip f02-audio">AUDIO</div><div class="f02-chip f02-video">VIDEO</div>
<div class="f02-footer eyebrow">PRIVATE BY DESIGN</div>
`, `
.f02-top{position:absolute;left:84px;top:200px}
.f02-mark{position:absolute;left:120px;top:268px;width:116px;height:116px;border-radius:25px;background:#DDE8B8;display:grid;place-items:center}
.f02-mark img{width:78px;height:78px}
.f02-name{position:absolute;left:274px;top:282px;font:600 86px/.95 "DM Sans",sans-serif;letter-spacing:-.065em;color:#292C26}
.f02-name span{color:#4A581C}
.f02-tagline{position:absolute;left:86px;top:410px}.f02-tagline strong{color:#4A581C;font-weight:600}
.f02-window{left:130px;top:480px;width:820px;height:950px}
.f02-window img{object-position:center top}
.f02-chip{position:absolute;padding:14px 18px;border-radius:8px;font:600 22px/1 "Manrope",sans-serif;letter-spacing:.12em}
.f02-pdf{left:94px;top:910px;background:#F4E7DE;color:#9C442F}.f02-image{right:92px;top:1008px;background:#E8EDDB;color:#506A32}
.f02-audio{left:98px;top:1235px;background:#EEE8F3;color:#6D4E8D}.f02-video{right:92px;top:1334px;background:#E1EBF0;color:#386783}
.f02-footer{position:absolute;left:88px;top:1570px;color:#4A581C}
`, `
tl.fromTo(".f02-mark",{scale:.72,opacity:0,rotation:-8},{scale:1,opacity:1,rotation:0,duration:.62,ease:"power3.out"},.03);
tl.fromTo(".f02-name",{x:42,opacity:0},{x:0,opacity:1,duration:.52,ease:"power3.out"},.42);
tl.fromTo(".f02-tagline",{y:20,opacity:0},{y:0,opacity:1,duration:.42,ease:"power3.out"},1.28);
tl.fromTo(".f02-window",{y:46,scale:.96,opacity:0},{y:0,scale:1,opacity:1,duration:.62,ease:"power3.out"},1.48);
tl.fromTo(".f02-pdf,.f02-image,.f02-audio,.f02-video",{y:18,opacity:0},{y:0,opacity:1,duration:.32,stagger:.16,ease:"power3.out"},2.31);
tl.fromTo(".f02-footer",{opacity:0},{opacity:1,duration:.32,ease:"power2.out"},3.32);
`],
  ['03-pdf', 4.969, `
<div class="f03-top eyebrow">01 / PDF TOOLS</div>
<div class="f03-title display">PDFs,<br><span>sorted.</span></div>
<div class="f03-window product-window"><img src="assets/mobile-pdf-merge-result.png" alt="Captured completed PDF merge screen"></div>
<div class="f03-side f03-side-a eyebrow">MERGE</div><div class="f03-side f03-side-b eyebrow">PROTECT</div><div class="f03-side f03-side-c eyebrow">EXPORT</div>
<div class="f03-cursor"><svg viewBox="0 0 44 58" aria-hidden="true"><path d="M4 3v45l11-11 8 17 9-4-8-17 15-1L4 3z" fill="#4A581C" stroke="#F8F9F5" stroke-width="3"/></svg></div>
<div class="f03-lock"><img src="assets/svg-c7988a8d.svg" alt=""></div>
`, `
.f03-top{position:absolute;left:82px;top:200px}
.f03-title{position:absolute;left:82px;top:245px;font-size:112px;z-index:2}.f03-title span{color:#4A581C}
.f03-window{left:198px;top:500px;width:690px;height:850px;border-radius:24px}
.f03-side{position:absolute;right:76px;padding:12px 16px;background:#E1EAC0;color:#3A4516;border:2px solid #4A581C;border-radius:8px}
.f03-side-a{top:590px}.f03-side-b{top:860px}.f03-side-c{top:1130px;background:#F4E7DE;color:#9C442F;border-color:#9C442F}
.f03-cursor{position:absolute;left:770px;top:700px;width:54px;height:70px;z-index:3}.f03-cursor svg{width:100%;height:100%}
.f03-lock{position:absolute;left:99px;top:1250px;width:72px;height:72px;border:3px solid #4A581C;border-radius:50%;display:grid;place-items:center}.f03-lock img{width:42px;height:42px}
`, `
tl.fromTo(".f03-title",{y:30,opacity:0},{y:0,opacity:1,duration:.44,ease:"power3.out"},.04);
tl.fromTo(".f03-window",{y:38,scale:.97,opacity:0},{y:0,scale:1,opacity:1,duration:.54,ease:"power3.out"},.28);
tl.fromTo(".f03-cursor",{x:-80,y:45,opacity:0},{x:0,y:0,opacity:1,duration:.38,ease:"power3.out"},.97);
tl.to(".f03-cursor",{x:-130,y:230,duration:.44,ease:"power2.inOut"},1.80);
tl.fromTo(".f03-lock",{scale:.76,opacity:0},{scale:1,opacity:1,duration:.36,ease:"power3.out"},1.92);
tl.fromTo(".f03-side-a",{x:40,opacity:0},{x:0,opacity:1,duration:.32,ease:"power3.out"},.97);
tl.fromTo(".f03-side-b",{x:40,opacity:0},{x:0,opacity:1,duration:.32,ease:"power3.out"},2.20);
tl.fromTo(".f03-side-c",{x:40,opacity:0},{x:0,opacity:1,duration:.32,ease:"power3.out"},3.14);
tl.to(".f03-cursor",{x:-30,y:480,duration:.56,ease:"power2.inOut"},3.14);
`],
  ['04-image', 4.412, `
<div class="f04-top eyebrow">02 / IMAGE TOOLS</div>
<div class="f04-screen product-window"><img src="assets/mobile-image-resize.png" alt="Captured image resize workspace"></div>
<div class="f04-stack">
<div class="f04-card f04-resize"><span>RESIZE</span><b>↘</b></div>
  <div class="f04-card f04-clean"><span>STRIP METADATA</span><b>⌁</b></div>
  <div class="f04-card f04-share"><span>SHARE CLEANER</span><b>↓</b></div>
</div>
<div class="f04-bottom eyebrow">CLEAR CONTROLS. CLEAN COPY.</div>
`, `
.f04-top{position:absolute;left:82px;top:200px}
.f04-screen{left:350px;top:275px;width:680px;height:1100px;border-radius:22px}
.f04-stack{position:absolute;left:70px;top:535px;width:260px;display:flex;flex-direction:column;gap:20px;z-index:2}
.f04-card{width:260px;height:126px;padding:16px;border:2px solid #4A581C;border-radius:8px;background:#F8F9F5;display:grid;grid-template-columns:1fr 36px;align-items:center;gap:6px;font:600 20px/1.1 "Manrope",sans-serif;color:#292C26}
.f04-card b{font:600 40px/1 "DM Sans",sans-serif;color:#4A581C;text-align:center}
.f04-clean{background:#E1EAC0}.f04-share{background:#4A581C;color:#F8F9F5}.f04-share b{color:#DDE8B8}
.f04-bottom{position:absolute;left:82px;top:1500px;color:#4A581C}
`, `
tl.fromTo(".f04-screen",{x:42,opacity:0,scale:.98},{x:0,opacity:1,scale:1,duration:.54,ease:"power3.out"},.04);
tl.fromTo(".f04-resize",{x:-48,opacity:0},{x:0,opacity:1,duration:.38,ease:"power3.out"},.04);
tl.fromTo(".f04-clean",{x:-48,opacity:0},{x:0,opacity:1,duration:.38,ease:"power3.out"},1.67);
tl.fromTo(".f04-share",{x:-48,opacity:0},{x:0,opacity:1,duration:.38,ease:"power3.out"},2.90);
tl.fromTo(".f04-bottom",{opacity:0},{opacity:1,duration:.36,ease:"power2.out"},3.45);
`],
  ['05-audio', 4.923, `
<div class="f05-top eyebrow">03 / AUDIO TOOLS</div>
<div class="f05-title display">Keep the<br><span>good part.</span></div>
<div class="f05-window product-window"><img src="assets/mobile-audio-trim-result.png" alt="Captured completed audio trim with five-second player"></div>
<div class="f05-wave" aria-hidden="true">${[36,58,86,50,108,70,43,88,118,54,80,40,96,60,112,50,76,36,90,57,104,44,78,52].map((h)=>`<i style="height:${h}px"></i>`).join('')}</div>
<div class="f05-format">.wav</div>
`, `
.f05-top{position:absolute;left:82px;top:200px}
.f05-title{position:absolute;left:82px;top:280px;font-size:104px;z-index:2}.f05-title span{color:#70548E}
.f05-window{left:190px;top:500px;width:700px;height:930px;border-radius:24px}
.f05-wave{position:absolute;left:36px;top:1130px;width:124px;height:144px;display:flex;align-items:center;justify-content:space-between;z-index:3}
.f05-wave i{display:block;width:5px;border-radius:4px;background:#70548E;transform:scaleY(.25);transform-origin:center}
.f05-format{position:absolute;left:45px;top:1290px;color:#70548E;font:600 30px/1 "Manrope",sans-serif}
`, `
tl.fromTo(".f05-title",{y:32,opacity:0},{y:0,opacity:1,duration:.46,ease:"power3.out"},.14);
tl.fromTo(".f05-window",{y:42,opacity:0,scale:.97},{y:0,opacity:1,scale:1,duration:.58,ease:"power3.out"},.36);
tl.fromTo(".f05-wave i",{scaleY:.25},{scaleY:1,duration:.34,stagger:.025,ease:"power3.out"},1.35);
tl.fromTo(".f05-format",{x:-14,opacity:0},{x:0,opacity:1,duration:.32,ease:"power3.out"},2.04);
tl.to(".f05-wave i",{scaleY:.72,duration:.18,stagger:.015,ease:"power2.out"},3.02);
`],
  ['06-video', 4.040, `
<div class="f06-top eyebrow">04 / VIDEO TOOLS</div>
<div class="f06-head display"><span class="f06-video">VIDEO</span><span class="f06-control">IN CONTROL</span></div>
<div class="f06-window product-window"><img src="assets/mobile-video-compress.png" alt="Captured live video compressor interface"></div>
`, `
.f06-top{position:absolute;left:82px;top:195px}
.f06-head{position:absolute;left:82px;top:255px;display:flex;flex-direction:column;gap:8px;font-size:110px;z-index:2}
.f06-video{color:#386783}.f06-control{font-size:82px;white-space:nowrap}
.f06-window{left:188px;top:525px;width:704px;height:930px;border-radius:24px}
`, `
tl.fromTo(".f06-video",{x:-50,opacity:0},{x:0,opacity:1,duration:.44,ease:"power3.out"},.08);
tl.fromTo(".f06-window",{y:45,opacity:0,scale:.97},{y:0,opacity:1,scale:1,duration:.56,ease:"power3.out"},.58);
tl.fromTo(".f06-control",{x:42,opacity:0},{x:0,opacity:1,duration:.42,ease:"power3.out"},.94);
`],
  ['07-privacy', 4.133, `
<div class="f07-proof product-window"><img src="assets/mobile-privacy-proof.png" alt="Captured OhMyFiles privacy statement and local-processing diagram"></div>
`, `
.f07-proof{left:112px;top:240px;width:856px;height:1120px;border-radius:22px}
.f07-proof img{object-position:center bottom}
`, `
tl.fromTo(".f07-proof",{y:40,opacity:0,scale:.97},{y:0,opacity:1,scale:1,duration:.58,ease:"power3.out"},.39);
`],
  ['08-cta', 5.759, `
<div class="f08-top eyebrow">OHMYFILES / PRIVATE. FAST. OFFLINE.</div>
<div class="f08-mark"><img src="assets/logo-7827bd6c.svg" alt=""></div>
<div class="f08-name">ohmyfiles<span>.</span></div>
<div class="f08-tagline display">All yours.</div>
<div class="f08-button">ohmyfiles.com</div>
<div class="f08-cursor"><svg viewBox="0 0 44 58" aria-hidden="true"><path d="M4 3v45l11-11 8 17 9-4-8-17 15-1L4 3z" fill="#F8F9F5" stroke="#4A581C" stroke-width="3"/></svg></div>
<div class="f08-ring"></div>
`, `
.f08-top{position:absolute;left:82px;top:205px}
.f08-mark{position:absolute;left:452px;top:365px;width:176px;height:176px;border-radius:38px;background:#DDE8B8;display:grid;place-items:center}
.f08-mark img{width:130px;height:130px}
.f08-name{position:absolute;left:0;right:0;top:610px;text-align:center;font:600 96px/.92 "DM Sans",sans-serif;letter-spacing:-.07em}
.f08-name span{color:#4A581C}
.f08-tagline{position:absolute;left:0;right:0;top:890px;text-align:center;font-size:118px;color:#4A581C}
.f08-button{position:absolute;left:154px;top:1230px;width:772px;height:128px;border:3px solid #4A581C;border-radius:16px;background:#4A581C;color:#F8F9F5;display:grid;place-items:center;font:600 54px/1 "Manrope",sans-serif;letter-spacing:-.02em;visibility:hidden}
.f08-cursor{position:absolute;left:750px;top:1340px;width:54px;height:70px;z-index:3;opacity:0}.f08-cursor svg{width:100%;height:100%}
.f08-ring{position:absolute;left:732px;top:1326px;width:88px;height:88px;border:4px solid #70548E;border-radius:50%;opacity:0}
`, `
tl.fromTo(".f08-top",{opacity:0},{opacity:1,duration:.38,ease:"power2.out"},.05);
tl.fromTo(".f08-mark",{scale:.82,rotation:-8,opacity:0},{scale:1,rotation:0,opacity:1,duration:.62,ease:"power3.out"},.18);
tl.fromTo(".f08-name",{y:28,opacity:0},{y:0,opacity:1,duration:.48,ease:"power3.out"},.70);
tl.fromTo(".f08-tagline",{y:24,opacity:0},{y:0,opacity:1,duration:.48,ease:"power3.out"},2.21);
tl.set(".f08-button",{visibility:"visible",scale:.72},3.73);
tl.to(".f08-button",{scale:1,duration:.50,ease:"power3.out"},3.73);
tl.fromTo(".f08-cursor",{x:-55,y:-18,opacity:0},{x:0,y:0,opacity:1,duration:.40,ease:"power3.out"},4.70);
tl.fromTo(".f08-ring",{scale:.2,opacity:0},{scale:1,opacity:.8,duration:.42,ease:"power3.out"},5.03);
`],
];

for (const [id, duration, markup, css, motion] of frames) {
  const source = frame(id, duration.toFixed(3), markup, css, motion);
  const path = new URL(`../compositions/frames/${id}.html`, import.meta.url);
  await writeFile(path, source);
  console.log(`built ${id} (${duration.toFixed(3)}s)`);
}
