// Only numeric selectors enter the isolated player. Never interpolate pet names or URLs.
export function evolutionScene(look: string, color: string, stage: number, live = false) {
  const kind = ['halo', 'dragon', 'serpent', 'wolf'].indexOf(look);
  const tone = ['violet', 'coral', 'mint', 'pink', 'sky', 'sun'].indexOf(color);
  const at = [1, 2, 3, 4, 5].includes(stage) ? stage : 0;
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https://riftn.com">
<meta name="referrer" content="no-referrer">
<style>
html,body,canvas{margin:0;width:100%;height:100%;display:block;overflow:hidden;background:transparent}
body.live{mask-image:radial-gradient(ellipse 52% 55%,black 68%,transparent)}
</style>
<canvas width="960" height="774"></canvas>
<script>
// Percentages in a right-facing pose. Each pair of rows describes the same
// anatomy. Small features start at their attachment point before unfolding.
const growthKeys = [
  // Cat: eyes, nose, chin, ears, crown, cheeks, chest, hips, forepaws,
  // hind paws, tail root and tip, shoulder and folded wing tip.
  [
    [33,39,68,38,51,43,51,60,17,7,78,6,50,2,6,44,94,44,51,69,34,73,23,70,80,68,28,92,68,92,15,67,6,58,33,58,12,52],
    [56,36,84,44,73,42,69,61,42,2,97,17,68,12,31,43,94,54,58,72,35,77,50,56,89,69,27,86,54,94,25,70,10,42,40,52,27,48],
    [76,32,91,36,88,40,85,49,51,3,92,14,77,5,55,36,94,40,66,61,39,52,81,92,93,78,9,73,21,79,31,45,24,10,51,48,41,38],
    [84,27,93,28,96,32,91,39,70,6,92,11,82,16,60,32,96,34,75,54,42,62,77,95,82,92,27,92,55,91,36,55,8,42,59,46,47,38],
    [79,27,86,27,89,31,85,36,64,16,84,18,74,16,59,32,89,33,73,50,44,67,83,74,90,64,34,89,52,88,33,54,12,56,56,44,7,8]
  ],
  // Dragon: eyes, snout, jaw, horns, crest, neck, breast, hip, feet,
  // claws, wing roots, wingtips and flame.
  [
    [55,45,85,41,74,46,69,64,37,5,75,3,56,10,44,58,62,76,34,78,40,94,81,91,54,75,86,77,32,61,21,54,91,60,96,57,20,78,10,38],
    [55,29,76,25,71,31,68,43,31,8,57,2,48,15,49,45,58,61,39,71,35,92,60,96,57,62,71,57,38,48,2,43,75,47,90,41,68,83,91,62],
    [86,41,96,40,97,47,92,54,64,8,76,15,83,18,74,53,71,70,43,69,24,95,39,91,83,92,94,78,58,57,2,5,79,59,89,58,32,73,9,50],
    [73,25,81,24,83,29,78,34,47,4,59,9,68,11,66,43,64,64,40,76,40,95,58,95,70,94,84,91,48,49,4,34,75,45,95,42,23,89,11,69],
    [69,19,74,19,76,22,72,25,55,4,63,7,67,10,61,32,68,49,49,62,43,76,53,71,63,61,75,56,53,42,8,3,76,40,95,9,32,78,82,78]
  ],
  // Serpent: face, gill fans, throat, spine, belly, tail and fin tips.
  [
    [51,54,79,42,68,52,67,73,39,31,18,45,30,64,95,35,59,24,56,71,49,80,37,80,28,73,18,61,6,42,45,90],
    [47,28,69,35,60,36,60,49,30,24,3,17,6,39,84,24,43,18,40,49,39,64,49,72,64,77,80,79,92,64,75,92],
    [62,22,73,24,73,28,66,33,44,19,7,8,9,33,79,19,55,11,34,29,19,43,25,56,46,60,74,65,88,96,61,78],
    [66,25,76,26,76,30,70,35,50,22,5,10,5,36,74,9,61,14,51,34,71,59,61,71,26,65,15,78,74,97,32,86],
    [63,21,70,23,70,27,65,30,48,20,15,14,12,36,69,10,57,11,51,32,64,53,56,67,27,63,16,79,88,87,38,93]
  ],
  // Wolf: face, ears, forelock, ruff, haunches, paws and cloud tail.
  [
    [57,53,82,48,73,53,73,68,26,24,87,11,55,10,42,63,69,77,43,81,60,96,82,93,42,94,33,88,31,74,9,58],
    [32,50,50,45,45,53,43,65,12,16,48,6,34,24,14,54,37,71,69,63,18,92,45,85,70,74,81,80,68,49,88,31],
    [79,24,87,23,90,28,86,34,66,5,80,5,76,16,55,35,71,49,43,58,76,91,88,78,13,74,24,80,34,44,17,24],
    [79,22,87,22,89,25,85,31,66,4,80,5,75,14,56,32,73,54,39,59,62,95,89,94,27,93,51,89,34,49,13,36],
    [77,26,85,27,88,32,84,37,65,5,86,8,77,16,53,33,71,53,42,61,84,73,93,65,28,90,47,87,33,52,11,47]
  ]
]
// Hold a consistent facing direction across a growth sequence.
function facesLeft(k,n){return k>0&&n===1}
const growthGrid=16
let lastFlow
function flowFor(kind,stage){
  if(lastFlow?.kind===kind&&lastFlow.stage===stage)return lastFlow
  const A=growthKeys[kind][stage-2],B=growthKeys[kind][stage-1]
  const frames=16,N=growthGrid
  // Follow the same moving landmarks forwards from the young painting and
  // backwards from the adult painting. The face leads, then the extremities.
  const keys=Array.from({length:frames+1},(_,f)=>A.map((v,i)=>{
    const delay=i<8?0:i<18?.05:.13
    const p=Math.min(1,Math.max(0,(f/frames-delay)/.86))
    return (v+(B[i]-v)*p*p*(3-2*p))*.01
  }))
  function trace(reverse){
    const layers=[]
    let f=reverse?frames:0,step=reverse?-1:1
    let pts=Array.from({length:(N+1)**2},(_,i)=>[i%(N+1)/N,Math.floor(i/(N+1))/N])
    layers[f]=pts
    for(let round=0;round<frames;round++){
      const a=keys[f],b=keys[f+step]
      pts=pts.map(([x,y])=>{
        let dx=0,dy=0,sum=12
        for(let i=0;i<a.length;i+=2){
          const d=(x-a[i])**2+(y-a[i+1])**2+.001
          const weight=1/(d*d)
          dx+=weight*(b[i]-a[i]);dy+=weight*(b[i+1]-a[i+1]);sum+=weight
        }
        return [x+dx/sum,y+dy/sum]
      })
      f+=step;layers[f]=pts
    }
    return layers
  }
  lastFlow={kind,stage,frames,young:trace(false),grown:trace(true)}
  return lastFlow
}
function growthLayer(){
  const canvas=document.createElement('canvas')
  canvas.width=960;canvas.height=774
  return canvas.getContext('2d')
}
const paintLayer=growthLayer(),blendLayer=growthLayer()
;
// Joint positions from the stage paintings in pet-rigs.ts.
const joints={
  halo: [
    [],
    [
      ['nod', 0.22, 0.2, 0.17, 0.06, 0.12, 5],
      ['nod', 0.77, 0.16, 0.8, 0.04, 0.1, -5],
    ],
    [
      ['tail', 0.27, 0.72, 0.1, 0.42, 0.14, 9],
      ['nod', 0.45, 0.28, 0.41, 0.05, 0.13, 4],
      ['nod', 0.86, 0.35, 0.95, 0.2, 0.11, -4],
      ['leg', 0.42, 0.66, 0.52, 0.57, 0.1, 8],
      ['leg', 0.78, 0.73, 0.92, 0.7, 0.1, -9],
    ],
    [
      ['tail', 0.34, 0.44, 0.16, 0.08, 0.24, 9],
      ['leg', 0.6, 0.66, 0.87, 0.94, 0.13, -6],
      ['leg', 0.78, 0.66, 0.96, 0.8, 0.1, -7],
      ['leg', 0.28, 0.6, 0.08, 0.74, 0.15, 7],
      ['nod', 0.62, 0.2, 0.54, 0.04, 0.12, 4],
    ],
    [
      ['tail', 0.42, 0.54, 0.12, 0.3, 0.32, 7],
      ['nod', 0.72, 0.46, 0.82, 0.12, 0.3, 2.5],
    ],
    [
      ['wing', 0.6, 0.42, 0.12, 0.12, 0.27, 12],
      ['wing', 0.62, 0.3, 0.47, 0.09, 0.09, 10],
      ['tail', 0.42, 0.56, 0.03, 0.62, 0.36, 8],
      ['tail', 0.42, 0.78, 0.57, 0.97, 0.09, 9],
      ['leg', 0.7, 0.6, 0.84, 0.74, 0.1, 6],
    ],
  ],
  dragon: [
    [],
    [
      ['tail', 0.72, 0.82, 0.9, 0.35, 0.18, 5],
      ['flame', 0.87, 0.62, 0.9, 0.28, 0.1, 1],
      ['wing', 0.68, 0.6, 0.78, 0.55, 0.08, 9],
    ],
    [
      ['wing', 0.42, 0.55, 0.02, 0.42, 0.15, 16],
      ['wing', 0.68, 0.53, 0.89, 0.45, 0.09, 15],
      ['tail', 0.6, 0.88, 0.93, 0.7, 0.13, 7],
      ['flame', 0.89, 0.76, 0.9, 0.5, 0.1, 1],
      ['nod', 0.55, 0.45, 0.6, 0.05, 0.4, 3],
    ],
    [
      ['wing', 0.6, 0.52, 0.1, 0.08, 0.27, 14],
      ['tail', 0.35, 0.68, 0.07, 0.68, 0.12, 8],
      ['flame', 0.09, 0.62, 0.1, 0.36, 0.1, 1],
      ['nod', 0.72, 0.55, 0.88, 0.25, 0.22, 3],
      ['leg', 0.74, 0.62, 0.9, 0.9, 0.12, 8],
      ['leg', 0.32, 0.72, 0.23, 0.97, 0.13, -8],
    ],
    [
      ['wing', 0.5, 0.48, 0.06, 0.35, 0.32, 9],
      ['wing', 0.76, 0.5, 0.93, 0.42, 0.18, -9],
      ['tail', 0.22, 0.88, 0.05, 0.8, 0.1, 5],
      ['flame', 0.1, 0.82, 0.13, 0.62, 0.11, 1],
      ['nod', 0.65, 0.42, 0.72, 0.08, 0.22, 3],
      ['flame', 0.55, 0.2, 0.6, 0.02, 0.13, 0.6],
    ],
    [
      ['wing', 0.5, 0.45, 0.05, 0.2, 0.32, 15],
      ['wing', 0.78, 0.36, 0.95, 0.12, 0.18, -15],
      ['tail', 0.33, 0.7, 0.88, 0.8, 0.28, 9],
      ['flame', 0.62, 0.8, 0.95, 0.7, 0.18, 1],
      ['nod', 0.68, 0.38, 0.7, 0.08, 0.13, 4],
    ],
  ],
  serpent: [
    [],
    [
      ['nod', 0.18, 0.32, 0.12, 0.05, 0.17, 7],
      ['nod', 0.62, 0.47, 0.85, 0.4, 0.28, -6],
      ['tail', 0.7, 0.78, 0.95, 0.4, 0.15, 10],
    ],
    [
      ['nod', 0.35, 0.27, 0.05, 0.22, 0.24, 8],
      ['nod', 0.75, 0.35, 0.9, 0.35, 0.2, -8],
      ['tail', 0.6, 0.75, 0.93, 0.8, 0.27, 13],
      ['leg', 0.3, 0.55, 0.12, 0.58, 0.08, 10],
    ],
    [
      ['tail', 0.4, 0.58, 0.85, 0.85, 0.33, 16],
      ['nod', 0.22, 0.42, 0.7, 0.2, 0.25, 5],
      ['swim', 0, 0, 0, 1, 1, 0.018],
    ],
    [
      ['nod', 0.62, 0.4, 0.66, 0.08, 0.32, 5],
      ['wing', 0.5, 0.3, 0.05, 0.2, 0.22, 9],
      ['tail', 0.35, 0.82, 0.8, 0.95, 0.2, 8],
      ['nod', 0.82, 0.5, 0.95, 0.5, 0.13, 9],
      ['swim', 0, 0, 0, 1, 1, 0.022],
    ],
    [
      ['nod', 0.56, 0.42, 0.62, 0.08, 0.26, 5],
      ['tail', 0.28, 0.35, 0.05, 0.12, 0.24, 8],
      ['tail', 0.75, 0.35, 0.92, 0.12, 0.22, -8],
      ['tail', 0.4, 0.78, 0.85, 0.92, 0.25, 8],
      ['swim', 0, 0, 0, 1, 1, 0.022],
    ],
  ],
  wolf: [
    [],
    [
      ['tail', 0.65, 0.75, 0.92, 0.6, 0.24, 9],
      ['nod', 0.2, 0.42, 0.15, 0.13, 0.12, 4],
      ['nod', 0.6, 0.45, 0.76, 0.27, 0.14, -4],
      ['flame', 0.4, 0.25, 0.48, 0.03, 0.14, 1],
    ],
    [
      ['tail', 0.72, 0.5, 0.82, 0.18, 0.22, 9],
      ['nod', 0.2, 0.38, 0.13, 0.15, 0.11, 4],
      ['nod', 0.48, 0.32, 0.46, 0.05, 0.1, -4],
      ['leg', 0.3, 0.72, 0.15, 0.92, 0.11, 8],
      ['leg', 0.78, 0.65, 0.85, 0.88, 0.1, -8],
    ],
    [
      ['tail', 0.36, 0.44, 0.2, 0.08, 0.27, 10],
      ['leg', 0.3, 0.5, 0.1, 0.72, 0.13, 10],
      ['leg', 0.7, 0.6, 0.95, 0.96, 0.14, -8],
      ['flame', 0.1, 0.5, 0.03, 0.42, 0.1, 0.8],
    ],
    [
      ['tail', 0.42, 0.6, 0.06, 0.4, 0.45, 6],
      ['nod', 0.72, 0.42, 0.82, 0.08, 0.22, 3],
      ['flame', 0.68, 0.35, 0.48, 0.25, 0.12, 0.6],
    ],
    [
      ['tail', 0.42, 0.5, 0.03, 0.45, 0.48, 7],
      ['flame', 0.6, 0.35, 0.4, 0.05, 0.25, 0.6],
      ['leg', 0.68, 0.62, 0.9, 0.9, 0.16, 7],
      ['leg', 0.32, 0.6, 0.23, 0.97, 0.1, -6],
    ],
  ],
};

function drawCreature(c,kind,stage,t,tint,before,after,closedBefore,closedAfter){
  const {sin,cos,hypot,PI}=Math,turn=2*PI
  const unit=x=>Math.min(1,Math.max(0,x))
  const range=(a,b)=>unit((t-a)/(b-a))
  function ease(a,b){const k=range(a,b);return k*k*(3-2*k)}
  const pulse=(a,b)=>sin(PI*range(a,b))
  const species=['halo','dragon','serpent','wolf'][kind]
  const hue=['#ffe49e','#ff9845','#a0f4ff','#ffe599'][kind]
  const hatch=stage===1,cycle=t*turn,energy=pulse(.22,.85)
  c.save();c.lineJoin='round';c.lineCap='round'
  const progress=range(.15,.88),growth=progress*progress*(3-2*progress)
  const flow=hatch?null:flowFor(kind,stage)
  const mix=(a,b)=>a+(b-a)*growth
  function dimensions(image,n){
    const scale=(201+15*n)/Math.max(image.naturalWidth,image.naturalHeight)
    return [image.naturalWidth*scale,image.naturalHeight*scale]
  }
  const startSize=dimensions(before,stage-1),endSize=dimensions(after,stage)
  // The bind pose and every moving triangle sample the same source painting.
  function pose(c,n,img,dy,dx){
    const w=hatch?endSize[0]:mix(startSize[0],endSize[0])
    const h=hatch?endSize[1]:mix(startSize[1],endSize[1])
    const rig=joints[species][n],power=(.53+.66*energy)*(hatch?1:1-.74*sin(PI*progress))
    const phase=cycle*(kind===2?1:2)+.55*sin(cycle)
    const grid=growthGrid,flip=facesLeft(kind,n)
    const stride=hatch||progress===0||progress===1?2:1
    const layers=flow&&(n===stage?flow.grown:flow.young)
    const frame=flow?progress*flow.frames:0
    const lo=Math.floor(frame),hi=Math.ceil(frame),k=frame-lo
    c.save();c.translate(dx-w/2,dy-h)
    function point(i,j){
      const x=i/grid,y=j/grid
      const index=j*(grid+1)+(flip?grid-i:i)
      const a=layers?.[lo][index],b=layers?.[hi][index]
      let X=a?(a[0]+(b[0]-a[0])*k)*w:(flip?1-x:x)*w
      let Y=a?(a[1]+(b[1]-a[1])*k)*h:y*h
      if(flip)X=w-X
      for(const [part,ax,ay,bx,by,width,amp] of rig){
        if(part==='swim'){X+=w*amp*sin(phase-y*5);continue}
        const vx=bx-ax,vy=by-ay
        const along=unit(((x-ax)*vx+(y-ay)*vy)/(vx*vx+vy*vy))
        const d=hypot(x-ax-vx*along,y-ay-vy*along)
        const weight=Math.exp(-1.6*(d/width)**2)*along*(2-along)
        if(weight<.003)continue
        if(part==='flame'){X+=weight*amp*6*sin(phase*3-y*8);Y-=weight*amp*5*cos(phase*4);continue}
        let wave=sin(phase+ax*2)
        if(part==='tail')wave=sin(cycle-along*2.3)+.58*pulse(.52+.06*along,.79+.06*along)
        if(part==='wing')wave=.47*sin(phase+.7)-1.04*pulse(.52,.77)+.56*pulse(.77,.94)
        if(part==='leg')wave=.34*sin(phase+ax*4)+.74*pulse(.55,.78)
        if(part==='nod')wave=.31*cos(phase)+.8*pulse(.17,.33)-.58*pulse(.6,.81)
        const a=amp*PI/180*weight*wave*power
        X+=(x-ax)*w*(cos(a)-1)-(y-ay)*h*sin(a)
        Y+=(x-ax)*w*sin(a)+(y-ay)*h*(cos(a)-1)
      }
      return [flip?w-X:X,Y]
    }
    const cells=grid/stride
    const rows=Array.from({length:cells+1},(_,j)=>Array.from({length:cells+1},(_,i)=>point(i*stride,j*stride)))
    const sx=img.naturalWidth/cells,sy=img.naturalHeight/cells
    function triangle(a,b,d,i,j,step){
      const mx=(a[0]+b[0]+d[0])/3,my=(a[1]+b[1]+d[1])/3
      c.save();c.beginPath()
      for(const [x,y] of [a,b,d]){
        const k=.95/Math.max(1,hypot(x-mx,y-my))
        c.lineTo(x+(x-mx)*k,y+(y-my)*k)
      }
      c.closePath();c.clip()
      c.transform((b[0]-a[0])*step,(b[1]-a[1])*step,(d[0]-a[0])*step,(d[1]-a[1])*step,a[0],a[1])
      // Sample only the current cell with a two-pixel gutter on shared edges.
      const left=Math.max(0,(step>0?i:i-1)*sx-2),top=Math.max(0,(step>0?j:j-1)*sy-2)
      const right=Math.min(img.naturalWidth,(step>0?i+1:i)*sx+2)
      const bottom=Math.min(img.naturalHeight,(step>0?j+1:j)*sy+2)
      c.drawImage(img,left,top,right-left,bottom-top,left/sx-i,top/sy-j,(right-left)/sx,(bottom-top)/sy)
      c.restore()
    }
    for(let j=0;j<cells;j++)for(let i=0;i<cells;i++){
      const a=rows[j][i],b=rows[j][i+1],d=rows[j+1][i],e=rows[j+1][i+1]
      triangle(a,b,d,i,j,1);triangle(e,d,b,i+1,j+1,-1)
    }
    c.restore()
  }
  function shell(top){
    if(t>.77)return
    const k=range(.29,.7),wiggle=pulse(.02,.11)-pulse(.11,.18)+pulse(.19,.26)
    c.save();c.globalAlpha=1-ease(.55,.76)
    c.translate((top?-156:124)*k,31+(top?311*k*k-421*k:80*k*k))
    c.rotate(.115*wiggle+(top?-1.8:1.55)*k)
    const seam='M-105 2 L-66 -11 L-39 11 L-10 -14 L13 14 L41 -9 L66 8 L105 -2'
    c.clip(new Path2D(seam+(top?' V-108 H-105 Z':' V108 H-105 Z')))
    const scale=198/Math.max(before.naturalWidth,before.naturalHeight)
    const w=before.naturalWidth*scale,h=before.naturalHeight*scale
    c.drawImage(before,-w/2,-h/2,w,h)
    if(t>.09){
      c.setLineDash([260*range(.09,.29),350]);c.strokeStyle=hue;c.lineWidth=3
      c.shadowColor=hue;c.shadowBlur=7;c.stroke(new Path2D(seam))
    }
    c.restore()
  }
  function animal(ctx,n,newForm){
    const blink=(hatch&&t<.42)||(!hatch&&t>.172&&t<.205)||(t>.83&&t<.855)
    const img=newForm?(blink?closedAfter:after):(blink?closedBefore:before)
    const floats=s=>Number(kind===2||kind===1&&[3,5].includes(s)||kind===0&&s===5)
    const flight=hatch?floats(n):mix(floats(stage-1),floats(stage))
    const leap=pulse(.31,.81)**2
    const x=[-4*sin(cycle),0,10*sin(cycle),-7*pulse(.13,.43)**2+8*pulse(.43,.8)**2][kind]
    const floor=127-flight*(14+5*sin(cycle))
    const y=floor+(newForm&&hatch?138*(1-ease(.275,.48)):0)+6*pulse(.14,.32)**2-[19,30,16,24][kind]*leap+(1-flight)*3*pulse(.78,.89)**2
    pose(ctx,n,img,y,x)
  }
  if(hatch){
    shell(true)
    if(t>.275){
      c.save();c.beginPath();c.rect(-240,-194,480,228+150*ease(.34,.52));c.clip()
      animal(c,1,true);c.restore()
    }
    shell(false)
  }else{
    // Blend pigment only after the two poses have moved into alignment.
    // Add premultiplied colours on a transparent surface to keep the animal opaque.
    const pigment=ease(.423,.607)
    if(pigment===0)animal(c,stage-1,false)
    else if(pigment===1)animal(c,stage,true)
    else{
      blendLayer.clearRect(0,0,960,774)
      blendLayer.globalCompositeOperation='lighter'
      for(const next of [false,true]){
        paintLayer.setTransform(2,0,0,2,480,387)
        paintLayer.clearRect(-240,-194,480,388)
        animal(paintLayer,next?stage:stage-1,next)
        blendLayer.globalAlpha=next?pigment:1-pigment
        blendLayer.drawImage(paintLayer.canvas,0,0)
      }
      c.drawImage(blendLayer.canvas,-240,-193.5,480,387)
    }
  }
  c.restore()
}
;
// The horizon, midground and floor move by different amounts during the pull.
function drawHorizon(c,kind,t,stage,spin,power,collapse,since,light,bright){
  const {sin,cos,PI,exp}=Math
  const sky=['#171533','#351915','#08273b','#152136'][kind]
  const ground=['#121125','#1d0e0e','#062032','#10182a'][kind]
  const strike=since>=0?exp(-since/226):0
  const drift=sin(t*PI)**2
  const rank=stage/5
  const rand=i=>{const n=sin(21.3*i+11.5*kind)*36424;return n-Math.floor(n)}
  function haze(x,y,r,ratio,col,a){
    c.save();c.translate(x,y);c.scale(1,ratio);c.globalAlpha=a
    const g=c.createRadialGradient(0,0,0,0,0,r)
    g.addColorStop(0,col);g.addColorStop(.52,col+'5b');g.addColorStop(1,col+'00')
    c.fillStyle=g;c.fillRect(-r,-r,r*2,r*2);c.restore()
  }
  c.save()
  const gradient=c.createLinearGradient(0,-194,0,194)
  gradient.addColorStop(0,'#050611');gradient.addColorStop(.61,sky)
  gradient.addColorStop(.79,ground);gradient.addColorStop(1,'#06070a')
  c.fillStyle=gradient;c.fillRect(-255,-206,510,412)
  c.globalCompositeOperation='screen'
  haze(-56,43,229,.48,light,.12+power*.22+strike*.44)
  haze(100,49,157,.61,bright,.085+strike*.25)
  if(kind===0||kind===3){
    for(let i=0;i<111;i++){
      const x=rand(i)*500-250+drift*4,y=203*rand(i+233)-182
      c.globalAlpha=(.28+.32*rand(i+48)+.18*sin(i+6*t))*(kind===0?1:.46)
      c.fillStyle=i%4?'#dceaff':bright;c.fillRect(x,y,.5+rand(i+24),.5+rand(i+24))
    }
    const x=-118+drift*5,y=-80-4*rank
    haze(x,y,81,1,light,.3)
    c.save();c.translate(x,y);c.rotate(-.53)
    c.globalAlpha=kind===0?.73:.42
    c.fillStyle=kind===0?'#ffeac9':'#d7eaff'
    c.beginPath();c.arc(0,0,29,0,2*PI);c.fill()
    if(kind===0){
      c.globalCompositeOperation='source-over';c.globalAlpha=1
      c.fillStyle='#14132c';c.beginPath();c.arc(7,-4,27,0,2*PI);c.fill()
    }
    c.restore()
  }
  if(kind===2){
    for(let i=0;i<14;i++){
      const x=rand(i)*458-162+7*sin(t*5+i)
      const shaft=c.createLinearGradient(0,-194,0,113)
      shaft.addColorStop(0,'#76edff');shaft.addColorStop(1,'#6adaff00')
      c.globalAlpha=.024+.067*rand(i+1);c.fillStyle=shaft
      c.beginPath();c.moveTo(x,-194);c.lineTo(x+rand(i+7)*28,-194)
      c.lineTo(x-71,122);c.lineTo(x-146,122);c.fill()
    }
  }
  for(let i=0;i<11;i++){
    const x=rand(96+i)*530-265+15*sin(i+t*2)
    haze(x,rand(i+71)*125-76,45+rand(i)*104,.18,light,.04+.04*rand(i+3))
  }
  c.globalCompositeOperation='source-over'
  for(let layer=0;layer<3;layer++){
    const shift=drift*(layer+1)*4
    const ridge=new Path2D();ridge.moveTo(-265,195)
    for(let j=0;j<=126;j++){
      const x=j*4.3-265+shift
      const y=76+layer*17-(16+Math.abs(x)*.34)*(1-layer*.13)*
        (.61+.19*sin(x*.05+layer*17)+.13*sin(x*.12)+.19*rand(j+layer*79))
      ridge.lineTo(x,y)
    }
    ridge.lineTo(268,196);ridge.closePath()
    c.globalAlpha=.46+layer*.21;c.fillStyle=layer===2?'#080b13':ground;c.fill(ridge)
    c.globalAlpha=.18+strike*.5;c.strokeStyle=light;c.lineWidth=.62;c.stroke(ridge)
    c.globalCompositeOperation='screen'
    haze(0,55+layer*18,252,.14,light,.19+strike*.26)
    c.globalCompositeOperation='source-over'
  }
  c.globalCompositeOperation='screen'
  haze(0,132,165,.13,light,.21+power*.29)
  for(let i=0;i<88;i++){
    const z=rand(i+345),x=(rand(i+36)-.5)*472,y=105+z*z*87
    const w=2+z*13*rand(i+12)
    c.fillStyle=i%4?light:bright
    c.globalAlpha=(.055+power*.09+strike*.21)*(.5+.5*cos(i+t*7))
    c.fillRect(x,y,w,.49+z*.8)
  }
  for(let i=0;i<27;i++){
    const f=(t*(kind===1?.79:.19)+rand(i))%1
    const side=i%2?1:-1,x=side*(88+rand(i+35)*142)+9*sin(f*7+i)
    const y=kind===3?f*355-194:143-f*316
    const s=rand(i+11)
    c.globalAlpha=sin(f*PI)*(.34+.36*power)
    c.fillStyle=bright
    if(kind===3){c.beginPath();c.moveTo(x,y);c.lineTo(x-3,y+9*s);c.strokeStyle=bright;c.lineWidth=.5;c.stroke()}
    else if(kind===2){c.beginPath();c.arc(x,y,1+s*2,0,PI*1.52);c.lineWidth=.67;c.strokeStyle=bright;c.stroke()}
    else c.fillRect(x,y,1.3,kind===1?4*s:1.3)
  }
  c.globalCompositeOperation='source-over'
  c.fillStyle='#03040b';c.globalAlpha=.91*collapse;c.fillRect(-260,-218,520,436)
  c.restore()
}
;
// Only the atmosphere goes to WebGL. The local paintings stay on the 2D
// canvas, including on browsers with opaque file origins.
const volumeLayer=growthLayer()
const vortexVolume=(()=>{
  let renderer,disabled=false
  const vertex=\`#version 300 es
  out vec2 uv;
  void main(){
    vec2 p=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
    uv=p;
    gl_Position=vec4(p*2.-1.,0.,1.);
  }\`
  const fragment=\`#version 300 es
  precision highp float;
  in vec2 uv;
  out vec4 result;
  uniform sampler2D grain;
  uniform vec4 phase;
  uniform vec4 levels;
  uniform vec3 tint;
  uniform int element;
  float saturate(float n){return clamp(n,0.,1.);}
  float n(vec2 p){return texture(grain,p/256.).r;}
  float fbm(vec2 p){
    mat2 m=mat2(1.62,1.19,-1.19,1.62);
    return .53*n(p)+.275*n(m*p+11.)+.135*n(m*m*p+47.)+.06*n(m*m*m*p);
  }
  void main(){
    float spin=phase.x, rise=phase.y, seal=phase.z, collapse=phase.w;
    float power=levels.x, widen=levels.y, rank=levels.z, seconds=levels.w;
    vec2 p=(uv-.5)*vec2(2.48,2.);
    p.y+=.018;
    p/=max(.028,1.-collapse*.97);
    float h=(p.y+.8)/(.75+.99*rise);
    if(h<-.08||h>1.13||abs(p.x)>1.38){result=vec4(0.);return;}
    float crown=smoothstep(.01,.41,h);
    float stem=.24+.36*crown+.26*h*h;
    float radius=stem*(.72+.28*rank)+widen*.73;
    float x=p.x+.057*sin(h*6.-spin*.45)+.03*sin(h*13.+spin*.7);
    float drift=seconds*(element==1?1.32:.67);
    float cloud=fbm(vec2(x*3.+.24*spin,h*6.-drift));
    float height=smoothstep(-.06,.14,h+.11*(cloud-.5))*
                 (1.-smoothstep(.84,1.09,h+.25*(cloud-.5)));
    if(height<.001){result=vec4(0.);return;}
    vec3 rgb=vec3(0.);
    float trans=1.;
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    // Integrate light through the near half of the spinning column.
    // A dense centre forms only after the outline has closed.
    for(int i=0;i<10;i++){
      float z=1.09-(float(i)+jitter*.44)*.12;
      float r=length(vec2(x,z));
      float a=atan(x,z+.00001)+spin*.67-7.9*h;
      vec2 q=vec2(a*1.71+3.1*r,h*8.6-drift+1.6*r);
      float billow=fbm(q+vec2(cloud*2.,cloud));
      float thread=fbm(q*vec2(1.12,3.8)+billow*2.7+vec2(0.,seconds));
      float helix=.5+.5*cos(a*3.+billow*5.+sin(q.y)*.45);
      float wall=r-radius+(billow-.5)*.49+(thread-.5)*.17;
      float edge=1.-smoothstep(.015,.23,abs(wall));
      float centre=(1.-smoothstep(.0,.13,wall))*seal;
      float field=thread*.31+billow*.4+helix*.29;
      float d=(edge*smoothstep(.18,.73,field)+centre*.36)*height;
      float rim=exp(-19.*abs(wall))*(.2+.8*helix);
      float hot=smoothstep(.42,.91,field+.1*rim);
      vec3 color;
      if(element==0){
        float stars=pow(n(q*17.),12.);
        color=mix(tint*.24,vec3(.69,.44,1.),hot);
        color+=vec3(1.,.79,.49)*(rim*.67+stars+pow(hot,4.));
        d*=.7+thread;
      }else if(element==1){
        float heat=saturate(hot+.24*(1.-h)+.18*thread);
        color=mix(vec3(.24,.019,.004),vec3(1.45,.21,.012),smoothstep(.05,.61,heat));
        color=mix(color,vec3(2.5,1.46,.32),smoothstep(.61,.96,heat));
        d*=smoothstep(.2,.62,field+.21*(1.-h));
      }else if(element==2){
        float caustic=pow(1.-abs(thread*2.-1.),11.);
        float foam=smoothstep(.55,.88,thread+.37*rim);
        color=mix(vec3(.007,.105,.25),vec3(.015,.75,.91),hot);
        color+=vec3(.69,.96,1.)*(foam+rim*.59+caustic*.46);
        d*=.88+.48*foam;
      }else{
        float vein=exp(-82.*abs(thread-.51))*smoothstep(.43,.75,billow);
        color=mix(vec3(.045,.065,.14),vec3(.44,.62,.94),hot);
        color+=vec3(.72,.86,1.)*(vein*1.85+rim*.48);
        d*=1.24;
      }
      float alpha=1.-exp(-d*(.66+.29*rank));
      rgb+=color*trans*alpha;
      trans*=1.-alpha;
    }
    float alpha=(1.-trans);
    vec3 mapped=vec3(1.)-exp(-rgb/max(.001,alpha)*1.52);
    alpha*=power*(1.-smoothstep(.92,1.19,abs(p.x)));
    result=vec4(mapped*alpha,alpha);
  }\`
  function create(){
    const canvas=document.createElement('canvas')
    canvas.width=480;canvas.height=387
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false,failIfMajorPerformanceCaveat:true})
    if(!gl)return null
    const program=gl.createProgram()
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type)
      gl.shaderSource(shader,source);gl.compileShader(shader)
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program,shader);gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    const noise=new Uint8Array(256*256)
    let s=413
    for(let i=0;i<noise.length;i++){s=(Math.imul(s,1664525)+1013904223)>>>0;noise[i]=s>>>24}
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,256,0,gl.RED,gl.UNSIGNED_BYTE,noise)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
    const [phase,levels,tint,element]=['phase','levels','tint','element'].map(k=>gl.getUniformLocation(program,k))
    return (ctx,kind,color,clock,amount)=>{
      if(gl.isContextLost())return false
      gl.uniform4fv(phase,clock);gl.uniform4fv(levels,amount)
      gl.uniform3f(tint,...[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255))
      gl.uniform1i(element,kind);gl.drawArrays(gl.TRIANGLES,0,3)
      ctx.save();ctx.setTransform(2,0,0,2,480,387);ctx.clearRect(-240,-194,480,388);ctx.globalCompositeOperation='source-over'
      ctx.drawImage(canvas,-240,-193.5,480,387);ctx.restore()
      return true
    }
  }
  return (...args)=>{
    if(disabled)return false
    try{
      renderer??=create()
      if(renderer)return renderer(...args)
    }catch(error){console.warn('Using the canvas atmosphere',error)}
    disabled=true
    return false
  }
})()
;
const portrait=growthLayer(),edgeLight=growthLayer()
// Shared by the playback clock, the column, and the outward debris.
const evolutionBeats=[
  null,
  {ms:3300,turns:1.55,arms:2,density:.46,waves:1,rays:12,debris:40,force:.49},
  {ms:3950,turns:2.24,arms:3,density:.64,waves:2,rays:20,debris:69,force:.65},
  {ms:4550,turns:3.01,arms:3,density:.82,waves:3,rays:31,debris:100,force:.81},
  {ms:5200,turns:3.92,arms:4,density:1,waves:4,rays:46,debris:153,force:1},
  {ms:7200,turns:6.16,arms:5,density:1.24,waves:6,rays:78,debris:242,force:1.32}
]
const nature=[
  ['#583bb1','#ac8eff','#ffe3aa','#fff9ec'],
  ['#b52e12','#ff5816','#ffb43b','#fff5b3'],
  ['#1256a8','#18bdd8','#77ecff','#f2ffff'],
  ['#354587','#799dda','#b2d8ff','#fff1b6']
]
const starPath=new Path2D('M0 -1 C.05 -.14 .12 -.04 .72 0 C.1 .06 .04 .13 0 1 C-.05 .13 -.09 .05 -.72 0 C-.13 -.04 -.04 -.16 0 -1')
function renderEvolution(c,kind,stage,t,tint,before,after,shutA,shutB){
  const {sin,cos,abs,PI}=Math,T=2*PI
  const cat=kind===0,fire=kind===1,sea=kind===2,storm=kind===3
  const [deep,mid,bright,white]=nature[kind],light=cat?tint:mid
  const sat=x=>Math.min(1,Math.max(0,x))
  const smooth=x=>x*x*(3-2*x)
  const between=(a,b,x=t)=>sat((x-a)/(b-a))
  const fade=(a,b,x=t)=>smooth(between(a,b,x))
  const bell=(a,b,x=t)=>sin(PI*between(a,b,x))**2
  function seed(i){const v=sin(73.287*i+kind*142+stage*5.7)*6283.15;return v-Math.floor(v)}
  const {turns,arms,density,waves,rays,debris,force}=evolutionBeats[stage]
  const size=.685+stage*.075,hatch=stage===1,legend=stage===5
  const time=t,impact=.62
  const ms=evolutionBeats[stage].ms,since=(t-impact)*ms
  const collapse=legend?fade(.529,.594)*(1-fade(impact,.656)):0
  const rise=fade(.105-.012*stage,.445-stage*.014),open=1-(1-between(impact,.81))**3
  const power=rise*(1-fade(impact,.774))*(1-collapse),peak=bell(.335,.702)*(1-collapse)
  const seal=fade(.384-.024*stage,.527-.021*stage),hidden=seal*(1-fade(impact,impact+.024))
  const squeeze=fade(.548,impact)*(1-open)
  const spin=T*(time*.33+turns*fade(.095,legend ? .663 : .776)+.35*open)
  const recoil=bell(impact,.82)
  const focus=1+force*(.063*rise-.063*open+.055*bell(0,342,since))-.092*collapse
  function soft(ctx,x,y,r,color,opacity,aspect=1,angle=0){
    if(opacity<.003||r<.06)return
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(1,aspect)
    const g=ctx.createRadialGradient(0,0,0,0,0,r)
    g.addColorStop(0,color);g.addColorStop(.33,color+'86');g.addColorStop(.72,color+'1b');g.addColorStop(1,color+'00')
    ctx.globalAlpha*=sat(opacity);ctx.fillStyle=g;ctx.fillRect(-r,-r,r*2,r*2);ctx.restore()
  }
  function stroke(path,col,w,a){
    if(a<.003||w<.02)return
    c.globalAlpha=sat(a);c.strokeStyle=col;c.lineWidth=w;c.stroke(path);c.globalAlpha=1
  }
  function line(points,col,w,a){
    const p=new Path2D()
    for(const [x,y] of points)p.lineTo(x,y)
    stroke(p,col,w,a)
  }
  function sparkle(x,y,r,a,angle){
    soft(c,x,y,3.8*r,bright,a*.54)
    c.save();c.translate(x,y);c.rotate(angle);c.scale(r,r)
    c.globalAlpha=a;c.fillStyle=white;c.fill(starPath);c.restore()
  }
  portrait.setTransform(2,0,0,2,480,387);portrait.clearRect(-240,-194,480,388)
  // Complete the last part of the growth inside the funnel. Preserve the
  // unoccluded sequence for inspection with effects off.
  const poseTime=effectsOn?t+.191*fade(.44,.637)*(1-fade(.637,1)):t
  if(!effectsOn||hidden<1)drawCreature(portrait,kind,stage,poseTime,tint,before,after,shutA,shutB)
  c.save();c.lineJoin='round';c.lineCap='round'
  soft(c,0,133,117,'#000000',.88,.14)
  if(!effectsOn){
    c.drawImage(portrait.canvas,-240,-193.5,480,387);c.restore();return
  }
  const kick=since<0?0:force*Math.exp(-since/109)
  c.translate(2.7*kick*sin(since*.069),4.5*kick*sin(since*.051))
  drawHorizon(c,kind,t,stage,spin,power,collapse,since,light,bright)
  soft(c,0,133,114,'#000000',.86*(1-.64*power),.114)
  c.scale(focus,focus)
  c.globalCompositeOperation='screen'
  soft(c,0,-12,220,deep,.16+.49*power)
  soft(c,0,126,185,light,.12+.5*power,.21)
  soft(c,0,126,137,bright,.39*peak,.062)
  // A continuous helical path. The lower stem tightens before the crown opens.
  // Project depth into height so a curl can pass behind the ears and over the feet.
  function project(h,offset,band=0){
    const a=spin+offset-(fire?1.68:sea?1.48:1.81)*T*h
    const z=sin(a),side=cos(a)
    const radius=(51+87*Math.sqrt(h)+27*h*h+band+6*sin(3*a+time*8))*size
    const r=radius*(.68+.32*rise)*(1+.17*seal-.16*squeeze)+open*(95+54*h)
    const lean=(h-.16)*(15*sin(spin*.46)+7*cos(h*6+time*4))
    const x=lean+r*side
    const y=139-h*(92+219*rise)-open*(53+22*h)+z*r*.223+4*sin(2*a+offset)
    return [x,y,z,a]
  }
  // Each sheet has a thin bright lip and a thicker translucent underside.
  function sheet(front,j){
    const offset=T*j/arms+.21*sin(j*3),band=(j-(arms-1)/2)*10
    let rim=[],under=[],mist=[],energy=0
    function finish(){
      if(rim.length<2){rim=[];under=[];mist=[];energy=0;return}
      const points=rim.concat(under.reverse()),p=new Path2D()
      for(const [x,y] of points)p.lineTo(x,y)
      p.closePath()
      const g=c.createLinearGradient(0,-176,0,143)
      g.addColorStop(0,deep+'00');g.addColorStop(.3,light);g.addColorStop(.65,sea?deep:mid);g.addColorStop(1,bright)
      const a=power*(front?.68+.28*seal:1)*(j===0?1:.74)*energy
      c.fillStyle=g;c.globalAlpha=a*(cat?.19:fire?.48:sea?.45:.24);c.fill(p);c.globalAlpha=1
      line(rim,light,fire?11:6,.12*a)
      line(rim,sea?white:bright,sea?1.55:.88,a*.92)
      line(mist,sea?bright:light,.68,a*.58)
      rim=[];under=[];mist=[];energy=0
    }
    for(let i=0;i<=108;i++){
      const h=i/108,[x,y,z,a]=project(h,offset,band)
      if((z>=0)!==front){finish();continue}
      const k=sin(h*PI)**.63
      const ripple=sin(a*4+10*time+h*7)
      const w=k*(fire?27:sea?21:cat?14:32)*(.76+.22*ripple)
      const edge=sea?2.8*sin(a*3+time*9):0
      rim.push([x,y+edge]);under.push([x+cos(a)*w*.36,y+w+edge])
      mist.push([x+cos(a)*w*.28,y+w*.72+edge])
      energy=Math.max(energy,k)
    }
    finish()
  }
  function flame(x,y,a,s,phase,opacity){
    // Hot core, amber body and a wind-sheared transparent tip.
    c.save();c.translate(x,y);c.rotate(a);c.scale(s,s)
    const curl=8*sin(phase),tip=10+curl
    const tongue=new Path2D()
    tongue.moveTo(-8,2);tongue.bezierCurveTo(-19,-16,3,-23,-5,-40)
    tongue.quadraticCurveTo(3,-36,3,-26);tongue.bezierCurveTo(13,-39,tip-12,-48,tip,-68)
    tongue.bezierCurveTo(tip-4,-46,24,-33,12,-10);tongue.quadraticCurveTo(8,4,-8,2)
    const g=c.createLinearGradient(0,5,0,-68)
    g.addColorStop(0,'#ffb73800');g.addColorStop(.18,'#ffdc62');g.addColorStop(.42,'#ff7817');g.addColorStop(.76,'#fa370b99');g.addColorStop(1,'#fb180000')
    c.globalAlpha=opacity;c.fillStyle=g;c.fill(tongue)
    const core=new Path2D('M-6 0 Q-10 -10 1 -21 Q7 -27 4 -34 Q16 -15 5 -1 Z')
    c.globalAlpha=opacity*.75;c.fillStyle='#ffed93';c.fill(core);c.restore()
  }
  function water(x,y,r,a,angle){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(r,r*1.35)
    const drop=new Path2D('M0 -1.32 C.32 -.8 1 -.43 1 .16 A1 1 0 0 1 -1 .16 Q-1 -.44 0 -1.32')
    const g=c.createLinearGradient(0,-1,0,1)
    g.addColorStop(0,'#b4ffff');g.addColorStop(.4,'#168ec378');g.addColorStop(.74,'#2576c8');g.addColorStop(1,'#94fff5')
    c.globalAlpha=a;c.fillStyle=g;c.fill(drop);c.fillStyle='#efffff'
    c.beginPath();c.ellipse(-.41,-.22,.16,.34,.52,0,T);c.fill();c.restore()
  }
  function stream(front,volume=false){
    if(power<.002)return
    if(!volume)for(let j=0;j<arms;j++)sheet(front,j)
    const count=Math.ceil(density*(fire?108:storm?80:sea?118:160)*(volume?.44:1))
    for(let i=0;i<count;i++){
      const h=(seed(i)+time*(.8+.28*seed(i+4)))%1
      const off=T*(i%arms)/arms+.37*(seed(i+1)-.5)
      const band=(i%arms-(arms-1)/2)*10+24*(seed(i+15)-.5)
      const [x,y,z,a]=project(h,off,band)
      if((z>=0)!==front)continue
      const face=front?(1-.93*(1-seal)*(1-fade(50,119,abs(x)))*(1-fade(38,99,abs(y+48)))):1
      const opacity=power*sin(PI*h)**.6*face*(front?.81:1)
      const s=.26+.74*seed(i+9)
      const velocity=Math.atan2(-.41,-sin(a))
      if(fire){
        if(i%3!==0){
          soft(c,x,y,37*s,light,.31*opacity)
          flame(x,y,-.92*z,(.62*s+.47)*(1+.29*peak),8*a+t*14,opacity*.94)
        }else line([[x,y],[x+cos(velocity)*9*s,y+sin(velocity)*9*s]],white,1.3,opacity)
      }else if(sea){
        const r=s*(i%6?2.6:5.2)
        water(x,y,r,opacity,velocity+PI/2)
        if(i%3===0)soft(c,x,y,17*s,bright,.29*opacity,.33,velocity)
      }else if(cat){
        const sparklePower=.41+.59*sin(i*7+time*11)**2
        if(i%9===0)sparkle(x,y,6*s+1,opacity*sparklePower,a*.19)
        else{
          soft(c,x,y,6*s,light,.51*opacity)
          c.globalAlpha=opacity*sparklePower;c.fillStyle=i%2?white:tint
          c.beginPath();c.arc(x,y,.4+s,0,T);c.fill();c.globalAlpha=1
        }
      }else{
        soft(c,x,y,47*s+18,i%5?light:bright,.28*opacity,.38,velocity)
        if(i%3===0)line([[x,y],[x+cos(velocity)*13,y+sin(velocity)*13]],white,.86,opacity*.8)
      }
    }
  }
  function stormArc(j){
    const start=.31+j*.136,a=bell(start,start+.142,time)*(1-collapse)
    if(a<.001)return
    const side=j%2?1:-1,points=[]
    for(let i=0;i<=20;i++){
      const u=i/20,x=side*(65+89*sin(PI*u)+23*(seed(31*j+i)-.5)),y=-158+282*u
      points.push([x,y])
      if(i===6||i===14)line([[x,y],[x+side*22,y+6],[x+side*14,y+13],[x+side*40,y+31]],bright,1,a*.64)
    }
    line(points,light,13,a*.14);line(points,bright,4,a*.54);line(points,white,1.4,a)
  }
  // Cross sections of the dense core. The outer wall has a different
  // angular velocity from the hotter, faster interior.
  function funnel(){
    if(seal===0||open>=.999||collapse===1||(legend&&t>=impact))return
    c.save()
    c.scale(1-.99*collapse,1-.99*collapse)
    c.globalCompositeOperation='source-over'
    c.globalAlpha=seal
    function wall(h,side){
      const r=(54+90*Math.sqrt(h)+39*h**3)*size*(1-.19*squeeze)
      const wobble=sin(spin-13*h)*9+sin(25*h+spin*1.41)*4
      return [side*(r+6*sin(37*h-spin+side))+wobble,153-329*h+side*9*cos(7*h+spin)]
    }
    const body=new Path2D()
    for(let i=0;i<=64;i++)body.lineTo(...wall(i/64,1))
    for(let i=64;i>=0;i--)body.lineTo(...wall(i/64,-1))
    body.closePath()
    const shade=c.createLinearGradient(-165,0,165,0)
    shade.addColorStop(0,deep);shade.addColorStop(.24,mid);shade.addColorStop(.49,deep)
    shade.addColorStop(.83,light);shade.addColorStop(1,deep)
    c.fillStyle=shade;c.fill(body);c.clip(body)
    c.globalCompositeOperation='screen'
    soft(c,0,-12,128,bright,.46+.33*squeeze,1.58)
    const layers=9+stage*4
    for(let i=0;i<layers;i++){
      const h=(i/layers+spin/(T*2.85))%1
      const [x,y]=wall(h,1),r=abs(x)+10
      const d=19+16*seed(i),slope=44+22*sin(h*9+spin*.48)
      const p=new Path2D()
      p.moveTo(-r,y+slope)
      p.bezierCurveTo(-r*.45,y+slope+21,r*.56,y+14,r,y-slope)
      p.bezierCurveTo(r*.55,y+22+d,-r*.42,y+slope+d,-r,y+slope)
      const g=c.createLinearGradient(-r,0,r,0)
      const crest=.5+.36*sin(spin+h*15)
      g.addColorStop(0,deep+'00');g.addColorStop(crest,i%4?light:bright);g.addColorStop(1,mid+'00')
      c.fillStyle=g;c.globalAlpha=seal*(.42+.41*seed(i+11));c.fill(p)
      stroke(p,i%4?bright:white,i%3?.8:2,seal*(sea?.57:.29))
    }
    for(let i=0;i<58*density;i++){
      const u=(seed(i)+time*1.8)%1,a=spin*1.37+i*2.4-u*11
      const [r,y]=wall(u,1),x=sin(a)*r*.91
      const f=seed(i+7),alpha=seal*sin(PI*u)*(.49+.45*f)
      if(fire)flame(x,y,-.92,.52+f*.79,a,alpha)
      else if(sea)water(x,y,1+f*4,alpha,.91)
      else if(cat)sparkle(x,y,1+f**3*6,alpha,a*.25)
      else soft(c,x,y,24+f*41,bright,alpha*.5,.34,-.48)
    }
    if(storm)for(let i=0;i<4;i++){
      const pts=[]
      for(let j=0;j<17;j++){
        const u=j/16
        pts.push([230*(u-.5),114-66*i-117*u+16*sin(71*u+spin+i)+12*seed(j+19*i)])
      }
      line(pts,bright,5,.26*seal);line(pts,white,1.45,.9*seal)
    }
    c.restore()
  }
  function detonate(){
    const u=between(0,450,since)
    if(u<=0||u>=1)return
    const radius=284*(1-(1-u)**3)
    // Blast a hole through the rotating sheets from the centre out.
    c.save();c.globalCompositeOperation='destination-out'
    const hole=c.createRadialGradient(0,-9,Math.max(0,radius-30),0,-9,radius+4)
    hole.addColorStop(0,'#000');hole.addColorStop(1,'#0000')
    c.fillStyle=hole;c.fillRect(-240,-194,480,388);c.restore()
    const strength=(1-u)**2*Math.min(1,force)
    soft(c,0,-9,166,white,.78*strength)
    soft(c,0,-9,237,bright,.75*strength,.085)
    for(let j=0;j<waves;j++){
      const pts=[]
      for(let i=0;i<=90;i++){
        const a=i/90*T,r=radius*(1-.067*j)+sin(9*a+spin+j)*3+sin(a*16)*2
        pts.push([r*cos(a),r*sin(a)-9])
      }
      line(pts,light,17,strength*.34);line(pts,j?bright:white,j?1.5:3,strength)
    }
    for(let j=0;j<rays;j++){
      const a=T*j/rays+.065*seed(j),r=radius*(.75+.3*seed(j+9))
      const len=(20+83*seed(j+5))*strength*force
      line([[r*cos(a),r*sin(a)-9],[(r+len)*cos(a),(r+len)*sin(a)-9]],j%4?bright:white,1+seed(j)*2,strength*.84)
    }
  }
  // Teen draws material inward. Grown adds a shock front along the floor.
  function gather(){
    const pull=bell(.056,.427)
    if(stage>=3&&pull>.001){
      for(let i=0;i<stage*9;i++){
        const k=(seed(i)+t*2.7)%1
        const theta=i*2.4-k*1.6,r=236-191*k*k
        const x=r*cos(theta),y=r*sin(theta)*.76+46*k
        const a=pull*sin(k*PI)
        line([[x,y],[(r+15)*cos(theta+.106),(r+15)*sin(theta+.106)*.76+46*k]],light,1.3,a)
        if(cat)sparkle(x,y,3,a,theta)
        else if(sea)water(x,y,2.4,a,theta)
        else soft(c,x,y,6,bright,a)
      }
    }
    if(stage<4)return
    for(const start of [.22,.695]){
      const u=between(start,start+.204)
      if(u<=0||u>=1)continue
      const r=28+209*(1-(1-u)**3)
      const p=new Path2D();p.ellipse(0,123,r,r*.18,0,0,T)
      stroke(p,light,13,.26*sin(u*PI));stroke(p,bright,2,.77*sin(u*PI))
      for(let i=0;i<36;i++){
        const a=i*T/36,x=r*cos(a),y=123+r*.18*sin(a)
        const h=sin(u*PI)*(12+seed(i)*49)
        if(fire)flame(x,y,.49*cos(a),h/88,a+spin,.62*sin(u*PI))
        else if(sea)water(x,y-h,3,sin(u*PI),.45*cos(a))
        else if(cat)sparkle(x,y-h,4,sin(u*PI),a)
        else line([[x,y],[x+5,y-h*.51],[x-3,y-h]],bright,.93,sin(u*PI)*.69)
      }
    }
  }
  // Legend winds a second column down from above. Its last orbit contracts
  // into one point and holds there until the outward blast.
  function counterspin(){
    const a=fade(.175,.364)*(1-fade(.575,.594))
    if(a>.002){
      for(let arm=0;arm<3;arm++){
        let last
        for(let i=0;i<=76;i++){
          const h=i/76,theta=arm*T/3-spin*.79+h*T*1.46
          const radius=(181-98*h+41*sin(h*PI))*(1-collapse)
          const x=radius*cos(theta),y=(-164+304*h)*(1-collapse)+radius*.22*sin(theta)
          const k=a*sin(h*PI)**.54*(.59+.38*sin(theta))
          if(last){
            line([last,[x,y]],mid,14,k*.34)
            line([last,[x,y]],bright,3,k*.93)
            line([last,[x,y]],white,.86,k)
          }
          if(i%6===0){
            if(cat)sparkle(x,y,6,k,theta)
            else if(fire)flame(x,y,-sin(theta),.73,theta,k)
            else if(sea)water(x,y,4.4,k,theta)
            else soft(c,x,y,31,bright,k,.38,theta)
          }
          last=[x,y]
        }
      }
    }
    if(t>=.539&&t<impact){
      const k=fade(.539,.594)
      soft(c,0,0,76,light,.68*k)
      soft(c,0,0,114,bright,.7*k,.028)
      sparkle(0,0,12,k,0)
    }
  }
  // A second, species-specific release frames the revealed animal from behind.
  function legendRelease(){
    const u=between(.667,.987)
    if(u<=0||u>=1)return
    const spread=1-(1-between(0,.58,u))**3
    const a=fade(0,.16,u)*(1-fade(.46,1,u))
    const rot=1.1*u
    if(cat){
      for(let j=0;j<5;j++){
        let last
        for(let i=0;i<38;i++){
          const k=i/37,theta=j*T/5+rot+2.6*k,r=(66+133*k)*spread
          const x=r*cos(theta),y=r*sin(theta)*.86-6
          const alpha=sin(PI*k)*a
          soft(c,x,y,32,tint,.19*alpha)
          if(last)line([last,[x,y]],bright,.87,alpha)
          if(i%5===0)sparkle(x,y,4+8*seed(i+j),alpha,rot*.32)
          last=[x,y]
        }
      }
    }else if(fire){
      // Paired plumes sweep out from the dragon's shoulders.
      for(const side of [-1,1])for(let i=0;i<32;i++){
        const k=i/31,x=side*(42+135*spread*k),y=62-153*spread*k+28*sin(k*PI*2)
        const alpha=a*(.59+.35*sin(i*3+12*u))
        soft(c,x,y,54,mid,alpha*.45)
        flame(x,y,side*(.91-.81*k),(.83+.8*seed(i))*spread,16*u+i,alpha)
        flame(x,y+21,side*.67,.7*spread,11*u+i,alpha*.83)
      }
    }else if(sea){
      for(const side of [-1,1])for(let j=0;j<7;j++){
        const pts=[]
        for(let i=0;i<=42;i++){
          const k=i/42,angle=spread*k*PI*1.3
          const x=side*(46+117*sin(angle*.79)+j*4),y=117-246*sin(angle*.51)+29*k+j*4
          pts.push([x,y])
          if(i%4===0)water(x+side*seed(i)*17,y-24*seed(i+j),1+3*seed(i+2),a,side*k)
        }
        line(pts,mid,11,a*.17);line(pts,j%3?bright:white,1.65,a*.85)
      }
    }else{
      for(let j=0;j<12;j++){
        const theta=j*T/12+.31,pts=[]
        for(let i=0;i<=12;i++){
          const r=54+i*13*spread,k=theta+(seed(i+j*15)-.5)*.24
          const x=r*cos(k),y=r*sin(k)*.87
          pts.push([x,y])
          if(i===7)line([[x,y],[x+23*cos(k+.75),y+23*sin(k+.75)],[x+54*cos(k+.53),y+54*sin(k+.53)]],white,1.3,a)
        }
        line(pts,mid,17,a*.26);line(pts,bright,4,a*.59);line(pts,white,1.6,a)
      }
    }
  }
  gather()
  if(legend){counterspin();legendRelease()}
  if(storm)for(let j=0;j<(stage<3?stage:3);j++)stormArc(j)
  const useVolume=power>.003&&since<340&&vortexVolume(volumeLayer,kind,tint,
    [spin,rise,seal,collapse],[power,open,stage/5,t*ms/1000])
  stream(false,useVolume)
  // An offset copy isolates the lit contour. The artwork keeps its own colours.
  const rim=edgeLight
  rim.setTransform(1,0,0,1,0,0);rim.clearRect(0,0,960,774)
  rim.globalCompositeOperation='source-over';rim.drawImage(portrait.canvas,0,0)
  rim.globalCompositeOperation='destination-out'
  rim.drawImage(portrait.canvas,6*cos(spin),fire?-6:5)
  rim.globalCompositeOperation='source-in';rim.fillStyle=bright;rim.fillRect(0,0,960,774)
  portrait.save();portrait.globalCompositeOperation='source-atop'
  soft(portrait,123*cos(spin),fire?83:42*sin(spin),98,light,.28*power)
  soft(portrait,-80,-70,116,white,.14*recoil);portrait.restore()
  c.globalCompositeOperation='source-over';c.globalAlpha=1-hidden;c.drawImage(portrait.canvas,-240,-193.5,480,387)
  c.globalCompositeOperation='screen';c.globalAlpha=.54*power*(1-hidden)
  c.drawImage(rim.canvas,-240,-193.5,480,387);c.globalAlpha=1
  // Keep the near wall isolated so the blast clears it without erasing the pet.
  const scene=c
  c=rim
  c.setTransform(2,0,0,2,480,387);c.clearRect(-240,-194,480,388)
  c.globalCompositeOperation='screen';c.lineCap='round';c.lineJoin='round'
  if(useVolume){
    c.save();c.globalCompositeOperation='source-over'
    c.drawImage(volumeLayer.canvas,-240,-193.5,480,387);c.restore()
  }else if(since<340)funnel()
  stream(true,useVolume||since>=340)
  detonate()
  // The spinning column breaks into droplets, cinders, stars or windblown ice.
  for(let i=0;i<debris;i++){
    const u=between(88*seed(i),Math.min(ms*.354,560+stage*77+840*seed(i+5)),since)
    if(u<=0||u>=1)continue
    const s=seed(i+14),angle=i*2.399963+.27*u
    const distance=28+(124+166*s)*(1-(1-u)**3)
    const x=distance*cos(angle)
    const y=-9+distance*sin(angle)*.83+(sea?147:fire?-64:54)*u*u
    const a=fade(0,.09,u)*(1-fade(.26,1,u))
    if(sea)water(x,y,1+4.4*s,a,angle+PI/2)
    else if(cat&&i%3===0)sparkle(x,y,2+8*s,a,u)
    else if(fire&&i%6===0)flame(x,y,angle+PI/2,(1-u)*(.28+s*.53),spin+i,a)
    else{
      const n=(fire?31:storm?38:14)*s*(1-u)
      soft(c,x,y,8*s,light,a*.8)
      line([[x,y],[x-n*cos(angle),y-n*sin(angle)]],i%3?bright:white,.6+1.4*s,a)
    }
  }
  if(sea||storm)for(let j=0;j<2;j++){
    const k=between(.57+j*.08,.91+j*.08,time)
    const p=new Path2D();p.ellipse(0,129,64+144*k,8+23*k,0,0,T)
    stroke(p,bright,1.2,sin(k*PI)*.5*(1-collapse))
  }
  const q=hatch?1:fade(.15,.78)
  function eyes(n,img){
    const data=growthKeys[kind][n-1],s=(201+15*n)/Math.max(img.naturalWidth,img.naturalHeight)
    const x=((data[0]+data[2])*.005-.5)*img.naturalWidth*s
    const y=127+((data[1]+data[3])*.005-1)*img.naturalHeight*s
    return [x,y]
  }
  const b=eyes(stage,after),a=hatch?b:eyes(stage-1,before)
  const x=a[0]+(b[0]-a[0])*q,y=a[1]+(b[1]-a[1])*q-22*power
  c.globalCompositeOperation='destination-out'
  const clear=1-seal+fade(.65,.73)
  soft(c,x,y,93,'#000000',.96*clear,.79)
  soft(c,x,y,72,'#000000',.86*clear,.68)
  c=scene
  c.globalCompositeOperation='source-over'
  c.drawImage(rim.canvas,-240,-193.5,480,387)
  c.restore()
}
;
const effectsOn = true
const live = ${live ? 1 : 0}
const looks = ['halo', 'dragon', 'serpent', 'wolf']
const tones = new Map([
  ['violet', '#c6a5ff'], ['coral', '#ff957f'], ['mint', '#80f6ce'],
  ['pink', '#ffa9dc'], ['sky', '#8fdcff'], ['sun', '#ffda73']
])
const petKind = ${kind}
const petColor = Array.from(tones.keys())[${tone}]
const targetStage = ${at}
const sourceStage = targetStage - 1

function notifyHost(state) {
  const message = 'pet-evolution:' + state
  if (window.parent !== window) window.parent.postMessage(message, '*')
  else window.ReactNativeWebView?.postMessage(message)
}

async function playEvolution() {
  if (petKind < 0 || !tones.has(petColor) || !Number.isInteger(targetStage) ||
      targetStage < 1 || targetStage > 5 || !Number.isInteger(sourceStage) ||
      sourceStage !== targetStage - 1) return notifyHost('failed')
  if (live) document.body.className = 'live'
  const folder = petKind === 0 ? 'halo-' + petColor : looks[petKind]
  const load = async (stage, closed) => {
    const image = new Image()
    image.src = 'https://riftn.com/pets/' + folder + '/' + stage + (closed && stage ? '-z' : '') + '.webp?v=1'
    await image.decode()
    return image
  }
  const images = await Promise.all([
    load(sourceStage, false), load(targetStage, false),
    load(sourceStage, true), load(targetStage, true)
  ])
  const context = document.querySelector('canvas').getContext('2d')
  const duration = evolutionBeats[targetStage].ms
  const tint = petKind ? ['','#ff9855','#87eaff','#b5caff'][petKind] : tones.get(petColor)
  let start
  function draw(now) {
    try {
      const first = start === undefined
      if (first) start = now
      const t = Math.min(1, (now - start) / duration)
      context.setTransform(2, 0, 0, 2, 480, 387)
      context.clearRect(-240, -194, 480, 388)
      renderEvolution(context, petKind, targetStage, t, tint, ...images)
      if (first) notifyHost('ready')
      if (t < 1) requestAnimationFrame(draw)
      else setTimeout(() => notifyHost('done'), 420)
    } catch {
      notifyHost('failed')
    }
  }
  requestAnimationFrame(draw)
}
playEvolution().catch(() => notifyHost('failed'))
</script>
</html>`;
}
