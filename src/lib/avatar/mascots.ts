// @ts-nocheck -- generated SVG-drawing expressions use JS-style optional args.
// The 100 job mascots ("Pip at Work") — hand-built SVG characters with fixed
// names, outfits, props and palettes. Pure string generation: runs in Node
// (server) and in the browser/widget runtime with no dependencies.
// Exposes the catalog metadata and a deterministic SVG renderer.
import { jobBaseFace, jobMouthGeometry } from "./rig-profile";
import { jobMascotTones } from "./color";
/* ───────── palette + drawing helpers ───────── */
const INK='#2a1b4a',W='#fff',GOLD='#ffc933',RED='#ef4d5e',BLUE='#4aa8e8',NAVY='#33407a',GREEN='#46b877',
 BROWN='#9a6334',TAN='#e8bd74',GREY='#b9c2d4',STEEL='#8793ad',DARK='#3d3b57',PINK='#ff7aa8',SKY='#b4e6fb',
 CREAM='#fff3d6',ORANGE='#ff9234',PURPLE='#8d68d8',TEAL='#32b8b0',LIME='#a6d657',YEL='#ffdd4a';
const _a=(x='')=>x?' '+x:'';
const P=(d,f,x)=>`<path d="${d}" fill="${f}"${_a(x)}/>`;
const L=(d,c=INK,w=3,x)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"${_a(x)}/>`;
const R=(X,y,w,h,f,r=0,x)=>`<rect x="${X}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"${_a(x)}/>`;
const C=(X,y,r,f,x)=>`<circle cx="${X}" cy="${y}" r="${r}" fill="${f}"${_a(x)}/>`;
const E=(X,y,rx,ry,f,x)=>`<ellipse cx="${X}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"${_a(x)}/>`;
const T=(X,y,s,size,f=INK,x)=>`<text x="${X}" y="${y}" font-size="${size}" fill="${f}" stroke="none" text-anchor="middle" font-family="Fredoka,ui-rounded,system-ui,sans-serif" font-weight="700"${_a(x)}>${s}</text>`;
const G=(x,...k)=>`<g ${x}>${k.join('')}</g>`;
const at=(X,y,k,rot=0,s=1)=>`<g transform="translate(${X} ${y}) rotate(${rot}) scale(${s})">${k}</g>`;
const NS='stroke="none"';
const STK=`stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
const star=(X,y,r,f=GOLD,x)=>{let d='';for(let i=0;i<10;i++){const q=Math.PI/5*i-Math.PI/2,k=i%2?r*.46:r;d+=(i?'L':'M')+(X+Math.cos(q)*k).toFixed(1)+' '+(y+Math.sin(q)*k).toFixed(1)}return P(d+'Z',f,x)};
const spark=(X,y,r,f=GOLD,x)=>P(`M${X} ${y-r}Q${X} ${y} ${X+r} ${y}Q${X} ${y} ${X} ${y+r}Q${X} ${y} ${X-r} ${y}Q${X} ${y} ${X} ${y-r}Z`,f,x);
const heart=(X,y,s,f=RED,x)=>P(`M${X} ${y+s*.9}C${X-s*1.5} ${y-s*.1} ${X-s*.9} ${y-s*1.25} ${X} ${y-s*.4}C${X+s*.9} ${y-s*1.25} ${X+s*1.5} ${y-s*.1} ${X} ${y+s*.9}Z`,f,x);
const paw=(X,y,s,f)=>E(X,y+3*s,5*s,4*s,f,NS)+C(X-6*s,y-3*s,2.4*s,f,NS)+C(X-2*s,y-6*s,2.4*s,f,NS)+C(X+3*s,y-6*s,2.4*s,f,NS)+C(X+7*s,y-3*s,2.4*s,f,NS);
const note=(X,y,c=INK)=>G(`fill="${c}" stroke="${c}" stroke-width="3" stroke-linecap="round"`,E(X,y,5,4,c,NS),L(`M${X+4} ${y}V${y-18}q8 2 9 9`,c,3));

const BODY="M120 52C171 52 202 92 202 141C202 193 167 213 120 213C73 213 38 193 38 141C38 92 69 52 120 52Z";

/* ───────── ears ───────── */
const both=s=>s+`<g transform="matrix(-1 0 0 1 240 0)">${s}</g>`;
const EARS: Record<string, (c: string, i: string) => string> = {
 bear:(c,i)=>both(C(68,70,25,c)+C(70,72,13,i,NS)),
 cat:(c,i)=>both(P('M50 112Q46 54 57 34Q62 28 70 33Q96 48 108 66Z',c)+P('M60 84Q58 58 64 45Q80 54 90 66Z',i,NS)),
 bunny:(c,i)=>both(P('M70 90C42 62 38 12 60 8C84 4 102 44 100 72Z',c)+P('M74 66C60 46 56 24 64 22C74 20 86 44 86 62Z',i,NS)),
 flop:(c,i)=>both(P('M84 66C54 46 24 60 18 96C13 126 30 140 46 128C58 118 56 92 92 80Z',c)),
 tiny:(c,i)=>both(P('M64 80Q62 46 84 46Q100 48 100 66Z',c)+P('M73 70Q74 55 84 55Q91 58 90 64Z',i,NS)),
 horn:(c,i)=>both(P('M66 84Q60 40 72 22Q92 40 96 64Z',i)),
 mouse:(c,i)=>both(C(54,66,31,c)+C(56,68,19,i,NS)),
 fox:(c,i)=>both(P('M46 116L40 32Q42 24 50 28L110 66Z',c)+P('M52 76L49 43L84 66Z',i,NS)),
 fin:(c,i)=>P('M94 66Q102 22 142 14Q132 40 146 66Z',c)+both(P('M46 118Q14 108 12 82Q40 86 60 98Z',c)),
 leaf:(c,i)=>L('M120 58V30',GREEN,6)+P('M120 36Q90 40 84 14Q114 8 120 36Z',LIME)+P('M120 32Q148 34 156 8Q126 2 120 32Z',LIME),
 wing:(c,i)=>both(P('M50 130Q4 128 6 76Q22 88 32 86Q28 70 34 60Q58 72 68 100Z',i)),
 bolt:(c,i)=>L('M120 56V24',STEEL,6)+C(120,18,10,PINK)+both(R(28,108,18,34,STEEL,7)+R(22,117,8,16,GREY,3)),
 tuft:(c,i)=>P('M96 62Q84 30 98 22Q100 40 112 44Q108 18 130 12Q124 30 134 42Q140 24 158 28Q142 40 146 64Z',c),
 none:()=>''
};

/* ───────── outfits (clipped to the body) ───────── */
const YOKE="M20 160Q120 188 220 160V240H20Z";
const yoke=c=>P(YOKE,c);
const vee=(c,d=196)=>P(`M94 169L120 ${d}L146 169Q120 178 94 169Z`,c);
const lapels=c=>P('M92 169L108 214L120 196L97 166Z',c)+P('M148 169L132 214L120 196L143 166Z',c);
const tie=c=>P('M114 176H126L123 184L129 204L120 214L111 204L117 184Z',c);
const bow=(c,y=176)=>P(`M120 ${y}L102 ${y-9}V${y+9}ZM120 ${y}L138 ${y-9}V${y+9}Z`,c)+C(120,y,5,c);
const btns=(x,c=GOLD,ys=[183,194,205])=>ys.map(y=>C(x,y,3.4,c,'stroke-width="2"')).join('');
const FITS: Record<string, (...args: any[]) => string> = {
 tee:(c,e='')=>yoke(c)+L('M96 171Q120 188 144 171',W,4)+e,
 labcoat:(s=BLUE)=>yoke(W)+vee(s,200)+lapels('#eef1f8')+R(150,188,22,18,'#eef1f8',3)+L('M156 188v-7',BLUE,4),
 scrubs:(c,e='')=>yoke(c)+P('M96 169L120 194L144 169Q120 178 96 169Z','rgba(255,255,255,.45)')+R(146,188,24,18,'rgba(255,255,255,.22)',3)+e,
 suit:(c,t,s=W,e='')=>yoke(c)+vee(s,206)+(t?tie(t):'')+lapels(c)+e,
 vest:(c,t,s=W)=>yoke(s)+P('M20 170Q76 176 96 169L120 206L144 169Q164 176 220 170V240H20Z',c)+btns(120,GOLD,[208])+(t?bow(t,175):''),
 apron:(c,sh,e='')=>yoke(sh)+L('M92 166L100 182M148 166L140 182',c,7)+P('M94 178H146L150 192L170 196V240H70V196L90 192Z',c)+e,
 overalls:(c,sh)=>yoke(sh)+L('M80 162L96 188M160 162L144 188',c,9)+P('M90 184H150V196L182 196V240H58V196H90Z',c)+C(98,190,4,GOLD)+C(142,190,4,GOLD)+R(106,193,28,13,'rgba(255,255,255,.18)',3),
 uniform:(c,trim=GOLD,e='')=>yoke(c)+L('M94 170L120 186L146 170',trim,4)+btns(106,trim,[190,202])+btns(134,trim,[190,202])+e,
 hivis:(c,sh=DARK)=>yoke(sh)+P('M20 166Q74 176 94 170L120 196L146 170Q166 176 220 166V240H20Z',c)+L('M20 194Q120 212 220 194',W,8)+L('M84 174V240M156 174V240',W,7)+L('M120 196V240',INK,2),
 hoodie:(c)=>yoke(c)+P('M78 164Q120 198 162 164Q150 186 120 192Q90 186 78 164Z','rgba(0,0,0,.16)')+L('M108 187v18M132 187v18',W,3.5)+C(108,207,3,W,NS)+C(132,207,3,W,NS),
 robe:(c,j=W,e='')=>yoke(c)+P('M104 172H136L132 196L126 192L120 204L114 192L108 196Z',j)+L('M84 178V240M156 178V240','rgba(255,255,255,.18)',5)+e,
 turtle:(c,e='')=>yoke(c)+L('M76 166Q120 182 164 166',c,12)+L('M80 169Q120 183 160 169','rgba(255,255,255,.25)',2)+e,
 pajama:(c)=>yoke(c)+[58,82,106,134,158,182].map(x=>L(`M${x} 160V240`,'rgba(255,255,255,.55)',6)).join('')+vee(W,188)+btns(120,W,[196,207]),
 sailor:()=>yoke(W)+P('M62 160L120 198L178 160L190 180L120 214L50 180Z',NAVY)+L('M60 174L120 209L180 174',W,3)+bow(RED,199),
 chef:(n=RED)=>yoke(W)+L('M120 182Q112 200 108 240',GREY,3)+btns(100,DARK,[189,201])+btns(136,DARK,[189,201])+P('M94 168Q120 180 146 168L122 192Z',n),
 cardigan:(c,s=CREAM)=>yoke(c)+vee(s,214)+L('M94 169L120 214L146 169','rgba(255,255,255,.5)',4),
 stripes:(c,s=W)=>yoke(s)+[174,188,202].map(y=>L(`M20 ${y}Q120 ${y+22} 220 ${y}`,c,7)).join('')+P('M96 169Q120 182 144 169L120 196Z',RED),
 plaid:(c,l)=>yoke(c)+[54,78,102,138,162,186].map(x=>L(`M${x} 150V240`,l,5,'opacity=".55"')).join('')+L('M20 186Q120 208 220 186M20 204Q120 226 220 204',l,5,'opacity=".55"')+vee(CREAM,190),
 wetsuit:()=>yoke('#27304f')+L('M60 166Q84 196 82 240M180 166Q156 196 158 240',TEAL,8)+L('M120 180V216',GREY,3),
 happi:(c)=>yoke(c)+vee(W,206)+L('M92 169L116 214M148 169L124 214',INK,9)+C(164,193,10,W)+C(164,193,4,c,NS),
 gown:(c)=>P('M20 172Q92 166 120 190Q148 166 220 172V240H20Z',c)+[[70,190],[96,206],[146,200],[174,188],[124,208]].map(p=>spark(...p,5,W,NS)).join('')+[96,108,120,132,144].map((x,i)=>C(x,[171,178,181,178,171][i],4.5,W)).join(''),
 robot:()=>yoke('#dfe5f2')+R(90,180,60,26,DARK,8)+C(104,193,5,GREEN)+C(120,193,5,GOLD)+C(136,193,5,RED)+C(62,188,3,STEEL)+C(178,188,3,STEEL),
 jacket:(c,e='')=>yoke(c)+vee(W,184)+L('M120 182V240',GREY,4)+L('M94 169L110 190M146 169L130 190',W,5)+e,
 ruff:(c)=>yoke(c)+[62,82,102,122,142,162,178].map((x,i)=>C(x,[166,173,178,180,178,173,166][i],12,W)).join('')+btns(120,GOLD,[200,210]),
 none:()=>''
};

/* face accessories */
const rings=(r,c=INK,f='rgba(255,255,255,.05)')=>G(`stroke="${c}" stroke-width="4.5"`,C(94,118,r,f),C(146,118,r,f),L(`M${94+r} 116Q120 110 ${146-r} 116`,c,4.5),L(`M${94-r} 115L${62} 108M${146+r} 115L${178} 108`,c,4));
const FACE: Record<string, () => string> = {
 round:()=>rings(21),
 square:()=>G(`stroke="${INK}" stroke-width="5" fill="rgba(255,255,255,.05)"`,`<rect x="72" y="99" width="42" height="36" rx="8"/><rect x="126" y="99" width="42" height="36" rx="8"/>`,L('M114 112h12',INK,5)),
 half:()=>G(`stroke="${BROWN}" stroke-width="3.5"`,P('M76 128H112Q110 148 94 148Q78 148 76 128Z','rgba(255,255,255,.3)'),P('M128 128H164Q162 148 146 148Q130 148 128 128Z','rgba(255,255,255,.3)'),L('M112 130Q120 125 128 130',BROWN,3.5)),
 monocle:()=>G(`stroke="${GOLD}" stroke-width="4.5"`,C(146,118,21,'rgba(255,255,255,.18)'),L('M162 132Q176 160 168 184',GOLD,2.5)),
 shades:()=>G(STK,P('M70 104H115Q114 134 94 134Q72 132 70 104Z','#2b2f4d'),P('M125 104H170Q168 132 146 134Q126 134 125 104Z','#2b2f4d'),L('M115 108Q120 104 125 108'),L('M80 111l10 14M136 111l10 14',W,3,'opacity=".55"')),
 visorTech:()=>P('M66 103Q120 92 174 103L170 130Q146 138 126 122Q120 118 114 122Q94 138 70 130Z','rgba(52,225,240,.45)',STK)+L('M78 108l20-3',W,3),
 safety:()=>G(`stroke="${TEAL}" stroke-width="4" stroke-linejoin="round"`,R(70,100,100,36,'rgba(190,240,255,.28)',16),L('M70 116L52 110M170 116L188 110',TEAL,5)),
 goggles:()=>L('M40 118H200',DARK,9)+C(94,118,23,'rgba(150,230,255,.3)',`stroke="${ORANGE}" stroke-width="8"`)+C(146,118,23,'rgba(150,230,255,.3)',`stroke="${ORANGE}" stroke-width="8"`),
 dive:()=>L('M40 118H66M174 118H200',DARK,9)+R(66,94,108,48,'rgba(120,220,255,.3)',22,`stroke="${YEL}" stroke-width="7"`)+L('M80 104l14-4',W,4),
 stache:()=>P('M120 139C110 130 100 144 84 134C88 152 108 154 120 144C132 154 152 152 156 134C140 144 130 130 120 139Z','#5a3420',STK),
 beard:()=>P('M62 134Q70 158 92 156Q108 156 108 146Q120 140 132 146Q132 156 148 156Q170 158 178 134Q184 190 150 198Q140 214 120 208Q100 214 90 198Q56 190 62 134Z','#f4f5fb',STK),
 scruff:()=>P('M66 140Q72 156 90 158Q104 168 120 164Q136 168 150 158Q168 156 174 140Q180 182 148 190Q120 204 92 190Q60 182 66 140Z','#7b5a45',STK),
 maskDown:()=>L('M46 140Q70 170 88 172M194 140Q170 170 152 172',W,3)+P('M86 166Q120 158 154 166L148 186Q120 198 92 186Z','#bfeaf5',STK)+L('M94 174Q120 169 146 174M97 182Q120 178 143 182',TEAL,2),
 smudge:()=>L('M58 128q14-6 22 2M62 136q10-2 14 2',DARK,4,'opacity=".55" stroke-linecap="round"'),
 flour:()=>C(62,126,6,W,'opacity=".8"')+C(72,120,3.5,W,'opacity=".8"')+C(172,150,7,W,'opacity=".75"')+C(128,92,4,W,'opacity=".7"'),
 sunblock:()=>L('M112 130h16',W,8,'stroke-linecap="round"'),
 ink:()=>P('M166 124q10-6 12 3q9 3 1 9q-1 9-9 4q-10 1-6-7q-6-6 2-9Z','#3b3f9e'),
 wheat:()=>L('M132 148L176 132',TAN,3)+[0,1,2,3].map(i=>E(176+i*6,131-i*2.4,6,3,GOLD,`${STK} stroke-width="1.5"`)).join(''),
 mask:()=>P('M62 112Q68 92 94 98Q108 102 120 108Q132 102 146 98Q172 92 178 112Q174 140 150 138Q132 138 126 128Q120 122 114 128Q108 138 90 138Q66 140 62 112Z','#3b2f7d',STK)+L('M62 112L44 104M178 112L196 104','#3b2f7d',5)
};
/* ───────── headgear ───────── */
const dome=(c,y=80)=>P(`M62 ${y}C62 ${y-58} 178 ${y-58} 178 ${y}Z`,c);
const bar=(c,y=76,x=54,w=132,h=13)=>R(x,y,w,h,c,6.5);
const capBase=(c,emb='')=>P('M64 80C64 26 176 26 176 80Q120 66 64 80Z',c)+P('M70 78Q120 62 170 78Q178 92 166 94Q120 76 74 94Q62 92 70 78Z',c)+L('M76 84Q120 68 164 84','rgba(0,0,0,.18)',3)+emb;
const peaked=(top,band,emb='')=>P('M58 50Q64 22 120 22Q176 22 182 50L168 70H72Z',top)+P('M72 62Q120 54 168 62V78Q120 68 72 78Z',band)+P('M74 76Q120 66 166 76Q158 96 120 92Q82 96 74 76Z',DARK)+emb;
const hard=(c,e='')=>P('M60 76C60 14 180 14 180 76Z',c)+P('M108 34Q120 28 132 34V66H108Z','rgba(255,255,255,.28)',NS)+bar(c,72,46,148,13)+e;
const wings=(x,y)=>P(`M${x} ${y-5}l-22-2 6 5-4 2 6 3 14 1ZM${x} ${y-5}l22-2-6 5 4 2-6 3-14 1Z`,GOLD,'stroke-width="2"')+C(x,y,5,GOLD,'stroke-width="2"');
const flower=(x,y,c,r=8)=>[0,72,144,216,288].map(d=>C(x+Math.cos(d/57.3)*r*.8,y+Math.sin(d/57.3)*r*.8,r*.66,c,'stroke-width="2"')).join('')+C(x,y,r*.5,YEL,'stroke-width="2"');
const cans=(band,cup,pad)=>L('M44 122C36 28 204 28 196 122',INK,13)+L('M44 122C36 28 204 28 196 122',band,7)+R(28,102,27,42,cup,13)+R(185,102,27,42,cup,13)+R(36,110,11,26,pad,5,NS)+R(193,110,11,26,pad,5,NS);
const toque=(x=0)=>P('M82 68C52 70 46 30 80 30C76 2 118-4 126 16C142-2 178 10 166 34C196 34 190 72 158 68Z',W)+P('M80 62H160V84Q120 74 80 84Z',W)+L('M100 64v10M120 62v10M140 64v10',GREY,3);
const HEADS: Record<string, () => string> = {
 headset:()=>cans(DARK,DARK,PINK)+L('M42 140Q50 168 90 162',INK,6)+E(94,161,9,7,DARK),
 heroset:()=>cans(RED,RED,GOLD)+L('M42 140Q50 168 90 162',INK,6)+E(94,161,9,7,DARK)+star(120,52,15),
 cap:()=>capBase(BLUE,C(120,52,9,W)+star(120,52,6,GOLD,NS)),
 capRed:()=>capBase(RED,R(108,42,24,18,W,4)+L('M120 45v12M114 51h12',RED,4)),
 capGreen:()=>capBase(GREEN,E(120,52,10,12,CREAM)+L('M121 42q-8 10 0 20',BROWN,3)),
 capBack:()=>P('M62 80C62 22 178 22 178 80Q120 70 62 80Z',RED)+P('M106 76Q120 58 134 76Z',DARK)+P('M168 70Q200 68 204 82Q184 90 168 82Z',RED),
 capTrucker:()=>P('M62 80C62 24 178 24 178 80Q120 68 62 80Z',NAVY)+P('M92 76C90 40 150 40 148 76Q120 70 92 76Z',W)+T(120,65,'10-4',15,RED)+P('M66 76Q120 64 174 76Q180 92 166 93Q120 78 74 93Q60 92 66 76Z',RED),
 pillbox:()=>R(84,30,72,40,RED,12)+L('M84 56H156',GOLD,8)+C(120,30,6,GOLD)+L('M84 62Q56 100 62 130',GOLD,3),
 nurse:()=>P('M74 76L68 40Q120 16 172 40L166 76Q120 62 74 76Z',W)+heart(120,48,10),
 dentlamp:()=>L('M58 92Q120 60 182 92',STEEL,8)+C(120,66,17,GREY)+C(120,66,10,YEL)+spark(143,48,10),
 mirror:()=>L('M60 90Q120 60 180 90',DARK,8)+C(120,66,19,GREY)+C(120,66,11,'#e8f4ff')+C(120,66,4,DARK)+L('M112 58l5-3',W,3),
 medic:()=>hard(RED,C(120,50,15,W)+L('M120 40v20M111 45l18 10M129 45l-18 10',BLUE,5)),
 sweat:(c=RED)=>L('M54 90Q120 58 186 90',c,16)+L('M54 90Q120 58 186 90',W,4),
 yogaband:()=>L('M54 90Q120 58 186 90',PURPLE,14)+flower(160,72,PINK,11),
 hachimaki:()=>L('M50 92Q120 62 190 92',W,17)+C(120,77,7,RED,NS)+P('M188 90l26-4-8 12 14 10-30-6Z',W),
 nightcap:()=>P('M62 82C70 22 150 0 190 34Q214 52 214 86L198 90Q192 56 168 54Q178 66 178 82Q120 62 62 82Z','#5b63c4')+spark(108,48,8,YEL,NS)+spark(150,36,6,YEL,NS)+C(208,94,13,W)+bar(W,74,58,124,14),
 mortar:()=>P('M86 58H154V78Q120 66 86 78Z',DARK)+P('M52 46L120 20L188 46L120 72Z',DARK)+C(120,45,5,GOLD)+L('M120 45Q172 46 174 82',GOLD,4)+P('M168 80h12l4 20h-20Z',GOLD),
 bun:()=>C(120,36,23,'#c8c3d8')+L('M108 30q12 14 24 2',STEEL,2)+L('M96 16L146 56',BROWN,5)+P('M70 82Q78 46 120 48Q162 46 170 82Q146 66 122 68Q94 66 70 82Z','#c8c3d8'),
 pencilEar:()=>G('',at(176,76,R(-30,-6,54,12,YEL,2)+P('M24-6L40 0L24 6Z',TAN)+P('M35-2L40 0L35 2Z',INK)+R(-40,-6,11,12,PINK,3),-35)),
 noteclip:()=>C(164,70,17,W)+note(160,77,PURPLE),
 beret:()=>P('M56 74C38 34 96 24 132 30C178 36 190 68 168 76C130 58 92 58 56 74Z',RED)+L('M120 31l4-13',RED,7),
 toque:()=>toque(),
 bakerhat:()=>P('M68 76C40 60 66 28 92 38C100 16 144 16 150 38C178 28 200 62 170 76Q120 58 68 76Z',CREAM)+L('M94 42q4 14 0 22M148 42q-4 14 0 22',TAN,3),
 pizzahat:()=>G('transform="rotate(-9 120 70)"',toque())+P('M98 34l24-6-6 26Z',GOLD,'stroke-width="2"')+C(108,39,3,RED,NS),
 visor:(c=GREEN)=>L('M58 88Q120 60 182 88',DARK,7)+P('M64 86Q120 58 176 86Q188 108 166 102Q120 80 74 102Q52 108 64 86Z',c,'fill-opacity=".85"'),
 bowler:()=>P('M76 68C76 14 164 14 164 68Z',DARK)+L('M78 62H162',PURPLE,8)+P('M54 70Q62 62 76 68H164Q178 62 186 70Q178 82 120 78Q62 82 54 70Z',DARK),
 safari:()=>dome('#d9b26c',76)+P('M40 76Q120 56 200 76Q200 90 172 88Q120 74 68 88Q40 90 40 76Z','#d9b26c')+L('M68 66Q120 54 172 66',BROWN,8),
 ranger:()=>P('M80 66L86 26Q104 14 120 30Q136 14 154 26L160 66Z',BROWN)+L('M82 58H158',DARK,8)+P('M36 68Q120 50 204 68Q200 84 168 80Q120 68 72 80Q40 84 36 68Z',BROWN)+star(120,57,8),
 straw:()=>dome(TAN,76)+E(120,76,86,13,TAN)+P('M62 70Q62 72 62 76Q120 90 178 76V70Q120 82 62 70Z',RED)+flower(158,58,W,12)+L('M94 40l6 14M114 34v18M136 38l-4 14','#c99b46',2),
 farmhat:()=>P('M80 72L90 32Q120 20 150 32L160 72Z','#f0ca6a')+P('M38 70L56 66L60 74L84 66L156 66L182 74L188 66L204 74L184 86L172 80L162 88Q120 76 78 88L66 80L52 86Z','#f0ca6a')+L('M86 58H154',GREEN,9),
 flowercrown:()=>L('M58 86Q120 44 182 86',GREEN,7)+flower(64,81,PINK,12)+flower(90,66,W,11)+flower(120,59,RED,14)+flower(150,66,PURPLE,11)+flower(176,81,ORANGE,12),
 beekeeper:()=>P('M56 76L44 162Q120 188 196 162L184 76Z','rgba(255,255,255,.16)')+[68,94,120,146,172].map(x=>L(`M${x} 82L${x+(x-120)*.2} 166`,INK,1,'opacity=".28"')).join('')+L('M54 104Q120 118 186 104M50 132Q120 150 190 132',INK,1,'opacity=".28"')+dome(TAN,72)+E(120,74,80,12,TAN),
 bucket:()=>P('M76 74L86 30Q120 18 154 30L164 74Z','#7f9a58')+P('M52 82Q120 54 188 82Q184 94 168 90Q120 70 72 90Q56 94 52 82Z','#7f9a58')+L('M92 46q4 14 10 6',STEEL,2.5)+C(93,45,4,RED)+L('M148 48q-4 14-10 6',STEEL,2.5)+C(148,46,4,YEL),
 lifecap:()=>capBase(RED,R(108,42,24,18,W,4)+L('M120 45v12M114 51h12',RED,4))+L('M168 76q16 30 4 62',W,3),
 beanie:()=>P('M62 80C62 18 178 18 178 80Z',ORANGE)+L('M90 40q-6 14-6 30M120 34v32M150 40q6 14 6 30','rgba(255,255,255,.45)',5)+R(56,68,128,20,PURPLE,10)+C(120,28,14,W),
 pilot:()=>peaked(NAVY,DARK,wings(120,48)),
 captain:()=>peaked(W,NAVY,C(120,46,13,NAVY)+L('M120 39v14M113 48q7 10 14 0M115 43h10',GOLD,2.5)),
 conductor:()=>R(72,32,96,40,'#24589a',8)+L('M72 62H168',GOLD,7)+P('M70 72Q120 66 170 72Q166 92 120 88Q74 92 70 72Z',DARK)+R(102,40,36,14,GOLD,3)+T(120,51,'TOOT',10),
 busdriver:()=>peaked('#2f8f83',DARK,C(120,45,11,W)+R(113,40,14,10,YEL,2,'stroke-width="1.5"')+C(116,51,2,INK,NS)+C(124,51,2,INK,NS)),
 taxi:()=>capBase(DARK)+R(88,6,64,26,YEL,7)+T(120,25,'TAXI',17)+L('M100 32v10M140 32v10',INK,4)+L('M68 72Q120 56 172 72',YEL,6,'stroke-dasharray="9 9"'),
 sailor:()=>P('M80 68Q76 24 120 24Q164 24 160 68Z',W)+P('M68 62Q120 48 172 62L166 82Q120 68 74 82Z',W)+L('M76 70Q120 56 164 70',NAVY,4),
 sidecap:()=>P('M70 70Q96 24 176 42L170 70Q120 58 70 70Z','#c2487c')+L('M72 68Q120 56 170 68',GOLD,4)+wings(128,48),
 tourhat:()=>capBase(ORANGE,T(120,58,'i',24,W)),
 postcap:()=>peaked('#2f6fc4',RED,P('M106 40h28v18h-28Z',W,'stroke-width="2"')+L('M106 40l14 10 14-10',INK,2)),
 propel:()=>capBase(PURPLE),
 sunnies:()=>L('M72 74Q120 48 168 74',PINK,5)+E(94,66,18,11,DARK,'transform="rotate(-14 94 66)"')+E(146,66,18,11,DARK,'transform="rotate(14 146 66)"')+L('M86 63l8-4M138 62l8 2',W,2.5),
 quillhair:()=>L('M110 56Q96 26 116 22M122 54Q132 20 150 30M132 58Q160 36 164 52',INK,3.5),
 flashband:()=>capBase(DARK,C(120,52,10,GREY)+C(120,52,5,BLUE,NS)),
 bandana:()=>P('M62 84C66 30 174 30 178 84Q120 62 62 84Z',TEAL)+C(94,58,4,W,NS)+C(122,50,4,W,NS)+C(150,60,4,W,NS)+P('M174 76l30-14-8 20 18 8-34 2Z',TEAL),
 djcans:()=>cans(PURPLE,'#2f2b4f',TEAL),
 cans:()=>cans(ORANGE,CREAM,ORANGE),
 tiara:()=>P('M82 70L76 36L100 52L120 24L140 52L164 36L158 70Q120 58 82 70Z',GOLD)+C(120,26,5,PINK)+C(77,36,4,SKY)+C(163,36,4,SKY)+C(120,55,6,PINK),
 tophat:()=>E(154,20,7,16,W,'transform="rotate(12 154 20)"')+E(174,24,7,15,W,'transform="rotate(38 174 24)"')+E(154,21,3,10,PINK,NS)+C(160,42,16,W)+C(155,40,2.5,INK,NS)+C(166,40,2.5,INK,NS)+E(160,46,3,2,PINK,NS)+G('transform="rotate(-10 112 66)"',R(78,14,68,56,'#2f2754',5),R(78,50,68,11,RED),E(112,70,56,9,'#2f2754')),
 mechcap:()=>capBase('#4a5578',C(120,51,10,GOLD)+L('M115 56l10-10',INK,3)),
 sparkhat:()=>hard(YEL,P('M126 34l-18 22h11l-6 18 20-24h-11l7-16Z',BLUE,'stroke-width="2"')),
 plumbcap:()=>capBase('#2f7fbf',C(120,51,11,W)+P('M120 43q8 10 0 15q-8-5 0-15Z',BLUE,'stroke-width="1.5"')),
 weldmask:()=>G('transform="rotate(-7 120 60)"',P('M66 76V34Q66 10 120 10Q174 10 174 34V76Q120 62 66 76Z','#53566e'),R(92,30,56,22,'#1f2138',5),L('M99 46l14-10',SKY,3))+C(66,74,7,GOLD)+C(174,74,7,GOLD),
 archhat:()=>hard('#f7f8fc',L('M108 36V66M132 36V66',BLUE,3)),
 buildhat:()=>hard(ORANGE),
 forkhat:()=>hard(YEL,C(120,52,7,RED)),
 pickcap:()=>capBase('#d9772b',R(108,42,24,18,CREAM,3)+L('M120 42v7',BROWN,4)),
 hoodUp:()=>P('M40 156C16 66 66 36 120 36C174 36 224 66 200 156L184 160C196 90 162 70 120 70C78 70 44 90 56 160Z','#5a4fb0'),
 gogglesUp:()=>L('M56 88Q120 58 184 88',DARK,8)+C(99,70,17,SKY,`stroke="${STEEL}" stroke-width="7"`)+C(141,70,17,SKY,`stroke="${STEEL}" stroke-width="7"`)+L('M92 64l7-4M134 64l7-4',W,3),
 rainhood:()=>P('M38 160C14 66 66 30 120 30C174 30 226 66 202 160L184 160C194 92 162 72 120 72C78 72 46 92 56 160Z',YEL)+P('M70 72Q120 48 170 72Q120 62 70 72Z',GOLD),
 bouffant:()=>P('M62 82C36 56 62 22 90 30C106 12 140 16 150 30C180 22 206 58 178 82Q120 60 62 82Z','#a8dcf2')+L('M64 80Q120 58 176 80',W,5),
 starhat:()=>P('M74 74L128 2Q136 30 166 74Q120 60 74 74Z','#3a3f94')+star(122,38,9,YEL)+spark(142,56,7,W,NS)+spark(103,58,6,W,NS)+E(120,74,58,9,'#3a3f94'),
 judgewig:()=>{let s='';[[84,52],[108,42],[132,42],[156,52],[64,72],[176,72],[52,96],[188,96],[46,122],[194,122],[46,148],[194,148]].forEach(p=>s+=C(p[0],p[1],17,'#f6f2e6')+L(`M${p[0]-7} ${p[1]}q7-9 14 0`,'#c3bba0',2.5));return s+P('M76 62Q120 26 164 62Q150 74 120 68Q90 74 76 62Z','#f6f2e6')},
 wild:()=>'',
 none:()=>''
};
/* ───────── signature items. origin = the grip point ───────── */
const card=(x,y,w,h,f=W,r=5)=>R(x,y,w,h,f,r);
const lines=(x,y,w,n=3,g=7,c=STEEL)=>Array.from({length:n},(_,i)=>L(`M${x} ${y+i*g}h${i===n-1?w*.65:w}`,c,2.5)).join('');
const bubble=(x,y,w,h,f,tail=1)=>P(`M${x+10} ${y}H${x+w-10}Q${x+w} ${y} ${x+w} ${y+10}V${y+h-10}Q${x+w} ${y+h} ${x+w-10} ${y+h}H${x+(tail>0?22:w-10)}L${x+(tail>0?8:w-8)} ${y+h+11}L${x+(tail>0?11:w-22)} ${y+h}H${x+10}Q${x} ${y+h} ${x} ${y+h-10}V${y+10}Q${x} ${y} ${x+10} ${y}Z`,f);
const steam=(x,y)=>L(`M${x-7} ${y}q-7-8 0-15M${x+7} ${y-2}q-7-8 0-15`,STEEL,3);
const box3=(x,y,w,h,c)=>R(x,y,w,h,c,3)+P(`M${x} ${y}l10-10h${w}l-10 10Z`,c)+P(`M${x+w} ${y}l10-10v${h}l-10 10Z`,c)+P(`M${x+w} ${y}l10-10v${h}l-10 10Z`,'rgba(0,0,0,.18)',NS);
const tire=(x,y,r)=>C(x,y,r,DARK)+C(x,y,r*.45,GREY);

const ITEMS: Record<string, () => string> = {
/* support */
chatcheck:()=>bubble(-22,-60,56,40,W,-1)+L('M-7-40l9 9 17-19',GREEN,7),
signpost:()=>R(-4,-52,8,74,BROWN,3)+P('M-28-62H20L36-49 20-36H-28Z',YEL)+T(-2,-44,'DAY 1',14),
ticket:()=>at(2,-26,P('M-30-19H30V-7a7 7 0 0 0 0 14V19H-30V7a7 7 0 0 0 0-14Z',GOLD)+L('M12-15V15',INK,2,'stroke-dasharray="3 4"')+T(-8,-1,'#042',13)+T(-8,12,'OPEN',9),-12),
deskphone:()=>P('M-26 22L-20-6H22L28 22Z',RED)+C(1,8,9,W)+C(1,8,3,INK,NS)+L('M-22-12Q-30 10-18 18',INK,2.5)+P('M-28-12Q-30-32 0-32Q30-32 28-12L16-10L13-20Q0-24-13-20L-16-10Z',RED),
goldkey:()=>G(`stroke="${INK}"`,L('M0 10L0-30',INK,13)+L('M0 10L0-30',GOLD,7)+L('M0 2h11M0 10h13',INK,9)+L('M0 2h11M0 10h13',GOLD,4)+C(0,-44,17,GOLD)+C(0,-44,7,W)+P('M10-30l18 6-4 22-14-8Z',RED)+T(16,-11,'7',12,W)),
deskbell:()=>R(-40,14,80,12,BROWN,5)+P('M-30 14C-30-24 30-24 30 14Z',GOLD)+C(0,-18,6,GOLD)+R(-4,-14,8,5,DARK,2)+L('M-18 4q3-14 14-17',W,4)+L('M-42-8l-10-6M42-8l10-6M-38 4h-12M38 4h12',ORANGE,4),
typing:()=>bubble(-26,-58,58,36,SKY,-1)+[-11,3,17].map((x,i)=>C(x,-40,4.6,INK,`class="dot" style="animation-delay:${i*.18}s" stroke="none"`)).join(''),
/* language + care */
bubbleA:()=>bubble(-24,-64,46,40,SKY,1)+T(-1,-35,'A',27),
bubbleZ:()=>bubble(-22,-64,46,40,YEL,-1)+T(1,-35,'あ',25),
ily:(c)=>G('',P('M-14 4V-18L-27-30Q-31-38-23-39L-12-28V-50Q-12-58-6-58Q0-58 0-50V-24Q4-29 8-24Q12-28 16-23V-44Q16-52 22-52Q28-52 28-44V-2Q28 16 8 16Q-10 16-14 4Z',c||'#ffe58a')+L('M0-24v9M8-24v9M16-23v8',INK,2.5)),
shield:()=>P('M-26-54Q0-58 2-66Q6-58 30-54Q32-10 2 8Q-28-10-26-54Z',TEAL)+P('M-18-47Q0-50 2-55Q5-50 22-47Q23-15 2-2Q-19-15-18-47Z',W,NS)+L('M-10-30l9 9 16-18',GREEN,7),
medbag:()=>L('M-13-24Q-13-40 0-40Q13-40 13-24',INK,6)+P('M-28-22Q0-32 28-22L32 20H-32Z','#a45b38')+L('M-29-10H29',INK,2.5)+C(0,4,13,W)+P('M-3-4h6v5h5v6h-5v5h-6V7h-5V1h5Z',RED,NS),
steth:()=>L('M84 172Q76 206 100 210Q118 212 118 196M156 172Q166 196 146 204',INK,6)+C(146,204,10,GREY)+C(146,204,4,STEEL,NS),
thermo:()=>at(0,-20,R(-10,-46,20,62,W,10)+C(0,24,15,W)+C(0,24,9,RED,NS)+R(-4,-28,8,48,RED,4,NS)+L('M10-34h-8M10-22h-8M10-10h-8',INK,2),18),
toothbrush:()=>at(0,0,R(-7,-44,14,66,SKY,7)+R(-9,-66,18,26,W,6)+[-62,-55,-48].map(y=>L(`M9 ${y}h10`,TEAL,4)).join('')+P('M-6-68q-10-6 2-12q10-6 12 4q10-2 8 8Z',W,'stroke-width="2"'),14),
tooth:()=>P('M-20-30C-24-50-8-50 0-44C8-50 24-50 20-30C18-14 16 8 9 8C3 8 6-10 0-10C-6-10-3 8-9 8C-16 8-18-14-20-30Z',W)+C(-7,-31,2.6,INK,NS)+C(7,-31,2.6,INK,NS)+L('M-6-23q6 6 12 0',INK,2.5)+spark(22,-52,9),
capsule:()=>at(2,-24,P('M-15 0V-22Q-15-37 0-37Q15-37 15-22V0Z',RED)+P('M-15 0V22Q-15 37 0 37Q15 37 15 22V0Z',W)+L('M-7-24v16',W,4)+C(-5,9,2.4,INK,NS)+C(5,9,2.4,INK,NS)+L('M-4 17q4 4 8 0',INK,2),30),
rxbottle:()=>R(-19,-40,38,58,'#f7a53b',7)+R(-22,-52,44,14,W,4)+R(-19,-26,38,28,W,0)+T(0,-6,'Rx',19,BLUE),
firstaid:()=>L('M-12-22v-10h24v10',INK,6)+R(-31,-24,62,44,W,8)+R(-31,-8,62,10,RED,0)+P('M-6-19h12v10h10v12H6v10H-6V3h-10V-9h10Z',RED),
kitten:()=>P('M-25-24L-23-52L-7-40ZM25-24L23-52L7-40Z','#f5a454')+E(0,8,21,18,'#f5a454')+C(0,-22,25,'#f5a454')+L('M-6-46v9M0-48v11M6-46v9','#c9722a',3)+E(0,-13,13,9,CREAM,NS)+C(-10,-25,3.6,INK,NS)+C(10,-25,3.6,INK,NS)+P('M-3-18h6l-3 4Z',PINK,NS)+L('M0-14q-3 5-7 2M0-14q3 5 7 2M-15-14l-13-2M-15-10l-12 4M15-14l13-2M15-10l12 4',INK,1.6)+L('M-12 2Q0 9 12 2',RED,5)+C(0,9,4,GOLD,'stroke-width="2"'),
heartmug:()=>heart(0,-52,12,PINK)+steam(-2,-27)+L('M20-16q18 0 14 14t-18 8',INK,8)+L('M20-16q18 0 14 14t-18 8',TEAL,3)+P('M-22-22H20V4Q20 20 4 20H-6Q-22 20-22 4Z',TEAL)+heart(-1,-3,8,W,NS),
notebook:()=>at(0,-16,card(-21,-28,42,54,'#a98be0')+card(-15,-22,31,42,W,2)+lines(-10,-13,21,4,8)+L('M-21-18h-5M-21-4h-5M-21 10h-5',INK,3),-10),
lotus:()=>[-64,64,-34,34,0].map(r=>at(120,202,P('M0 0Q-15-17 0-36Q15-17 0 0Z',r?PINK:'#ffa9c8'),r)).join('')+P('M94 202Q120 216 146 202Q120 196 94 202Z',LIME),
yogamat:()=>at(4,-20,R(-14,-42,28,70,PURPLE,13)+E(0,-42,14,8,'#b79cf0')+L('M-1-42a5 3 0 1 0 6-1',INK,2)+L('M-14-20h28M-14 8h28',PINK,5),24),
dumbbell:()=>at(0,-18,R(-30,-6,60,12,GREY,5)+R(-38,-21,13,42,DARK,6)+R(25,-21,13,42,DARK,6)+R(-47,-14,10,28,DARK,4)+R(37,-14,10,28,DARK,4),-24),
bottle:()=>R(-15,-34,30,54,SKY,10)+R(-9,-44,18,11,BLUE,3)+L('M-4-44v-10h9',INK,4)+R(-15,-18,30,18,BLUE,0)+P('M-3-9l8-8-3 7h5l-8 9 2-8Z',YEL,NS),
bigpillow:()=>P('M-58-20Q0-34 58-20Q50 4 60 28Q0 18-60 28Q-50 4-58-20Z',W)+L('M-44-12q10-6 18-4M44 18q-10 5-18 3',GREY,3)+spark(0,2,9,YEL),
/* teaching */
chalk:()=>card(-30,-56,58,46,BROWN,4)+card(-25,-51,48,36,'#2e6b55',2)+T(-1,-28,'2+2=4',14,W)+R(-4,-12,8,32,BROWN,2),
apple:()=>P('M0-26C-30-38-32 4-14 14Q-6 20 0 14Q6 20 14 14C32 4 30-38 0-26Z',RED)+L('M0-26q-1-10 5-15',BROWN,4)+P('M4-36q14-14 22-4q-10 12-22 4Z',GREEN)+L('M-14-20q-6 5-5 13',W,4),
scroll:()=>at(0,-22,R(-30,-11,60,22,CREAM,4)+E(-30,0,6,11,TAN)+E(30,0,6,11,CREAM)+R(-6,-12,12,24,RED,2)+P('M-3 11l-8 18 8-4 4 7 2-20Z',RED),-38),
books:()=>[[-30,4,62,RED],[-26,-13,54,BLUE],[-31,-30,58,GREEN],[-22,-47,48,GOLD]].map(([x,y,w,c])=>card(x,y,w,17,c,3)+R(x+8,y+4,w-8,9,W,1)+R(x,y,8,17,c,2)).join(''),
shh:()=>'',
bigpencil:()=>at(0,-20,R(-11,-42,22,66,YEL,2)+L('M-3-40v62M5-40v62','#e5b92e',2)+P('M-11 24L0 46L11 24Z',TAN)+P('M-4 38L0 46L4 38Z',INK)+R(-11,-52,22,10,GREY,1)+R(-11,-63,22,12,PINK,5),26),
aplus:()=>at(0,-22,card(-22,-30,44,56)+T(0,0,'A+',23,RED)+lines(-13,9,26,2,7),-9),
tactics:()=>card(-27,-60,54,72,BROWN,6)+card(-21,-52,42,58,'#3d9a63',2)+R(-10,-64,20,9,GREY,3)+T(-10,-32,'✕',15,W)+T(10,-4,'✕',15,W)+C(11,-37,6,'none',`stroke="${YEL}" stroke-width="3.5"`)+C(-9,-8,6,'none',`stroke="${YEL}" stroke-width="3.5"`)+L('M-9-18Q-6-42 4-38',W,2.5,'stroke-dasharray="4 4"'),
baton:()=>L('M-4 4L26-56',INK,7)+L('M-4 4L26-56',W,3)+C(-4,4,6,TAN)+spark(30,-62,10),
pianoscarf:()=>{let k=P('M62 164Q120 196 178 164L184 186Q120 222 56 186Z',W);for(let i=0;i<9;i++){const x=70+i*12.5;k+=L(`M${x} ${172+Math.sin(i/8*3.14)*14}v22`,INK,i%3===2?1.5:6)}return k},
palette:()=>at(-2,-18,P('M-34-4C-36-34 2-42 22-30C42-18 38 4 20 4C8 4 10 16 0 22C-16 30-33 16-34-4Z','#f0cc8f')+C(-20,-8,6.5,RED)+C(-8,-24,6.5,YEL)+C(10,-25,6.5,GREEN)+C(24,-12,6.5,BLUE)+C(-17,9,6.5,PURPLE)+E(5,-3,7,6,W),-8),
paintbrush:()=>at(0,0,R(-4,-36,8,56,BROWN,4)+R(-6,-46,12,12,GREY,1)+P('M-6-46Q-12-62 2-72Q0-60 6-46Z',RED),20),
flask:()=>P('M-9-52H9V-30L29 8Q34 20 20 20H-20Q-34 20-29 8L-9-30Z','rgba(255,255,255,.75)')+P('M-19-10H19L28 9Q31 17 20 17H-20Q-31 17-28 9Z',LIME,NS)+R(-13,-58,26,8,GREY,3)+C(-7,2,4,W,NS)+C(9,-4,3,W,NS)+C(4,-40,4,LIME,'stroke-width="2"')+C(14,-66,7,LIME,'stroke-width="2"')+C(-2,-76,5,LIME,'stroke-width="2"'),
flashcards:()=>at(-6,-26,card(-20,-26,38,48,YEL),-22)+at(6,-28,card(-20,-27,40,50,W)+T(0,-2,'¡Hola!',13,RED)+T(0,13,'hello',10,STEEL),10),
podium:()=>L('M16-22q2-18-14-22',INK,4)+E(0,-46,8,6,DARK)+P('M-46-24H46L36 30H-36Z',BROWN)+R(-52,-30,104,12,'#b9814b',4)+C(0,3,14,GOLD)+T(0,9,'VS',15),
stopwatch:()=>R(-6,-56,12,9,GREY,2)+L('M14-44l8-8',INK,6)+C(0,-24,25,RED)+C(0,-24,18,W)+L('M0-24V-37M0-24l9 6',INK,3)+C(0,-24,3,INK),
/* food */
latte:()=>steam(0,-42)+P('M-22-30H22L16 20H-16Z',W)+P('M-19-6H19L17 10H-17Z','#c98a4f')+R(-26,-39,52,11,BROWN,4)+heart(0,0,6,W,NS),
beanlogo:()=>E(120,208,9,11,BROWN)+L('M122 198q-9 10-2 20',CREAM,2.5),
pan:()=>L('M0 0L14-14',INK,11)+L('M0 0L14-14',DARK,5)+E(22,-24,27,11,DARK)+E(22,-27,20,7,STEEL,NS)+at(14,-58,E(0,0,19,10,W)+E(2,-1,8,6,YEL),-18)+L('M-2-46q-2-10 6-16M36-44q10-4 12-14',STEEL,2.5),
breadtray:()=>R(-60,10,120,14,GREY,5)+E(-32,0,25,15,'#d9923f')+L('M-44-6l8 10M-30-9l8 12M-17-6l6 9',CREAM,3)+P('M-10 10Q-4-24 22-18Q44-12 38 10Z','#e6a94f')+L('M6-11q8 6 8 18M22-13q6 8 5 18',BROWN,3)+P('M34 10Q36-12 50-8Q62-2 56 10Z','#cf8434')+steam(2,-28),
wineglass:()=>P('M-21-58H21Q25-18 0-16Q-25-18-21-58Z','rgba(255,255,255,.7)')+P('M-19-40Q0-46 20-38Q18-20 0-19Q-18-20-19-40Z','#a3254e',NS)+L('M0-16V14M-15 17H15',INK,4)+L('M-13-52q-2 10 0 16',W,3),
winebottle:()=>R(-15,-30,30,52,'#2f6b4a',7)+P('M-15-24Q-15-36-6-40V-62H6V-40Q15-36 15-24Z','#2f6b4a')+R(-7,-66,14,10,RED,2)+card(-12,-16,24,26,CREAM,2)+C(0,-3,6,'#a3254e',NS),
shaker:()=>at(0,-14,P('M-18-24H18L12 30H-12Z',GREY)+P('M-19-24Q-16-40 0-40Q16-40 19-24Z','#d5dcea')+R(-7,-50,14,11,GREY,3)+L('M-10-16l3 36',W,4),22)+L('M-30-52l-8-6M-24-64l-4-10M26-40l10-4',BLUE,3.5),
martini:()=>P('M-27-52H27L0-22Z','rgba(190,240,230,.85)')+L('M0-22V14M-16 18H16',INK,4)+L('M-6-40L18-66',BROWN,3)+C(-4,-41,7,GREEN)+C(-4,-41,2.4,RED,NS),
cloche:()=>E(2,-20,38,7,GREY)+P('M-28-22C-28-68 32-68 32-22Z','#dbe2f0')+C(2,-59,5,GOLD)+L('M-18-32q2-18 16-22',W,4)+R(-5,-14,14,30,'PAW',7),
towel:()=>P('M28 166Q46 156 62 170L60 210Q50 216 34 208Z',W)+L('M33 197l27 3',RED,4),
pizza:()=>R(-7,22,14,16,BROWN,4)+E(0,6,58,24,TAN)+E(0,2,48,19,'#e0903a')+E(0,1,42,15.5,'#ffd65c',NS)+[[-24,-4],[-4,6],[18,-6],[26,7],[-14,11],[8,-9]].map(([x,y])=>E(x,y,7,4.5,RED,'stroke-width="2"')).join('')+L('M-30 4l4 2M2-2l5 1M14 10l4-2',GREEN,3.5),
sushi:()=>R(-56,6,112,12,TAN,3)+R(-44,18,14,9,BROWN,1)+R(30,18,14,9,BROWN,1)+[-36,0].map((x,i)=>E(x,0,17,9,W)+P(`M${x-18}-2Q${x} -18 ${x+18}-2Q${x} 4 ${x-18}-2Z`,i?'#f0506a':'#ff9a62')+L(`M${x-6}-8l5 5M${x+4}-10l5 5`,W,2)).join('')+C(36,-6,14,'#234b3c')+C(36,-6,9,W,NS)+C(36,-6,4,ORANGE,NS),
bigfork:()=>at(0,-20,R(-5,-6,10,46,GREY,5)+P('M-16-48V-22Q-16-6 0-4Q16-6 16-22V-48H11V-24H6V-48H1V-24H-4V-48H-9V-24H-11V-48Z',GREY),12),
reviewpad:()=>at(0,-20,card(-24,-30,48,58)+[-14,0,14].map(x=>star(x,-16,7,GOLD,'stroke-width="1.5"')).join('')+lines(-16,-1,32,3,8),-8),
cart:()=>L('M-62-22v42M-62-22h10M-52 4H56',GREY,6)+R(-54,-2,112,11,W,3)+P('M-50 9H54L48 24H-44Z',CREAM)+C(-36,28,7,DARK)+C(40,28,7,DARK)+P('M-34-2C-34-34 18-34 18-2Z','#dbe2f0')+C(-8,-29,4,GOLD)+P('M32-2l-4-16h16l-4 16Z',SKY)+L('M36-18v-12',GREEN,3)+flower(36,-34,RED,8),
/* animals + outdoors */
dryer:()=>P('M-6-22L-12 14Q-13 20-6 20H4Q9 20 8 14L10-22Z',PINK)+P('M-20-50Q18-56 22-38Q24-20-20-24Z',PINK)+R(-32,-49,13,24,DARK,3)+C(8,-37,8,W)+L('M-40-46h-9M-40-37h-13M-40-28h-9',SKY,4),
comb:()=>at(0,-16,R(-24,-12,48,13,TEAL,5)+[-19,-12,-5,2,9,16].map(x=>L(`M${x+2} 1v15`,TEAL,4)).join(''),-28),
fishbucket:()=>L('M-23-16Q0-48 23-16',STEEL,4)+[[-10,-24,-25],[10,-22,30]].map(([x,y,r])=>at(x,y,E(0,0,8,17,SKY)+P('M0-15L-9-28H9Z',SKY)+C(2,8,2,INK,NS),r)).join('')+P('M-27-18H27L20 22H-20Z',GREY)+L('M-25-6H25',STEEL,3),
parrot:()=>at(46,58,P('M-6 20l-4 24 9-14 5 16 2-26Z',BLUE)+E(0,6,15,20,RED)+C(2,-14,13,RED)+E(-7,8,8,15,GREEN)+C(6,-17,5,W,'stroke-width="2"')+C(7,-17,2,INK,NS)+P('M13-16q12 2 6 14q-3-7-9-7Z',GOLD),-8),
binocs:()=>L('M-46-14Q-60-40-40-44',BROWN,4)+[-25,25].map(x=>R(x-19,-24,38,46,DARK,12)+C(x,6,13,SKY,`stroke="${STEEL}" stroke-width="5"`)+L(`M${x-6} 2q3-5 8-5`,W,3)+R(x-11,-32,22,10,STEEL,3)).join('')+R(-7,-14,14,16,STEEL,3),
wateringcan:()=>L('M-14-24Q2-52 20-24',INK,9)+L('M-14-24Q2-52 20-24',GREEN,3.5)+P('M-22-24H26V14Q26 20 20 20H-16Q-22 20-22 14Z',GREEN)+P('M25-6L42-30L48-24L27 8Z',GREEN)+E(47,-31,11,7,GREEN,'transform="rotate(42 47 -31)"')+[[48,-14],[56,-4],[44,0]].map(([x,y])=>P(`M${x} ${y-6}q7 9 0 11q-7-2 0-11Z`,BLUE,'stroke-width="1.5"')).join('')+flower(2,-2,YEL,9),
bouquet:()=>L('M0-4L-18-42M0-4V-52M0-4L18-42',GREEN,4)+flower(-20,-44,RED,13)+flower(19,-44,PURPLE,13)+flower(0,-58,ORANGE,13)+flower(2,-34,W,10)+P('M-27-30L0-12L27-30L8 22H-8Z',CREAM)+bow(PINK,4).replace(/120/g,'0').replace(/102/g,'-18').replace(/138/g,'18'),
honey:()=>L('M8-40L26-66',BROWN,6)+E(27,-68,8,11,TAN,'transform="rotate(35 27 -68)"')+P('M-23-30Q-31-8-23 10Q-18 20 0 20Q18 20 23 10Q31-8 23-30Z','#ffb72b')+R(-21,-42,42,13,CREAM,4)+card(-17,-19,34,21,W,3)+T(0,-3,'HONEY',9),
bees:()=>[[34,56,-12],[206,104,14],[30,118,8]].map(([x,y,r])=>at(x,y,E(-3,-9,6,9,SKY,'stroke-width="2"')+E(6,-8,6,8,SKY,'stroke-width="2"')+E(0,0,12,9,YEL,'stroke-width="2"')+L('M-2-8v16M5-7v14',INK,3.5)+C(-7,-1,1.8,INK,NS),r)).join('')+L('M46 46q14-12 6-22',STEEL,2,'stroke-dasharray="3 5"'),
carrots:()=>[-18,18,0].map(r=>at(0,4,P('M-10-38Q0-46 10-38L1 14Z',ORANGE)+L('M-6-28h8M0-14h5','#d86b12',2)+P('M0-42Q-18-56-10-68Q0-62 0-42Q4-64 14-64Q18-52 0-42Z',GREEN,'stroke-width="2"'),r)).join(''),
catchrod:()=>L('M-6 16Q4-44 40-70',BROWN,5)+C(2,-6,8,GREY)+L('M40-70V-44',STEEL,1.8)+at(38,-28,E(0,0,11,19,TEAL)+P('M0 15L-11 31H11Z',TEAL)+C(-3,-8,3,W,NS)+C(-3,-8,1.5,INK,NS),12),
rescuecan:()=>at(0,-22,R(-17,-42,34,78,RED,17)+P('M-17-8H-30V14H-17M17-8H30V14H17','none')+L('M-12-14h24M-12 8h24',W,5)+L('M0 36q4 18 24 14',W,3),-20),
iceaxe:()=>at(0,-16,R(-4.5,-46,9,70,ORANGE,3)+P('M-34-40Q-6-62 22-50L22-38Q-2-48-34-40Z',GREY)+P('M-4 24L0 38L4 24Z',GREY),14),
backpack:()=>R(20,108,48,96,GREEN,20)+R(172,108,48,96,GREEN,20)+R(30,92,180,24,'#c9a24f',12)+L('M58 92v24M182 92v24',BROWN,5),
/* travel */
airplane:()=>at(0,-34,P('M-36 4Q-40-8-24-9H20Q40-8 40 1Q40 10 22 10H-24Q-34 10-36 4Z',W)+P('M-6-8L-20-32H-8L14-8ZM-6 9L-20 32H-8L14 9Z',RED)+P('M-28-8L-36-24H-28L-16-8Z',RED)+[-4,8,20].map(x=>C(x,0,3,BLUE,'stroke-width="1.5"')).join(''),-20)+R(-3,-10,6,30,BROWN,3),
drinktray:()=>E(2,-12,38,9,GREY)+[[-17,ORANGE],[17,PINK]].map(([x,c])=>L(`M${x+2}-38l8-22`,RED,4)+P(`M${x-11}-40H${x+11}L${x+8}-13H${x-8}Z`,c)+L(`M${x-9}-34h18`,W,3)).join(''),
suitcase:()=>L('M-12-34V-60H12V-34',GREY,5)+card(-25,-36,50,56,'#c2487c',9)+L('M-12-28v40M0-28v40M12-28v40','rgba(0,0,0,.2)',3)+C(-16,24,5,DARK)+C(16,24,5,DARK)+at(17,-28,card(-7,0,14,20,YEL,3),-18),
pocketwatch:()=>L('M0-54Q20-70 34-48',GOLD,4)+C(0,-52,6,GOLD)+C(0,-22,26,GOLD)+C(0,-22,19,W)+L('M0-22V-35M0-22h11',INK,3)+[[0,-37],[15,-22],[0,-7],[-15,-22]].map(([x,y])=>C(x,y,1.8,INK,NS)).join(''),
puffs:()=>[[30,58,13],[18,40,9],[34,26,6]].map(([x,y,r])=>C(x,y,r,W,'stroke-width="2.5"')).join(''),
minibus:()=>at(2,-24,card(-36,-24,72,40,YEL,10)+[-28,-9,10].map(x=>card(x,-17,16,15,SKY,3)).join('')+L('M-36 4h72',RED,4)+C(-20,17,8,DARK)+C(20,17,8,DARK)+C(32,8,3,W,NS),-8),
stopsign:()=>R(-3,-28,6,50,GREY,2)+P('M-10-70H10L24-56V-36L10-22H-10L-24-36V-56Z',RED)+T(0,-41,'STOP',13,W),
keys:()=>C(0,-30,11,'none',`stroke="${STEEL}" stroke-width="5"`)+at(-6,-20,R(-3,0,7,30,GOLD,2)+R(2,18,8,5,GOLD,1),22)+at(8,-20,R(-3,0,7,26,GREY,2)+R(2,16,7,5,GREY,1),-20)+at(2,-16,card(-12,6,24,28,YEL,6)+T(0,26,'T',17),-4),
bigwave:()=>E(0,-22,17,19,'PAW')+L('M-24-44q-6 8-4 18M24-48q8 8 8 18',STEEL,3.5),
anchor:()=>G('',L('M0-42V12M-18-28h36M-27-8Q-24 18 0 16Q24 18 27-8',INK,13)+L('M0-42V12M-18-28h36M-27-8Q-24 18 0 16Q24 18 27-8',GREY,7)+P('M-35-4l7-15 9 12ZM35-4l-7-15-9 12Z',GREY)+C(0,-50,9,'none',`stroke="${STEEL}" stroke-width="6"`)),
shipwheel:()=>{let s='';for(let i=0;i<8;i++)s+=at(0,0,R(-4,-40,8,18,BROWN,4),i*45);return at(2,-22,s+C(0,0,24,'none',`stroke="${INK}" stroke-width="13"`)+C(0,0,24,'none',`stroke="#b97a42" stroke-width="7"`)+L('M-22 0H22M0-22V22M-16-16L16 16M16-16L-16 16',BROWN,4)+C(0,0,8,GOLD))},
starfish:()=>at(0,-28,star(0,0,32,ORANGE)+[[0,-15],[13,-3],[-13,-3],[8,12],[-8,12]].map(([x,y])=>C(x,y,2,YEL,NS)).join('')+C(-6,-1,2.5,INK,NS)+C(6,-1,2.5,INK,NS)+L('M-4 6q4 4 8 0',INK,2),10),
tank:()=>R(176,100,30,88,YEL,14)+R(184,88,14,16,GREY,3),
fins:()=>P('M104 208Q70 202 40 228Q74 240 108 220ZM136 208Q170 202 200 228Q166 240 132 220Z',TEAL),
tourflag:()=>R(-3,-70,6,92,BROWN,3)+P('M3-70L44-56L3-40Z',RED)+T(17,-52,'TOUR',9,W),
foldmap:()=>at(0,-16,P('M-30-22L-10-30L10-22L30-30V22L10 30L-10 22L-30 30Z',CREAM)+L('M-10-30V22M10-22V30',TAN,2)+L('M-22 14Q-6-8 4 6T22-14',RED,3,'stroke-dasharray="5 4"')+C(22,-14,4,RED,NS),-6),
letter:()=>at(2,-26,card(-31,-21,62,42,W,4)+L('M-31-19L0 6L31-19',INK,2.5)+heart(0,6,9,RED)+card(17,4,10,12,SKY,1),-12),
satchel:()=>L('M70 168L184 196',BROWN,8)+card(160,180,44,32,'#a9713c',7)+P('M166 182l4-14h26l4 14Z',W)+P('M160 186Q182 204 204 186V182H160Z','#8b592c'),
/* business */
abacus:()=>card(-52,-30,104,58,BROWN,8)+card(-43,-22,86,42,CREAM,3)+[-12,0,12].map((y,i)=>L(`M-43 ${y}H43`,STEEL,2)+Array.from({length:6},(_,j)=>C(-36+j*10+(j>2+i%2?18:0),y,5.4,[RED,GOLD,BLUE][i],'stroke-width="2"')).join('')).join(''),
piggy:()=>at(0,-20,P('M-17-18l-4-17 17 9Z','#ff9cbc')+E(0,0,31,24,'#ff9cbc')+R(-20,18,10,12,'#ff9cbc',3)+R(10,18,10,12,'#ff9cbc',3)+E(26,3,11,10,'#ffb7ce')+C(23,3,2,INK,NS)+C(29,3,2,INK,NS)+C(9,-7,3,INK,NS)+L('M-31-4q-10-2-7-11q6-2 4 5','#e0668e',3)+L('M-10-20h16',INK,4))+C(-2,-64,12,GOLD)+T(-2,-59,'$',15),
briefcase:()=>L('M-11-22v-11h22v11',INK,6)+card(-31,-24,62,45,'#8a5230',7)+L('M-31-7h62',INK,2)+card(-7,-13,14,12,GOLD,2),
scales:()=>R(-3,-58,6,76,GOLD,2)+R(-18,14,36,9,GOLD,3)+L('M-28-48H28',INK,8)+L('M-28-48H28',GOLD,3)+[-28,28].map(x=>L(`M${x}-48l-11 22M${x}-48l11 22`,INK,2)+P(`M${x-14}-26H${x+14}Q${x} -10 ${x-14}-26Z`,GOLD)).join('')+C(0,-60,6,GOLD),
gavel:()=>at(0,-12,R(-4,-36,8,58,TAN,3)+R(-24,-56,48,24,BROWN,6)+L('M-13-56v24M13-56v24',GOLD,4),34)+card(-20,20,42,9,BROWN,3),
resume:()=>at(0,-22,card(-27,-32,54,64)+C(-12,-17,8,SKY)+P('M-22-2q10-14 20 0Z',SKY)+lines(3,-20,16,3,6)+lines(-18,9,36,3,7),-7),
loupe:()=>L('M-2 6L12-20',INK,12)+L('M-2 6L12-20',BROWN,6)+C(22,-38,22,'rgba(190,240,255,.55)',`stroke="${INK}" stroke-width="10"`)+C(22,-38,22,'none',`stroke="${GOLD}" stroke-width="5"`)+L('M12-46q5-7 13-6',W,4)+star(24,-36,10),
pricetag:()=>at(2,-26,P('M-34 0L-16-22H30Q34-22 34-18V18Q34 22 30 22H-16Z',YEL)+C(-20,0,4.5,W)+T(9,7,'SALE',18,RED),-24)+L('M-18-18Q-30 0 0 2',INK,2),
megaphone:()=>R(-6,-22,11,30,DARK,4)+P('M-20-44L22-66V-8L-20-28Z',RED)+E(22,-37,9,29,W)+R(-30,-45,12,19,DARK,4)+L('M38-52l11-6M41-37h13M38-22l11 6',ORANGE,4.5),
ringlight:()=>C(120,124,104,'none',`stroke="#ffe9a8" stroke-width="13" opacity=".95"`)+C(120,124,104,'none',`stroke="${W}" stroke-width="4"`),
likephone:()=>card(-18,-52,36,70,DARK,8)+card(-13,-44,26,50,SKY,3)+heart(0,-22,8,RED,NS)+C(0,12,3,GREY,NS)+[[-24,-66],[22,-72]].map(([x,y])=>C(x,y,12,RED,'stroke-width="2"')+heart(x,y,5.5,W,NS)).join(''),
quill:()=>at(0,-10,P('M-3 6Q-26-22-4-50Q10-66 30-70Q34-44 22-28Q12-10-3 6Z',W)+L('M-5 18Q0-30 26-64',INK,2.5)+L('M0-18l-11-6M6-30l-12-7M12-42l-10-7M6-20l14-2M14-34l12-3',STEEL,2)+P('M-5 18l-2 9 6-7Z',INK),4),
redpen:()=>at(0,-20,card(-23,-28,46,56)+lines(-15,-17,30,5,9)+L('M-15-8h20M-6 10h19',RED,3)+L('M-13 4q18-12 28 0q-10 12-28 0',RED,2),8),
calendar:()=>card(-27,-52,54,56,W,7)+P('M-27-35V-45Q-27-52-20-52H20Q27-52 27-45V-35Z',RED)+L('M-13-58v12M13-58v12',INK,5)+[0,1,2].map(r=>[0,1,2,3].map(c=>R(-20+c*11,-29+r*10,7,6,'#dfe3f0',1,NS)).join('')).join('')+star(3,-16,11)+R(-7,0,14,20,'PAW',7),
popper:()=>P('M-8 14L-20-14L14-28L8 10Z',PURPLE)+L('M-14-4l26-10',YEL,4)+[[-12,-42,RED],[6,-56,GOLD],[24,-46,BLUE],[30,-28,GREEN],[-26,-56,PINK]].map(([x,y,c],i)=>at(x,y,R(-4,-4,8,8,c,1,NS),i*23)).join('')+L('M-4-26q-14-10-6-24M8-30q14-6 6-20',PINK,3),
/* creative */
camera:()=>L('M-44-14Q-60-52-30-66M44-14Q60-52 30-66',DARK,5)+card(-44,-22,88,50,DARK,10)+R(-20,-32,30,12,DARK,3)+card(22,-29,14,9,RED,2)+C(-2,3,22,GREY)+C(-2,3,15,'#3d6ea8')+C(-2,3,7,INK,NS)+C(-8,-3,4,W,NS)+card(24,-15,13,9,CREAM,2),
flash:()=>star(176,148,22,W)+spark(204,134,10)+spark(158,126,7),
filmcam:()=>C(-10,-52,15,DARK)+C(-10,-52,5,GREY)+C(17,-56,12,DARK)+C(17,-56,4,GREY)+card(-26,-40,48,34,STEEL,6)+P('M22-30L40-40V-8L22-16Z',DARK)+C(-12,-23,5,RED)+R(-4,-6,8,28,DARK,2),
clapper:()=>card(-28,-28,56,40,DARK,5)+at(-28,-30,R(0,-14,57,13,W,2)+[8,24,40].map(x=>P(`M${x}-14h9l-7 13h-9Z`,INK,NS)).join(''),-16)+T(0,-9,'TAKE 1',11,W)+L('M-20 0h40',W,2),
swatches:()=>[[-58,RED],[-34,ORANGE],[-10,YEL],[14,GREEN],[38,BLUE]].map(([r,c])=>at(0,4,card(-10,-66,20,70,c,5)+R(-10,-30,20,8,W,0,'opacity=".55" stroke="none"'),r)).join('')+C(0,-1,5,GREY),
inkpot:()=>card(-22,-18,44,38,'#3b3f9e',10)+R(-13,-30,26,13,GREY,3)+card(-14,-8,28,18,W,3)+T(0,6,'INK',11),
dippen:()=>at(0,-6,R(-6,-54,12,56,ORANGE,6)+R(-7,2,14,9,GREY,1)+P('M-7 11L0 30L7 11Z',GOLD)+L('M0 14v12',INK,1.5),28),
filmstrip:()=>at(2,-24,R(-22,-46,44,90,DARK,5)+[-40,-12,16].map((y,i)=>R(-12,y,24,23,W,2,NS)+C(-4+i*4,y+[7,16,8][i],5,RED,NS)).join('')+[-40,-29,-18,-7,4,15,26,35].map(y=>R(-19,y,4,5,W,1,NS)+R(15,y,4,5,W,1,NS)).join(''),14),
ukulele:()=>at(4,2,G('transform="rotate(62)"',R(-6,-78,12,62,BROWN,2)+R(-10,-94,20,20,DARK,5)+P('M0-30C-24-30-24-6-15 0C-32 8-30 40 0 40C30 40 32 8 15 0C24-6 24-30 0-30Z',ORANGE)+C(0,6,10,DARK)+R(-10,24,20,6,DARK,2)+L('M-3-90V26M3-90V26',CREAM,1.2))),
turntable:()=>card(-62,-12,124,40,'#4b4770',9)+E(-24,4,31,13,DARK)+E(-24,4,13,5.5,PINK,NS)+E(-24,4,3,1.5,W,NS)+L('M20-6L2 1',GREY,4)+C(21,-6,5,GREY)+[30,42,54].map((x,i)=>L(`M${x}-3v22`,DARK,3)+R(x-4,[2,10,5][i],8,6,TEAL,2,'stroke-width="1.5"')).join(''),
micstand:()=>R(-3,-20,6,44,GREY,2)+E(0,24,16,5,DARK)+at(0,-24,R(-7,-4,14,22,DARK,4)+C(0,-14,15,GREY)+L('M-12-20h24M-14-12h28M-8-26v24M2-28v28M10-24v22',STEEL,1.5),-18),
masks:()=>{const m=(c,sm)=>P('M-19-22Q0-30 19-22Q22 12 0 24Q-22 12-19-22Z',c)+P('M-12-10q5-6 10 0q-5 4-10 0ZM2-10q5-6 10 0q-5 4-10 0Z',INK,NS)+L(sm?'M-9 7q9 11 18 0':'M-9 13q9-11 18 0',INK,3);return at(12,-20,m('#8fb4ea',0),18)+at(-8,-34,m(YEL,1),-14)},
spotlight:()=>P('M14 -6L58 -6L204 222L60 222Z','#fff3b0','opacity=".55"'),
wand:()=>L('M-8 12L20-44',INK,9)+L('M-8 12L20-44',DARK,4)+L('M14-32l6-12',W,6)+star(25,-55,16)+spark(2,-62,8)+spark(46,-34,7)+spark(40,-72,5,PINK),
cape:(c='#5b3fa6')=>P('M58 140Q16 172 14 224Q68 212 120 228Q172 212 226 224Q224 172 182 140Z',c),
/* trades */
wrench:()=>at(0,-20,R(-6,-26,12,56,GREY,5)+P('M-8-22Q-22-32-18-46Q-14-54-8-55V-40L0-35L8-40V-55Q20-50 18-38Q17-26 8-22Z',GREY)+C(0,21,3.5,W),26),
spare:()=>tire(0,-12,28)+L('M0-21v18M-9-12h18',STEEL,3),
bulb:()=>[[-30,-58,-42,-64],[30,-58,42,-64],[0,-76,0,-88],[-36,-34,-49,-32],[36,-34,49,-32]].map(([x,y,X,Y])=>L(`M${x} ${y}L${X} ${Y}`,ORANGE,4)).join('')+P('M-11-6Q-12-16-20-24C-38-46-20-70 0-70C20-70 38-46 20-24Q12-16 11-6Z',YEL)+L('M-6-28l6-14 6 14M0-28v18',ORANGE,2.5)+R(-12,-7,24,20,GREY,3)+L('M-12 0h24M-12 7h24',STEEL,2),
plug:()=>L('M-2 18Q-24 40-44 24',DARK,7)+card(-16,-14,32,32,DARK,8)+L('M-7-14v-16M7-14v-16',GOLD,6)+P('M2-62l-14 20h9l-5 15 17-21h-9l6-14Z',YEL,'stroke-width="2"'),
plunger:()=>at(2,-18,R(-5,-52,10,58,TAN,4)+P('M-7 4H7Q28 8 28 30H-28Q-28 8-7 4Z',RED)+R(-30,28,60,8,RED,4),-18),
drops:()=>[[34,70,1],[208,84,.8],[22,100,.7]].map(([x,y,s])=>at(x,y,P('M0-14q14 18 0 22q-14-4 0-22Z',BLUE),0,s)).join(''),
saw:()=>at(0,-14,P('M-10-18L6-72L18-70L14-64L22-61L16-55L22-52L16-46L22-43L14-37L20-34L12-28L16-24L8-18Z','#dbe2f0')+P('M-18-20H14Q20-6 10 8H-12Q-22-6-18-20Z',ORANGE)+E(-2,-6,7,6,W),8),
plank:()=>at(0,-14,R(-13,-46,26,74,TAN,3)+L('M-4-38q6 20-2 34M5-8q-6 14 2 28','#b9853f',2)+E(2,-16,4,7,'#b9853f',NS),-12),
torch:()=>L('M-4 20Q-26 36-40 20',RED,6)+at(0,-10,R(-7,-6,14,36,DARK,5)+R(-5,-34,10,30,GOLD,3),34)+P('M19-40Q22-64 46-70Q36-58 40-46Q30-50 19-40Z',BLUE)+P('M21-42Q24-55 34-58Q30-50 31-46Z',W,NS)+spark(48,-38,9,YEL)+spark(30,-78,7,ORANGE)+spark(8,-62,5,YEL),
blueprint:()=>card(-58,-22,116,46,'#3f7fd0',3)+E(-58,1,7,23,SKY)+E(58,1,7,23,SKY)+L('M-30 16V-4L-12-16L6-4V16ZM-18 16V4h12v12M12 16V-12h24v28M18-6h5M28-6h5M18 2h5M28 2h5M-44 18H46',W,2.2),
trowel:()=>at(0,-14,R(-5,-4,10,30,BROWN,4)+L('M0-4V-18',STEEL,5)+P('M0-62L22-20Q0-12-22-20Z',GREY)+P('M-13-28Q0-40 13-30Q8-22-8-22Z','#c3c7d4','stroke-width="2"'),18),
bricks:()=>[[-30,4],[1,4],[-15,-13],[16,-13],[-28,-30]].map(([x,y])=>card(x,y,30,16,'#d9664a',2)).join(''),
parcel:()=>box3(-46,-22,82,48,'#d9a866')+R(-12,-22,14,48,TAN,0,'stroke="none" opacity=".9"')+card(5,0,28,19,W,2)+L('M10 4v11M14 4v11M19 4v11M22 4v11M28 4v11',INK,2),
scanner:()=>P('M-6-12L-10 18Q0 24 8 18L6-12Z',DARK)+P('M-20-40H18Q24-40 24-32V-20Q24-12 14-12H-20Z',YEL)+R(-27,-36,8,20,DARK,2)+L('M-30-30L-54-42M-30-26L-56-26M-30-22L-54-10',RED,2.5),
forklift:()=>R(22,96,8,110,DARK,2)+R(38,110,7,96,DARK,2)+R(4,196,40,8,GREY,2)+box3(2,166,30,28,TAN)+P('M58 184H196Q214 184 214 200V214H52V194Q52 184 58 184Z',ORANGE)+L('M70 196h84',INK,3,'stroke-dasharray="10 8"')+C(80,216,15,DARK)+C(80,216,5,GREY)+C(186,216,15,DARK)+C(186,216,5,GREY)+C(204,194,4,YEL)+R(198,86,7,100,DARK,2)+L('M202 88H168',DARK,8),
semi:()=>at(-2,-22,card(-40,-28,48,38,W,3)+T(-16,-4,'ROADY',11,RED)+P('M10-18H28L38-4V10H10Z',RED)+card(16,-13,12,10,SKY,2)+C(-28,12,8,DARK)+C(-10,12,8,DARK)+C(25,12,8,DARK),-6),
thermos:()=>steam(0,-52)+card(-15,-36,30,56,'#3f8f62',6)+card(-13,-49,26,15,GREY,4)+L('M15-22q14 4 12 18t-12 12',INK,5)+L('M-15-18h30M-15 6h30',DARK,3),
/* tech + science */
laptop:()=>card(-42,-32,84,52,DARK,7)+card(-36,-26,72,40,'#1f1d38',3)+T(0,4,'&lt;/&gt;',24,'#6ff0c2')+P('M-56 20H56L50 30H-50Z',GREY),
codefx:()=>T(32,60,'{ }',24,PURPLE)+T(208,76,';',30,TEAL),
lockshield:()=>at(2,-24,P('M-30-34Q-14-34 0-44Q14-34 30-34Q32 10 0 28Q-32 10-30-34Z','#2f8f6a')+L('M-9-10v-8a9 9 0 0 1 18 0v8',GREY,6)+card(-16,-11,32,25,GOLD,5)+C(0,-1,4,INK,NS)+L('M0 0v7',INK,3)),
phish:()=>at(36,70,L('M0-26V4q0 12-10 12t-10-12',STEEL,5)+card(-8,-6,30,20,W,3)+L('M-8-4l15 11 15-11',RED,2.5),-10)+T(206,72,'!',34,RED),
bugloupe:()=>L('M-2 6L12-20',INK,12)+L('M-2 6L12-20',TEAL,6)+C(22,-40,25,'rgba(200,245,255,.8)',`stroke="${INK}" stroke-width="9"`)+C(22,-40,25,'none',`stroke="${TEAL}" stroke-width="4"`)+L('M8-48l8 5M6-37h9M9-26l9-6M36-48l-8 5M38-37h-9M35-26l-9-6M19-53l-4-7M25-53l4-7',INK,2.5)+E(22,-37,9,12,RED)+C(22,-50,6,INK,NS)+L('M22-48v22',INK,2)+C(18,-40,2,INK,NS)+C(26,-33,2,INK,NS),
checklist:()=>at(0,-20,card(-22,-30,44,58)+[-17,-1,15].map((y,i)=>L(i<2?`M-15 ${y}l4 4 7-9`:`M-14 ${y-4}l8 8M-6 ${y-4}l-8 8`,i<2?GREEN:RED,3.5)+L(`M2 ${y}h13`,STEEL,3)).join(''),-7),
minibot:()=>L('M0-54v-12',STEEL,4)+C(0,-68,5,RED)+card(-25,-54,50,36,GREY,10)+card(-18,-47,36,22,DARK,6)+C(-8,-37,4.5,'#6ff0c2',NS)+C(8,-37,4.5,'#6ff0c2',NS)+L('M-5-29q5 4 10 0','#6ff0c2',2)+card(-18,-15,36,30,TEAL,7)+heart(0,0,6,W,NS)+L('M-18-8l-12 8M18-8l12-14',STEEL,6),
chartboard:()=>card(-31,-62,62,52,W,6)+[[-22,14],[-9,22],[4,18],[17,34]].map(([x,h],i)=>R(x,-17-h,9,h,[BLUE,TEAL,PURPLE,PINK][i],1,'stroke="none"')).join('')+L('M-22-37L-5-47L8-42L23-57',INK,3)+P('M24-59l-10 1 7 8Z',INK,NS)+R(-4,-10,8,30,BROWN,2),
telescope:()=>L('M2-22L-16 26M2-22L20 26M2-22V26',DARK,5)+at(2,-32,R(-32,-9,26,18,GOLD,3)+R(-10,-13,34,26,NAVY,4)+R(22,-16,13,32,GOLD,3)+C(0,10,4,GREY),-34),
planet:()=>at(34,62,C(0,0,15,ORANGE)+L('M-25 6Q0 18 25-8',CREAM,4))+star(208,58,10)+spark(22,112,8)+spark(216,104,6),
umbrella:()=>L('M0-44V10q0 11-9 11t-8-8',INK,4.5)+P('M-44-44C-40-92 40-92 44-44Q33-54 22-44Q11-54 0-44Q-11-54-22-44Q-33-54-44-44Z',RED)+L('M0-80Q-22-72-22-45M0-80Q22-72 22-45',INK,2)+L('M0-80v-8',INK,4),
weather:()=>C(36,62,15,YEL)+[0,45,90,135,180,225,270,315].map(d=>L(`M${36+Math.cos(d/57.3)*20} ${62+Math.sin(d/57.3)*20}l${Math.cos(d/57.3)*7} ${Math.sin(d/57.3)*7}`,ORANGE,3.5)).join('')+P('M24 86Q20 70 36 72Q42 60 54 68Q68 68 64 80Q66 90 52 88H32Q24 90 24 86Z',W),
server:()=>card(-25,-48,50,70,DARK,6)+[-40,-20,0].map((y,i)=>card(-19,y,38,16,STEEL,3)+C(-11,y+8,3,[GREEN,GREEN,RED][i],NS)+C(-2,y+8,3,GOLD,NS)+L(`M6 ${y+6}h9M6 ${y+10}h9`,DARK,1.5)).join(''),
cable:()=>L('M-4 0Q-30 34 4 34Q40 30 22 2',BLUE,7)+at(-4,-6,card(-10,-20,20,24,'#dbe2f0',3)+R(-6,-28,12,9,GOLD,1)+L('M-2-28v8M2-28v8',INK,1),-14),
tubes:()=>[[-18,PINK,20],[0,LIME,34],[18,SKY,26]].map(([x,c,h])=>R(x-7,-52,14,62,'rgba(255,255,255,.75)',7)+R(x-5,8-h,10,h,c,5,'stroke="none"')+R(x-9,-55,18,6,GREY,2)).join('')+card(-31,-6,62,11,BROWN,3)+card(-31,14,62,9,BROWN,3)+L('M-27 5v10M27 5v10',BROWN,5),
neural:()=>{const n=[[-24,-52],[-26,-24],[0,-64],[2,-38],[0,-12],[26,-50],[27,-24]];let s=C(0,-38,40,'#efe4ff')+C(0,-38,40,'none',`stroke="${PURPLE}" stroke-width="3"`);[[0,2],[0,3],[1,3],[1,4],[0,4],[2,5],[3,5],[3,6],[4,6],[2,6]].forEach(([i,j])=>s+=L(`M${n[i]}L${n[j]}`,PURPLE,2));n.forEach((p,i)=>s+=C(p[0],p[1],6.5,[PINK,TEAL,GOLD][i%3],'stroke-width="2"'));return s+P('M-16 2H16L22 18H-22Z',DARK)},
/* little extras */
zzz:()=>T(196,68,'z',20,PURPLE)+T(210,50,'Z',26,PURPLE)+T(226,30,'Z',32,PURPLE),
moon:()=>P('M36 34Q12 44 22 66Q34 84 56 72Q34 70 32 54Q30 42 36 34Z',YEL),
notes:()=>note(28,88,PURPLE)+note(212,76,PINK)+note(40,48,TEAL),
sparkles:()=>spark(30,70,11)+spark(212,96,8)+spark(46,38,6,PINK),
hearts:()=>heart(28,80,10,PINK)+heart(212,62,8,RED)+heart(44,48,6,PINK),
bubblesfx:()=>[[30,66,12],[46,42,7],[214,90,9],[200,64,5]].map(([x,y,r])=>C(x,y,r,'rgba(190,235,255,.8)','stroke-width="2"')+C(x-r/3,y-r/3,r/4,W,NS)).join(''),
confetti:()=>[[26,60,RED],[46,32,BLUE],[210,48,GOLD],[222,104,GREEN],[18,108,PINK],[196,22,PURPLE]].map(([x,y,c],i)=>at(x,y,R(-4,-6,8,12,c,2,NS),i*37)).join(''),
dirpaw:()=>paw(32,64,1.3,'rgba(42,27,74,.35)')+paw(208,82,1,'rgba(42,27,74,.28)'),
sprout:()=>at(30,190,P('M-10 6H10L7 22H-7Z','#d9664a')+L('M0 6V-12',GREEN,4)+P('M0-10Q-18-8-18-24Q0-24 0-10ZM0-12Q16-10 18-28Q0-26 0-12Z',LIME)),
mountain:()=>P('M4 82L34 34L48 56L58 44L76 82Z','#9fb3d9')+P('M25 48L34 34L42 47L36 44L31 50Z',W)+L('M34 34V16',INK,2)+P('M34 16l14 5-14 6Z',RED),
quest:()=>T(212,66,'?',30,BLUE)+T(30,76,'!',26,ORANGE)
};
/* [name, job, hue, line, look, kit]
   look: e ears · fit outfit · h headgear · ey eyes · m mouth · fa face · r/l right/left hand · f both hands · b behind · o over body · fx extras */
const M: any[] = [
/* support */
['Pip','Support Assistant',44,"Press my face. I'm listening.",{e:'bear',fit:['tee','#6c5ce7',heart(120,197,9,W,NS)],h:'headset',r:'chatcheck'},'Headset · solved-chat bubble · heart tee'],
['Onboardy','Onboarding Guide',196,"First day? Follow me.",{e:'bear',fit:['tee','#2f9d8f',card(150,184,24,28,W,3)+C(162,193,5,SKY)+L('M156 204h12',INK,2.5)+L('M96 170L160 186',RED,4)],h:'cap',ey:'wink',r:'signpost',fx:['sparkles']},'Welcome cap · "Day 1" signpost · new-starter badge'],
['Hana','Helpdesk Hero',340,"Ticket received. I'm on it.",{e:'cat',b:['cape'],fit:['uniform','#5b3fa6',GOLD,star(120,196,13)],h:'heroset',ey:'bold',m:'grin',r:'ticket'},'Hero cape · red headset · open ticket'],
['Connie','Call Center Buddy',160,"Your call is important to my feelings.",{e:'flop',fit:['cardigan','#f2708f'],h:'headset',ey:'happy',f:'deskphone'},'Headset · red desk phone · cosy cardigan'],
['Coco','Concierge',20,"Anything you need, I'll hop to it.",{e:'bunny',fit:['uniform','#a3263f'],h:'pillbox',r:'goldkey',fx:['sparkles']},'Pillbox hat · brass-button jacket · golden key'],
['Riri','Receptionist',210,"Take a seat. I'll buzz you.",{e:'tiny',fit:['suit','#3d5a99',null,CREAM,bow(PINK,178)],h:'none',fa:['round'],ey:'happy',f:'deskbell',o:[flower(74,74,PINK,13)]},'Round glasses · desk bell · hair flower'],
['Chip','Chatbot',190,"…is typing.",{e:'bolt',fit:['robot'],ey:'wide',m:'smile',r:'typing',fx:['codefx']},'Bolt ears · chest lights · live typing bubble'],
['Tilly','Translator',270,"Same thing, different words.",{e:'wing',fit:['turtle','#3f3a78'],fa:['round'],m:'o',l:'bubbleA',r:'bubbleZ'},'Two speech bubbles in two scripts'],
['Sunny','Sign-Language Guide',50,"I'll show you.",{e:'bear',fit:['tee','#2f4a8a'],ey:'happy',m:'grin',l:'ilyL',r:'ily',fx:['hearts'],bare:1},'Both hands signing "I love you"'],
['Mimi','Moderator',300,"Be nice, or I'll frown.",{e:'mouse',fit:['uniform','#2b3a6b',W],h:'cap',ey:'soft',m:'smile',r:'shield'},'Safety shield · watchful brows · crew cap'],
/* health */
['Dot','Doctor',170,"Say ahh.",{e:'bear',fit:['labcoat','#57c4c4'],h:'mirror',m:'o',o:['steth'],r:'medbag'},'Head mirror · stethoscope · doctor’s bag'],
['Nib','Nurse',190,"Deep breath. You're okay.",{e:'bunny',fit:['scrubs','#2fa9a0'],h:'nurse',ey:'calm',r:'thermo',fx:['hearts']},'Nurse cap · teal scrubs · thermometer'],
['Dena','Dentist',200,"Open wide — I'm gentle.",{e:'cat',fit:['scrubs','#5b8fe0'],h:'dentlamp',fa:['maskDown'],m:'grin',r:'toothbrush',l:'tooth'},'Head lamp · mask · giant toothbrush · happy tooth'],
['Pill','Pharmacist',150,"Take two and call me.",{e:'tiny',fit:['labcoat','#3fae74'],fa:['half'],r:'capsule',l:'rxbottle'},'Half-moon specs · jumbo capsule · Rx bottle'],
['Pim','Paramedic',355,"I'm coming. Fast.",{e:'bear',fit:['hivis',YEL,'#c8323f'],h:'medic',ey:'bold',m:'flat',r:'firstaid'},'Rescue helmet · hi-vis jacket · first-aid kit'],
['Vivi','Vet',130,"Who's a brave little patient?",{e:'flop',fit:['scrubs','#2f8f7a',paw(158,194,1,W)],ey:'happy',r:'kitten',o:['steth'],fx:['dirpaw']},'Stethoscope · paw scrubs · tiny patient'],
['Thea','Therapist',145,"No rush. I have time.",{e:'bear',fit:['cardigan','#b9825a'],h:'bun',fa:['round'],ey:'calm',m:'smile',r:'heartmug',l:'notebook'},'Bun · warm mug · listening notebook'],
['Yoyo','Yoga Coach',110,"Breathe in. Blink out.",{e:'leaf',fit:['tee','#8a6bd1'],h:'yogaband',ey:'calm',m:'smile',r:'yogamat',o:['lotus'],namaste:1},'Lotus pose · rolled mat · flower band'],
['Finn','Fitness Trainer',10,"One more hop!",{e:'cat',fit:['tee','#2b2d42',L('M70 160Q120 232 170 160',RED,7)],h:'sweat',ey:'bold',m:'grin',r:'dumbbell',l:'bottle'},'Sweatband · heavy dumbbell · energy bottle'],
['Snoozy','Sleep Coach',255,"Five more minutes.",{e:'none',fit:['pajama','#6d76d6'],h:'nightcap',ey:'sleepy',m:'o',f:'bigpillow',fx:['moon','zzz']},'Nightcap · striped pyjamas · fluffy pillow'],
/* teaching */
['Tessa','Teacher',40,"Who wants to answer?",{e:'fox',fit:['cardigan','#d9534f'],fa:['square'],r:'chalk',l:'apple'},'Square glasses · chalkboard · apple'],
['Professor Pomp','Professor',225,"Technically speaking.",{e:'tiny',fit:['robe','#2b2540',W,L('M84 170L100 240M156 170L140 240',GOLD,7)],h:'mortar',fa:['monocle','stache'],ey:'soft',m:'flat',r:'scroll'},'Mortarboard · gown · monocle · moustache'],
['Lulu','Librarian',250,"Shhh. Sweetly.",{e:'mouse',fit:['cardigan','#3f7f6a'],h:'none',fa:['half'],ey:'calm',m:'o',l:'shh',r:'books',shh:1},'Finger to lips · leaning stack of books'],
['Toto','Tutor',60,"We'll go step by step.",{e:'bear',fit:['tee','#2f6fc4'],h:'pencilEar',r:'bigpencil',l:'aplus'},'Giant pencil · A+ paper · pencil behind ear'],
['Cappy','Coach',25,"You've got this. Again.",{e:'flop',fit:['jacket','#c8323f',L('M110 169Q120 192 130 169',INK,2.5)+card(113,188,15,11,GREY,4)],h:'capRed',ey:'bold',m:'grin',r:'tactics'},'Track jacket · whistle · tactics board'],
['Melody','Music Teacher',290,"Listen for the beat.",{e:'cat',fit:['turtle','#3a2c63'],o:['pianoscarf'],h:'noteclip',ey:'happy',m:'sing',r:'baton',fx:['notes']},'Piano-key scarf · conductor’s baton'],
['Arty','Art Teacher',320,"No wrong colours.",{e:'bunny',fit:['apron',CREAM,'#4a6fb5',C(96,200,7,RED,NS)+C(146,206,9,YEL,NS)+C(120,194,5,GREEN,NS)+C(84,210,5,PURPLE,NS)],h:'beret',ey:'wink',r:'paintbrush',l:'palette'},'Beret · splattered apron · palette'],
['Sizzle','Science Teacher',100,"Don't lick the experiment.",{e:'tuft',fit:['labcoat','#8d68d8'],fa:['safety','smudge'],ey:'wide',m:'grin',r:'flask'},'Safety goggles · soot smudge · fizzing flask'],
['Ling','Language Buddy',180,"Say it with me.",{e:'tiny',fit:['stripes','#2f4a8a'],h:'beanie',m:'sing',r:'flashcards',fx:['quest']},'Striped top · ¡Hola! flashcards'],
['Deb','Debate Coach',275,"Make your point. I'm listening.",{e:'fox',fit:['suit','#46396e',null,W,bow(GOLD,178)],ey:'bold',m:'smirk',f:'podium',o:[]},'Bow tie · podium and mic · raised brow'],
/* food */
['Bean','Barista',28,"What can I brew you?",{e:'bear',fit:['apron','#2f7a57',CREAM],h:'capGreen',ey:'happy',r:'latte',o:['beanlogo']},'Green apron · bean logo · latte with a heart'],
['Choux','Chef',15,"Taste it. Trust me.",{e:'none',fit:['chef',RED],h:'toque',fa:['stache'],ey:'wink',r:'pan'},'Tall toque · chef whites · flipping egg'],
['Buns','Baker',35,"Fresh out of the oven.",{e:'bear',fit:['apron',CREAM,'#e27d8c'],h:'bakerhat',fa:['flour'],ey:'happy',m:'cat',f:'breadtray'},'Baker’s cap · floury cheeks · warm loaves'],
['Vino','Sommelier',340,"A lovely little year.",{e:'tiny',fit:['vest','#4a1f33','#c8345c'],fa:['stache'],ey:'calm',m:'smile',r:'wineglass',l:'winebottle'},'Waistcoat · swirled glass · vintage bottle'],
['Bubbles','Bartender',185,"Shaken, not stirred, obviously.",{e:'cat',fit:['vest','#2b2d42',RED],ey:'wink',m:'smirk',l:'shaker',r:'martini',fx:['bubblesfx']},'Cocktail shaker · olive glass · red bow tie'],
['Wally','Waiter',30,"Your table is ready.",{e:'bear',fit:['suit','#22223a',null,W,bow(INK,178)],ey:'calm',m:'smile',r:'cloche',o:['towel']},'Tuxedo · silver cloche · towel over the arm'],
['Pipo','Pizza Chef',10,"Extra cheese? Absolutely.",{e:'none',fit:['stripes','#2f9a55'],h:'pizzahat',fa:['stache'],ey:'happy',m:'open',f:'pizza'},'Tilted toque · moustache · pizza on the peel'],
['Suki','Sushi Chef',200,"Rolled with care.",{e:'cat',fit:['happi','#2b3a6b'],h:'hachimaki',ey:'calm',m:'cat',f:'sushi'},'Hachimaki · happi coat · sushi board'],
['Fork','Food Critic',45,"Hmm. Interesting.",{e:'fox',fit:['turtle','#24213a',L('M140 170L156 212',PURPLE,12)],fa:['monocle'],ey:'side',m:'flat',r:'bigfork',l:'reviewpad'},'Monocle · giant fork · three-star notes'],
['Remy','Room Service',265,"Your dinner is here.",{e:'bunny',fit:['uniform','#5a3e8e'],h:'none',o:[bow(GOLD,176)],ey:'happy',f:'cart',fx:['sparkles']},'Rolling trolley · silver dome · rose in a vase'],
/* animals + outdoors */
['Gizmo','Dog Groomer',330,"You'll look fabulous.",{e:'flop',fit:['apron','#7a54c4',CREAM,paw(120,202,1.2,W)],h:'bandana',ey:'wink',m:'tongue',r:'dryer',l:'comb',fx:['bubblesfx']},'Bandana · blow-dryer · comb · suds'],
['Zeke','Zookeeper',80,"Feeding time!",{e:'bear',fit:['uniform','#b99a5b',BROWN],h:'safari',m:'grin',r:'fishbucket',o:['parrot']},'Safari hat · fish bucket · parrot pal'],
['Roo','Park Ranger',120,"Stay on the path.",{e:'bunny',fit:['uniform','#8a8a4e',GOLD,star(152,192,10)],h:'ranger',f:'binocs',fx:['mountain']},'Flat-brim hat · ranger badge · binoculars'],
['Greta','Gardener',95,"Water, sun, patience.",{e:'leaf',fit:['overalls','#5b7fb8','#f3a6b5'],h:'straw',ey:'happy',r:'wateringcan',fx:['sprout']},'Straw hat · dungarees · watering can · seedling'],
['Fifi','Florist',340,"These are for you.",{e:'bunny',fit:['apron','#4d9a6a','#ffd1dc'],h:'flowercrown',ey:'happy',m:'smile',r:'bouquet'},'Flower crown · wrapped bouquet'],
['Buzz','Beekeeper',52,"They like me. Mostly.",{e:'none',fit:['jacket','#f4f2ea'],h:'beekeeper',ey:'side',m:'smile',r:'honey',fx:['bees']},'Veiled hat · honey jar · three fans'],
['Barnaby','Farmer',70,"Early morning, good dirt.",{e:'flop',fit:['overalls','#3f6fa8','#c8463f'],h:'farmhat',fa:['wheat'],ey:'happy',m:'smile',r:'carrots'},'Frayed hat · wheat stalk · carrot harvest'],
['Fin','Fisherman',200,"Just one more cast.",{e:'none',fit:['jacket',YEL],h:'bucket',fa:['beard'],ey:'calm',m:'smile',r:'catchrod'},'Lure hat · rain slicker · today’s catch'],
['Lou','Lifeguard',5,"Swim between the flags.",{e:'bear',fit:['tee',RED,L('M120 188v22M109 199h22',W,7)],h:'lifecap',fa:['sunblock'],ey:'bold',m:'grin',r:'rescuecan'},'Red cap · sunblock nose · rescue float'],
['Milo','Mountain Guide',160,"Almost at the top.",{e:'none',b:['backpack'],fit:['jacket','#2f7f86',L('M72 176L80 240M168 176L160 240','#c9a24f',11)],h:'beanie',m:'grin',r:'iceaxe',fx:['mountain']},'Pom beanie · backpack · ice axe'],
/* travel */
['Pelly','Pilot',210,"Fasten your seatbelts.",{e:'none',fit:['suit',NAVY,'#22223a',W,L('M150 196h24M150 204h24',GOLD,4)],h:'pilot',fa:['shades'],m:'smirk',r:'airplane'},'Captain’s cap · aviators · model plane'],
['Fae','Flight Attendant',300,"Something to drink?",{e:'cat',fit:['suit','#c2487c',null,W,P('M100 170Q120 182 140 170L132 186L144 204L120 190L104 196L112 184Z',TEAL)],h:'sidecap',ey:'happy',r:'drinktray',l:'suitcase'},'Side cap · neck scarf · drinks · cabin bag'],
['Toot','Train Conductor',20,"All aboard!",{e:'bear',fit:['vest','#24589a',RED],h:'conductor',fa:['stache'],m:'o',r:'pocketwatch',fx:['puffs']},'Station cap · pocket watch · steam puffs'],
['Bip','Bus Driver',230,"Next stop, your stop.",{e:'flop',fit:['uniform','#2f8f83'],h:'busdriver',ey:'happy',r:'stopsign',l:'minibus'},'Driver’s cap · stop paddle · little yellow bus'],
['Taz','Taxi Driver',55,"Where to?",{e:'fox',fit:['jacket','#3d3b57',[0,1,2,3,4,5,6,7].map(i=>R(64+i*14,196+(i%2)*9,14,9,YEL)).join('')],h:'taxi',ey:'side',m:'smirk',r:'keys'},'Rooftop TAXI sign · checker jacket · keys'],
['Sal','Sailor',205,"Ahoy, small friend.",{e:'none',fit:['sailor'],h:'sailor',ey:'wink',m:'open',r:'anchor'},'Dixie cup cap · sailor collar · anchor'],
['Cap','Captain',240,"Steady as she goes.",{e:'none',fit:['uniform','#1f2a55'],h:'captain',fa:['beard'],ey:'soft',m:'smile',r:'shipwheel'},'Peaked cap · white beard · ship’s wheel'],
['Dodo','Diver',190,"Down we go.",{e:'fin',b:['tank'],fit:['wetsuit'],fa:['dive'],ey:'wide',m:'o',r:'starfish',o:[L('M172 112Q214 118 208 56',YEL,11),R(198,42,20,14,ORANGE,4,STK),L('M152 142Q178 152 174 120',DARK,7)],fx:['bubblesfx'],feet:'fins'},'Dive mask · snorkel · air tank · flippers'],
['Gogo','Tour Guide',100,"Follow me, don't blink.",{e:'bunny',fit:['tee','#e8743b',L('M88 170L120 204L152 170',DARK,4)+card(106,198,28,18,DARK,4)+C(120,207,6,SKY)],h:'tourhat',ey:'wide',r:'tourflag',l:'foldmap'},'Tour pennant · folded map · neck camera'],
['Mimo','Mail Carrier',215,"Special delivery!",{e:'flop',fit:['uniform','#4f86c6',NAVY],h:'postcap',m:'grin',r:'letter',o:['satchel']},'Post cap · mail satchel · sealed letter'],
/* business */
['Abacus','Accountant',140,"Let's balance this out.",{e:'mouse',fit:['vest','#4d6b55','#2f8f6a'],h:'visor',fa:['round'],ey:'calm',m:'smile',f:'abacus'},'Green eyeshade · round specs · abacus'],
['Binks','Banker',230,"Save a little, spend a little.",{e:'bear',fit:['suit','#353a5c','#c9a227',W,L('M70 176v60M84 176v60M156 176v60M170 176v60','rgba(255,255,255,.3)',1.5)],h:'bowler',fa:['stache'],r:'piggy'},'Bowler hat · pinstripes · piggy bank'],
['Lex','Lawyer',270,"I'll read the fine print.",{e:'fox',fit:['suit','#3a3355','#9a2f4f'],fa:['square'],ey:'side',m:'flat',r:'briefcase',l:'scales'},'Briefcase · scales of justice · sharp suit'],
['Juju','Judge',310,"Order in the chat.",{e:'none',fit:['robe','#262038'],h:'judgewig',ey:'soft',m:'flat',r:'gavel'},'Curled wig · black robe · gavel'],
['Ria','Recruiter',280,"Tell me about yourself.",{e:'cat',fit:['suit','#8a5bb0',null,CREAM,card(150,188,22,16,W,3)+T(161,199,'HI',11,RED)],ey:'open',m:'open',r:'loupe',l:'resume'},'Talent magnifier · résumé · "HI" badge'],
['Sol','Salesperson',40,"I'll throw in a smile.",{e:'fox',fit:['suit','#e0962a','#c8323f'],ey:'star',m:'grin',r:'pricetag',fx:['sparkles']},'Mustard suit · SALE tag · starry eyes'],
['Moxie','Marketer',330,"Let's get the word out.",{e:'bunny',fit:['jacket','#f25f8a'],h:'sunnies',ey:'wink',m:'sing',r:'megaphone',fx:['confetti']},'Pushed-up shades · megaphone · confetti'],
['Sosa','Social Media Manager',290,"This is going to do numbers.",{e:'cat',b:['ringlight'],fit:['hoodie','#ff6f91'],h:'none',o:[C(72,84,11,YEL,STK)+heart(72,84,5,RED,NS)],ey:'star',m:'tongue',r:'likephone'},'Ring light · buzzing phone · heart pin'],
['Quill','Copywriter',260,"Let me rewrite that.",{e:'tiny',fit:['turtle','#c49a62'],h:'quillhair',fa:['round','ink'],ey:'side',m:'smirk',r:'quill',l:'redpen'},'Feather quill · red-pen edits · ink splat'],
['Evie','Event Planner',340,"I have a timeline. You'll love it.",{e:'bear',fit:['gown','#7a54c4'],h:'headset',ey:'happy',m:'grin',r:'popper',l:'calendar'},'Planner headset · circled date · party popper'],
/* creative */
['Flash','Photographer',220,"Say cheese!",{e:'fox',fit:['jacket','#8a7a55',card(70,190,24,20,'#776846',3)+card(146,190,24,20,'#776846',3)],h:'flashband',ey:'wink',m:'grin',f:'camera',o:['flash']},'Strapped camera · pocket vest · pop flash'],
['Vee','Videographer',250,"Rolling in three… two…",{e:'bear',fit:['hoodie','#3d3b57'],h:'capBack',ey:'side',m:'o',l:'filmcam',r:'clapper'},'Backwards cap · reel camera · clapperboard'],
['Gee','Graphic Designer',315,"Make the logo bigger? Fine.",{e:'tiny',fit:['turtle','#1f1d2e'],h:'beanie',fa:['square'],ey:'calm',m:'flat',r:'swatches'},'Black turtleneck · thick frames · swatch fan'],
['Inky','Illustrator',25,"One more sketch.",{e:'cat',fit:['overalls','#4a4d63','#f4f2ea'],h:'bandana',fa:['ink'],m:'tongue',r:'dippen',l:'inkpot'},'Head scarf · dip pen · ink pot'],
['Ani','Animator',200,"It moves if you believe.",{e:'mouse',fit:['stripes','#7a54c4'],ey:'wide',m:'grin',r:'filmstrip',o:[...[[26,150,.35],[34,118,.6],[52,92,1]].map(([x,y,o])=>C(x,y,11,ORANGE,STK+` opacity="${o}"`)),L('M20 176Q18 70 58 80',STEEL,2.5,'stroke-dasharray="4 6"')]},'Film strip · a ball caught mid-bounce'],
['Mellow','Musician',270,"Turn it up a little.",{e:'flop',fit:['tee','#2f8f83'],h:'cans',ey:'calm',m:'sing',f:'ukulele',fx:['notes']},'Big headphones · sunburst uke'],
['Decks','DJ',300,"Drop the beat.",{e:'cat',fit:['hoodie','#2f2b4f'],h:'djcans',fa:['shades'],m:'smirk',f:'turntable',fx:['notes']},'DJ cans · shades · turntable and faders'],
['Soprano','Singer',340,"La la laaa!",{e:'bunny',fit:['gown','#c8345c'],h:'tiara',ey:'calm',m:'sing',r:'micstand',fx:['notes']},'Tiara · pearls · vintage mic'],
['Ace','Actor',15,"In character, always.",{e:'none',b:[],fit:['ruff','#5b2a86'],h:'none',o:[P('M84 66Q92 22 150 40Q128 44 122 62Q104 52 84 66Z','#3a2458',STK),flower(120,66,GOLD,9)],ey:'soft',m:'open',r:'masks',fx:['sparkles']},'Ruff collar · comedy & tragedy masks'],
['Mystic','Magician',280,"Pick a card. Any card.",{e:'none',b:['cape'],fit:['suit','#24203f',null,W,bow(RED,178)],h:'tophat',ey:'wink',m:'smirk',r:'wand',l:'cards'},'Top hat with rabbit · wand · fanned cards'],
/* trades */
['Max','Mechanic',35,"Let's take a look under there.",{e:'bear',fit:['overalls','#4a5578','#c9ccd8'],h:'mechcap',fa:['smudge'],m:'grin',r:'wrench',l:'spare'},'Grease smudges · big wrench · spare tyre'],
['Volt','Electrician',52,"Careful — I'm sparky.",{e:'cat',fit:['overalls','#2f6fc4','#ffb020'],h:'sparkhat',ey:'wide',m:'grin',r:'bulb',l:'plug'},'Bolt hard hat · glowing bulb · live plug'],
['Pete','Plumber',25,"I've seen worse pipes.",{e:'none',fit:['overalls','#2f5fa8','#e0524a'],h:'plumbcap',fa:['stache'],ey:'side',r:'plunger',fx:['drops']},'Drop-logo cap · plunger · one leak'],
['Chisel','Carpenter',45,"Measure twice, hop once.",{e:'tiny',fit:['plaid','#c8463f',INK],h:'pencilEar',fa:['scruff'],ey:'calm',m:'smile',r:'saw',l:'plank'},'Flannel · scruffy chin · saw and plank'],
['Sparky','Welder',20,"Hold still. Bright light.",{e:'none',fit:['apron','#8a5a38','#4a4d63'],h:'weldmask',ey:'side',m:'flat',r:'torch'},'Flip-up mask · leather apron · torch flame'],
['Arch','Architect',210,"Let's draw it properly.",{e:'fox',fit:['turtle','#2b2d42'],h:'archhat',fa:['round'],f:'blueprint'},'White hard hat · unrolled blueprint'],
['Brick','Builder',30,"One brick at a time.",{e:'none',fit:['hivis',ORANGE,'#3f6fa8'],h:'buildhat',ey:'happy',m:'grin',r:'trowel',l:'bricks'},'Orange hat · hi-vis · trowel and bricks'],
['Scoop','Warehouse Picker',60,"Aisle four, here I come.",{e:'bunny',fit:['hivis',LIME,'#3d3b57'],h:'pickcap',ey:'open',r:'scanner',l:'parcel'},'Hi-vis vest · barcode scanner · parcel'],
['Frankie','Forklift Driver',195,"Beep beep. Making room.",{e:'bear',fit:['hivis',ORANGE,'#4a4d63'],h:'forkhat',ey:'open',m:'grin',o:['forklift'],nofeet:1,nopaws:1},'Actually driving the forklift'],
['Roady','Truck Driver',120,"Long haul, good company.",{e:'none',fit:['plaid','#2f7a57',INK],h:'capTrucker',fa:['scruff'],ey:'calm',m:'smile',r:'semi',l:'thermos'},'10-4 cap · little big rig · thermos'],
/* tech */
['Dev','Developer',250,"It works on my machine.",{e:'none',fit:['hoodie','#5a4fb0'],h:'hoodUp',fa:['round'],ey:'side',m:'smirk',f:'laptop',fx:['codefx']},'Hood up · round specs · glowing terminal'],
['Cy','Cybersecurity Analyst',230,"That link looks suspicious.",{e:'fox',fit:['jacket','#1f2438',L('M76 190L84 240M164 190L156 240','#6ff0c2',3)],fa:['visorTech'],ey:'bold',m:'flat',r:'lockshield',fx:['phish']},'Scanner visor · lock shield · a phish caught'],
['Q','QA Tester',350,"Found one. And another.",{e:'bolt',fit:['tee','#3d3b57',T(120,207,'404',19,'#6ff0c2')],ey:'side',m:'smirk',r:'bugloupe',l:'checklist'},'Caught bug · pass/fail list · 404 tee'],
['Robo','Robotics Engineer',265,"Beep. I built a friend.",{e:'bolt',fit:['overalls','#e0962a','#3d3b57'],h:'gogglesUp',ey:'happy',m:'grin',r:'minibot',l:'wrench'},'Goggles · spanner · brand-new robot friend'],
['Dex','Data Analyst',220,"The numbers have a story.",{e:'mouse',fit:['cardigan','#2f6f8f'],fa:['square'],ey:'wide',m:'smile',r:'chartboard',fx:['sparkles']},'Rising chart · analyst specs'],
['Astra','Astronomer',245,"Look up. Always.",{e:'cat',fit:['robe','#2a2f6e',W,[[70,200],[96,212],[152,196],[172,214]].map(p=>star(...p,7)).join('')],h:'starhat',ey:'star',m:'o',r:'telescope',fx:['planet']},'Star hat · telescope · a ringed planet'],
['Wisp','Weather Watcher',195,"Bring a coat. Trust me.",{e:'none',fit:['jacket',YEL],h:'rainhood',ey:'soft',m:'smile',r:'umbrella',fx:['weather']},'Rain hood · umbrella · sun-and-cloud'],
['Sprocket','Sysadmin',130,"Have you tried turning me off and on?",{e:'tuft',fit:['tee','#2b2d42',L('M108 196a15 15 0 1 0 24 0M120 189v15','#6ff0c2',4.5)],fa:['square','scruff'],ey:'sleepy',m:'flat',r:'server',l:'cable'},'Power tee · server box · stray ethernet'],
['Lumen','Lab Technician',170,"Careful with that sample.",{e:'none',fit:['labcoat','#f2708f'],h:'bouffant',fa:['safety'],m:'smile',r:'tubes',glove:'#8f7be8'},'Hair cover · gloves · test-tube rack'],
['Nova','AI Trainer',280,"I learn from every chat.",{e:'bolt',fit:['hoodie','#4b3b8f'],fa:['round'],ey:'happy',m:'open',r:'neural',l:'minichat',fx:['sparkles']},'Glowing neural orb · lesson card']
];
Object.assign(ITEMS,{
 ilyL:()=>G('transform="scale(-1 1)"',ITEMS.ily()),
 cards:()=>[-34,-12,10,32].map((r,i)=>at(0,8,card(-13,-58,26,40,W,4)+T(0,-31,'♠♥♣♦'[i],18,i%2?RED:INK),r)).join(''),
 minichat:()=>at(0,-20,card(-22,-24,44,44,W,6)+P('M-11 8L-9-12L-2-6H5L12-12L14 8Q1 16-11 8Z','#f5a454')+C(-4,2,2,INK,NS)+C(7,2,2,INK,NS),-10)+C(14,-44,11,GREEN)+L('M8-44l4 4 8-9',W,3.5)
});
const ITEM_SHIFT={ukulele:[-4,-4],deskbell:[0,4],binocs:[0,4],bigpillow:[0,2],apple:[0,-10],medbag:[0,22],firstaid:[2,22],rxbottle:[0,-14],honey:[2,-12],suitcase:[2,30],briefcase:[0,22],pan:[-7,0],plug:[2,-10],camera:[0,2],podium:[0,0],cart:[0,-2]};


/* ───────── dynamic rig helpers (job mascots) ───────── */
const JOB_EYE_SHAPES: Record<string, string> = {
  round: '<g class="bav-round"><ellipse rx="12.5" ry="16" fill="#241a3d"/><circle cx="-4.4" cy="-7" r="5.2" fill="#fff"/><circle cx="4.6" cy="6" r="2.6" fill="#fff" opacity=".75"/></g>',
  arc: '<path class="bav-arc" d="M-13 5Q0 -15 13 5" fill="none" stroke="#241a3d" stroke-width="6" stroke-linecap="round"/>',
  shut: '<path class="bav-shut" d="M-13 -1Q0 12 13 -1" fill="none" stroke="#241a3d" stroke-width="6" stroke-linecap="round"/>',
  heart: '<path class="bav-heart" d="M0 16C-26 0 -17 -18 -7 -15C-2 -14 0 -9 0 -8C0 -9 2 -14 7 -15C17 -18 26 0 0 16Z" fill="#f0316f"/>',
  spiral: '<path class="bav-spiral" d="M0 0C3 -4 7 0 4 4C0 9 -8 5 -7 -2C-6 -11 6 -13 11 -5C16 5 8 15 -2 14" fill="none" stroke="#241a3d" stroke-width="4" stroke-linecap="round"/>',
  star: '<path class="bav-star" d="M0 -16L4.5 -4.5L16 0L4.5 4.5L0 16L-4.5 4.5L-16 0L-4.5 -4.5Z" fill="#241a3d"/>',
  sleepy: '<g class="bav-sleepy"><path d="M-13 0Q0 1 13 0C13 20 -13 20 -13 0Z" fill="#241a3d"/><circle cx="-4" cy="5" r="2.6" fill="#fff"/><path d="M-15 -1H15" fill="none" stroke="#241a3d" stroke-width="4" stroke-linecap="round"/></g>',
};

function jobEyeGroup(side: "L" | "R", baseEye: string, baseSize: number) {
  const initial =
    baseEye === "wink" ? (side === "L" ? "round" : "arc")
    : baseEye === "star" ? "star"
    : baseEye === "arc" ? "arc"
    : baseEye === "shut" ? "shut"
    : baseEye === "sleepy" ? "sleepy"
    : "round";
  const markup = ["round", "arc", "shut", "sleepy", "heart", "spiral", "star"].map((k) => {
    let inner = JOB_EYE_SHAPES[k];
    if (k === "round" && baseEye === "round" && Math.abs(baseSize - 1) > 0.01) {
      inner = inner.replace('<g class="bav-round">', `<g class="bav-round" transform="scale(${baseSize})">`);
    }
    if (k === initial) return inner;
    if (inner.startsWith("<g ")) return inner.replace(/^<g /, '<g style="display:none" ');
    return inner.replace(/^<path /, '<path style="display:none" ');
  }).join("");
  return `<g class="bav-e${side}" transform="translate(${side === "L" ? 94 : 146} 118)">${markup}</g>`;
}

function jobBrowMarkup(side: "L" | "R", base: any) {
  const x = side === "L" ? 94 : 146;
  const y = 94 + base.browY + (side === "R" ? base.browR : 0);
  const rot = side === "L" ? base.browA : -base.browA;
  return `<path class="bav-b${side}" d="M-11 2Q0 -4 11 2" fill="none" stroke="#241a3d" stroke-width="5" stroke-linecap="round" opacity="${Number(base.browO || 0).toFixed(2)}" transform="translate(${x} ${y}) rotate(${rot})"/>`;
}

function jobMouthMarkup(base: any, u: string) {
  const m = base.mouth;
  const g = jobMouthGeometry(m.o, m.s, m.w, m.r);
  const teethOp = m.o > 0.2 && m.r < 0.5 ? 1 : 0;
  const tongueOp = m.o > 0.16 ? 1 : 0;
  return `<g class="bav-mouth" transform="translate(120 144)">
    <clipPath id="jm${u}"><path class="bav-mClip" d="${g.d}"/></clipPath>
    <path class="bav-mFill" d="${g.d}" fill="#4a1238" stroke="none"/>
    <g clip-path="url(#jm${u})" stroke="none">
      <rect class="bav-teeth" x="${(-g.teethW / 2).toFixed(2)}" y="${g.teethY.toFixed(2)}" width="${g.teethW.toFixed(2)}" height="9" rx="4" fill="#fff" style="opacity:${teethOp}"/>
      <ellipse class="bav-tongue" cx="0" cy="${g.tongueY.toFixed(2)}" rx="${g.tongueRx.toFixed(2)}" ry="${g.tongueRy.toFixed(2)}" fill="#ff7597" style="opacity:${tongueOp}"/>
    </g>
    <path class="bav-mLine" d="${g.d}" fill="none" stroke="#2a1b4a" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
  </g>`;
}

function jobArmPath(sx: number, sy: number, hx: number, hy: number, side: "L" | "R") {
  const dx = hx - sx, dy = hy - sy;
  const len = Math.hypot(dx, dy) || 1;
  let px = -dy / len, py = dx / len;
  if ((side === "L" && px > 0) || (side === "R" && px < 0)) { px = -px; py = -py; }
  const cx = (sx + hx) / 2 + px * 8;
  const cy = (sy + hy) / 2 + py * 8;
  return `M${sx} ${sy} Q${cx.toFixed(2)} ${cy.toFixed(2)} ${hx} ${hy}`;
}

function jobEarsMarkup(kind: string, earC: string, inner: string) {
  const splitKinds = ["bear", "cat", "bunny", "flop", "tiny", "horn", "mouse", "fox", "wing"];
  if (splitKinds.includes(kind)) {
    const raw = EARS[kind](earC, inner);
    const idx = raw.indexOf('<g transform="matrix(-1 0 0 1 240 0)">');
    if (idx > 0) {
      return `<g class="bav-earL">${raw.slice(0, idx)}</g><g class="bav-earR">${raw.slice(idx)}</g>`;
    }
  }
  return `<g class="bav-earL"></g><g class="bav-earR"></g><g class="bav-ears-static">${EARS[kind](earC, inner)}</g>`;
}

function mascot(i: number, id: string, over?: any) {
  const [name, job, h, , base] = M[i], o: any = { ...base, ...over };
  const u = id + i;
  const tones = jobMascotTones(h, typeof o.customColor === "string" ? o.customColor : "");
  const pawC = tones.paw, bodyMid = tones.bodyMid;
  const inner = tones.inner, earC = tones.ear, cheek = tones.cheek;
  // Match the original Funny mascots: no hard dark outline on the body or
  // limbs, just the same barely-visible soft edge they use on ears and tails.
  const EDGE = `stroke="rgba(42,27,74,.14)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`;
  const O = EDGE;
  const STK = `stroke="#2a1b4a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
  const paws = o.glove || pawC;
  const item = (k: string) => {
    const d = ITEM_SHIFT[k] || [0, 0], v = ITEMS[k]().replace(/fill="PAW"/g, `fill="${paws}"`);
    return d[0] || d[1] ? at(d[0], d[1], v) : v;
  };
  const hand = (x: number, y: number, f = paws) => E(x, y, 14, 12, f, EDGE) + L(`M${x - 4} ${y + 6}v5M${x + 4} ${y + 6}v5`, INK, 1.6, 'opacity=".45"');
  const FX = (o.fx || []).map((k: string) => item(k)).join('');
  const [fit, ...fa] = o.fit || ['none'];
  const baseFace = jobBaseFace(o.ey, o.m);
  const faces = o.fa || [];
  const bothHands = !!(o.f || o.namaste);

  let restLX = 44, restLY = 180, restRX = 196, restRY = 180;
  if (o.nopaws) { restLX = 62; restLY = 184; restRX = 178; restRY = 184; }
  if (o.shh) { restLX = 117; restLY = 184; }
  const canArmL = !bothHands && !o.bare && !o.shh;
  const canArmR = !bothHands && !o.bare;

  const attrs = [
    'data-rig="job"',
    `data-eye="${baseFace.eye}"`,
    `data-eye-size="${baseFace.eyeSize}"`,
    `data-mouth="${baseFace.mouthStyle}"`,
    `data-mouth-o="${baseFace.mouth.o}"`,
    `data-mouth-s="${baseFace.mouth.s}"`,
    `data-mouth-w="${baseFace.mouth.w}"`,
    `data-mouth-r="${baseFace.mouth.r}"`,
    `data-brow-o="${baseFace.browO}"`,
    `data-brow-a="${baseFace.browA}"`,
    `data-brow-y="${baseFace.browY}"`,
    `data-brow-r="${baseFace.browR}"`,
    `data-hands="${bothHands ? "both" : "separate"}"`,
    `data-hand-l="${restLX} ${restLY}"`,
    `data-hand-r="${restRX} ${restRY}"`,
    `data-hand-l-free="${!o.l || o.bare ? 1 : 0}"`,
    `data-hand-r-free="${!o.r || o.bare ? 1 : 0}"`,
    `data-arm-l="${canArmL ? 1 : 0}"`,
    `data-arm-r="${canArmR ? 1 : 0}"`,
    'data-foot-l="92 213"',
    'data-foot-r="148 213"',
  ].join(' ');

  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 252 252" width="100%" height="100%" class="mascot bav-svg" role="img" aria-label="${name}, ${job}" focusable="false" ${attrs}>
<defs>
<radialGradient id="g${u}" cx=".36" cy=".28" r=".85"><stop offset="0" stop-color="${tones.light}"/><stop offset=".55" stop-color="${tones.mid}"/><stop offset="1" stop-color="${tones.dark}"/></radialGradient>
<clipPath id="c${u}"><path d="${BODY}"/></clipPath>
</defs>`;
  s += E(120, 226, 82, 9, 'rgba(42,27,74,.13)', 'class="mascot-ground"');
  s += G(STK, ...(o.b || []).map(item));
  s += G(O, jobEarsMarkup(o.e, earC, inner));
  if (!o.nofeet) {
    if (o.feet === 'fins') {
      s += G(EDGE, ITEMS.fins());
    } else {
      s += `<g class="bav-footL" ${EDGE}>${E(92, 213, 19, 12, earC)}</g>`;
      s += `<g class="bav-footR" ${EDGE}>${E(148, 213, 19, 12, earC)}</g>`;
    }
  }
  s += P(BODY, `url(#g${u})`);
  s += G(`clip-path="url(#c${u})"`, G(EDGE, FITS[fit](...fa)), P('M38 141C38 193 73 213 120 213C167 213 202 193 202 141C196 190 164 204 120 204C76 204 44 190 38 141Z', 'rgba(30,14,60,.14)'));
  s += `<g class="bav-shine">${E(82, 76, 24, 11, 'rgba(255,255,255,.55)', 'transform="rotate(-28 82 76)"')}${C(62, 95, 4.5, 'rgba(255,255,255,.6)')}</g>`;
  s += `<g class="bav-face">`;
  s += `<g class="bav-cheeks" opacity=".55">${E(68, 140, 13, 8, cheek)}${E(172, 140, 13, 8, cheek)}</g>`;
  s += jobBrowMarkup('L', baseFace) + jobBrowMarkup('R', baseFace);
  s += jobEyeGroup('L', baseFace.eye, baseFace.eyeSize) + jobEyeGroup('R', baseFace.eye, baseFace.eyeSize);
  s += jobMouthMarkup(baseFace, u);
  s += G(STK, ...faces.map((k: string) => FACE[k]()));
  s += `</g>`;
  s += `<g class="bav-headgear">${G(STK, HEADS[o.h || 'none']())}</g>`;
  s += `<g class="bav-over">${G(STK, ...(o.o || []).map((k: string) => ITEMS[k] ? item(k) : k))}</g>`;

  if (bothHands) {
    let both = '';
    if (o.f) {
      both += G(STK, at(120, 188, item(o.f)));
      both += hand(54, 192) + hand(186, 192);
    } else if (o.namaste) {
      both += P('M119 160Q104 172 104 190Q112 196 119 190ZM121 160Q136 172 136 190Q128 196 121 190Z', paws, EDGE) + hand(192, 188);
      both += G(STK, at(200, 180, item(o.r))) + hand(44, 188);
    }
    s += `<g class="bav-hands-both">${both}</g>`;
  } else {
    let left = '';
    let right = '';
    if (o.nopaws) {
      left += hand(restLX, restLY);
      right += hand(restRX, restRY);
    } else {
      if (o.l) {
        left += G(STK, at(restLX, restLY, item(o.l)));
        if (o.shh) left += G(EDGE, R(112, 146, 14, 36, paws, 7));
        if (!o.bare) left += o.shh ? hand(117, 184) : hand(restLX, restLY);
      } else if (!o.bare) left += hand(restLX, restLY);
      if (o.r) {
        right += G(STK, at(restRX, restRY, item(o.r)));
        if (!o.bare) right += hand(restRX, restRY);
      } else if (!o.bare) right += hand(restRX, restRY);
    }
    if (canArmL) {
      const dL = jobArmPath(60, 166, restLX, restLY, 'L');
      s += `<g class="bav-armL"><path class="bav-armL-out" d="${dL}" fill="none" stroke="rgba(42,27,74,.14)" stroke-width="18" stroke-linecap="round"/><path class="bav-armL-in" d="${dL}" fill="none" stroke="${bodyMid}" stroke-width="14" stroke-linecap="round"/></g>`;
    }
    if (canArmR) {
      const dR = jobArmPath(180, 166, restRX, restRY, 'R');
      s += `<g class="bav-armR"><path class="bav-armR-out" d="${dR}" fill="none" stroke="rgba(42,27,74,.14)" stroke-width="18" stroke-linecap="round"/><path class="bav-armR-in" d="${dR}" fill="none" stroke="${bodyMid}" stroke-width="14" stroke-linecap="round"/></g>`;
    }
    s += `<g class="bav-handL">${left}</g><g class="bav-handR">${right}</g>`;
  }
  s += G(STK, FX);
  return s + '</svg>';
}

