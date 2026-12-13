import WebKit
import XCTest

// 测试用临时浏览器只呈现内存里的样例。不会加载学生页面或访问 Safari 的个人资料。
@MainActor
private final class FixtureBrowser: NSObject, WKWebExtensionControllerDelegate, WKWebExtensionWindow, WKWebExtensionTab {
    let controller: WKWebExtensionController
    let context: WKWebExtensionContext
    let page: WKWebView
    let bounds: CGRect
    var optionsRequested = false

    init(extension webExtension: WKWebExtension, fixture: String, hosts: [URL]) throws {
        let data = WKWebsiteDataStore.nonPersistent()
        let config = WKWebExtensionController.Configuration.nonPersistent()
        config.defaultWebsiteDataStore = data
        controller = WKWebExtensionController(configuration: config)
        context = WKWebExtensionContext(for: webExtension)
        context.hasAccessToPrivateData = true
        context.setPermissionStatus(.grantedExplicitly, for: .storage)
        context.setPermissionStatus(.grantedExplicitly, for: .activeTab)
        for url in hosts { context.setPermissionStatus(.grantedExplicitly, for: url) }
        let tab = WKWebViewConfiguration()
        tab.preferences.inactiveSchedulingPolicy = .none
        tab.websiteDataStore = data
        tab.webExtensionController = controller
        tab.userContentController.addUserScript(WKUserScript(source: fixture, injectionTime: .atDocumentStart,
                                                            forMainFrameOnly: true))
        #if os(macOS)
        bounds = CGRect(x: 0, y: 0, width: 1280, height: 800)
        #else
        bounds = try XCTUnwrap((UIApplication.shared.connectedScenes.first as? UIWindowScene)?.screen.bounds)
        #endif
        page = WKWebView(frame: bounds, configuration: tab)
        super.init()
        controller.delegate = self
        try controller.load(context)
        XCTAssertTrue(webExtension.errors.isEmpty, "\(webExtension.errors)")
    }

    // 模拟器使用实际应用窗口。Mac 的独立测试进程在屏幕外运行，不会抢占桌面焦点。
    func present() throws {
        #if os(iOS)
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        try XCTUnwrap(scene.keyWindow).addSubview(page)
        #endif
    }

    func close() {
        page.removeFromSuperview()
        try? controller.unload(context)
    }

    // 声明唯一的页面标签，弹窗将通过 WebKit 自己的 tabs API 读取状态。
    func webExtensionController(_ controller: WKWebExtensionController,
                                openWindowsFor context: WKWebExtensionContext) -> [WKWebExtensionWindow] { [self] }
    func webExtensionController(_ controller: WKWebExtensionController,
                                openOptionsPageFor context: WKWebExtensionContext) async throws {
        optionsRequested = true
    }
    func tabs(for context: WKWebExtensionContext) -> [WKWebExtensionTab] { [self] }
    func activeTab(for context: WKWebExtensionContext) -> WKWebExtensionTab? { self }
    func window(for context: WKWebExtensionContext) -> WKWebExtensionWindow? { self }
    func webView(for context: WKWebExtensionContext) -> WKWebView? { page }
    func url(for context: WKWebExtensionContext) -> URL? { page.url }

    func settings() throws -> WKWebView {
        let view = WKWebView(frame: bounds, configuration: try XCTUnwrap(context.webViewConfiguration))
        view.load(URLRequest(url: try XCTUnwrap(context.optionsPageURL)))
        return view
    }

    // 拒绝外部资源和所有网络连接；baseURL 只用于验证扩展的真实域名匹配。
    func load(_ url: URL, html: String = "<html><head></head><body>Fixture</body></html>") {
        let policy = """
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; frame-src about:; img-src blob: data:">
        """
        page.loadHTMLString(html.replacingOccurrences(of: "<head>", with: "<head>" + policy), baseURL: url)
    }
}

@MainActor
final class SafariTests: XCTestCase {
    private let tss = URL(string: "https://tss.ucsd.edu/fiori/#YStudent-Overview")!

