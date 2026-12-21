import { useEffect, useState } from 'react';

// Each cut starts at an authored paragraph boundary. If the edition changes,
// keep the ordinary reader until the new passage has been checked.
const cuts = [
  ['It is a truth universally', 'The surrounding families imagine a wedding before the newcomer has spoken.'],
  ['“My dear Mr. Bennet,” said', 'Mrs Bennet leans forward with the news. Mr Bennet leaves her waiting before answering.'],
  ['This was invitation enough.', 'Mrs Bennet recounts the arrival of the chaise and four at Netherfield.'],
  ['“What is his name?', 'At the mention of a single man with a fortune Mrs Bennet counts the prospects for her girls.'],
  ['“Is that his design', 'Mr Bennet turns the proposed visit into a compliment to his wife.'],
  ['“My dear, you flatter', 'She acknowledges the compliment, then insists that he visit.'],
  ['“But consider your daughters.', 'Mrs Bennet urges a visit. Mr Bennet imagines sending a few lines in praise of Lizzy.'],
  ['“I desire you will', 'Mrs Bennet objects to his preference. Mr Bennet singles out Lizzy’s quickness.'],
  ['“Mr. Bennet, how can', 'She protests about her nerves. He answers with a ceremonious show of respect.'],
  ['“Ah, you do not', 'His offer to visit twenty suitors is a joke. The imagined line of callers grows.'],
  ['Mr. Bennet was so odd', 'The view draws back on the couple. His reserve and her restless curiosity remain.'],
] as const;

export function edition(slug: string, paragraphs: string[]) {
  if (slug !== 'pride-and-prejudice') return [];
  const text = paragraphs.filter(p => p !== ']').map(p => p.replace('_You_', 'You'));
  const starts = cuts.map(([prefix]) => text.findIndex(p => p.startsWith(prefix)));
  if (starts[0] !== 0 || !text[text.length-1]?.endsWith('visiting and news.') ||
      starts.some((n,i) => i > 0 && n <= starts[i-1])) return [];
  return cuts.map(([,description],i) => ({
    description, body: text.slice(starts[i],starts[i+1]).join('\n\n'),
  }));
}

