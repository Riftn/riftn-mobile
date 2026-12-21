import { useEffect, useState } from 'react';

// Paragraph boundaries from the English edition. A missing cue keeps the standard reader.
const plates: [string, string[], string, number[]][] = [
  ['It is a truth universally',['neighbours'],'Two neighbours lean out to watch a newcomer pass.',[460,190,160,160,170,170,270,240]],
  ['“My dear Mr. Bennet,” said',['first','second'],'As Mrs Bennet waits he lowers his eyes to his book. She asks again and he looks up.',[460,140,130,165,110,130,145,185,550,180,185,165,175,140,175,160,220]],
  ['This was invitation enough.',['carriage'],'Mrs Bennet recounts a journey to Netherfield by chaise.',[330,160,160,170,180,190,200,215]],
  ['“What is his name?',['fortune'],'A delighted smile spreads across her face as she considers Bingley’s income.',[480,210,210,155,140,160,195,230]],
  ['“Is that his design',['reply'],'Mr Bennet offers a teasing compliment over his spectacles.',[400,235,180,185,210,200,170,220]],
  ['“My dear, you flatter',['flattery'],'She smooths a cuff, then presses her point.',[360,160,190,200,420,150,155,190]],
  ['“But consider your daughters.',['quill'],'Mrs Bennet pleads. Mr Bennet gestures towards an untouched quill.',[310,170,230,260,170,310,175,180]],
  ['“I desire you will',['lizzy'],'She objects to his partiality with a raised hand.',[325,145,140,145,135,180,210,215]],
  ['“Mr. Bennet, how can',['nerves'],'She holds a handkerchief to her temple. He bows his head and steals a glance.',[280,160,190,185,215,400,210,180]],
  ['“Ah, you do not',['callers'],'An imagined procession of callers plays out his joke.',[450,140,135,195,150,190,145,145]],
  ['Mr. Bennet was so odd',['window'],'He returns to his book as she turns towards the window.',[560,255,190,230,280,240,240,310]],
];

export function pencilPages(paragraphs:string[]) {
  const clean=paragraphs.filter(p=>p!==']');
  const offsets=plates.map(([prefix])=>clean.findIndex(p=>p.startsWith(prefix)));
  if(offsets[0]!==0 || !clean[clean.length-1]?.endsWith('visiting and news.') ||
    offsets.some((n,i)=>i>0 && n<=offsets[i-1])) return [];
  return plates.map(([,files,alt,holds],i)=>({
    files,alt,holds,body:clean.slice(offsets[i],offsets[i+1]).join('\n\n').replace('_You_', 'You'),
  }));
}
export type PencilPage=ReturnType<typeof pencilPages>[number];

export function usePencilFrames(page:PencilPage,still:boolean) {
  const [frame,setFrame]=useState(0);
  const [ready,setReady]=useState<string[]>([]);
  const [failed,setFailed]=useState(false);
  const [running,setRunning]=useState(!still);
  const loaded=ready.length===page.files.length;
  const ended=frame===page.holds.length;
  useEffect(()=>{ if(still) setRunning(false); },[still]);
  useEffect(()=>{
    if(!loaded||!running||ended||failed) return;
    const id=setTimeout(()=>setFrame(frame+1),page.holds[frame]);
    return ()=>clearTimeout(id);
  },[loaded,running,ended,frame,failed,page]);
  return {
    failed,loaded,frame,playing:running&&!ended,ended,
    onLoad:(name:string)=>setReady(old=>old.includes(name)?old:[...old,name]),
    onError:()=>setFailed(true),
    toggle:()=>{if(ended){setFrame(0);setRunning(true);}else setRunning(!running);},
  };
}
