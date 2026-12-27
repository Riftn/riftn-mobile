import Foundation
import UniformTypeIdentifiers

/// What other apps send to Riftn from the share menu. The share extension
/// writes here, in the folder it shares with the app, and the app takes it
/// when it next comes to the front.
///
/// A share is a folder that is moved into the inbox when complete, so the app
/// never sees half of one.
enum SharedInbox {
  struct File: Codable {
    let path: String
    let name: String
    let mimeType: String
    let size: Int
  }

  struct Share: Codable {
    var files: [File] = []
    var text: String?
    var subject: String?
    /// The chat that was tapped in the top row, if it was one of ours.
    var target: String?
  }

  static let maxFiles = 10
  private static let maxBytes = 1_000_000_000
  private static let manager = FileManager.default
  private static let meta = "share.json"

  private static var root: URL? {
    manager.containerURL(forSecurityApplicationGroupIdentifier: "group.io.dehub.mobile.screen-capture")?
      .appendingPathComponent("SharedIn", isDirectory: true)
  }
  private static var attachments: URL {
    manager.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("SharedIn", isDirectory: true)
  }

  /// A new share being put together by the extension.
  static func begin() throws -> URL {
    guard let root else { throw CocoaError(.fileWriteUnknown) }
    let folder = root.appendingPathComponent("Staging", isDirectory: true)
      .appendingPathComponent("\(Int64(Date().timeIntervalSince1970 * 1000))-\(UUID().uuidString.lowercased())", isDirectory: true)
    try manager.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder
  }

  /// Copies one file in. The extension's copy disappears when its provider callback returns.
  static func add(_ source: URL, name: String?, type: UTType?, index: Int, to folder: URL) throws -> File {
    let properties = try source.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
    guard properties.isRegularFile == true, let size = properties.fileSize, size > 0, size <= maxBytes else {
      throw CocoaError(.fileReadTooLarge)
    }
    var shown = (name ?? source.lastPathComponent).components(separatedBy: CharacterSet(charactersIn: "/:\\")).joined(separator: "_")
    if (shown as NSString).pathExtension.isEmpty {
      let ext = source.pathExtension.isEmpty ? type?.preferredFilenameExtension : source.pathExtension
      if let ext { shown += ".\(ext)" }
    }
    if shown.hasPrefix(".") { shown = "file\(shown)" }
    let own = folder.appendingPathComponent(String(index), isDirectory: true)
    try manager.createDirectory(at: own, withIntermediateDirectories: true)
    try manager.copyItem(at: source, to: own.appendingPathComponent(shown))
    let mime = UTType(filenameExtension: (shown as NSString).pathExtension)?.preferredMIMEType
      ?? type?.preferredMIMEType ?? "application/octet-stream"
    return File(path: "\(index)/\(shown)", name: shown, mimeType: mime, size: size)
  }

  static func finish(_ share: Share, in folder: URL) throws {
    guard let root else { throw CocoaError(.fileWriteUnknown) }
    try JSONEncoder().encode(share).write(to: folder.appendingPathComponent(meta))
    let inbox = root.appendingPathComponent("Inbox", isDirectory: true)
    try manager.createDirectory(at: inbox, withIntermediateDirectories: true)
    try manager.moveItem(at: folder, to: inbox.appendingPathComponent(folder.lastPathComponent, isDirectory: true))
  }

  static func cancel(_ folder: URL) {
    try? manager.removeItem(at: folder)
  }

  /// The oldest waiting share, moved into the app's own cache.
  static func take() -> [String: Any]? {
    guard let inbox = root?.appendingPathComponent("Inbox", isDirectory: true),
      let id = (try? manager.contentsOfDirectory(atPath: inbox.path))?.filter({ !$0.hasPrefix(".") }).min()
    else { return nil }
    clearOld()
    let pending = inbox.appendingPathComponent(id, isDirectory: true)
    let folder = attachments.appendingPathComponent(id, isDirectory: true)
    do {
      try manager.createDirectory(at: attachments, withIntermediateDirectories: true)
      try manager.moveItem(at: pending, to: folder)
      let share = try JSONDecoder().decode(Share.self, from: Data(contentsOf: folder.appendingPathComponent(meta)))
      var result: [String: Any] = ["id": id]
      result["files"] = share.files.map { file -> [String: Any] in
        ["uri": folder.appendingPathComponent(file.path).absoluteString, "name": file.name, "mimeType": file.mimeType, "size": file.size]
      }
      if let text = share.text { result["text"] = text }
      if let subject = share.subject { result["subject"] = subject }
      if let target = share.target { result["target"] = target }
      return result
    } catch {
      try? manager.removeItem(at: pending)
      return ["id": "", "error": true]
    }
  }

  static func discard(_ id: String) {
    guard id.range(of: #"^\d+-[a-f0-9-]{36}$"#, options: .regularExpression) != nil else { return }
    try? manager.removeItem(at: attachments.appendingPathComponent(id, isDirectory: true))
  }

  /// Copies older than a week, and shares the extension never got to finish.
  private static func clearOld() {
    let folders = [attachments, root?.appendingPathComponent("Staging", isDirectory: true)].compactMap { $0 }
    let cutoff = Date().addingTimeInterval(-7 * 24 * 3600)
    for item in folders.flatMap({ (try? manager.contentsOfDirectory(at: $0, includingPropertiesForKeys: nil)) ?? [] }) {
      // The folder's name starts with the time it was made, in milliseconds.
      guard let made = item.lastPathComponent.split(separator: "-").first.flatMap({ Double($0) }),
        Date(timeIntervalSince1970: made / 1000) < cutoff else { continue }
      try? manager.removeItem(at: item)
    }
  }
}
