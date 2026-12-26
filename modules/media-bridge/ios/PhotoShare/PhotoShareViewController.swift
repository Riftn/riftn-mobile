import Intents
import UIKit
import UniformTypeIdentifiers

/// Riftn in the iPhone's share menu. Saves what was shared for the app, then
/// opens the app, which asks where it should go.
final class PhotoShareViewController: UIViewController {
  private var started = false
  private let spinner = UIActivityIndicatorView(style: .large)

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground
    spinner.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(spinner)
    NSLayoutConstraint.activate([
      spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor)
    ])
    spinner.startAnimating()
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard !started else { return }
    started = true
    Task { await save() }
  }

  private func save() async {
    let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
    let providers = items.flatMap { $0.attachments ?? [] }
    let target = (extensionContext?.intent as? INSendMessageIntent)?.conversationIdentifier
    var folder: URL?
    do {
      let staging = try SharedInbox.begin()
      folder = staging
      var share = SharedInbox.Share()
      share.target = target
      var words: [String] = []
      for provider in providers {
        if let link = await webLink(provider) {
          words.append(link)
        } else if let type = fileType(provider) {
          guard share.files.count < SharedInbox.maxFiles else { continue }
          share.files.append(try await file(provider, type: type, index: share.files.count, folder: staging))
        } else if let text = await plainText(provider) {
          words.append(text)
        }
      }
      if words.isEmpty, let caption = items.compactMap({ $0.attributedContentText?.string }).first(where: { !$0.isEmpty }) {
        words.append(caption)
      }
      share.text = words.isEmpty ? nil : words.joined(separator: "\n")
      share.subject = items.compactMap { $0.attributedTitle?.string }.first { !$0.isEmpty }
      guard !share.files.isEmpty || share.text != nil else { throw CocoaError(.fileReadUnknown) }
      try SharedInbox.finish(share, in: staging)
      if openApp() {
        extensionContext?.completeRequest(returningItems: nil)
      } else {
        showResult(copy.ready)
      }
    } catch {
      if let folder { SharedInbox.cancel(folder) }
      showResult(copy.error)
    }
  }

  /// A web address, but not a file that happens to be handed over by its address.
  private func webLink(_ provider: NSItemProvider) async -> String? {
    guard provider.hasItemConformingToTypeIdentifier(UTType.url.identifier),
      !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) else { return nil }
    let url = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL
    guard let url, url.scheme == "https" || url.scheme == "http" else { return nil }
    return url.absoluteString
  }

  private func plainText(_ provider: NSItemProvider) async -> String? {
    guard provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) else { return nil }
    let item = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier)
    if let text = item as? String { return text }
    if let data = item as? Data { return String(data: data, encoding: .utf8) }
    return nil
  }

  /// The picture, video, sound or document in this item; nil when it is only words.
  private func fileType(_ provider: NSItemProvider) -> UTType? {
    let types = provider.registeredTypeIdentifiers.compactMap { UTType($0) }
    for family in [UTType.image, .movie, .audio] {
      if let type = types.first(where: { $0.conforms(to: family) && $0.preferredFilenameExtension != nil }) { return type }
    }
    if provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
      return types.first { $0.conforms(to: .data) && !$0.conforms(to: .url) } ?? .data
    }
    return types.first { $0.conforms(to: .data) && !$0.conforms(to: .text) && !$0.conforms(to: .url) }
  }

  private func file(_ provider: NSItemProvider, type: UTType, index: Int, folder: URL) async throws -> SharedInbox.File {
    let name = provider.suggestedName
    return try await withCheckedThrowingContinuation { done in
      provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { source, error in
        done.resume(with: Result {
          guard let source else { throw error ?? CocoaError(.fileReadUnknown) }
          return try SharedInbox.add(source, name: name, type: type, index: index, to: folder)
        })
      }
    }
  }

  /// An extension has no direct way to open its own app, so the request goes
  /// up the responder chain to the application that hosts it.
  private func openApp() -> Bool {
    guard let url = URL(string: "dehub://shared-in") else { return false }
    var responder: UIResponder? = self
    while let current = responder {
      if let application = current as? UIApplication {
        application.open(url, options: [:], completionHandler: nil)
        return true
      }
      responder = current.next
    }
    return false
  }

  private func showResult(_ message: String) {
    spinner.stopAnimating()
    let alert = UIAlertController(title: "Riftn", message: message, preferredStyle: .alert)
    alert.addAction(UIAlertAction(title: copy.done, style: .default) { [weak self] _ in
      self?.extensionContext?.completeRequest(returningItems: nil)
    })
    present(alert, animated: true)
  }

  private typealias Strings = (ready: String, error: String, done: String)
  private var copy: Strings {
    switch Locale.preferredLanguages.first?.split(separator: "-").first {
    case "ar": return ("افتح Riftn لاختيار مكان الإرسال.", "تعذّرت المشاركة.", "تم")
    case "es": return ("Abre Riftn para elegir a quién enviarlo.", "No se pudo compartir.", "Listo")
    case "fr": return ("Ouvrez Riftn pour choisir où l’envoyer.", "Impossible de partager.", "Terminé")
    case "nl": return ("Open Riftn om te kiezen waar het heen gaat.", "Delen is niet gelukt.", "Gereed")
    case "tr": return ("Nereye gideceğini seçmek için Riftn’i açın.", "Paylaşılamadı.", "Bitti")
    default: return ("Open Riftn to choose where it goes.", "Couldn’t share this.", "Done")
    }
  }
}
