import WebKit
import AppKit
// Loads the live phone check with the app's old frame filter, then the new one.
let mode = CommandLine.arguments[1]
let CHECK = "https://riftn.com/phone-check.html"
func log(_ s: String) { print("[\(mode)] \(s)"); fflush(stdout) }
class D: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  var view: WKWebView!
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    let url = a.request.url?.absoluteString ?? ""
    let page = url.components(separatedBy: "#")[0] == CHECK
    var ok = page || url.hasPrefix("https://challenges.cloudflare.com/")
    if mode == "new" { ok = ok || url == "about:blank" || url == "about:srcdoc" || url.hasPrefix("blob:https://challenges.cloudflare.com/") }
    log("\(ok ? "allow" : "REFUSE") \(url.prefix(60))")
    decisionHandler(ok ? .allow : .cancel)
  }
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    let t = (m.body as? String) ?? ""
    log("ANSWER after \(Int(Date().timeIntervalSince(start)))s: \(t.count > 100 ? "passed, token received" : "failed, empty token")")
    snap { exit(0) }
  }
  func snap(_ done: @escaping () -> Void) {
    view.takeSnapshot(with: nil) { img, _ in
      if let d = img?.tiffRepresentation, let r = NSBitmapImageRep(data: d), let p = r.representation(using: .png, properties: [:]) {
        try? p.write(to: URL(fileURLWithPath: "\(mode).png"))
      }
      done()
    }
  }
}
let start = Date()
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let d = D(); let conf = WKWebViewConfiguration()
if mode == "old" { conf.websiteDataStore = .nonPersistent() }
conf.userContentController.add(d, name: "ReactNativeWebView")
conf.userContentController.addUserScript(WKUserScript(source: "window.ReactNativeWebView={postMessage:s=>window.webkit.messageHandlers.ReactNativeWebView.postMessage(String(s))};", injectionTime: .atDocumentStart, forMainFrameOnly: true))
d.view = WKWebView(frame: NSRect(x: 0, y: 0, width: 342, height: 86), configuration: conf)
d.view.navigationDelegate = d
let win = NSWindow(contentRect: d.view.frame, styleMask: [.titled], backing: .buffered, defer: false)
win.contentView = d.view; win.makeKeyAndOrderFront(nil); app.activate(ignoringOtherApps: true)
d.view.load(URLRequest(url: URL(string: CHECK + "#" + CommandLine.arguments[2])!))
DispatchQueue.main.asyncAfter(deadline: .now() + 50) { log("NO ANSWER after 50s, still spinning"); d.snap { exit(0) } }
app.run()
