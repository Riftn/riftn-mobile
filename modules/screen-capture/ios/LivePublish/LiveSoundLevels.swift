import Foundation

/// How loud each side of a screen share goes out. The creator picks it in the
/// studio's Sound tab (Talking, Gaming or Music); libs/liveSound.ts decides
/// the numbers.
struct LiveSoundLevels: Equatable {
  /// 1 is unchanged.
  var app: Float = 1
  var mic: Float = 1
  /// The loudest peak the shared sound may reach, or nil for no limit of its own.
  var appCeiling: Float?

  init(app: Float = 1, mic: Float = 1, appCeiling: Float? = nil) {
    self.app = app
    self.mic = mic
    self.appCeiling = appCeiling
  }

  /// What the app wrote into the shared folder. Anything unreadable is unchanged sound.
  init(_ raw: [String: Any]) {
    func number(_ key: String, _ range: ClosedRange<Double>) -> Float? {
      guard let value = (raw[key] as? NSNumber)?.doubleValue, value.isFinite else { return nil }
      return Float(min(range.upperBound, max(range.lowerBound, value)))
    }
    self.init(app: number("app", 0...2) ?? 1, mic: number("mic", 0...2) ?? 1, appCeiling: number("appCeiling", 0.01...1))
  }
}

/// Holds one source under a ceiling. It looks 5 ms ahead, so the gain is
/// already down when a beat lands, and lets go slowly, so bass is turned down
/// rather than distorted. The delay is constant, ceiling or not, so both
/// sources stay in step.
struct LiveCeiling {
  private let size: Int
  private let release: Float
  private var audio: [Float]
  private var gains: [Float]
  /// Smallest gain asked for in the window: a queue of falling candidates.
  private var lowGain: [Float]
  private var lowAt: [Int]
  private var head = 0
  private var count = 0
  private var sum: Double
  private var held: Float = 1
  private var at = 0

  init(sampleRate: Double) {
    size = max(1, Int(sampleRate * 0.005))
    release = Float(1 - exp(-1 / (sampleRate * 0.08)))
    audio = [Float](repeating: 0, count: size * 2)
    gains = [Float](repeating: 1, count: size)
    lowGain = [Float](repeating: 1, count: size + 1)
    lowAt = [Int](repeating: 0, count: size + 1)
    sum = Double(size)
  }

  mutating func process(_ stereo: inout [Float], ceiling: Float?) {
    let room = size + 1
    for i in stride(from: 0, to: stereo.count - 1, by: 2) {
      let peak = max(abs(stereo[i]), abs(stereo[i + 1]))
      var wanted: Float = 1
      if let ceiling, peak > ceiling { wanted = ceiling / peak }
      while count > 0, lowGain[(head + count - 1) % room] >= wanted { count -= 1 }
      let tail = (head + count) % room
      lowGain[tail] = wanted
      lowAt[tail] = at
      count += 1
      if lowAt[head] <= at - size { head = (head + 1) % room; count -= 1 }
      held = min(lowGain[head], held + (1 - held) * release)
      let slot = at % size
      sum += Double(held) - Double(gains[slot])
      gains[slot] = held
      let next = (slot + 1) % size
      audio[slot * 2] = stereo[i]
      audio[slot * 2 + 1] = stereo[i + 1]
      let gain = Float(min(1, sum / Double(size)))
      stereo[i] = audio[next * 2] * gain
      stereo[i + 1] = audio[next * 2 + 1] * gain
      at += 1
    }
  }
}

/// One source's volume, ceiling and meter.
struct LiveSoundStrip {
  private var ceiling: LiveCeiling
  private var gain: Float = 1
  /// Loudest peak since the meter was last read.
  private var peak: Float = 0

  init(sampleRate: Double) { ceiling = LiveCeiling(sampleRate: sampleRate) }

  mutating func process(_ stereo: inout [Float], volume: Float, limit: Float?) {
    let frames = stereo.count / 2
    guard frames > 0 else { return }
    // Glide to a new volume over the packet: a hard step clicks.
    let step = (volume - gain) / Float(frames)
    for frame in 0..<frames {
      gain += step
      stereo[frame * 2] *= gain
      stereo[frame * 2 + 1] *= gain
    }
    gain = volume
    ceiling.process(&stereo, ceiling: limit)
    for value in stereo { peak = max(peak, abs(value)) }
  }

  mutating func takePeak() -> Float {
    defer { peak = 0 }
    return peak
  }
}