/* ───────── catalog metadata + exports ───────── */
export interface JobMascotCategory {
  id: string;
  label: string;
  labelFa: string;
}

export interface JobMascotDef {
  id: string;
  index: number;
  name: string;
  job: string;
  hue: number;
  tagline: string;
  kit: string;
  categoryId: string;
  category: string;
  categoryFa: string;
}

const CATEGORY_META = [
  { id: "support", label: "Front desk & support", labelFa: "پذیرش و پشتیبانی" },
  { id: "health", label: "Health & wellbeing", labelFa: "سلامت و تندرستی" },
  { id: "teaching", label: "Teaching", labelFa: "آموزش" },
  { id: "food", label: "Food & drink", labelFa: "خوراک و نوشیدنی" },
  { id: "animals", label: "Animals & outdoors", labelFa: "حیوانات و طبیعت" },
  { id: "travel", label: "Travel & transport", labelFa: "سفر و حمل‌ونقل" },
  { id: "business", label: "Business", labelFa: "کسب‌وکار" },
  { id: "creative", label: "Creative & stage", labelFa: "هنر و نمایش" },
  { id: "trades", label: "Trades & logistics", labelFa: "مشاغل فنی و لجستیک" },
  { id: "tech", label: "Tech & science", labelFa: "فناوری و علم" },
] as const;

