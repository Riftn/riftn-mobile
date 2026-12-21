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

type Cut = readonly [number,string,string];
const chapters: {slug:string; end:string; shots:Cut[]}[] = [
  {slug:'the-bell-of-alderbrook-a-tale-of-unlikely-allies-clever-gear',end:'ALDERBROOK',shots:[
    [120,'THE BELL','A brass bell swings across the title, its clapper trailing the movement.'],
  ]},
  {slug:'the-bell-of-alderbrook-a-tale-of-unlikely-allies-clever-gear',end:'apart."',shots:[
    [121,'By GIGA','The same rain falls on opposite slopes and runs into the Silverstream.'],
    [122,'Frontispiece Illustration','A tiny green carriage descends at upper left. Late light hits the Golden Chime above the bridge.'],
  ]},
  {slug:'the-bell-of-alderbrook-a-tale-of-unlikely-allies-clever-gear',end:'valleys.',shots:[
    [123,'The Eastbankers','A brass escapement ticks beside crimson wool in the clockmakers’ quarter.'],
    [124,'Maren Lind','Folded drawing paper opens beside a baker’s loaf and an apricot tart.'],
    [125,'The Westbankers','A warming glow travels along the iron in a Westbank forge.'],
    [126,'The Bridge and the Belfry','The mayor’s silver watch keeps time between crimson and russet cloth.'],
    [127,'The Visitors','The folds of a charcoal cloak part to reveal a leather sketchbook.'],
  ]},
  {slug:'the-only-exit-is-execution',end:'Many',shots:[
    [130,'One Road','Several paths branch at the same starting point. Only one continues into the book.'],
  ]},
  {slug:'the-only-exit-is-execution',end:'advice.',shots:[
    [131,'Harvesting Spite','A flywheel gathers speed as the book introduces its mechanical metaphor.'],
    [132,'About This Book','Other paths fade from the diagram as a single mechanism takes the foreground.'],
    [133,'The Only Exit Is Execution\n','The moving diagram stops at a firm boundary, leaving room for the author’s disclaimer.'],
  ]},
  {slug:'the-only-exit-is-execution',end:'rivets.',shots:[
    [134,'Start with','Different routes climb to the same summit.'],
    [135,'This book is not','A doorway closes between the warm landscape and the machinery.'],
    [136,'Suppose you','The journal slides aside as a screen begins scrolling.'],
    [137,'Ask a plain','A circuit links a dial to an output counter.'],
    [138,'The Thesis','Two fuel gauges fall at different rates in the book’s analogy.'],
    [139,'This book lays','A paper record slips inside a closed dossier.'],
    [140,'From there','The instrument panel registers resistance as the mechanism works.'],
    [141,'A Pure Engine','The output gauge rises while a second indicator falls.'],
    [142,'A commercial jet','Turbine blades accelerate and then throttle back.'],
    [143,'The exact same','A wall switch stops the mechanism.'],
    [144,'Every chapter','A cutaway separates into three stages along the line of rivets.'],
  ]},
  {slug:'the-time-machine',end:'Filby’s anecdote collapsed.',shots:[
    [90,'The Time Traveller (for','Grey eyes catch the firelight. Bubbles pass up through the glass beneath a silver lily lamp.'],
    [91,'“You must follow me','The Traveller raises a lean finger. Red-haired Filby leans in to challenge him.'],
    [92,'“I do not mean to ask','A thin line opens into an abstract plane.'],
    [93,'“Nor, having only','An outlined cube appears, then collapses to an instant as Filby hesitates.'],
    [94,'Filby became pensive','Successive positions of the same cube reveal duration.'],
    [95,'“That,” said a very young','The young man keeps missing the lamp while trying to light his cigar.'],
    [96,'“Now, it is very remarkable','The Mayor listens as the Traveller describes the fourth dimension.'],
    [97,'“It is simply this. That Space','The three axes swing into perspective on a flat sheet.'],
    [98,'“I think so,” murmured','The Mayor’s brows knit. His face brightens only for a moment.'],
    [99,'“Well, I do not mind','Four portraits show the same person at eight, fifteen, seventeen and twenty-three.'],
    [100,'“Scientific people,”','A fingertip follows the overnight fall and morning rise in pressure.'],
    [101,'“But,” said the Medical Man','One coal flares in the grate under the Medical Man’s gaze.'],
    [102,'The Time Traveller smiled. “Are','A jump falls back to earth while a balloon keeps rising.'],
    [103,'“And you cannot move','A marker moves steadily from a cradle to a grave.'],
    [104,'“But the great difficulty','Memory briefly sends the marker backwards before it springs to the present.'],
    [105,'“Oh, this,” began Filby','Filby interrupts. The Traveller counters, and Filby shakes his head.'],
    [106,'“Possibly not,” said','Filby laughs at the prospect of a machine. The Traveller holds his gaze.'],
    [107,'“It would be remarkably','An imagined historian stands out among the old banners of Hastings.'],
    [108,'“One might get one’s Greek','An ancient colonnade gives way to an examination paper.'],
    [109,'“Then there is the future','Imaginary savings compound into a stack before the narrator punctures the idea.'],
    [110,'“Of all the wild','The listeners lean forward, demanding a demonstration.'],
    [111,'The Time Traveller smiled round','Hands in his pockets, the Traveller recedes down the passage.'],
    [112,'The Psychologist looked at us','Filby’s anecdote stops abruptly as the Traveller returns.'],
  ]},
  {slug:'pride-and-prejudice',end:'ask him to dinner.',shots:[
    [11,'Mr. Bennet was among','Elizabeth trims her hat. Her father watches before mentioning Bingley.'],
    [12,'“We are not in a way','Elizabeth looks up from the ribbon to remind her mother of the assemblies.'],
    [13,'“I do not believe Mrs. Long','Mrs Bennet dismisses Mrs Long. Her husband quietly agrees.'],
    [14,'Mrs. Bennet deigned','Kitty covers a cough, then turns to ask Lizzy about the ball.'],
    [15,'“To-morrow fortnight.','The days count down to the ball. Mrs Long will return only the day before.'],
    [16,'“Impossible, Mr. Bennet','Mr Bennet offers to make the introduction himself. The sisters stare.'],
    [17,'“What can be the meaning','Mary raises her eyes from her reading but cannot find an answer.'],
    [18,'“While Mary is adjusting','Mrs Bennet waves Bingley away. Her husband finally reveals his visit.'],
    [19,'The astonishment of the ladies','Surprise gives way to delight and then to a show of certainty.'],
    [20,'“Now, Kitty','Mr Bennet gives Kitty leave to cough and steps out of the room.'],
    [21,'“What an excellent father','With the door shut, Lydia draws herself up to her full height.'],
    [22,'The rest of the evening','The family imagines an extra place at dinner.'],
  ]},
  {slug:'frankenstein',end:'R. Walton',shots:[
    [30,'To Mrs. Saville','Walton writes to Margaret from St Petersburgh in December.'],
    [31,'I am already far north','In the street a north wind catches Walton’s scarf and he lifts his face to meet it.'],
    [32,'There, Margaret, the sun','In his imagination the sun skims a polar sea free from ice.'],
    [33,'What may not be expected','A restless compass needle draws Walton’s mind to the secret of magnetism.'],
    [34,'These are my enticements','A child’s little expedition up a river stands for Walton’s excitement.'],
    [35,'But supposing all these','He pictures a shorter route between distant shores.'],
    [36,'These reflections have dispelled','The volumes of Uncle Thomas’s library open into a chart of voyages.'],
    [37,'These visions faded','Walton’s hopes as a poet recede. The sea returns to the centre of his thoughts.'],
    [38,'Six years have passed','Remembering his training aboard a whaler, Walton hauls on the rigging.'],
    [39,'Twice I actually hired','The captain offers him a position aboard the Greenland whaler.'],
    [40,'And now, dear Margaret','He straightens, then hesitates over the burden of sustaining other people’s courage.'],
    [41,'This is the most favourable','Snow rushes past the runners of a Russian sledge.'],
    [42,'I shall depart for the latter','The ship he hopes to hire lifts away from an imagined quay.'],
    [43,'Farewell, my dear','The writer folds the letter for Margaret.'],
  ]},
  {slug:'frankenstein',end:'Robert Walton',shots:[
    [50,'To Mrs. Saville','At Archangel, the newly hired ship rides at anchor beneath late March snowfall.'],
    [51,'But I have one want','Walton looks up at the unoccupied chair opposite him.'],
    [52,'I have no one near me','He recalls his solitary education among the books of voyages.'],
    [53,'At that age I became','Walton compares his schooling with that of boys of fifteen.'],
    [54,'Well, these are useless','The lieutenant comes aboard, determined to advance.'],
    [55,'The master is a person','The master directs the work with a gentle gesture.'],
    [56,'I heard of him first','In Walton’s account, the young woman begs the master to release her from their engagement.'],
    [57,'My generous friend reassured','The master gives his rival the farm and the remaining prize money.'],
    [58,'But the old man decidedly','Refused by her father, the master leaves his country.'],
    [59,'Yet do not suppose','An early thaw loosens the harbour ice. Walton waits for safe conditions.'],
    [60,'I cannot describe to you','The seabird of Walton’s literary allusion flies freely above the sea.'],
    [61,'There is something at work','His imagined voyage leaves the familiar shipping lanes behind.'],
    [62,'But to return to dearer','Walton pictures letters from his sister reaching him across the ocean.'],
  ]},
  {slug:'frankenstein',end:'R.W.',shots:[
    [70,'To Mrs. Saville','The homebound merchantman and Walton’s northbound ship pass in opposite directions.'],
    [71,'I am, however, in good spirits','Sheets of summer ice slip past the crew.'],
    [72,'No incidents have hitherto','The remembered gale heels the vessel before she rights herself.'],
    [73,'Adieu, my dear Margaret','His pen slows as he promises his sister prudence.'],
    [74,'But success shall crown','Walton imagines the stars watching his wake stretch behind him.'],
    [75,'My swelling heart','He breaks off his exuberant thought and finishes the letter.'],
  ]},
  {slug:'the-time-machine',end:'heart of man.',shots:[
    [80,'One cannot choose','The narrator imagines a prehistoric reef. A long neck breaks the water, but the Traveller is nowhere in sight.'],
    [81,'Or did he go forward','Another possibility takes shape as a future city rises in perspective.'],
    [82,'He, I know','The Traveller’s darker view of progress makes the pile of civilisation topple.'],
    [83,'If that is so','Fleeting islands of light interrupt the blankness of the unknown future.'],
    [84,'And I have by me','Light settles on two flattened brown flowers, the surviving evidence of tenderness.'],
  ]},
];

