"""read.py <folder>: what each scroll cost, from <build>-<round>-<gesture>.pb"""
import glob, os, sys
from perfetto.trace_processor import TraceProcessor

APP = "p.name='io.dehub.mobile'"

def pct(v, p):
    v = sorted(v)
    return v[min(len(v) - 1, int(len(v) * p))] if v else 0

def cpu(tp, where):
    r = list(tp.query(f'select sum(sc.dur) as d from sched sc join thread t using(utid) join process p using(upid) where {APP} and {where}'))
    return (r[0].d or 0) / 1e6

# Time the main thread itself worked in each frame, without its waits for the (software) screen.
FRAMES = f"""
select f.ts, f.dur,
 (select sum(min(sc.ts+sc.dur, f.ts+f.dur) - max(sc.ts, f.ts)) from sched sc where sc.utid=f.utid and sc.ts < f.ts+f.dur and sc.ts+sc.dur > f.ts) as own
from (select s.ts, s.dur, t.utid from slice s join thread_track tt on s.track_id=tt.id join thread t using(utid) join process p using(upid)
      where {APP} and t.is_main_thread and s.name glob 'Choreographer#doFrame [0-9]*' and s.dur > 0) f order by f.ts"""
SELF = f"""
select case when s.name glob '*numInstructions=*' then substr(s.name, 1, instr(s.name, ' num')) when s.name glob 'deliverInput*' then 'deliverInput'
  when s.name glob 'ViewPostIme*' then 'ViewPostIme' when s.name glob 'Choreographer#doFrame*' then 'doFrame' else s.name end as name,
 sum(s.dur - (select coalesce(sum(c.dur), 0) from slice c where c.parent_id=s.id)) / 1e6 as self, count(*) as n, max(s.dur) / 1e6 as most
from slice s join thread_track tt on s.track_id=tt.id join thread t using(utid) join process p using(upid)
where {APP} and t.is_main_thread and s.dur > 0 and s.name != 'postAndWait' group by 1 order by 2 desc limit 14"""

for f in sorted(glob.glob(os.path.join(sys.argv[1], '*.pb')), key=lambda f: os.path.basename(f)[:-3].split('-')[::-1]):
    build, rnd, gest = os.path.basename(f)[:-3].split('-')
    try:
        tp = TraceProcessor(trace=f)
        fr = [(r.dur / 1e6, (r.own or 0) / 1e6) for r in tp.query(FRAMES)]
        own = [o for _, o in fr]
        n = max(1, len(fr))
        print(f'{gest:8} {build:5} r{rnd} frames {len(fr):4} | main own ms p50 {pct(own,.5):5.1f} p90 {pct(own,.9):5.1f} p99 {pct(own,.99):5.1f} max {max(own or [0]):5.1f}'
              f' | over 4ms {sum(o>4 for o in own):3} 8ms {sum(o>8 for o in own):3} 16ms {sum(o>16 for o in own):3}'
              f' | cpu ms main {cpu(tp, "t.is_main_thread"):5.0f} draw {cpu(tp, chr(39)+"RenderThread"+chr(39)+"=t.name"):5.0f} js {cpu(tp, "t.name glob "+chr(39)+"mqt_v_js*"+chr(39)):5.0f}'
              f' | per frame main {cpu(tp, "t.is_main_thread")/n:4.1f} draw {cpu(tp, chr(39)+"RenderThread"+chr(39)+"=t.name")/n:4.1f}', flush=True)
        if rnd == '1' and gest in ('natural', 'fast'):
            for r in tp.query(SELF):
                print(f'        {r.self:7.1f} ms {r.n:5}x longest {r.most:6.1f}  {r.name[:88]}')
        tp.close()
    except Exception as e:
        print(build, gest, 'could not read:', str(e)[:200])
