import Foundation

// 扩展所有功能在 Safari 内运行，原生端不读取、记录或转发任何消息。
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        context.completeRequest(returningItems: nil)
    }
}
