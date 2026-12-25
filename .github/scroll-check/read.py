"""read.py <folder>: frame times from <build>-<round>-<gesture>.pb"""
import glob, os, sys
from perfetto.trace_processor import TraceProcessor

def pct(v, p):
    v = sorted(v)
    return v[min(len(v) - 1, int(len(v) * p))] if v else 0

FRAMES = """
select s.ts, s.dur, s.id from slice s join thread_track tt on s.track_id=tt.id join thread t using(utid) join process p using(upid)
where p.name='io.dehub.mobile' and t.is_main_thread and s.name like 'Choreographer#doFrame%' order by s.ts"""
PARTS = """
select c.name as name, sum(c.dur) as dur, count(*) as n from slice c join slice s on c.parent_id=s.id
join thread_track tt on s.track_id=tt.id join thread t using(utid) join process p using(upid)
where p.name='io.dehub.mobile' and t.is_main_thread and s.name like 'Choreographer#doFrame%' group by c.name order by 2 desc limit 8"""
CPU = """
select t.name as name, sum(sc.dur) as dur from sched sc join thread t using(utid) join process p using(upid)
where p.name='io.dehub.mobile' group by t.name order by 2 desc limit 9"""
LATE = """
select jank_type, count(*) as n from actual_frame_timeline_slice a join process p using(upid)
where p.name='io.dehub.mobile' group by jank_type order by 2 desc limit 5"""

rows = {}
for f in sorted(glob.glob(os.path.join(sys.argv[1], '*.pb'))):
    build, rnd, gest = os.path.basename(f)[:-3].split('-')
    try:
        tp = TraceProcessor(trace=f)
        fr = [(r.ts, r.dur) for r in tp.query(FRAMES)]
        durs = [d / 1e6 for _, d in fr]
        gaps = [(b[0] - a[0]) / 1e6 for a, b in zip(fr, fr[1:])]
        moving = [g for g in gaps if g < 200]
        print(f'{build:5} {gest:8} r{rnd} frames {len(fr):4}  main ms p50 {pct(durs,.5):5.1f} p90 {pct(durs,.9):5.1f} p99 {pct(durs,.99):5.1f}'
              f'  over 8ms {sum(d>8 for d in durs)*100//max(1,len(durs)):3}%  gaps over 25ms {sum(g>25 for g in moving):3}')
        if rnd == '1':
            print('      parts: ' + '; '.join(f'{r.name[:44]} {r.dur/1e6/max(1,len(fr)):.2f}ms/frame' for r in tp.query(PARTS)))
            print('      cpu ms: ' + '; '.join(f'{r.name} {r.dur/1e6:.0f}' for r in tp.query(CPU)))
            print('      late: ' + '; '.join(f'{r.jank_type} {r.n}' for r in tp.query(LATE)))
        tp.close()
    except Exception as e:
        print(build, gest, 'could not read:', str(e)[:200])
