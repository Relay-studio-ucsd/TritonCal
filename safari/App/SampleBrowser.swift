import SwiftUI
import UniformTypeIdentifiers
import WebKit

// 只使用虚构数据。URL 是内存文档匹配原版内容脚本的基准，不发起站点导航。
enum SampleSite: String, CaseIterable {
    case tss = "TSS", canvas = "Canvas", podcasts = "UCSD Podcasts", campus = "UCSD"
    case sso = "UCSD SSO", parking = "UCSD Parking", prairieLearn = "PrairieLearn", hdh = "UCSD HDH"

    var origin: URL {
        switch self {
        case .tss: URL(string: "https://tss.ucsd.edu/fiori/#YStudent-Overview")!
        case .canvas: URL(string: "https://canvas.ucsd.edu/")!
        case .podcasts: URL(string: "https://podcast.ucsd.edu/")!
        case .campus: URL(string: "https://catalog.ucsd.edu/")!
        case .sso: URL(string: "https://a5.ucsd.edu/")!
        case .parking: URL(string: "https://ucsd.aimsparking.com/")!
        case .prairieLearn: URL(string: "https://us.prairielearn.com/")!
        case .hdh: URL(string: "https://hdh-web.ucsd.edu/")!
        }
    }
}

// 仅向系统保存面板交付本次导出的文件，绝不打开用户已有的文件。
struct SampleExport: FileDocument {
    static let formats = ["tritoncal-courses.ics": UTType(filenameExtension: "ics") ?? .data,
                          "tritoncal-offline.html": .html, "tritoncal-timetable.svg": .svg,
                          "tritoncal-timetable.png": .png]
    static var readableContentTypes: [UTType] { Array(formats.values) }
    let filename: String
    let type: UTType
    let data: Data

    init(filename: String, data: Data) throws {
        guard let type = Self.formats[filename], !data.isEmpty else { throw CocoaError(.fileReadCorruptFile) }
        self.filename = filename
        self.type = type
        self.data = data
    }

    init(configuration: ReadConfiguration) throws { throw CocoaError(.fileReadNoPermission) }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}