    private func fixture(_ name: String) throws -> String {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: name, withExtension: nil))
        return try String(contentsOf: url, encoding: .utf8)
    }

    private func extensionBundle() throws -> Bundle {
        let directory = try XCTUnwrap(Bundle.main.builtInPlugInsURL)
        return try XCTUnwrap(Bundle(url: directory.appendingPathComponent("TritonCal Extension.appex")))
    }

    // 用项目现有的虚构事件构造与 TSS 相同格式的响应，并在页面脚本之前安装离线替身。
    private func timetable(module: Bool = false) throws -> String {
        """
        (() => {
          if (location.hostname !== "tss.ucsd.edu") return;
          const time = value => 'PT' + value.replace(':', 'H') + 'M00S';
          const rows = \(try fixture("term-events.json")).map((item, index) => ({
            EventId: 'TEST-EVENT-' + index, ModuleId: \(module ? "'TEST-MODULE'" : "''"),
            EventName: item.name, CourseName: item.title, Room: item.room, EventIsExam: item.isExam,
            EventDate: '/Date(' + Date.parse(item.date + 'T00:00:00Z') + ')/',
            StartTime: time(item.start), EndTime: time(item.end)
          }));
          window.fetch = async url => {
            const reply = new Response(JSON.stringify({ d: { results: rows } }));
            Object.defineProperty(reply, 'url', { value: url });
            return reply;
          };
          // 模拟 TSS 合并请求，夹入一个不属于课表的虚构字段以验证过滤。
          window.XMLHttpRequest = class extends EventTarget {
            open(method, url) { this.responseURL = new URL(url, location.href).href; }
            send() {
              this.status = 200;
              const events = rows.map(row => ({ ...row, __metadata: { type: 'EVENT_TIMETABLE_SRV.EventList' } }));
              this.responseText = '--sample\\r\\n' + JSON.stringify({ d: { results: [{ skip: 'MUST-BE-FILTERED' }, ...events] } }) + '\\r\\n--sample--';
              this.dispatchEvent(new Event('load'));
            }
          };
          window.captureCount = 0;
          window.addEventListener('message', event => {
            if (event.data?.channel !== 'tritoncal:timetable:v1') return;
            window.captureCount++;
            window.lastKind = event.data.kind;
            window.filtered = !event.data.body.includes('MUST-BE-FILTERED') && JSON.parse(event.data.body).d.results.length === 128;
          });
          window.loadFixture = () => { fetch(location.origin + '/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet'); };
          window.loadBatch = () => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', '/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/$batch');
            xhr.send();
          };
        })();
        """
    }

    // 等待实际 DOM 状态，超时时输出当前样例页的诊断信息。
    private func require(_ view: WKWebView, _ condition: String, seconds: Int = 15,
                         file: StaticString = #filePath, line: UInt = #line) async throws {
        let end = Date().addingTimeInterval(TimeInterval(seconds))
        while Date() < end {
            if (try? await view.evaluateJavaScript("Boolean(\(condition))")) as? Bool == true { return }
            try await Task.sleep(for: .milliseconds(50))
        }
        let state = try? await view.evaluateJavaScript("""
        JSON.stringify({url:location.href, marker:document.documentElement?.dataset, title:document.title,
          capture:window.captureCount, ready:document.readyState, site:document.querySelector('#site-status')?.textContent,
          css:matchMedia('(forced-colors: none)').matches, probe:document.documentElement.dataset.probeError,
          button:document.getElementById('tritoncal-export-button')?.outerHTML, main:window.__tritonCalCaptureInstalled,
          visibility:document.visibilityState, layout:!!document.querySelector('[data-tritoncal-layout]')})
        """)
        let message = "Timed out: \(condition). \(state ?? "Page unavailable")"
        try? await snapshot(view, name: "Failure")
        XCTFail(message, file: file, line: line)
        throw NSError(domain: "TritonCal.Test", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }

    private func snapshot(_ view: WKWebView, name: String) async throws {
        // 等待合成器显示刚刚通过断言的状态。
        try await Task.sleep(for: .milliseconds(120))
        let image = try await view.takeSnapshot(configuration: nil)
        let attachment = XCTAttachment(image: image)
        attachment.lifetime = .keepAlways
        attachment.name = name
        add(attachment)
    }

    // 使用原封不动的嵌入式扩展测试页面主世界、弹窗消息、设置同步和焦点返回。
    func testInstalledResourcesAndInteractions() async throws {
        let webExtension = try await WKWebExtension(appExtensionBundle: extensionBundle())
        let browser = try FixtureBrowser(extension: webExtension, fixture: timetable(), hosts: [tss])
        defer { browser.close() }
        XCTAssertTrue(webExtension.displayName?.contains("TritonCal") == true)
        XCTAssertEqual(webExtension.version, try extensionBundle().object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String)
        let command = try XCTUnwrap(browser.context.commands.first { $0.id == "_execute_action" })
        XCTAssertEqual(command.activationKey?.lowercased(), "k")
        XCTAssertTrue(command.modifierFlags.contains([.command, .shift]))
        try browser.present()
        browser.load(tss, html: try fixture("tss-layout.html"))
        let page = browser.page
        let button = "document.getElementById('tritoncal-export-button')"
        let layout = "document.querySelector('[data-tritoncal-layout=smart]')"
        let editor = "document.getElementById('tritoncal-week-root')"
        try await require(page, "window.__tritonCalCaptureInstalled && \(button)?.disabled")
        #if os(iOS)
        try await require(page, "document.visibilityState === 'visible'")
        try await require(page, layout)
        #endif
        try await snapshot(page, name: "Before-Capture")
        try await page.evaluateJavaScript("loadBatch()")
        try await require(page, "captureCount === 1 && lastKind === 'batch' && filtered && !\(button).disabled")
        try await page.evaluateJavaScript("\(button).focus(); \(button).click()")
        try await require(page, "\(editor)?.style.display === 'block' && document.activeElement === \(editor)")
        try await snapshot(page, name: "Timetable")
        try await page.evaluateJavaScript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); void 0")
        try await require(page, "\(editor).style.display === 'none' && document.activeElement === \(button)")

        let settings = try browser.settings()
        try await require(settings, "document.documentElement.dataset.settingsReady === 'true'")
        try await settings.evaluateJavaScript("""
          window.choose = (id, value) => {
            const control = document.getElementById(id);
            control.value = value; control.dispatchEvent(new Event('change'));
          };
          choose('theme-select', 'dark'); choose('language-select','zh_CN')
        """)
        try await require(page, "\(button).textContent === '导出' && document.documentElement.dataset.tritoncalSiteTheme === 'dark'")
        try await snapshot(settings, name: "Settings-Chinese-Dark")
        let action = try XCTUnwrap(browser.context.action(for: browser))
        XCTAssertTrue(action.isEnabled && action.presentsPopup)
        XCTAssertNotNil(action.icon(for: CGSize(width: 32, height: 32)))
        let popup = try XCTUnwrap(action.popupWebView)
        popup.frame = CGRect(x: 0, y: 0, width: 360, height: 640)
        try await require(popup, "document.documentElement.dataset.popupReady === 'true' && document.getElementById('site-status').dataset.state === 'dark'")
        try await require(popup, "document.documentElement.scrollWidth <= innerWidth && document.body.scrollHeight <= 600")
        try await require(popup, "document.querySelector('#open-interface-settings').hash === '#global' && document.querySelector('#open-website-settings').hash === '#tss'")
        try await require(settings, "document.documentElement.scrollWidth <= innerWidth")
        try await snapshot(popup, name: "Popup-Chinese-Dark")
        try await popup.evaluateJavaScript("document.querySelector('#page-appearance-toggle').click()")
        try await require(page, "!document.documentElement.dataset.tritoncalSiteTheme && !\(button).disabled")
        try await require(settings, "!document.querySelector('#site-tss').checked")
        try await settings.evaluateJavaScript("document.querySelector('#site-tss').click()")
        try await require(popup, "document.querySelector('#page-appearance-toggle').checked")
        try await popup.evaluateJavaScript("document.querySelector('#smart-layout').click(); document.querySelector('#schedule-export').click()")
        try await require(page, "!\(layout) && !\(button)")
        try await require(settings, "!document.querySelector('#smart-layout').checked && !document.querySelector('#schedule-export').checked")
        try await settings.evaluateJavaScript("""
          document.querySelector('#schedule-export').click(); document.querySelector('#smart-layout').click();
          choose('language-select','en'); choose('site-theme-tss','light')
        """)
        try await require(page, "\(button)?.textContent === 'Export' && !\(button).disabled")
        #if os(iOS)
        try await require(page, layout)
        #endif
        try await require(popup, "document.querySelector('#site-status').dataset.state === 'original' && document.querySelector('#schedule-export').checked")
        try await popup.evaluateJavaScript("document.querySelector('#open-options').click()")
        for _ in 0..<40 where !browser.optionsRequested { try await Task.sleep(for: .milliseconds(50)) }
        XCTAssertTrue(browser.optionsRequested)
        XCTAssertTrue(browser.context.errors.isEmpty, "\(browser.context.errors)")
    }

    // 依次验证所有授权主机、各组独立开关、相关子框架和排除的登录路径。
    func testSiteThemes() async throws {
        let bundle = try extensionBundle()
        let manifest = try JSONSerialization.jsonObject(with: Data(contentsOf: XCTUnwrap(bundle.url(forResource: "manifest", withExtension: "json")))) as? [String: Any]
        let scripts = try XCTUnwrap(manifest?["content_scripts"] as? [[String: Any]])
        let hosts = Set(scripts.flatMap { $0["matches"] as? [String] ?? [] }).compactMap { URL(string: String($0.dropLast())) }
        XCTAssertEqual(hosts.count, 16)
        let browser = try await FixtureBrowser(extension: WKWebExtension(appExtensionBundle: bundle), fixture: "", hosts: hosts)
        defer { browser.close() }
        let settings = try browser.settings()
        try await require(settings, "document.documentElement.dataset.settingsReady === 'true'")
        try await settings.evaluateJavaScript("TritonCalTheme.setPreference('dark'); void 0")
        try await require(settings, "document.querySelector('#theme-select').value === 'dark'")
        try await require(settings, "document.querySelectorAll('select[id^=site-theme-]').length === 8")
        let page = browser.page
        var checked = Set<String>()
        for url in hosts.sorted(by: { $0.absoluteString < $1.absoluteString }) {
            browser.load(url)
            try await require(page, "location.href === '\(url.absoluteString)' && document.documentElement.dataset.tritoncalSiteTheme === 'dark'")
            try await require(page, "getComputedStyle(document.documentElement).colorScheme === 'dark'")
            if url.host != tss.host {
                try await require(page, "!window.__tritonCalCaptureInstalled && !document.getElementById('tritoncal-week-root')")
            }
            let group = try await settings.evaluateJavaScript("TritonCalSitePreferences.forUrl('\(url.absoluteString)')")
            let id = try XCTUnwrap(group as? String)
            if checked.insert(id).inserted {
                let toggle = "document.getElementById('site-\(id)').click()"
                try await settings.evaluateJavaScript(toggle)
                try await require(page, "!document.documentElement.dataset.tritoncalSiteTheme")
                try await settings.evaluateJavaScript(toggle)
                try await require(page, "document.documentElement.dataset.tritoncalSiteTheme === 'dark'")
            }
        }
        XCTAssertEqual(checked.count, 8)
        browser.load(tss, html: "<html><head></head><body><iframe src='about:blank'></iframe></body></html>")
        try await require(page, "window.__tritonCalCaptureInstalled && window.frames[0]?.document.documentElement.dataset.tritoncalSiteTheme === 'dark'")
        try await require(page, "!window.frames[0].__tritonCalCaptureInstalled")
        try await settings.evaluateJavaScript("document.querySelector('#site-tss').click()")
        try await require(page, "!document.documentElement.dataset.tritoncalSiteTheme && !window.frames[0].document.documentElement.dataset.tritoncalSiteTheme")
        let excluded = URL(string: "https://canvas.ucsd.edu/login")!
        browser.load(excluded)
        try await require(page, "location.pathname === '/login' && document.readyState === 'complete' && !document.documentElement.dataset.tritoncalSiteTheme")
    }
}

