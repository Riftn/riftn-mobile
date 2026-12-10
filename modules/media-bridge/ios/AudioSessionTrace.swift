import AVFoundation
import Foundation
import ObjectiveC

/**
 * Simulator-only log of every change to the app's audio session.
 *
 * Other apps' music stops when this app activates a session that does not
 * mix, or switches an active session to a category that does not mix. Which
 * library does that, and when, cannot be seen from JavaScript, so on the
 * simulator each category, mode and activation call is logged with the
 * native frames that made it ("[AudioTrace]" lines in the app log of the
 * iOS simulator check). Store builds never install it.
 */
enum AudioSessionTrace {
  #if targetEnvironment(simulator)
  private static var installed = false

  static func install() {
    guard !installed else { return }
    installed = true
    let cls: AnyClass = AVAudioSession.self

    typealias SetCat = @convention(c) (AnyObject, Selector, NSString, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool
    swizzle(cls, "setCategory:error:") { (orig: IMP, sel: Selector) -> AnyObject in
      let block: @convention(block) (AnyObject, NSString, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool = { me, cat, err in
        let ok = unsafeBitCast(orig, to: SetCat.self)(me, sel, cat, err)
        log("setCategory cat=\(cat) ok=\(ok)")
        return ok
      }
      return block as AnyObject
    }

    typealias SetCatOpts = @convention(c) (AnyObject, Selector, NSString, UInt, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool
    swizzle(cls, "setCategory:withOptions:error:") { orig, sel in
      let block: @convention(block) (AnyObject, NSString, UInt, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool = { me, cat, opts, err in
        let ok = unsafeBitCast(orig, to: SetCatOpts.self)(me, sel, cat, opts, err)
        log("setCategory cat=\(cat) opts=\(describe(opts)) ok=\(ok)")
        return ok
      }
      return block as AnyObject
    }

    typealias SetCatModeOpts = @convention(c) (AnyObject, Selector, NSString, NSString, UInt, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool
    swizzle(cls, "setCategory:mode:options:error:") { orig, sel in
      let block: @convention(block) (AnyObject, NSString, NSString, UInt, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool = { me, cat, mode, opts, err in
        let ok = unsafeBitCast(orig, to: SetCatModeOpts.self)(me, sel, cat, mode, opts, err)
        log("setCategory cat=\(cat) mode=\(mode) opts=\(describe(opts)) ok=\(ok)")
        return ok
      }
      return block as AnyObject
    }

    typealias SetCatModePolicyOpts = @convention(c) (AnyObject, Selector, NSString, NSString, UInt, UInt, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool
    swizzle(cls, "setCategory:mode:routeSharingPolicy:options:error:") { orig, sel in
      let block: @convention(block) (AnyObject, NSString, NSString, UInt, UInt, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool = { me, cat, mode, policy, opts, err in
        let ok = unsafeBitCast(orig, to: SetCatModePolicyOpts.self)(me, sel, cat, mode, policy, opts, err)
        log("setCategory cat=\(cat) mode=\(mode) policy=\(policy) opts=\(describe(opts)) ok=\(ok)")
        return ok
      }
      return block as AnyObject
    }

    typealias SetMode = @convention(c) (AnyObject, Selector, NSString, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool
    swizzle(cls, "setMode:error:") { orig, sel in
      let block: @convention(block) (AnyObject, NSString, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool = { me, mode, err in
        let ok = unsafeBitCast(orig, to: SetMode.self)(me, sel, mode, err)
        log("setMode mode=\(mode) ok=\(ok)")
        return ok
      }
      return block as AnyObject
    }

    typealias SetActive = @convention(c) (AnyObject, Selector, Bool, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool
    swizzle(cls, "setActive:error:") { orig, sel in
      let block: @convention(block) (AnyObject, Bool, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool = { me, active, err in
        let ok = unsafeBitCast(orig, to: SetActive.self)(me, sel, active, err)
        log("setActive \(active) ok=\(ok)")
        return ok
      }
      return block as AnyObject
    }

    typealias SetActiveOpts = @convention(c) (AnyObject, Selector, Bool, UInt, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool
    swizzle(cls, "setActive:withOptions:error:") { orig, sel in
      let block: @convention(block) (AnyObject, Bool, UInt, AutoreleasingUnsafeMutablePointer<NSError?>?) -> Bool = { me, active, opts, err in
        let ok = unsafeBitCast(orig, to: SetActiveOpts.self)(me, sel, active, opts, err)
        log("setActive \(active) opts=\(opts) ok=\(ok)")
        return ok
      }
      return block as AnyObject
    }

    let center = NotificationCenter.default
    let session = AVAudioSession.sharedInstance()
    for name in [AVAudioSession.interruptionNotification, AVAudioSession.routeChangeNotification,
                 AVAudioSession.silenceSecondaryAudioHintNotification, AVAudioSession.mediaServicesWereResetNotification] {
      center.addObserver(forName: name, object: session, queue: nil) { note in
        log("notification \(note.name.rawValue) \(note.userInfo ?? [:])", stack: false)
      }
    }
    log("installed", stack: false)
  }

  private static func swizzle(_ cls: AnyClass, _ name: String, _ make: (IMP, Selector) -> AnyObject) {
    let sel = NSSelectorFromString(name)
    guard let method = class_getInstanceMethod(cls, sel) else {
      NSLog("[AudioTrace] no method %@", name)
      return
    }
    let orig = method_getImplementation(method)
    method_setImplementation(method, imp_implementationWithBlock(make(orig, sel)))
  }

  private static func describe(_ raw: UInt) -> String {
    let opts = AVAudioSession.CategoryOptions(rawValue: raw)
    var parts: [String] = []
    if opts.contains(.mixWithOthers) { parts.append("mix") }
    if opts.contains(.duckOthers) { parts.append("duck") }
    if opts.contains(.interruptSpokenAudioAndMixWithOthers) { parts.append("interruptSpoken") }
    if opts.contains(.defaultToSpeaker) { parts.append("speaker") }
    return "\(raw)[\(parts.joined(separator: ","))]"
  }

  private static func log(_ what: String, stack: Bool = true) {
    let session = AVAudioSession.sharedInstance()
    let mixes = session.category == .ambient || session.categoryOptions.contains(.mixWithOthers)
    let state = "now=\(session.category.rawValue)/\(session.mode.rawValue)/\(describe(session.categoryOptions.rawValue)) \(mixes ? "MIXES" : "NO-MIX") thread=\(Thread.isMainThread ? "main" : "bg")"
    var frames = ""
    if stack {
      frames = Thread.callStackSymbols.dropFirst(2).prefix(10)
        .map { $0.split(separator: " ", omittingEmptySubsequences: true).dropFirst(3).joined(separator: " ") }
        .joined(separator: " <- ")
    }
    NSLog("[AudioTrace] %@ | %@ | %@", what, state, frames)
  }
  #else
  static func install() {}
  #endif
}
