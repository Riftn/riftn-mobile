import { adLink, budgetUsd, spreadBudget, viewsFor } from '../libs/adPlan';
import { shapeOf } from '../libs/adShapes';

describe('planning an ad', () => {
  it('charges $10 for every 1,000 views', () => {
    expect(viewsFor(10)).toBe(1000);
    expect(viewsFor(70)).toBe(7000);
  });
  it('takes whole budgets from $1 to $9,999', () => {
    for (const value of ['0', '10000', '-5', '1.1', '1e3', '', undefined]) expect(budgetUsd(value)).toBeNull();
    expect(budgetUsd('9999')).toBe(9999);
  });
  it('spreads a budget without going under $1 a day', () => {
    expect(spreadBudget(3)).toEqual({ days: 3, daily: 1 });
    expect(spreadBudget(100)).toEqual({ days: 10, daily: 10 });
  });
  it('only opens web addresses', () => {
    expect(adLink(' ')).toBeNull();
    expect(adLink('example.com/shop?a=1')).toBe('https://example.com/shop?a=1');
    expect(adLink('https://riftn.com/mal')).toBe('https://riftn.com/mal');
    for (const value of ['coffee', 'javascript:alert(1)', 'https://', 'mailto:a@b.com', 'two words.com']) expect(adLink(value)).toBe(false);
  });
  it('knows the shape of a picture', () => {
    expect(shapeOf(1080, 1080)).toBe('square');
    expect(shapeOf(1920, 1080)).toBe('wide');
    expect(shapeOf(1200, 900)).toBeNull();
    expect(shapeOf(null, 900)).toBeNull();
  });
});