export const JOB_MASCOT_IDS = ["pip-support", "onboardy", "hana", "connie", "coco", "riri", "chip", "tilly", "sunny", "mimi", "dot", "nib", "dena", "pill", "pim", "vivi", "thea", "yoyo", "finn", "snoozy", "tessa", "professor-pomp", "lulu", "toto", "cappy", "melody", "arty", "sizzle", "ling", "deb", "bean", "choux", "buns", "vino", "bubbles", "wally", "pipo", "suki", "fork", "remy", "gizmo", "zeke", "roo", "greta", "fifi", "buzz", "barnaby", "fin", "lou", "milo", "pelly", "fae", "toot", "bip", "taz", "sal", "cap", "dodo", "gogo", "mimo", "abacus", "binks", "lex", "juju", "ria", "sol", "moxie", "sosa", "quill", "evie", "flash", "vee", "gee", "inky", "ani", "mellow", "decks", "soprano", "ace", "mystic", "max", "volt", "pete", "chisel", "sparky", "arch", "brick", "scoop", "frankie", "roady", "dev", "cy", "q", "robo", "dex", "astra", "wisp", "sprocket", "lumen", "nova"] as const;

export const JOB_MASCOT_CATEGORIES: JobMascotCategory[] = CATEGORY_META.map((c) => ({ ...c }));

