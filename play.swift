import AVFoundation
import Foundation
setbuf(stdout, nil)
let a = CommandLine.arguments
let label = a[1], url = URL(string: a[2])!, buf = Double(a[3])!, wait = a[4] == "1", secs = Double(a[5])!, hand = a.count > 6 && a[6] == "1"
let t0 = Date()
func now() -> Double { Date().timeIntervalSince(t0) }
func r(_ x: Double) -> String { String(format: "%.2f", x) }
let item = AVPlayerItem(asset: AVURLAsset(url: url))
item.preferredForwardBufferDuration = buf
let back = a.count > 7 ? Double(a[7])! : 0
if back > 0 { item.automaticallyPreservesTimeOffsetFromLive = true; item.configuredTimeOffsetFromLive = CMTime(seconds: back, preferredTimescale: 600) }
let out = AVPlayerItemVideoOutput(pixelBufferAttributes: nil)
item.add(out)
let player = AVPlayer(playerItem: item)
player.isMuted = true
player.automaticallyWaitsToMinimizeStalling = wait
player.play()
var first = -1.0, last = -1.0, frozen = 0.0, freezes = 0, longest = 0.0, inFreeze = false, frames = 0
var bank: [Double] = [], off: [Double] = [], ended = false, stalledNotes = 0
NotificationCenter.default.addObserver(forName: .AVPlayerItemPlaybackStalled, object: item, queue: .main) { _ in stalledNotes += 1 }
var handed = false
var secTick = 0
let timer = Timer(timeInterval: 0.02, repeats: true) { _ in
  let t = now()
  if hand, !handed, player.timeControlStatus == .playing { handed = true; player.automaticallyWaitsToMinimizeStalling = true }
  let ht = out.itemTime(forHostTime: CACurrentMediaTime())
  if out.hasNewPixelBuffer(forItemTime: ht), out.copyPixelBuffer(forItemTime: ht, itemTimeForDisplay: nil) != nil {
    frames += 1
    if first < 0 { first = t }
    else if t - last > 0.5 { frozen += t - last; longest = max(longest, t - last); if !inFreeze { freezes += 1 } }
    inFreeze = false
    last = t
  }
  if Int(t) > secTick {
    secTick = Int(t)
    let c = item.currentTime().seconds
    if let lr = item.loadedTimeRanges.last?.timeRangeValue { bank.append(lr.end.seconds - c) }
    if let s = item.seekableTimeRanges.last?.timeRangeValue { off.append(s.end.seconds - c) }
    if item.status == .failed && !ended { ended = true; print("  \(label) FAILED at \(r(t)): \(String(describing: item.error))") }
  }
  if t > secs {
    if first >= 0 && t - last > 0.5 { frozen += t - last; longest = max(longest, t - last); freezes += 1 }
    let b = bank.sorted(), o = off.sorted()
    print("RESULT \(label) first=\(r(first)) freezes=\(freezes) frozen=\(r(frozen)) longest=\(r(longest)) frames=\(frames) stalls=\(stalledNotes) bank_p50=\(b.isEmpty ? "-" : r(b[b.count/2])) edge_p50=\(o.isEmpty ? "-" : r(o[o.count/2])) rate=\(player.rate) status=\(player.timeControlStatus.rawValue) reason=\(player.reasonForWaitingToPlay?.rawValue ?? "-")")
    for e in item.errorLog()?.events ?? [] { print("  err \(e.errorStatusCode) \(e.errorComment ?? "") \(((e.uri ?? "").components(separatedBy: "?")[0] as NSString).lastPathComponent)") }
    if let e = item.accessLog()?.events.last { print("  access stalls=\(e.numberOfStalls) mbps=\(r(e.observedBitrate/1e6)) startup=\(r(e.startupTime)) dropped=\(e.numberOfDroppedVideoFrames)") }
    exit(0)
  }
}
RunLoop.main.add(timer, forMode: .common)
RunLoop.main.run()