// 测试只接收源自本地 Blob 的下载，不在系统的下载目录或日历中留下记录。
@MainActor
private final class Downloads: NSObject, WKNavigationDelegate, WKDownloadDelegate {
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    var finished = 0
    var error: Error?
    var current: WKDownload?

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        action.shouldPerformDownload && action.request.url?.scheme == "blob" ? .download : .cancel
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        current = download
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String) async -> URL? {
        let expected = ["tritoncal-courses.ics", "tritoncal-offline.html", "tritoncal-timetable.svg", "tritoncal-timetable.png"]
        guard expected.contains(suggestedFilename) else {
            XCTFail("Unexpected download name: \(suggestedFilename)")
            return nil
        }
        return directory.appendingPathComponent(suggestedFilename)
    }

    func downloadDidFinish(_ download: WKDownload) { finished += 1; current = nil }
    func download(_ download: WKDownload, didFailWithError failure: Error, resumeData: Data?) {
        error = failure
        current = nil
    }
}

extension SafariTests {
    // 临时副本只在隔离世界中额外加载一段测试驱动，生产包不包含测试入口。
    private func instrumentedExtension(at folder: URL) async throws -> WKWebExtension {
        let bundle = try extensionBundle()
        let source = try XCTUnwrap(bundle.resourceURL)
        let files = FileManager.default
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        for name in ["shared", "sites", "_locales", "icons", "options", "popup"] {
            try files.copyItem(at: source.appendingPathComponent(name), to: folder.appendingPathComponent(name))
        }
        let file = source.appendingPathComponent("manifest.json")
        var manifest = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any])
        var entries = try XCTUnwrap(manifest["content_scripts"] as? [[String: Any]])
        let index = try XCTUnwrap(entries.firstIndex { ($0["js"] as? [String])?.contains("sites/tss/content.js") == true })
        entries[index]["js"] = ["EditorProbe.js"] + (try XCTUnwrap(entries[index]["js"] as? [String]))
        manifest["content_scripts"] = entries
        try JSONSerialization.data(withJSONObject: manifest).write(to: folder.appendingPathComponent("manifest.json"))
        try fixture("EditorProbe.js").write(to: folder.appendingPathComponent("EditorProbe.js"), atomically: true, encoding: .utf8)
        return try await WKWebExtension(resourceBaseURL: folder)
    }

    // 导出校验与商店截图都走相同的真实控件和虚构的学期查询。
    private func editorBrowser(in directory: URL) async throws -> FixtureBrowser {
        let webExtension = try await instrumentedExtension(at: directory.appendingPathComponent("extension"))
        return try FixtureBrowser(extension: webExtension, fixture: timetable(module: true), hosts: [tss])
    }

    private func openEditor(_ browser: FixtureBrowser) async throws {
        try browser.present()
        browser.load(tss, html: try fixture("tss-export.html"))
        let page = browser.page
        let button = "document.getElementById('tritoncal-export-button')"
        try await require(page, "\(button)?.disabled && window.__tritonCalCaptureInstalled")
        try await page.evaluateJavaScript("loadFixture()")
        try await require(page, "captureCount === 1 && lastKind === 'direct' && filtered && !\(button).disabled && !document.documentElement.dataset.lookups")
        try await page.evaluateJavaScript("\(button).click()")
        try await require(page, "document.documentElement.dataset.quarter === 'retry'")
        try await drive(page, "retry")
        try await require(page, "document.documentElement.dataset.quarter === 'ready'")
    }

    private func drive(_ page: WKWebView, _ step: String) async throws {
        try await page.evaluateJavaScript("""
            document.documentElement.dataset.command = '\(step)';
            document.dispatchEvent(new Event('tritoncal-test')); void 0
        """)
        try await require(page, "document.documentElement.dataset.completed === '\(step)'", seconds: 2)
    }

    // 只导出当前 WebKit 视图的原始像素，使用商店要求的不透明 RGB PNG。
    private func storeSnapshot(_ view: WKWebView, name: String) async throws {
        try await Task.sleep(for: .milliseconds(300))
        let snapshot = try await view.takeSnapshot(configuration: nil)
        #if os(macOS)
        let source = try XCTUnwrap(snapshot.cgImage(forProposedRect: nil, context: nil, hints: nil))
        #else
        let source = try XCTUnwrap(snapshot.cgImage)
        #endif
        let space = try XCTUnwrap(CGColorSpace(name: CGColorSpace.sRGB))
        let pixels = try XCTUnwrap(CGContext(data: nil, width: source.width, height: source.height,
            bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
        let bounds = CGRect(x: 0, y: 0, width: source.width, height: source.height)
        pixels.setFillColor(gray: 1, alpha: 1)
        pixels.fill(bounds)
        pixels.draw(source, in: bounds)
        let png = NSMutableData()
        let writer = try XCTUnwrap(CGImageDestinationCreateWithData(png, "public.png" as CFString, 1, nil))
        CGImageDestinationAddImage(writer, try XCTUnwrap(pixels.makeImage()), nil)
        XCTAssertTrue(CGImageDestinationFinalize(writer))
        let attachment = XCTAttachment(data: png as Data, uniformTypeIdentifier: "public.png")
        attachment.lifetime = .keepAlways
        attachment.name = "Store-\(name).png"
        add(attachment)
    }

    func testAppStoreScreenshots() async throws {
        for (locale, language, title) in [("en-US", "en", "Export"), ("zh-Hans", "zh_CN", "导出")] {
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            defer { try? FileManager.default.removeItem(at: directory) }
            let browser = try await editorBrowser(in: directory)
            defer { browser.close() }
            let settings = try browser.settings()
            try await require(settings, "document.documentElement.dataset.settingsReady === 'true'")
            try await settings.evaluateJavaScript("""
              window.choose = (id, value) => {
                const control = document.getElementById(id);
                control.value = value; control.dispatchEvent(new Event('change'));
              };
              choose('language-select','\(language)'); choose('theme-select','light')
            """)
            try await require(settings, "document.documentElement.dataset.theme === 'light' && document.getElementById('language-select').value === '\(language)'")
            try await openEditor(browser)
            let page = browser.page
            try await require(page, "document.getElementById('tritoncal-export-button').textContent === '\(title)'")
            try await storeSnapshot(page, name: "\(locale)-01-timetable")
            try await drive(page, "store-week")
            try await storeSnapshot(page, name: "\(locale)-02-week")
            try await drive(page, "store-exports")
            try await storeSnapshot(page, name: "\(locale)-03-exports")
            try await settings.evaluateJavaScript("choose('theme-select','dark')")
            try await require(settings, "document.documentElement.dataset.theme === 'dark'")
            try await storeSnapshot(settings, name: "\(locale)-04-settings")
        }
    }

    func testEditorAndDownloads() async throws {
        let files = FileManager.default
        let downloads = Downloads()
        let directory = downloads.directory
        defer { try? files.removeItem(at: directory) }
        let browser = try await editorBrowser(in: directory)
        defer { browser.close() }
        try await openEditor(browser)
        let page = browser.page
        try await drive(page, "exercise")
        try await snapshot(page, name: "Editor-After-Controls")
        page.navigationDelegate = downloads
        func download(_ step: String) async throws {
            let index = downloads.finished
            try await drive(page, step)
            let limit = Date().addingTimeInterval(15)
            while downloads.finished <= index && Date() < limit {
                if let error = downloads.error { throw error }
                try await Task.sleep(for: .milliseconds(50))
            }
            XCTAssertEqual(downloads.finished, index + 1, "Missing download: \(step)")
        }
        for step in ["ics", "offline", "svg", "png"] { try await download(step) }
        for url in try files.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
            where url.lastPathComponent.hasPrefix("tritoncal-") {
            let sample = XCTAttachment(contentsOfFile: url)
            sample.lifetime = .keepAlways
            sample.name = url.lastPathComponent
            add(sample)
        }
        let calendar = directory.appendingPathComponent("tritoncal-courses.ics")
        let ics = try String(contentsOf: calendar, encoding: .utf8)
        XCTAssertEqual(ics.components(separatedBy: "BEGIN:VEVENT").count - 1, 128)
        XCTAssertTrue(ics.contains("DTSTART;TZID=America/Los_Angeles:20260925T130000"))
        XCTAssertTrue(ics.contains("DTSTART;TZID=America/Los_Angeles:20261204T130000"))
        XCTAssertFalse(ics.contains("DTSTART;TZID=America/Los_Angeles:20261126"))
        XCTAssertFalse(ics.contains("TEST-EVENT-"))
        let offline = try String(contentsOf: directory.appendingPathComponent("tritoncal-offline.html"), encoding: .utf8)
        XCTAssertFalse(offline.contains("TEST-MODULE"))
        XCTAssertFalse(offline.contains("TEST-EVENT-"))
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let standalone = WKWebView(frame: browser.bounds, configuration: config)
        standalone.loadHTMLString(offline, baseURL: nil)
        try await require(standalone, "document.querySelector('#week .event') && JSON.parse(document.querySelector('#schedule-data').textContent).length === 128")
        try await standalone.evaluateJavaScript("window.start = document.querySelector('#range').textContent; document.querySelector('#previous').click()")
        try await require(standalone, "document.querySelector('#range').textContent !== window.start")
        try await standalone.evaluateJavaScript("document.querySelector('#next').click()")
        try await require(standalone, "document.querySelector('#range').textContent === window.start")
        try await snapshot(standalone, name: "Offline")
        let vector = try Data(contentsOf: directory.appendingPathComponent("tritoncal-timetable.svg"))
        standalone.load(vector, mimeType: "image/svg+xml", characterEncodingName: "utf-8", baseURL: URL(string: "about:blank")!)
        try await require(standalone, "document.querySelector('svg') && document.querySelectorAll('rect[data-kind=event]').length === 13 && document.documentElement.textContent.includes('CSE-101')")
        let size = try await standalone.evaluateJavaScript("[document.documentElement.width.baseVal.value, document.documentElement.height.baseVal.value]")
        let expected = try XCTUnwrap(size as? [Double])
        let png = directory.appendingPathComponent("tritoncal-timetable.png")
        let source = try XCTUnwrap(CGImageSourceCreateWithURL(png as CFURL, nil))
        let image = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary))
        XCTAssertEqual(image.width, Int(floor(expected[0] * 4)))
        XCTAssertEqual(image.height, Int(floor(expected[1] * 4)))
        try await snapshot(standalone, name: "Vector")

        #if os(macOS)
        // 加上浏览器工具栏后，视口可能比整台设备明显更矮。
        for (width, height) in [(375, 620), (812, 320), (932, 370)] {
            page.frame = CGRect(x: 0, y: 0, width: width, height: height)
            try await require(page, "document.documentElement.dataset.viewport === '\(width)' && innerHeight === \(height)")
            try await drive(page, "resize-\(width)")
            try await snapshot(page, name: "Timetable-\(width)")
            if height < 400 {
                let path = directory.appendingPathComponent("tritoncal-timetable.svg")
                try files.removeItem(at: path)
                try await download("svg")
                let export = try String(contentsOf: path, encoding: .utf8)
                XCTAssertEqual(export.components(separatedBy: "data-kind=\"event\"").count - 1, 13)
                XCTAssertTrue(export.contains("CSE-101"))
            }
        }
        page.frame = browser.bounds
        #endif

        // 在 Mac 离屏测试中也验证仪表板的重排和还原，避免依赖主机的窗口可见性。
        page.navigationDelegate = nil
        browser.load(tss, html: try fixture("tss-layout.html"))
        let layout = "document.querySelector('[data-tritoncal-layout=smart]')"
        try await require(page, layout)
        try await snapshot(page, name: "Smart-Layout")
        try await page.evaluateJavaScript("location.hash = 'other'")
        try await require(page, "!\(layout)")
    }
}