export function usePlayhead(open: boolean, still: boolean, page: number, replay: number) {
  const [frame,setFrame] = useState(0);
  useEffect(() => {
    if (!open || still) return;
    let start: number | undefined;
    let id: number;
    function tick(now:number) {
      start ??= now;
      const next = Math.min(120, Math.floor((now-start)*0.024));
      setFrame(next);
      if (next < 120) id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [open, still, page, replay]);
  return still ? 1 : frame / 120;
}

type Mark = {d:string; fill:string; stroke:string; transform:string; strokeWidth:number};
const ink = '#342a30', cream = '#fff3d4', gold = '#c99754', teal = '#295450', rose = '#a04749';
const shift = (x:number,y:number) => 'translate('+x+' '+y+') ';
const rotate = (n:number,x=0,y=0) => 'rotate('+n+' '+x+' '+y+') ';
const scale = (x:number,y=x) => 'scale('+x+' '+y+') ';

// A continuous stage in a 480 × 240 frame. Costume colours and the room
// are interpretive choices. The two profiles share one rig across all cuts.
export function draw(page:number, t:number) {
  const marks: Mark[] = [];
  function paint(d:string,fill:string,transform='',stroke=ink,strokeWidth=1.5) {
    marks.push({d,fill,transform,stroke,strokeWidth});
  }
  function line(d:string, transform='', stroke=ink, width=1.6) {
    paint(d,'none',transform,stroke,width);
  }
  function disc(x:number,y:number,r:number,fill:string,tr='',stroke='none') {
    paint('M'+(x-r)+' '+y+'a'+r+' '+r+' 0 1 0 '+(2*r)+' 0a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0',fill,tr,stroke);
  }
  function ease(a:number,b:number) {
    const n = Math.min(1,Math.max(0,(t-a)/(b-a)));
    return n*n*(3-2*n);
  }
  const beat = (a:number,b:number) => Math.sin(Math.PI*ease(a,b));
  const creamPaper = '#f1deb3';
  paint('M0 0H480V240H0Z',creamPaper,'','none');
  if (page === 2) {
    // Reported speech, rendered as a sepia vignette rather than a visit by the Bennets.
    disc(350,73,62,'#ffefbf');
    paint('M0 105Q70 46 165 82T350 66T480 60V240H0Z','#a0aa78','','none');
    paint('M210 130V65H451V130Z','#e7c592');
    paint('M200 65L237 37H427L459 65ZM285 62L331 29L377 62Z','#67464a');
    for(let i=0;i<9;i++) {
      const col=shift(219+26*i,74);
      paint('M0 0H13V17H0ZM0 28H13V45H0Z',teal,col);
      line('M6 0V17M6 28V45',col,cream,1);
    }
    paint('M313 130V96Q330 68 347 96V130Z',ink);
    for(const x of [30,82,178,460]) {
      paint('M-3 0L0-85L4 0Z',ink,shift(x,146));
      disc(x,74,32,'#47644d'); disc(x-10,52,24,'#647853');
    }
    paint('M0 176Q230 133 480 156V240H0Z','#d4ad75','','none');
    const ride = shift(-74+248*ease(0,.97),181);
    for (let i=0;i<4;i++) {
      const horse=ride+shift(76+70*(i%2)+Math.floor(i/2)*15,Math.floor(i/2)*13);
      const coat=i<2?'#775043':'#493336';
      for(const x of [-16,-9,12,19]) {
        const swing=32*Math.sin(32*t+i+x)*(1-ease(.74,1));
        line('M0 0L4 12L0 23h5',horse+shift(x,3)+rotate(swing),coat,4);
      }
      paint('M-22 0Q-25-14 3-9L20-30L22-36L28-28L36-17L31-14L24-17L18 3Q4 14-22 5Z',coat,horse);
      line('M-19-7Q-34-9-38 10M30-18L-29 1L-56-3',horse,ink,2);
    }
    paint('M-42-49H23L13-6H-31Z',teal,ride);
    paint('M-34-44H11L7-25H-28Z',cream,ride);
    line('M-43-51H23M-40-5H36L67 2',ride,ink,4);
    for(const x of [-27,22]) {
      const hub=ride+shift(x,10)+rotate(720*ease(0,.97));
      disc(0,0,18,'none',hub,ink);
      line('M-18 0H18M0-18V18M-13-13L13 13M13-13L-13 13',hub,ink,2);
    }
    return marks;
  }
  if(page===0) {
    // The narrator's irony. The marriage market closes around an anonymous bachelor.
    const arrival=shift(105+135*ease(0,.47),162);
    paint('M0 177Q220 161 480 180V241H0Z','#d2b077','','none');
    for(let i=0;i<4;i++) {
      const house=shift(50+i*124,45);
      paint('M-36 62V0L0-28L36 0V62Z',cream,house);
      paint('M-16 46V5H16V46Z',teal,house);
      const lean=house+shift((i<2?8:-8)*ease(.24+i*.09,.62+i*.07),0);
      disc(0,22,7,cream,lean); paint('M-8 45Q0 15 8 45Z',rose,lean);
    }
    paint('M-14 42L-10-13Q0-25 10-13L16 42L6 36L5 61H0L-3 36L-7 61H-12Z',ink,arrival);
    disc(0,-29,11,ink,arrival);paint('M-17-35H17L9-39V-54H-9V-39Z',ink,arrival);
    for(const side of [-1,1]) {
      const tr=shift(240+side*(187-172*ease(.45,.99)),140);
      disc(0,0,42,'none',tr,gold);
      line('M-39 0A39 39 0 1 0 39 0A39 39 0 1 0-39 0',tr,gold,5);
    }
    return marks;
  }

  const zoom = page===10 ? 1.24-.24*ease(0,1) : page===8 ? 1.23 : 1;
  const room=shift(240,118)+scale(zoom)+shift(-240,-118);
  paint('M-12-10H492V250H-12Z','#c6b58c',room,'none');
  paint('M0 161H480V240H0Z','#785143',room);
  line('M0 152H480M0 157H480M0 12H480',room,cream,3);
  paint('M172 141V21H308V141Z','#97bebe',room,cream,6);
  paint('M174 116Q199 69 230 104T306 82V139H174Z','#668268',room,'none');
  line('M240 21V139M174 78H306M207 21V139M273 21V139',room,cream,3);
  for (const side of [-1,1]) {
    const wing=room+shift(240,0)+scale(side,1);
    paint('M33 0Q40 75 78 97L58 159H126V0Z',teal,wing);
    line('M59 0Q69 88 95 95L84 152M87 0L105 95L107 152',wing,'#699182',2);
    line('M71 96L121 90',wing,gold,6);
  }
  const a=beat(.04,.53), b=beat(.51,.99);
  // head tilt, forearm extension, speaking interval, and torso inclination
  const wife: Record<number,number[]> = {
    1:[-9*a,35*a,t<.48?1:0,7*a],3:[-12*b,52*b,t>.32?1:0,4*b],
    4:[9*a,44*a,t>.15&&t<.55?1:0,-5*b],5:[-6*a,14+24*b,t<.42||t>.76?1:0,-7*a+6*b],
    6:[-14*a,47*a,t<.48?1:0,9*a],7:[13*a,55*a,t<.54?1:0,5*a],
    8:[-10*a,-9*a,t<.46?1:0,-6*a],9:[8*a,22*b,t<.21||t>.5&&t<.72?1:0,4*b],
    10:[-14*ease(.38,1),20*a,0,-5*ease(.38,1)],
  };
  const husband: Record<number,number[]> = {
    1:[-7*b,7*b,t>.75?1:0,0],3:[9*a,21*a,t<.28||t>.84?1:0,0],
    4:[-10*b,45*b,t<.15||t>.55?1:0,6*b],5:[8*b,0,t>.43&&t<.73?1:0,0],
    6:[-5*b,55*b,t>.5?1:0,4*b],7:[-8*b,31*b,t>.54?1:0,-4*b],
    8:[18*b,14*b,t>.5?1:0,11*b],9:[-13*b,43*b,t>.73||t>.21&&t<.49?1:0,0],
    10:[8*ease(.08,.58),0,0,-5*ease(.08,.58)],
  };
  function actor(lady:boolean,pose:number[]) {
    const [tilt,reach,speaks,lean]=pose;
    const base=room+shift(lady?116:364,139)+scale(lady?1:-1,1)+rotate(lean,0,65);
    const head=base+rotate(tilt,0,-20);
    const coat=lady?rose:'#253647',skin=lady?'#f2bf97':'#deb28e';
    paint('M-49 90Q-38 34-32 4Q-24-18 0-17L25-7Q42 8 32 42L53 110H-61Z',coat,base);
    paint('M-18-22L8-32L19-10L29 0L9 16L-25-5Z',cream,base);
    if(lady) {
      line('M-36 24Q4 34 35 23',base,gold,5);
      line('M-29 40L-40 106M7 39L23 109',base,'#762d3d',2);
    } else paint('M-27-13L-4 3L6 34L-20 8L-11 5Z',teal,base);
    paint('M-21-66Q5-86 23-62L24-50L32-41L25-39Q25-20 14-21L-9-26Z',skin,head);
    if(lady) {
      disc(-26,-60,18,'#593735',head,ink);
      paint('M-19-29Q-43-62-17-78Q13-88 25-64Q11-70 4-55L-6-44L-10-28Z','#583432',head);
      line('M-29-39Q-31-79 7-78',head,cream,5);
      disc(-6,-34,3,cream,head,gold);
    } else {
      paint('M-18-28Q-43-56-17-77Q8-87 25-61L8-66L-2-53L-5-31Z','#81786b',head);
      line('M-25-52Q-27-72-6-74M-20-45L-13-60',head,'#d7cdb5',3);
      line('M-8-50L11-50',head);disc(17,-49,7,'none',head,ink);
    }
    line('M10-56Q16-60 21-55',head);
    disc(18,-49,1.9,ink,head);
    const lip=speaks?3*Math.sin(43*t)**2:0;
    line('M15-31Q20 '+(-29+lip)+' 25-32',head,'#803735',1.8);
    const arm=base+rotate(-reach,1,39);
    paint('M-26 3Q-42 6-29 35L-6 63L16 44L-7 6Z',coat,base);
    paint('M-11 43Q-6 31 8 32L56 34L54 50L3 58Q-11 57-11 43Z',coat,arm);
    paint('M49 32L59 32L59 51L49 51Z',cream,arm);
    paint('M59 36L68 30L73 31L69 36L86 35Q91 37 85 40L75 46H59Z',skin,arm);
  }
  actor(true,wife[page]); actor(false,husband[page]);
  if(page===6 && t>.52) {
    const note=room+shift(245,179-56*ease(.52,.9))+rotate(-10);
    paint('M-33-19H33V19H-33Z',cream,note);
    line('M-23-9H21M-23-2H8M-23 6H14',note,ink,1);
  }
  if(page===9) {
    for(let i=0;i<20;i++) {
      const top=room+shift(44+i*20.5,265-41*ease(.64+i*.013,.74+i*.013));
      paint('M-8 0H8V-2H6V-13H-6V-2H-8Z',ink,top);
    }
  }
  return marks;
}
