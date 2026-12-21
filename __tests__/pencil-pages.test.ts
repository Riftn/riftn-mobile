import { pencilPages } from '../screens/pencilPages';
describe('Longbourn edition',()=>{
  const text=[
    'It is a truth universally acknowledged,',
    '“My dear Mr. Bennet,” said',
    '“_You_ want to tell me',
    ']',
    'This was invitation enough.',
    '“What is his name?”',
    '“Is that his design',
    '“My dear, you flatter',
    '“But consider your daughters.',
    '“I desire you will',
    '“Mr. Bennet, how can',
    '“Ah, you do not',
    'Mr. Bennet was so odd a mixture … visiting and news.',
    ']',
  ];
  it('keeps the paragraphs in order and supplies every drawing with a hold or final pose',()=>{
    const pages=pencilPages(text);
    expect(pages).toHaveLength(11);
    expect(pages.map(p=>p.body).join('\n\n')).toEqual(text.filter(p=>p!==']').join('\n\n').replace('_You_','You'));
    expect(pages.reduce((n,p)=>n+p.files.length*9,0)).toEqual(108);
    for(const p of pages) expect(p.holds.length+1).toEqual(p.files.length*9);
  });
  it('does not illustrate missing, reordered or truncated passages',()=>{
    expect(pencilPages([])).toEqual([]);
    expect(pencilPages(text.slice(1))).toEqual([]);
    expect(pencilPages(text.filter(p=>!p.includes('flatter')))).toEqual([]);
    expect(pencilPages(text.slice(0,-2))).toEqual([]);
  });
});