function directedPages(slug:string,paragraphs:string[]) {
  const text = paragraphs.filter(p=>p!==']').join('\n\n');
  for(const chapter of chapters) {
    if (slug!==chapter.slug || !text.startsWith(chapter.shots[0][1]) || !text.endsWith(chapter.end)) continue;
    const offsets = chapter.shots.map(([,anchor])=>text.indexOf(anchor));
    if(offsets.some((pos,i)=>pos<0 || (i>0 && pos<=offsets[i-1]))) continue;
    return chapter.shots.map(([scene, ,description],i)=>({
      scene, description, body:text.slice(offsets[i],offsets[i+1]).trim(),
    }));
  }
  return [];
}

export function edition(slug: string, paragraphs: string[]) {
  const next = directedPages(slug,paragraphs);
  if (next.length) return next;
  if (slug !== 'pride-and-prejudice') return [];
  const text = paragraphs.filter(p => p !== ']').map(p => p.replace('_You_', 'You'));
  const starts = cuts.map(([prefix]) => text.findIndex(p => p.startsWith(prefix)));
  if (starts[0] !== 0 || !text[text.length-1]?.endsWith('visiting and news.') ||
      starts.some((n,i) => i > 0 && n <= starts[i-1])) return [];
  return cuts.map(([,description],i) => ({
    scene:i, description, body: text.slice(starts[i],starts[i+1]).join('\n\n'),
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
  if(page>=130) {
    const carbon='#17191a', ash='#dfdacc', red='#dc4d36', steel='#666962';
    const p=ease(.03,.93);
    paint('M0 0H480V240H0Z',carbon);
    for(let i=0;i<20;i++) line('M0 0v7',shift(50+i*20,216),steel,1);
    function rotor(x:number,y:number,angle:number,r:number) {
      const axle=shift(x,y)+rotate(angle)+scale(r/89);
      disc(0,0,94,carbon,axle,ash);
      for(let j=0;j<16;j++) paint('M11-4Q36-19 76-42L85-19Q43-8 12 4Z',j===0?red:steel,axle+rotate(j*22.5),carbon);
      disc(0,0,16,ash,axle);disc(0,0,7,carbon,axle);
    }
    function dial(x:number,amount:number) {
      disc(x,121,68,carbon,'',ash);
      for(let j=0;j<=12;j++) line('M0-57v9',shift(x,121)+rotate(j*20-120),j>9?red:steel,3);
      line('M0 6V-48',shift(x,121)+rotate(amount*240-120),red,4);
      disc(x,121,7,ash);
    }
    if(page===130||page===134||page===135) {
      for(let i=-2;i<=2;i++) {
        const path='M240 210Q'+(240+i*116)+' 122 '+(240+(page===130?i*80:0))+' 31';
        line(path,'',i===0?red:ash,3);
        const u=page===130&&i!==0?.34*p:p;
        disc(240+2*(1-u)*u*i*116+(page===130?i*80*u*u:0),210-179*u,6,i===0?red:ash);
      }
      if(page===135) {
        const door=shift(-480+480*p,0);
        paint('M0 0H480V240H0Z',carbon,door);
        rotor(240-480*(1-p),120,27*t,81);
        line('M478 0V240',door,red,4);
      }
    } else if(page===131||page===142||page===143) {
      const off=page===143;
      rotor(off?165:240,118,off?320*ease(0,.63):page===142?930*p:480*t*t,91);
      if(off) {
        paint('M310 49H406V187H310Z',steel);
        disc(358,118,18,carbon);
        const lever=shift(358,118)+rotate(134*ease(.41,.59));
        line('M0 0V-48',lever,ash,8);
        disc(0,-50,13,red,lever);
      }
      if(page===142) for(let j=0;j<6;j++) line('M0 0h63',shift(342+53*Math.sin(16*t+j),67+18*j),steel,2);
    } else if(page===132) {
      for(const side of [-1,1]) for(let i=0;i<4;i++) line('M0 0L91 87L0 164',shift(62+side*264*p+267*(side+1)/2,34)+scale(-side,1)+shift(i*12,0),ash);
      rotor(240,118,144*p,12+73*p);
    } else if(page===133) {
      for(let i=0;i<4;i++) line('M0 0H116',shift(30+137*ease(0,.51),67+32*i),ash,6);
      line('M305 34V203','',red,9);
    } else if(page===136) {
      const book=shift(186-92*p,116)+rotate(-11*p);
      paint('M-65-84H65V84H-65Z',ash,book);
      for(let j=0;j<8;j++) line('M-41 0H38',book+shift(0,j*15-58),steel);
      const phone=shift(541-216*p,112);
      paint('M-54-88H54V88H-54Z',carbon,phone,ash,4);
      for(let j=0;j<4;j++) line('M-39 0H39',phone+shift(0,59-(j*34+t*175)%137),j===1?red:steel,22);
    } else if(page===137) {
      dial(130,p);line('M198 121H247V66H352','',ash,2);
      for(let i=0;i<6*p;i++) line('M0 0V55',shift(276+18*i,98),red,12);
    } else if(page===138||page===141) {
      dial(145,page===138?1-p:p);dial(333,page===138?1-.22*p:1-p);
    } else if(page===139) {
      paint('M90 73H208L226 95H381V212H90Z',steel);
      const file=shift(94+39*p,11+84*p);
      paint('M0 0H185V107H0Z',ash,file);
      for(let j=0;j<4;j++) line('M14 0H165',file+shift(0,24+j*18),carbon,4);
      paint('M90 212L73 111H358L381 212Z',red);
    } else if(page===140) {
      rotor(125,124,80*p+4*Math.sin(39*t),68);
      dial(344,.56+.21*Math.sin(23*t));line('M193 119H274','',steel,13);
    } else if(page===144) {
      for(const side of [-1,0,1]) {
        const panel=shift(190+side*(12+129*p),51);
        paint('M0 0H100V134H0Z',side===0?red:steel,panel);
        for(const x of [10,90]) for(const y of [10,124]) disc(x,y,4,ash,panel);
        for(let i=0;i<side+2;i++) line('M21 0H79',panel+shift(0,44+17*i),carbon,6);
      }
    }
    return marks;
  }
  if(page>=120) {
    const amber='#e7a545', pine='#345245', slate='#445369', stone='#999083';
    const p=ease(.02,.95);
    const bell=(tr:string,angle:number)=>{
      disc(0,36,6,amber,tr+rotate(-angle*.72),ink);
      paint('M-28 33Q-18 25-18 7Q-15-16 0-15Q18-14 18 7Q18 25 28 33Z',amber,tr+rotate(angle,0,-15));
      line('M-21 27H21M-8-7Q-14 8-11 17',tr+rotate(angle,0,-15),cream,2);
    };
    const wheel=(tr:string)=>{
      disc(0,0,56,amber,tr,ink);disc(0,0,44,creamPaper,tr,ink);
      for(let i=0;i<12;i++){
        const tooth=tr+rotate(30*i);
        paint('M-7-55V-64H7V-55Z',amber,tooth);
        line('M0 0V-44',tooth,gold,5);
      }
      disc(0,0,11,ink,tr);
    };
    if(page===120) {
      paint('M88 240V52L240 3L392 52V240H354V71H126V240Z',pine);
      bell(shift(240,99)+scale(2.6),20*Math.sin(17*t)*(1-t));
      line('M110 57H370','',ink,8);
    } else if(page===121||page===122) {
      disc(352,41,33,amber);
      paint('M0 22L67 6L157 53L215 18L280 69L373 19L480 55V240H0Z','#87958a');
      paint('M0 44L169 77L228 130L312 87L480 40V240H0Z','#a0a168');
      paint('M0 157Q136 139 211 189L309 166L480 100V241H0Z','#b88b50');
      paint('M257 65Q148 102 242 123Q312 150 168 197L94 241H364Q219 215 279 175Q341 126 237 112Q189 100 257 65Z','#779c9f');
      line('M0 32L94 40L28 60L161 81L90 99','',cream,5);
      if(page===121) {
        for(let i=0;i<66;i++) line('M0 0l-7 12',shift(i*97%480,(i*47+205*t)%240),cream,1);
        for(let j=0;j<6;j++) disc(235+j*7,122+j*9,2+9*((t+j*.2)%1), 'none',scale(1,1),cream);
      } else {
        const coach=shift(23+60*p,34+6*p);
        paint('M-5-6H6V0H-5Z',pine,coach);
        disc(-4,1,2,ink,coach);disc(4,1,2,ink,coach);
        for(let i=0;i<6;i++) {
          const east=i>=3;
          const house=shift(east?335+(i-3)*48:6+i*45,93+(i%3)*16);
          paint('M0 32V0L19-21L39 0V32Z',east?cream:'#94523e',house);
          paint('M-5 0L19-24L43 0Z',slate,house);
          if(east) {
            line('M0 0L39 31M39 0L0 31M20-18V32',house,ink,2);
            paint('M0 8H40L45 18H-4Z',i%2?rose:amber,house);
            disc(39,-5,7,cream,house,ink);line('M39-10V-5L43-2',house);
          } else paint('M3-6V-31H12V-9Z',rose,house);
        }
        for(const x of [26,54,93]) {
          line('M0 0V29',shift(x,185),ink,4);disc(x,183,21,pine);
          for(let j=0;j<5;j++) disc(x-13+6*j,179+j*7%16,3,'#ea6345');
        }
        paint('M97 127H383V173H97Z',stone);
        for(let j=0;j<7;j++){
          const arch=shift(102+40*j,173);
          paint('M0 0V-13A15 15 0 0 1 30-13V0Z',j<2||j>4?'#625048':'#55777f',arch);
          for(let k=0;k<4;k++) line('M0 0l5-6',arch+shift(3+k*6,-31),slate,.75);
        }
        paint('M196 126V99H251V126ZM244 126V47H276V126Z',creamPaper);
        paint('M188 99L221 79L254 99ZM237 47L260 14L282 47Z',slate);
        paint('M248 80V58Q260 45 272 58V80Z',ink);
        bell(shift(260,62)+scale(.41),0);
        line('M240 126V139','',cream,2);
        line('M0 0L6 10',shift(253+12*p,59),cream,2);
      }
    } else if(page===123) {
      paint('M265 0H480V240H265Z','#903348');
      for(let i=0;i<23;i++) line('M0 0l53 240',shift(263+9*i,0),'#bf6568',1);
      wheel(shift(169,115)+rotate(Math.floor(t*9)*10));
      line('M100 53L149 28L215 49',rotate(8*Math.sin(t*56),149,28),ink,8);
    } else if(page===124) {
      paint('M20 144Q9 56 111 68Q178 70 174 144Z',gold);
      for(let i=0;i<4;i++) line('M0 0l20 32',shift(54+23*i,81),cream,4);
      disc(161,167,42,amber,'',ink);
      for(let j=0;j<7;j++) disc(0,-21,10,rose,shift(161,167)+rotate(j*52));
      paint('M279 38H382V203H279Z',cream);
      paint('M0 0H94V165H0Z',cream,shift(279,38)+scale(1-2*p,1));
      line('M281 47V197','',gold);
    } else if(page===125) {
      paint('M0 0H480V240H0Z',ink);
      paint('M94 118H360L301 160L314 206H164L179 160Z',slate);
      line('M23 104H419','',stone,16);line('M419 104H'+(411-276*p),'',amber,14);
      for(let i=0;i<12;i++) disc(397-95*t+i*6,93-(i*17+128*t)%81,1.8,amber);
    } else if(page===126) {
      paint('M0 0H240V240H0Z',rose);paint('M240 0H480V240H240Z','#99532d');
      disc(240,119,94,'#bcc7cd','',ink);disc(240,119,79,cream,'',ink);
      for(let i=0;i<12;i++) line('M240 45V54',rotate(i*30,240,119));
      line('M240 66V119L284 141','',ink,5);
      line('M240 119V51',rotate(Math.floor(t*5)*6,240,119),rose,2);
    } else {
      paint('M111 41H364V213H111Z','#744435');
      paint('M122 28H371V194H122Z','#ab734a');
      line('M164 32V191M139 55H353V173H139Z','',cream);
      for(const side of [-1,1]) paint('M0 0H265L224 240H0Z','#343837',shift(side===1?-178*p:480+178*p,0)+scale(side,1));
    }
    return marks;
  }
  if(page>=80) {
    // Wells, cut paper with squared architectural contours and two dried flowers.
    const soot='#16182b', amber='#e5a152', cyan='#6da8a4', wine='#9c4346';
    paint('M0 0H480V240H0Z',soot,'','none');
    if(page>=90) {
      const p=ease(.07,.92);
      const a=beat(0,.5), b=beat(.5,1);
      const host=(x:number,y:number,n:number,kind:'traveller'|'filby'|'mayor'|'doctor'|'young',size=1)=>{
        const figure=shift(x,y)+scale(size,Math.abs(size));
        const head=figure+rotate(n);
        paint('M-65 115L-44 17L-8-4L25 7L59 115Z',kind==='filby'?wine:'#344158',figure);
        paint('M-20 1L12 3L24 40Z',cream,figure);
        paint('M2 12L19 6L20 21L2 15L-11 20L-12 5Z',soot,figure);
        paint('M-28-67L17-69L24-39L35-24L25-21L18-3L-9-5L-28-28Z',kind==='traveller'?'#f4b198':'#ecca9c',head);
        paint('M-24-11L-42-49L-28-78L0-85L30-65L2-61L-10-40L-21-46Z',kind==='filby'?'#ce502c':kind==='mayor'?'#938567':soot,head);
        disc(14,-38,4,kind==='traveller'?'#858f9b':soot,head);
        disc(15,-40,1.4,cream,head);
        line('M4-47L21-46',head+rotate(kind==='mayor'?18*a:0,11,-46),soot,3);
        line('M8-14L22-13',head,soot,2);
        if(kind==='mayor'||kind==='doctor') paint('M3-20Q12-28 29-20L27-15L14-18L5-15Z',slateGrey,head);
      };
      const slateGrey='#5e5656';
      const cube=(tr:string)=>{
        paint('M0 0H82V82H0Z','#214555',tr,cyan,2);
        paint('M0 0L42-32H124L82 0Z','#a35c41',tr,amber,2);
        paint('M82 0L124-32V50L82 82Z','#392f49',tr,cream,2);
      };
      const lamp=shift(108,96);
      if(page===90||page===95) {
        disc(108,80,54,'#532c3b');
        line('M108 87V201M66 202H150','',cyan,6);
        paint('M0 16Q-23 4-36-35L-11-18L0-47L13-15L40-32Q27 5 0 16Z','#d4e5e3',lamp);
        disc(108,78,13+2*Math.sin(13*t),amber);
        host(350,132,page===90?-7*a:13*a,page===90?'traveller':'young',-1.18);
        if(page===90) {
          line('M170 125L188 177H216L235 125ZM202 177V216M181 216H222','',cream,2);
          for(let j=0;j<7;j++) disc(191+j*7%25,173-(j*13+86*t)%43,2,amber);
        } else {
          line('M310 115L134 83',rotate(6+9*Math.sin(23*t),310,115),'#a57348',9);
        }
      } else if([91,96,98,105,106,110,112].includes(page)) {
        const mayor=page===96||page===98;
        if(page===98) disc(328,83,44+49*beat(.52,.92),amber);
        if(page!==98) host(page===112?-80+195*ease(.62,.95):103+26*(page===110?p:0),140,page===105?-12*b:7*a,'traveller');
        host(363-(page===110?50*p:0),142+(page===106?7*Math.sin(32*t):0),
          page===105?9*Math.sin(22*t)*b:page===112?14-24*ease(.67,.84):page===98?16*a-13*b:page===96?12*b:page===106?-20*p:14*a,
          mayor?'mayor':'filby',-1);
        if(page===91) {
          const hand=shift(150,198)+rotate(-54*p);
          line('M0 0H66',hand,cyan,24);line('M60 0H83L110-5',hand,cream,7);
        }
        if(page===110) host(248,179,-12*p,'young',.83);
      } else if(page===92) {
        paint('M0 0H246L307-85H62Z',cyan,shift(77,121+42*p)+scale(1,.01+p),amber,2);
      } else if(page===93) {
        host(337,144,14*b,'filby',-1);
        cube(shift(80+56*p,99)+scale(1-.99*ease(.48,.8)));
      } else if(page===94) {
        for(let i=0;i<5;i++) if(t>=i*.16) cube(shift(28+77*i,137-i*16)+scale(.78));
      } else if(page===97) {
        paint('M34 22H446V218H34Z',creamPaper);
        for(const [angle,color] of [[-90,wine],[0,soot],[142,teal]] as const)
          line('M0 0H104L93-6M104 0L93 6',shift(218,139)+rotate(angle*p),color,4);
        if(t>.55) cube(shift(208,93)+scale(.83*ease(.55,.93)+.01));
      } else if(page===99) {
        for(let i=0;i<4;i++) {
          const x=21+112*i,y=50+238*(1-ease(i*.17,.42+i*.17));
          paint('M0 0H99V137H0Z',cyan,shift(x,y),amber,4);
          host(x+51,y+73,0,'young',.41+.048*i);
          for(let j=0;j<[8,15,17,23][i];j++) line('M0 0V6',shift(x+5+3.8*j,y+148),cream,1);
        }
      } else if(page===100) {
        paint('M40 26H440V210H40Z',creamPaper);
        for(let i=0;i<8;i++) line('M59 0H420',shift(0,51+19*i),gold,1);
        line('M65 70L194 169L312 87L420 59','',wine,4);
        const point=shift(65+355*p,p<129/355?70+355*p*99/129:p<247/355?169-(355*p-129)*82/118:87-(355*p-247)*28/108);
        paint('M0 0Q-7-7-15 0L-37 51L-77 108H-8L13 43L3 25Z','#e7a178',point);
      } else if(page===101) {
        host(99,128,18*p,'doctor');
        for(let i=0;i<8;i++) disc(248+24*i,167+i%3*13,23,i===4?amber:wine);
        paint('M-27 0Q-30-25-3-88Q-9-34 18-51L29 0Z',amber,shift(340,165)+scale(1,.7+.26*Math.sin(18*t)));
        for(let i=0;i<7;i++) line('M0 0V61',shift(236+31*i,144),soot,6);
      } else if(page===102) {
        line('M0 199H480','',cyan,3);
        const leap=shift(140,167-59*beat(.15,.55));
        disc(0,-29,11,cream,leap);line('M0-20V11M-15 28L0 11L16 28M-18-22L0-9L18-22',leap,cream,5);
        const air=shift(323,121-79*p);
        disc(0,0,40,wine,air);
        line('M-30 27L-9 64H9L30 27',air,amber,2);
        paint('M-13 59H13V75H-13Z',amber,air);
      } else if(page===103||page===104) {
        line('M62 149H414','',cyan,3);
        paint('M28 103H96Q62 167 28 103Z',amber);
        paint('M393 137V88Q413 63 433 88V137Z',cyan);
        disc(62+356*(page===103?p:.79-.54*beat(.18,.83)),149,10,cream);
      } else if(page===107) {
        for(let j=0;j<7;j++){
          const banner=shift(39+66*j,56+j%3*20);
          line('M0 0V145',banner,cyan,3);
          paint('M0 0L56 6L43 22L55 41H0Z',j%2?wine:amber,banner+scale(.84+.13*Math.sin(12*t+j),1));
        }
        host(240,166,-14*a,'young',.72);
      } else if(page===108) {
        for(let i=0;i<6;i++) line('M0 52V203',shift(69+68*i,0),cream,29);
        paint('M28 53L239 6L449 53Z',amber);
        const sheet=shift(92,246-220*p);
        paint('M0 0H300V188H0Z',creamPaper,sheet);
        for(let j=0;j<6;j++) line('M35 0H264',sheet+shift(0,36+21*j),soot,2);
      } else if(page===109) {
        for(let i=0;i<18;i++) if(t>i*.033) disc(235+(i%2?1:-1)*i*20*ease(.69,1),203-10*i*(1-ease(.68,1)),28,amber,shift(0,0)+scale(1,1),soot);
      } else if(page===111) {
        for(const side of [-1,1]) for(let i=0;i<5;i++) line('M0 0V230',shift(240+side*(52+40*i),6),cyan,2);
        line('M0 240L200 127H280L480 240','',amber,3);
        const walk=shift(233+6*Math.sin(23*t),133-17*p)+scale(1.09-.78*p);
        disc(0,-68,22,soot,walk,amber);
        paint('M-38-37L0-51L38-37L29 19L23 14L21 60H-23L-26 14L-33 20Z','#3c4259',walk,amber);
        for(const side of [-1,1]) line('M0 0V34H9',walk+shift(side*12,56)+rotate(14*side*Math.sin(19*t)),cyan,9);
      }
      return marks;
    }
    if(page===80) {
      disc(336,98,68,amber);
      paint('M0 125Q140 100 252 126T480 115V240H0Z','#244956');
      const neck=shift(72+116*t,180-85*beat(0,1));
      paint('M-65 41Q-29 1 4 22Q29 33 32-19Q33-85 76-77L96-64L86-57L70-61Q50-66 53-22Q62 71-32 89Z',soot,neck);
      disc(77,-69,2,amber,neck);
      for(let i=0;i<6;i++) line('M-30 0q25-9 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0',shift(-18*t,143+14*i),cyan,2);
      for(const x of [18,63,409,450]) line('M0 0L-8-35L-25-47M-8-35L6-54V-74M6-54L26-61',shift(x,246),wine,9);
    } else if(page===81 || page===82) {
      const falling=page===82;
      for(let i=0;i<11;i++) {
        const h=46+(i*59)%124, p=ease(.03*i,.6+.035*i);
        const block=shift(17+41*i,208+(falling?27*p:h*(1-p)))+rotate(falling?(i%2?70:-65)*p:0)+scale(1,h/100);
        paint('M0 0V-93L24-103L37-94V0Z',i%2?wine:cyan,block,soot);
        paint('M24-103L37-94V0H24Z','#323350',block,soot);
        for(let j=1;j<7;j++) line('M5 0H19',block+shift(0,-13*j),amber,3);
      }
      paint('M0 208H480V240H0Z',soot);
      if(!falling) line('M0 199Q240 82 480 199',shift(0,36*(1-ease(.55,1))),amber,5);
    } else if(page===83) {
      for(let i=0;i<7;i++) {
        const light=shift(42+i*65,48+i*53%144)+scale(.02+beat(.1*i,.1*i+.35));
        disc(0,0,27,'#433147',light);disc(0,0,14,wine,light);disc(0,0,4,amber,light);
      }
    } else {
      const paper=shift(242,119)+rotate(-6)+scale(.86+.14*ease(0,1));
      paint('M-170-93H170V93H-170Z','#dbbe8c',paper);
      line('M0-93V93',paper,'#977849',2);
      for(const side of [-1,1]) {
        const stem=paper+shift(38*side,72)+rotate(side*18);
        line('M0 0Q-10-49 0-113',stem,'#664729',3);
        paint('M-4-42Q-36-48-33-76Q-8-66-4-42Z','#856233',stem);
        for(let j=0;j<5;j++) paint('M0 0Q-19-11-9-24L-4-21L3-33Q16-18 0 0Z',j%2?'#9b6937':'#794527',stem+shift(0,-113)+rotate(j*72+side*7),'#573522',1);
        disc(0,-113,6,'#51321f',stem);
      }
      paint('M0 0H420L340 240H0Z','#16182b',shift(-435*ease(0,.84),0),'none');
    }
    return marks;
  }
  if(page>=30) {
    // Walton's letters, in cold blue wash with ochre reserved for fire and sunlight.
    const deep='#102b40', slate='#365e73', frost='#c5e1dc', snow='#f3efdb', sun='#e9aa56';
    const sea=(high=117)=>{
      paint('M0 0H480V240H0Z',frost,'','none');
      paint('M0 0H480V150H0Z',slate,shift(0,high),'none');
      for(let i=0;i<24;i++) line('M0 0q21-5 42 0t42 0',shift(((i*97+60*(1-t))%580)-90,high+5+i*19%108),frost,1);
    };
    function vessel(tr:string,furled=false) {
      paint('M-86 0L83-7L58 17H-61Z',deep,tr);
      line('M-68 5L65 1',tr,sun,2);
      line('M-47 1V-64M-4 0V-92M43-4V-70M-73-1L-4-90L69-5L102-22',tr,deep,2);
      for(const x of [-47,-4,43]) {
        const mast=tr+shift(x,x===-4?-78:-58);
        line('M-21 0H20M-21 24H20',mast,deep);
        for(const y of [0,24]) paint(furled?'M-19 0H19L15 5H-17Z':'M-18 0H17Q26 10 18 21Q-4 15-20 21Q-12 11-18 0Z',snow,mast+shift(0,y),deep,1);
      }
      paint('M-4-91L-36-87L-4-82Z',rose,tr);
    }
    function walton(tr:string,angle:number) {
      paint('M-61 88L-45 12Q-31-8-9-5L26 7L59 88Z',deep,tr);
      const head=tr+rotate(angle,0,0);
      paint('M-27-48Q-18-80 17-57L20-34L32-20L22-18Q22 1-3-3L-23-14Z','#dfa982',head);
      paint('M-20-10Q-49-47-21-66Q5-83 26-55L0-46L-6-27Z','#342e33',head);
      line('M3-38L16-41M13-11L21-10',head);
      disc(13,-34,2,deep,head);
      paint('M-45-4Q-4 15 28-5L37 17Q-5 36-49 12Z',rose,tr);
      line('M-13 31L-8 86',tr,frost);
      for(const y of [37,55,73]) disc(3,y,3,sun,tr);
    }
    function writing(tr:string) {
      paint('M-99-57H99V57H-99Z',snow,tr);
      for(let i=0;i<6;i++) line('M-76 0q12-7 26 0t27 0t27 0t27 0t27 0',tr+shift(0,-36+i*12),slate,1);
    }
    function books(tr:string) {
      for(let i=0;i<9;i++){
        const spine=tr+shift(22*i,0)+scale(1,.75+i%3*.12);
        paint('M0 0V-92H21V0Z',[slate,deep,rose][i%3],spine);
        line('M3-82H18M3-15H18M7-67H14',spine,sun,3);
      }
    }
    const p=ease(.06,.91);
    sea();
    switch(page) {
      case 30: case 73: case 75: {
        paint('M0 0H480V240H0Z',deep);
        const paper=shift(225,126)+rotate(-8)+scale(1.7);
        writing(paper);
        const q=page===30?p:page===73?ease(.25,.97):ease(0,.46);
        const nib=paper+shift(-65+91*q,39+2*Math.sin(50*q)-(page===75?38*ease(.5,.91):0));
        line('M-66 38q12-7 24 0t24 0t24 0t20 0',paper+shift(-66,0)+scale(.01+q,1)+shift(66,0),deep,1);
        paint('M0 0Q13-65 75-90Q65-35 19-17Z',frost,nib);
        line('M0 0L64-80',nib,slate);
        if(page===30) {disc(65,49,26,sun);disc(56,42,19,deep);}
        if(page===73) line('M60 217H420',shift(0,-5*beat(.2,.8)),sun,2);
        break;
      }
      case 31:
        for(let i=0;i<6;i++) {
          const wall=shift(i*98-85*t,0);
          paint('M0 207V78L39 47L98 78V207Z',slate,wall);
          line('M15 110H31M54 110H70M15 167H31M54 167H70',wall,snow,24);
        }
        paint('M0 208H480V240H0Z',snow);
        paint('M0 0Q-50 30-120 6L-128 24Q-43 50 0 12Z',rose,shift(211,144)+rotate(9+7*Math.sin(t*13)));
        walton(shift(243,145+3*Math.sin(t*18)),-14*p);
        for(let i=0;i<10;i++) line('M0 0l44-6',shift((i*69+580*(1-t))%560-50,22+i*21),snow,1);
        break;
      case 32:
        disc(50+380*t,106-8*Math.sin(t*Math.PI),40,sun);
        for(let i=0;i<11;i++) line('M-29 0H29',shift(50+380*t+5*Math.sin(i),137+8*i)+scale(1-i*.07,1),sun,3);
        vessel(shift(126+55*t,165)+scale(.57));
        break;
      case 33:
        disc(240,120,110,deep);disc(240,120,95,snow);
        for(let j=0;j<48;j++) line('M240 29v9',rotate(j*7.5,240,120),slate,j%4?1:3);
        paint('M0-80L11 0L0 80L-11 0Z',rose,shift(240,120)+rotate(85*(1-p)*Math.cos(14*t)));
        disc(240,120,6,sun);
        break;
      case 34: {
        paint('M0 0Q354 89 0 240ZM480 0Q129 102 480 240Z','#658374');
        const skiff=shift(228+27*Math.sin(5*t),187-111*p)+scale(1-.56*p);
        paint('M-49 0H49L27 17H-32Z',deep,skiff);
        for(const x of [-20,14]) {disc(x,-18,8,ink,skiff);line('M0-13V1',skiff+shift(x,0),rose,12);}
        line('M0-12L56 18',skiff+rotate(26*Math.sin(19*t)),sun,4);
        break;
      }
      case 35: case 61: {
        paint('M0 0H480V240H0Z',slate);
        paint('M0 75L92 48L164 99L152 173L217 240H0ZM480 14L361 51L309 96L347 162L272 240H480Z',creamPaper);
        const path=(u:number)=>shift(82+310*u,page===35?103-81*Math.sin(Math.PI*u):167-110*u+24*Math.sin(6*u));
        for(let i=0;i<42*p;i++) disc(0,0,2,sun,path(i/42));
        vessel(path(p)+scale(.31));break;
      }
      case 36: case 52: case 53:
        paint('M0 0H480V240H0Z',deep);
        books(shift(33,113));books(shift(244,113));
        line('M0 116H480', '',sun,5);
        if(page===36) {
          writing(shift(236,186)+scale(.2+p,.2+.8*p));vessel(shift(235,185)+scale(.6*p+.01));
        } else if(page===52) walton(shift(175+68*p,166)+scale(.82),15*p);
        else {
          for(let i=0;i<5;i++) writing(shift(157,205-i*12*p)+scale(.65,.16));
          walton(shift(326,170),24*beat(.2,.94));
        }
        break;
      case 37:
        writing(shift(230-362*p,115)+rotate(-18*p));vessel(shift(599-334*p,171));break;
      case 38: {
        const rope=shift(251,91+44*beat(.06,.81));
        walton(shift(185,151),-13);
        line('M251 0V234M305 0L430 211','',deep,5);
        line('M176 185L209 199L251 92',shift(0,36*beat(.06,.81)),deep,23);
        disc(0,0,12,'#dfa982',rope);break;
      }
      case 39: case 54: case 55: {
        paint('M0 184H480V240H0Z','#70513a');
        line('M33 0V184M394 0V184M0 121H480','',deep,7);
        if(page!==55) walton(shift(126,115)+scale(.87),page===39?-9*p:0);
        const man=shift(page===54?454-159*p:313,121)+scale(-1,1);
        paint('M-42 68L-25-9H21L37 68Z',page===55?teal:slate,man);
        disc(0,-29,22,'#bb876e',man);
        paint('M-36-45L-12-66L33-49L29-42H-33Z',deep,man);
        line('M0 0L70 19',man+rotate(page===55?-33*p:page===39?-27*beat(0,1):40),slate,14);
        if(page===55) for(let j=0;j<3;j++) disc(94+j*49,160-9*beat(.12*j,.6+j*.11),18,deep);
        break;
      }
      case 40:case 51:
        paint('M0 0H480V240H0Z',deep);
        paint('M29 24H209V196H29Z',slate);
        disc(136,73,36,snow);
        walton(shift(155,132),page===40?21-34*beat(.02,.85):-9+23*p);
        if(page===51) line('M320 202V150H412V82Q392 62 367 82V147M409 145V205','',sun,8);
        paint('M0 200H480V240H0Z','#75483a');writing(shift(page===51?252:201,203)+scale(.72,.15));
        break;
      case 41:
        paint('M0 85Q240 154 480 71V240H0Z',snow);
        for(let j=0;j<6;j++) line('M0 0H98',shift((j*111+600*(1-t))%610-110,132+j*20),slate,2);
        paint('M0 0Q15 35 103 20L144-24L137 32H0Z',rose,shift(145,140));
        line('M112 182H300Q335 179 332 152M161 158V182M268 158V182','',deep,5);
        line('M284 143L510 109','',deep,2);break;
      case 42:case 50:case 59:
        paint('M0 123V53L67 14L134 53V123H193V159H0Z',deep);
        vessel(shift(244+(page===42?122*p:0),144+3*Math.sin(7*t))+rotate(2*Math.sin(7*t))+scale(1.15),page!==42);
        if(page===50) for(let i=0;i<60;i++) disc((i*97+35*t)%480,(i*73+144*t)%240,2,snow);
        if(page===59) for(const side of [-1,1]) paint('M0 181L244 168L221 191L251 209L213 240H0Z',snow,shift(side===1?-82*p:480+82*p,0)+scale(side,1));
        break;
      case 43: case 62:
        writing(shift(239,120)+scale(1.5,1.5-(page===43 ? .5*p : 0)));
        if(page===43) paint('M-148 0L0 72L148 0Z',creamPaper,shift(239,62)+scale(1,2*p-1));
        else for(let j=0;j<3;j++) {
          const letter=shift(-92+654*ease(j*.19,.62+j*.19),178-j*47);
          paint('M-50-26H50V26H-50Z',cream,letter);line('M-50-26L0 9L50-26',letter);
        }
        break;
      case 56: case 57: case 58: {
        paint('M0 0H480V240H0Z','#e7caaa');
        paint('M121 150V80L215 29L301 80V150Z',snow);
        paint('M200 150V94H237V150Z',teal);
        if(page===57) {
          for(let i=0;i<6;i++) disc(160+i*16+116*p,196-48*beat(.08,.92),14,sun,'',ink);
          line('M78 188H155M319 188H418','',slate,20);
        } else {
          const man=shift(318+(page===58?205*p:0),115);
          disc(0,-29,22,'#bb876e',man);
          paint('M-40 103L-25-9H21L37 103Z',teal,man);
          paint('M-36-45L-12-66L33-49L29-42H-33Z',deep,man);
          if(page===56) {
            const lady=shift(166,112+56*p)+rotate(22*p);
            disc(0,-20,18,'#bb876e',lady);paint('M-12 0H12L32 83H-43Z',rose,lady);
            line('M0 9L77-15',lady,rose,12);
          } else {disc(144,102,22,deep);line('M144 124V212M102 142L189 164M106 165L185 140','',deep,16);}
        }
        break;
      }
      case 60:
        vessel(shift(165,156)+scale(.72));
        line('M-62 0Q-18-13 0 0Q18-13 62 0',shift(62+364*p,62+16*Math.sin(5*t))+scale(1,.9*Math.cos(21*t)),snow,6);
        break;
      case 70:
        vessel(shift(423-362*p,134)+scale(-.85,.85));vessel(shift(62+312*p,194));break;
      case 71:
        vessel(shift(244,152)+scale(1.6));
        for(let i=0;i<4;i++) paint('M0 0L48-11L108-4L75 13L20 9Z',snow,shift(i*176-221*p,186+i%2*34));
        break;
      case 72:
        vessel(shift(248,148+16*Math.sin(8*t))+rotate(27*beat(0,.73)-8*beat(.68,1)));
        for(let i=0;i<3;i++) paint('M-80 0q30-42 70 0t70 0t70 0t70 0t70 0t70 0t70 0t70 0t70 0v100H-80Z',slate,shift(-50*p,174+i*29),snow,2);
        break;
      case 74:
        paint('M0 0H480V124H0Z',deep);
        for(let i=0;i<40;i++) disc(i*73%480,8+i*41%102,1+Math.sin(i+12*t)*.7,snow);
        line('M120 239L241 137L350 239','',frost,2);
        vessel(shift(240,184-52*p)+scale(1.08-.64*p));break;
    }
    return marks;
  }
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
  if(page>=11) {
    // The following evening. Keep both parents on their established sides.
    paint('M174 24H306V138H174Z','#383851',room);
    disc(260,59,19,cream,room);
    line('M240 21V139M174 78H306M207 21V139M273 21V139',room,cream,3);
    const girls = {
      Jane:['#77958e','#955d3b',1.02],
      Lizzy:['#496982','#493333',1],
      Mary:['#725773','#392c32',.97],
      Kitty:['#bf815e','#7c4c36',.94],
      Lydia:['#94475e','#623629',1.09],
    } as const;
    function sister(name:keyof typeof girls,x:number,y:number,direction:number,nod:number,size=.82) {
      const [dress,hair,height]=girls[name];
      const tr=room+shift(x,y)+scale(direction*size,size*height);
      paint('M-42 102L-24 8Q0-9 24 8L44 102Z',dress,tr);
      line('M-27 30H27',tr,cream,5);
      const face=tr+rotate(nod);
      disc(-21,-47,13,hair,face,ink);
      paint('M-21-46Q5-72 19-38L26-26L20-24Q17-8 7-8L6 4Q0 14-10 5V-12Z','#f0be91',face);
      paint('M-16-13Q-40-53-5-60Q12-61 20-40Q-1-52-16-13Z',hair,face);
      line('M-25-30Q-21-63 7-53',face,dress,4);
      disc(12,-31,2,ink,face);
      line('M9-37L16-36M12-17H18',face);
      if(name==='Mary') disc(13,-31,6,'none',face,ink);
      if(name==='Lydia') paint('M-22-47L-43-56L-41-34L-20-45L-11-63Z',rose,face);
      return tr;
    }
    function hat(tr:string) {
      paint('M-66 0Q-48-7-32-7L-29-39Q0-51 29-39L32-7Q48-7 66 0Q0 20-66 0Z','#e7ba6b',tr);
      line('M-31-15Q0-9 31-15',tr,teal,7);
      paint('M20-15L1-27L3-6L21-14L42-1L44-27Z',teal,tr);
    }
    switch(page) {
      case 11:{
        actor(false,[12*a,26*b,t>.65?1:0,3*b]);
        sister('Lizzy',134,136,1,18-27*b,1.15);
        hat(room+shift(203,203)+rotate(-8*a));
        line('M123 193Q157 171 217 184',room,teal,4);
        disc(131+77*ease(.03,.46),188-13*a,8,'#f0be91',room);
        break;
      }
      case 12:
        actor(true,[9*a,35*a,t<.4?1:0,5*a]);
        sister('Lizzy',308,130,-1,16-26*ease(.29,.64),1.25);
        hat(room+shift(255,195+21*b)+rotate(9*b));
        line('M316 161L278 156L242 158',room+rotate(33*b,316,161),'#496982',13);
        break;
      case 13:
        actor(true,[8*Math.sin(17*t)*a,52*a,t<.47?1:0,-3*a]);
        actor(false,[13*b,12*b,t>.58?1:0,1]);break;
      case 14:{
        actor(true,[-11*a,41*a,t<.39?1:0,6*a]);
        const cough=beat(.04,.21)+beat(.26,.41);
        const girl=sister('Kitty',235,157,1,25*cough-8*b,1.07);
        line('M-11 38L29 37L24-14',girl+rotate(23*(1-cough),-11,38),'#bf815e',14);
        disc(24,-14,8,'#efb789',girl+rotate(23*(1-cough),-11,38));
        sister('Lizzy',375,150,-1,8*b,1.1);break;
      }
      case 15:
        actor(true,[11*b,27*b,t>.35?1:0,2]);
        paint('M190 61H420V188H190Z',cream,room);
        for(let i=0;i<15;i++) {
          const day=room+shift(212+41*(i%5),86+36*Math.floor(i/5));
          disc(0,0,12,i===14?gold:creamPaper,day,ink);
          if(t>(i+1)/19) line('M-8 7L8-7',day,i===13?rose:teal,3);
        }break;
      case 16:
        actor(false,[-5*a,38*a,t<.58?1:0,7*a]);
        (['Jane','Lizzy','Mary','Kitty','Lydia'] as const).forEach((name,i)=>{
          sister(name,41+i*57,175,1,15-27*ease(.42+i*.06,.66+i*.06),.83);
        });break;
      case 17:
        actor(false,[10*a,14*a,t<.47?1:0,3]);
        sister('Mary',141,137,1,19-24*ease(.31,.53)+19*ease(.76,1),1.21);
        paint('M86 147L161 172L220 141V201L161 224L86 209Z',cream,room+shift(0,16*b));
        line('M161 172V224M100 170L148 184M100 184L148 198M171 186L209 168',room+shift(0,16*b));
        break;
      case 18:
        actor(true,[-15*a-11*b,61*a,t>.15&&t<.39?1:0,-7*b]);
        actor(false,[9*a-9*b,30*b,t>.44?1:0,8*b]);break;
      case 19:
        actor(true,[-19*a+9*b,49*a+16*b,t>.38?1:0,-10*a+9*b]);
        actor(false,[-9*a,3,0,-5*b]);
        sister('Lizzy',244,180,1,-17*a,1.1);break;
      case 20:{
        const exit=ease(.31,.95);
        sister('Kitty',126,145,1,-5+16*a,1.15);
        paint('M299 18H453V241H299Z',ink,room);
        const pos=marks.length;
        actor(false,[12*a,23*a,t<.33?1:0,-7]);
        for(let i=pos;i<marks.length;i++) marks[i].transform=shift(207*exit,0)+marks[i].transform;
        const door=room+shift(453,0)+scale(.01+.99*ease(.68,1),1);
        paint('M-153 18H0V241H-153Z','#684838',door);
        line('M-138 35H-15V126H-138ZM-138 147H-15V226H-138Z',door,gold);
        disc(-138,136,5,gold,door);break;
      }
      case 21:
        actor(true,[7*a,40*a,t<.6?1:0,3]);
        sister('Kitty',240,162,1,-8*b);
        sister('Lizzy',306,153,1,-7*b);
        sister('Lydia',392,166-35*ease(.54,.87),-1,-16*b,1.09);break;
      case 22:{
        paint('M25 210L138 85H342L455 210Z',cream,room);
        for(const x of [140,240,340]) {
          const place=room+shift(x,162+(x===240?105*(1-ease(.09,.87)):0))+scale(1,.51);
          disc(0,0,39,creamPaper,place,teal);disc(0,0,31,cream,place,gold);
          line('M-45-27V27M-50-27V-9H-40V-27M44-27V27',place,ink,2);
        }break;
      }
    }
    return marks;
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
