"""Measure the moving portrait picture after the RTSP decoder has warmed up."""

import json
import subprocess
import sys


def check_frames(probe):
    # Anchor to the recording so gaps consume time even when audio continues.
    start = float(probe["format"]["start_time"]) + 14
    audio = False
    frames = []
    keys = []
    for frame in probe["frames"]:
        pts = float(frame["best_effort_timestamp_time"])
        if start <= pts < start + 6:
            if frame["media_type"] == "audio":
                audio = True
                continue
            if (frame["width"], frame["height"]) != (590, 1280):
                raise ValueError("unexpected portrait dimensions")
            frames.append(pts)
            if frame["key_frame"]:
                keys.append(pts)
    if not audio:
        raise ValueError("no audio in the 6 s portrait sample")
    if not keys:
        raise ValueError("no keyframe in the 6 s portrait sample")
    if any(b <= a for a, b in zip(frames, frames[1:])):
        raise ValueError("non-increasing portrait timestamps")
    times = [start, *frames, start + 6]
    gap = max(b - a for a, b in zip(times, times[1:]))
    print(f"portrait: {len(frames)} frames in 6 s, max gap {gap:.3f} s, "
          f"keyframes at {[round(t - start, 3) for t in keys]} s")
    if len(frames) < 100:
        raise ValueError(f"only {len(frames)} frames in the 6 s sample")
    return len(frames)


def selftest():
    # A 23.5 fps stream joined 50 ms after a keyframe. Reopening at 14 s
    # would lose the first 1.95 s of the window while waiting for the next.
    frames = [{"best_effort_timestamp_time": 1.4 + i / 23.5 - 0.05,
               "media_type": "video", "width": 590, "height": 1280,
               "key_frame": int(i % 47 == 0)} for i in range(47, 472)]
    audio = {"media_type": "audio", "best_effort_timestamp_time": 16}
    probe = {"format": {"start_time": "1.4"}, "frames": [audio, *frames]}
    if check_frames(probe) != 141:
        raise AssertionError("incorrect mid-GOP count")
    probe["frames"] = [audio, *frames[:-41]]
    if check_frames(probe) != 100:
        raise AssertionError("incorrect count at the threshold")
    # A real stall must still fail even though there are hundreds of earlier frames.
    probe["frames"] = [audio, *frames[:-42]]
    try:
        check_frames(probe)
    except ValueError as error:
        if "only 99 frames" in str(error):
            return
        raise
    raise AssertionError("accepted a short sample")


if __name__ == "__main__":
    if sys.argv[1] == "--selftest":
        selftest()
    else:
        result = subprocess.run([
            "ffprobe", "-v", "error", "-show_entries",
            "format=start_time:frame=media_type,width,height,key_frame,best_effort_timestamp_time",
            "-of", "json", sys.argv[1],
        ], capture_output=True, check=True)
        if result.stderr:
            sys.exit(result.stderr.decode())
        check_frames(json.loads(result.stdout))