@MainActor
final class SampleBrowser: NSObject, ObservableObject, WKWebExtensionControllerDelegate,
                          WKWebExtensionWindow, WKWebExtensionTab, WKNavigationDelegate, WKDownloadDelegate {
    let controller: WKWebExtensionController
    let context: WKWebExtensionContext
    let page: WKWebView
    private let offline: WKContentRuleList
    private let html: String
    private let script: String
    private let events: String
    private let chinese: Bool
    private var pendingPage: URL?
    private var download: WKDownload?
    private var destination: URL?
    private var closed = false
    @Published private(set) var site: SampleSite = .tss
    @Published private(set) var panel: WKWebView?
    @Published private(set) var showingMenu = false
    @Published var exported: SampleExport?
    @Published var failed = false
    var openGuide: ((URL) -> Void)?

    static func make(app: Bundle = .main) async throws -> SampleBrowser {
        guard let folder = app.builtInPlugInsURL,
              let bundle = Bundle(url: folder.appendingPathComponent("TritonCal Extension.appex"))
        else { throw CocoaError(.fileNoSuchFile) }
        return try await SampleBrowser(extension: WKWebExtension(appExtensionBundle: bundle), app: app)
    }

    // 专用的非持久控制器与 Safari 完全隔离。WebKit 将内存标签归为私密标签。
    init(extension webExtension: WKWebExtension, app: Bundle) async throws {
        func source(_ file: String) throws -> String {
            guard let url = app.url(forResource: file, withExtension: nil) else { throw CocoaError(.fileNoSuchFile) }
            return try String(contentsOf: url, encoding: .utf8)
        }
        html = try source("Sample.html")
        script = try source("Sample.js")
        events = try source("term-events.json")
        chinese = app.preferredLocalizations.first?.hasPrefix("zh") == true
        // Mac 沙盒内的 WebKit 进程即使只加载内存页面也需要网络客户端权限。
        // 在创建页面前阻止远程内容，规则编译失败则不启动示例。
        let rules = """
        [{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},
         {"trigger":{"url-filter":"^wss?://"},"action":{"type":"block"}}]
        """
        guard let store = WKContentRuleListStore.default(),
              let list = try await store.compileContentRuleList(forIdentifier: "TritonCalOffline",
                                                                encodedContentRuleList: rules)
        else { throw CocoaError(.fileReadCorruptFile) }
        offline = list
        let data = WKWebsiteDataStore.nonPersistent()
        let config = WKWebExtensionController.Configuration.nonPersistent()
        config.defaultWebsiteDataStore = data
        controller = WKWebExtensionController(configuration: config)
        context = WKWebExtensionContext(for: webExtension)
        context.hasAccessToPrivateData = true
        context.setPermissionStatus(.grantedExplicitly, for: .storage)
        context.setPermissionStatus(.grantedExplicitly, for: .activeTab)
        let tab = WKWebViewConfiguration()
        tab.userContentController.add(offline)
        tab.websiteDataStore = data
        tab.webExtensionController = controller
        page = WKWebView(frame: .zero, configuration: tab)
        super.init()
        controller.delegate = self
        try controller.load(context)
        page.navigationDelegate = self
        show(.tss)
    }

    // 每次切换都用本地资源新建页面。只有 TSS 示例获得随包的虚构记录。
    func show(_ next: SampleSite) {
        guard !closed else { return }
        closePanel()
        site = next
        pendingPage = next.origin
        context.setPermissionStatus(.grantedExplicitly, for: next.origin)
        let local = """
        (() => {
          const sampleEvents = \(next == .tss ? events : "[]");
          const sampleSite = "\(next.rawValue)", sampleChinese = \(chinese);
          \(script)
        })();
        """
        let content = page.configuration.userContentController
        content.removeAllUserScripts()
        content.addUserScript(WKUserScript(source: local, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        page.loadHTMLString(html, baseURL: next.origin)
    }

    func webExtensionController(_ controller: WKWebExtensionController,
                                openWindowsFor context: WKWebExtensionContext) -> [WKWebExtensionWindow] { [self] }
    func webExtensionController(_ controller: WKWebExtensionController,
                                openOptionsPageFor context: WKWebExtensionContext) async throws {
        openSettings()
    }
    func tabs(for context: WKWebExtensionContext) -> [WKWebExtensionTab] { [self] }
    func activeTab(for context: WKWebExtensionContext) -> WKWebExtensionTab? { self }
    func window(for context: WKWebExtensionContext) -> WKWebExtensionWindow? { self }
    func webView(for context: WKWebExtensionContext) -> WKWebView? { page }
    func url(for context: WKWebExtensionContext) -> URL? { page.url }

    // 原版弹窗和设置共用示例专属的存储，切换面板时保留当前课表。
    func openMenu() {
        closePanel()
        guard let popup = context.action(for: self)?.popupWebView else { failed = true; return }
        popup.configuration.userContentController.add(offline)
        popup.navigationDelegate = self
        showingMenu = true
        panel = popup
    }

    func openSettings(_ fragment: String? = nil) {
        closePanel()
        guard let config = context.webViewConfiguration, let url = context.optionsPageURL else {
            failed = true
            return
        }
        config.userContentController.add(offline)
        let options = WKWebView(frame: .zero, configuration: config)
        options.navigationDelegate = self
        panel = options
        var target = URLComponents(url: url, resolvingAgainstBaseURL: false)
        target?.fragment = fragment
        options.load(URLRequest(url: target?.url ?? url))
    }

    func closePanel() {
        panel?.navigationDelegate = nil
        if showingMenu { context.action(for: self)?.closePopup() }
        showingMenu = false
        panel = nil
    }

    // 主页面只放行一次由 loadHTMLString 建立的文档，以及源自该文档的 Blob 下载。
    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard !closed, let url = action.request.url else { return .cancel }
        if view === page {
            if let next = pendingPage, action.navigationType == .other, action.targetFrame?.isMainFrame == true,
               url == next || url.absoluteString == "about:blank" {
                pendingPage = nil
                return .allow
            }
            if action.shouldPerformDownload && url.scheme == "blob" && site == .tss &&
                url.absoluteString.hasPrefix("blob:https://tss.ucsd.edu/") && download == nil && exported == nil {
                return .download
            }
            return .cancel
        }
        guard view === panel else { return .cancel }
        if url.scheme == context.baseURL.scheme && url.host == context.baseURL.host {
            if url.path == context.optionsPageURL?.path && (action.targetFrame == nil || showingMenu) {
                openSettings(url.fragment)
                return .cancel
            }
            return .allow
        }
        if action.navigationType == .linkActivated && Self.publicLinks.contains(url.absoluteString) {
            openGuide?(url)
        }
        return .cancel
    }

    private static let publicLinks = [
        "https://github.com/Relay-studio-ucsd/TritonCal",
        "https://github.com/Relay-studio-ucsd/TritonCal/blob/main/extension/PRIVACY.md"
    ]

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        if view === page { context.didChangeTabProperties(.URL, for: self) }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if !closed { failed = true }
    }

    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled && !closed { failed = true }
    }

    // WebKit 需要独占的新路径，固定文件名以外的下载全部拒绝。
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        guard !closed && self.download == nil else { download.cancel { _ in }; return }
        self.download = download
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String) async -> URL? {
        guard !closed, self.download === download, SampleExport.formats[suggestedFilename] != nil else { return nil }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
            let url = folder.appendingPathComponent(suggestedFilename)
            destination = url
            return url
        } catch {
            failed = true
            return nil
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard self.download === download, let file = destination else { return }
        defer { cleanDownload() }
        do { exported = try SampleExport(filename: file.lastPathComponent, data: Data(contentsOf: file)) }
        catch { failed = true }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        guard self.download === download else { return }
        failed = !closed
        cleanDownload()
    }

    private func cleanDownload() {
        if let destination { try? FileManager.default.removeItem(at: destination.deletingLastPathComponent()) }
        download = nil
        destination = nil
    }

    func close() {
        guard !closed else { return }
        closed = true
        closePanel()
        download?.cancel { _ in }
        cleanDownload()
        exported = nil
        page.stopLoading()
        page.navigationDelegate = nil
        page.configuration.userContentController.removeAllUserScripts()
        try? controller.unload(context)
        controller.delegate = nil
    }
}