extension SafariTests {
    // 与实际视图相同的控制器和随包数据。桌面测试无窗口，避免抢占用户焦点。
    private func presentSample(_ browser: SampleBrowser) throws {
        #if os(macOS)
        browser.page.frame = CGRect(x: 0, y: 0, width: 1120, height: 715)
        #else
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let window = try XCTUnwrap(scene.keyWindow)
        browser.page.frame = window.bounds.insetBy(dx: 0, dy: 50)
        window.addSubview(browser.page)
        #endif
    }

    func testOfflineSample() async throws {
        let app = Bundle.main
        let browser = try await SampleBrowser.make(app: app)
        defer { browser.close() }
        let page = browser.page
        try presentSample(browser)
        defer { page.removeFromSuperview() }
        XCTAssertFalse(page.configuration.websiteDataStore.isPersistent)
        XCTAssertFalse(browser.controller.configuration.isPersistent)
        let button = "document.querySelector('#tritoncal-export-button')"
        try await require(page, "document.querySelectorAll('#classes .item').length === 2 && \(button) && !\(button).disabled")
        try await require(page, "location.hash === '#YStudent-Overview' && document.querySelectorAll('#courses .item').length === 4")
        #if os(iOS)
        try await require(page, "document.querySelector('[data-tritoncal-layout=smart] .sapUshellEasyScanLayoutInner')?.firstElementChild.id === 'sample--card12'")
        #endif
        try await page.evaluateJavaScript("document.querySelector('[aria-controls=more]').click()")
        try await require(page, "!document.getElementById('more').hidden")
        try await page.evaluateJavaScript("document.querySelector('[aria-controls=more]').click()")
        try await snapshot(page, name: "Sample-Overview")
        try await page.evaluateJavaScript("\(button).click()")
        try await require(page, "document.getElementById('tritoncal-week-root')?.style.display === 'block'")
        try await snapshot(page, name: "Sample-Timetable")
        try await page.evaluateJavaScript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); void 0")

