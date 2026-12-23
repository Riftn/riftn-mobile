import CoreMedia
import Foundation
import ReplayKit
#if canImport(AgoraReplayKitExtension)
import AgoraReplayKitExtension
#endif

/**
 * The whole phone screen, shared into a voice or video call.
 *
 * The app leaves a ticket in the app group just before it opens the broadcast
 * picker, so this extension knows the broadcast is for a call and not for a
 * live stream or an editor recording. The call SDK's own extension library
 * then hands every frame to the call running in the app, which is the side
 * that is in the room. Sound is not shared: the call already carries the mic.
 */
final class CallScreenShare: NSObject {
  /// The picker opens straight after the ticket is written.
  private static let ticketLifetime: TimeInterval = 3 * 60

  /// Called once, with the line iOS shows when the broadcast ends.
  var onFinished: ((String) -> Void)?
  private var finished = false

  /// The waiting ticket, or nil when no call asked for a share. A ticket is good for one broadcast.
  static func claim() -> CallScreenShare? {
    #if canImport(AgoraReplayKitExtension)
    guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: LiveBroadcastSession.appGroup) else { return nil }
    let file = container.appendingPathComponent("live-share/call-ticket.json")
    guard let data = try? Data(contentsOf: file),
      let ticket = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
      let created = ticket["createdAt"] as? Double else { return nil }
    try? FileManager.default.removeItem(at: file)
    guard Date().timeIntervalSince1970 - created < ticketLifetime else { return nil }
    return CallScreenShare()
    #else
    return nil
    #endif
  }

  func start() {
    #if canImport(AgoraReplayKitExtension)
    AgoraReplayKitExt.shareInstance().start(self)
    #endif
  }

  func video(_ sampleBuffer: CMSampleBuffer) {
    #if canImport(AgoraReplayKitExtension)
    AgoraReplayKitExt.shareInstance().push(sampleBuffer, with: .video)
    #endif
  }

  func pause() {
    #if canImport(AgoraReplayKitExtension)
    AgoraReplayKitExt.shareInstance().pause()
    #endif
  }

  func resume() {
    #if canImport(AgoraReplayKitExtension)
    AgoraReplayKitExt.shareInstance().resume()
    #endif
  }

  /// iOS ended the broadcast (the red status bar or Control Center).
  func close() {
    finished = true
    #if canImport(AgoraReplayKitExtension)
    AgoraReplayKitExt.shareInstance().stop()
    #endif
  }

  private func finish(_ message: String) {
    guard !finished else { return }
    finished = true
    onFinished?(message)
  }
}

#if canImport(AgoraReplayKitExtension)
extension CallScreenShare: AgoraReplayKitExtDelegate {
  func broadcastFinished(_ broadcast: AgoraReplayKitExt, reason: AgoraReplayKitExtReason) {
    let message = reason == AgoraReplayKitExtReasonConnectFail
      ? "Start screen share from your call in RIFTN."
      : "Screen share ended"
    DispatchQueue.main.async { [weak self] in self?.finish(message) }
  }
}
#endif
