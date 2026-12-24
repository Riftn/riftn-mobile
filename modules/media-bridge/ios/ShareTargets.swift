import Foundation
import Intents

/// Tells iPhone who you write to, so those chats can appear in the top row of
/// its share menu. iPhone picks and ranks them; the app can only say when a
/// message went out.
enum ShareTargets {
  private static let maxAvatarBytes = 4_000_000

  static func used(_ target: [String: Any]) {
    guard let id = target["id"] as? String, !id.isEmpty,
      let title = target["title"] as? String, !title.isEmpty else { return }
    let group = target["group"] as? Bool == true
    guard let address = target["avatar"] as? String, let url = URL(string: address), url.scheme == "https" else {
      donate(id: id, title: title, group: group, image: nil)
      return
    }
    URLSession.shared.dataTask(with: url) { data, response, _ in
      let ok = (response as? HTTPURLResponse)?.statusCode == 200 && (data?.count ?? 0) <= maxAvatarBytes
      donate(id: id, title: title, group: group, image: ok ? data.map { INImage(imageData: $0) } : nil)
    }.resume()
  }

  static func clear() {
    INInteraction.deleteAll(completion: nil)
  }

  private static func donate(id: String, title: String, group: Bool, image: INImage?) {
    let person = INPerson(
      personHandle: INPersonHandle(value: id, type: .unknown), nameComponents: nil,
      displayName: title, image: image, contactIdentifier: nil, customIdentifier: id)
    let intent = INSendMessageIntent(
      recipients: [person], outgoingMessageType: .outgoingMessageText, content: nil,
      speakableGroupName: group ? INSpeakableString(spokenPhrase: title) : nil,
      conversationIdentifier: id, serviceName: "Riftn", sender: nil, attachments: nil)
    if group, let image { intent.setImage(image, forParameterNamed: \.speakableGroupName) }
    let interaction = INInteraction(intent: intent, response: nil)
    interaction.direction = .outgoing
    interaction.donate(completion: nil)
  }
}
