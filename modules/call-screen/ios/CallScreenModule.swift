import ExpoModulesCore
import UIKit

public class CallScreenModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RiftnCallScreen")
    Events("onCallAction")

    Constant("supported") { true }

    AsyncFunction("setSystemRingtone") { (sessionId: String, video: Bool, ringing: Bool) in
      CallCenter.shared.setRinging(sessionId: sessionId, video: video, ringing: ringing)
    }.runOnQueue(.main)

    AsyncFunction("getVoipToken") { () -> String? in
      CallCenter.shared.voipToken
    }.runOnQueue(.main)

    AsyncFunction("takePendingActions") { () -> [[String: String]] in
      CallCenter.shared.takePending()
    }.runOnQueue(.main)

    AsyncFunction("endCall") { (sessionId: String) in
      CallCenter.shared.end(sessionId: sessionId)
    }.runOnQueue(.main)

    AsyncFunction("completeMute") { (requestId: String, applied: Bool) in
      CallCenter.shared.completeMute(requestId, applied: applied)
    }.runOnQueue(.main)

    AsyncFunction("setEarScreenOff") { (on: Bool) in
      UIDevice.current.isProximityMonitoringEnabled = on
    }.runOnQueue(.main)

    OnDestroy {
      DispatchQueue.main.async { UIDevice.current.isProximityMonitoringEnabled = false }
    }

    // Android only.
    AsyncFunction("requestUnlock") {}

    OnStartObserving {
      DispatchQueue.main.async {
        CallCenter.shared.onEvent = { [weak self] event in
          self?.sendEvent("onCallAction", event)
        }
      }
    }

    OnStopObserving {
      DispatchQueue.main.async {
        CallCenter.shared.onEvent = nil
      }
    }
  }
}