export const JOB_MASCOTS: JobMascotDef[] = M.map((row, index) => {
  const meta = CATEGORY_META[Math.floor(index / 10)];
  return {
    id: JOB_MASCOT_IDS[index],
    index,
    name: String(row[0]),
    job: String(row[1]),
    hue: Number(row[2]),
    tagline: String(row[3]),
    kit: String(row[5]),
    categoryId: meta.id,
    category: meta.label,
    categoryFa: meta.labelFa,
  };
});

const JOB_MASCOT_BY_ID = new Map<string, JobMascotDef>(JOB_MASCOTS.map((m) => [m.id, m]));

export function getJobMascot(id: unknown): JobMascotDef {
  return JOB_MASCOT_BY_ID.get(String(id ?? "")) || JOB_MASCOTS[0];
}

export function getJobMascotIndex(idOrIndex: unknown): number {
  if (typeof idOrIndex === "number" && Number.isFinite(idOrIndex)) {
    const n = Math.trunc(idOrIndex);
    if (n >= 0 && n < JOB_MASCOTS.length) return n;
    return 0;
  }
  const def = JOB_MASCOT_BY_ID.get(String(idOrIndex ?? ""));
  return def ? def.index : 0;
}

export function buildJobMascotSvg(idOrIndex: unknown, prefix: string, over?: any): string {
  const index = getJobMascotIndex(idOrIndex);
  const safePrefix = String(prefix || "m").replace(/[^a-zA-Z0-9_-]/g, "") || "m";
  return mascot(index, safePrefix, over);
}