        browser.openMenu()
        let popup = try XCTUnwrap(browser.panel)
        popup.frame = CGRect(x: 0, y: 0, width: 360, height: 620)
        try await require(popup, "document.documentElement.dataset.popupReady === 'true' && document.querySelector('#page-host')?.textContent === 'tss.ucsd.edu'")
        try await popup.evaluateJavaScript("document.querySelector('#smart-layout').click(); document.querySelector('#schedule-export').click()")
        try await require(page, "!\(button) && !document.querySelector('[data-tritoncal-layout]')")
        try await popup.evaluateJavaScript("document.querySelector('#open-options').click()")
        for _ in 0..<40 where browser.showingMenu { try await Task.sleep(for: .milliseconds(50)) }
        XCTAssertFalse(browser.showingMenu)
        let settings = try XCTUnwrap(browser.panel)
        try await require(settings, "document.documentElement.dataset.settingsReady === 'true' && !document.querySelector('#schedule-export').checked")
        try await settings.evaluateJavaScript("""
            document.querySelector('#schedule-export').click()
            document.querySelector('#smart-layout').click()
            TritonCalTheme.setPreference('dark'); void 0
        """)
        try await require(page, "document.documentElement.dataset.tritoncalSiteTheme === 'dark' && !\(button)?.disabled")
        browser.closePanel()
        for site in SampleSite.allCases where site != .tss {
            browser.show(site)
            try await require(page, "location.href === '\(site.origin.absoluteString)' && document.documentElement.dataset.tritoncalSiteTheme === 'dark' && !document.querySelector('#appearance').hidden")
            try await require(page, "!window.__tritonCalCaptureInstalled && !\(button) && !document.querySelector('#classes')")
        }
        browser.show(.tss)
        try await require(page, "location.href === '\(SampleSite.tss.origin.absoluteString)' && \(button) && !\(button).disabled")
        try await require(page, "performance.getEntriesByType('resource').every(r => !r.name.startsWith('http'))")
        browser.openMenu()
        let reopened = try XCTUnwrap(browser.panel)
        try await require(reopened, "document.documentElement.dataset.popupReady === 'true' && document.querySelector('#site-status')?.dataset.state === 'dark'")
        try await reopened.evaluateJavaScript("document.getElementById('open-website-settings').click()")
        for _ in 0..<40 where browser.showingMenu { try await Task.sleep(for: .milliseconds(50)) }
        try await require(XCTUnwrap(browser.panel), "location.hash === '#tss' && document.documentElement.dataset.settingsReady === 'true'")
        XCTAssertFalse(browser.failed)
        XCTAssertTrue(browser.context.errors.isEmpty, "\(browser.context.errors)")
        browser.close()
        let fresh = try await SampleBrowser.make(app: app)
        defer { fresh.close() }
        fresh.openSettings()
        try await require(XCTUnwrap(fresh.panel), "document.documentElement.dataset.settingsReady === 'true' && document.querySelector('#theme-select').value === 'auto'")
    }

    // 测试副本只添加驱动原版封闭 Shadow DOM 的探针，实际导出和下载仍由宿主完成。
    func testSampleExports() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let app = Bundle.main
        let webExtension = try await instrumentedExtension(at: directory.appendingPathComponent("extension"))
        let browser = try await SampleBrowser(extension: webExtension, app: app)
        defer { browser.close() }
        let page = browser.page
        try presentSample(browser)
        defer { page.removeFromSuperview() }
        try await require(page, "document.getElementById('tritoncal-export-button')?.disabled === false")
        try await page.evaluateJavaScript("document.getElementById('tritoncal-export-button').click()")
        try await require(page, "document.getElementById('tritoncal-week-root')?.style.display === 'block'")
        try await drive(page, "store-week")
        try await drive(page, "view:final")
        try await drive(page, "store-exports")
        for (step, name) in [("ics", "courses.ics"), ("offline", "offline.html"), ("svg", "timetable.svg"), ("png", "timetable.png")] {
            try await drive(page, step)
            let limit = Date().addingTimeInterval(18)
            while browser.exported == nil && !browser.failed && Date() < limit {
                try await Task.sleep(for: .milliseconds(50))
            }
            let document = try XCTUnwrap(browser.exported, "Missing sample export: \(step)")
            XCTAssertEqual(document.filename, "tritoncal-\(name)")
            XCTAssertGreaterThan(document.data.count, 1000)
            if step == "png" {
                let source = try XCTUnwrap(CGImageSourceCreateWithData(document.data as CFData, nil))
                XCTAssertNotNil(CGImageSourceCreateImageAtIndex(source, 0, nil))
            } else {
                let body = try XCTUnwrap(String(data: document.data, encoding: .utf8))
                XCTAssertTrue(body.contains("CSE-101"))
                if step == "ics" { XCTAssertEqual(body.components(separatedBy: "BEGIN:VEVENT").count - 1, 128) }
                if step == "svg" { XCTAssertEqual(body.components(separatedBy: "data-kind=\"event\"").count - 1, 13) }
            }
            browser.exported = nil
        }
        try await require(page, "!document.documentElement.dataset.lookups && !document.documentElement.dataset.probeError")
        XCTAssertThrowsError(try SampleExport(filename: "../other.txt", data: Data([1])))
        XCTAssertThrowsError(try SampleExport(filename: "tritoncal-courses.ics", data: Data()))
        XCTAssertFalse(browser.failed)
    }
}
