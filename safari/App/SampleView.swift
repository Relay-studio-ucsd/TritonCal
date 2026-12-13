import SwiftUI
import WebKit

// Mac 使用独立可调整窗口，移动设备使用全屏视图。关闭后清除示例设置和内存课表。
struct SampleView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var browser: SampleBrowser?
    @State private var unavailable = false

    var body: some View {
        Group {
            if let browser {
                SampleWorkspace(browser: browser)
            } else if unavailable {
                VStack(spacing: 16) {
                    ContentUnavailableView("Couldn’t open the sample", systemImage: "calendar.badge.exclamationmark")
                    Button("Done") { dismiss() }.padding()
                }
            } else {
                ProgressView("Opening sample…")
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .task {
            guard browser == nil else { return }
            do {
                let local = try await SampleBrowser.make()
                if Task.isCancelled { local.close(); return }
                local.openGuide = { url in openURL(url) }
                browser = local
            } catch { unavailable = true }
        }
        .onDisappear {
            browser?.close()
            browser = nil
        }
    }
}

private struct SampleWorkspace: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var browser: SampleBrowser

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 14) {
                if browser.panel != nil {
                    Button { browser.closePanel() } label: {
                        Label("Back", systemImage: "chevron.left")
                    }
                    Spacer()
                    Text(browser.showingMenu ? "Extension menu" : "Sample settings").font(.headline)
                    Spacer()
                } else {
                    Menu {
                        ForEach(SampleSite.allCases, id: \.self) { site in
                            Button {
                                if site != browser.site { browser.show(site) }
                            } label: {
                                if site == browser.site { Label(site.rawValue, systemImage: "checkmark") }
                                else { Text(verbatim: site.rawValue) }
                            }
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Text(verbatim: browser.site.rawValue).lineLimit(1)
                            Image(systemName: "chevron.down").font(.caption)
                        }
                    }
                    .menuIndicator(.hidden)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityLabel("Sample website")
                    .accessibilityValue(Text(verbatim: browser.site.rawValue))
                    Spacer()
                    Button { browser.openMenu() } label: {
                        Label("Extension menu", systemImage: "puzzlepiece.extension")
                    }
                    .labelStyle(.iconOnly)
                    .help("Extension menu")
                    .keyboardShortcut("k", modifiers: [.command, .shift])
                    Button { browser.openSettings() } label: {
                        Label("Sample settings", systemImage: "gearshape")
                    }
                    .labelStyle(.iconOnly)
                    .help("Sample settings")
                }
                Button("Done") { dismiss() }.fontWeight(.semibold)
            }
            .buttonStyle(.borderless)
            .padding(.horizontal, 16)
            .frame(minHeight: 48)
            .background(.bar)
            Divider()
            ZStack(alignment: .top) {
                SampleWebView(view: browser.page)
                    .opacity(browser.panel == nil ? 1 : 0)
                    .allowsHitTesting(browser.panel == nil)
                    .accessibilityHidden(browser.panel != nil)
                if let panel = browser.panel {
                    SampleWebView(view: panel)
                        .id(ObjectIdentifier(panel))
                        .frame(maxWidth: browser.showingMenu ? 360 : .infinity)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .fileExporter(isPresented: Binding(get: { browser.exported != nil },
                                         set: { if !$0 { browser.exported = nil } }),
                      document: browser.exported, contentType: browser.exported?.type ?? .data,
                      defaultFilename: browser.exported?.filename) { result in
            if case .failure(let error) = result, (error as? CocoaError)?.code != .userCancelled {
                browser.failed = true
            }
        }
        .alert("Couldn’t complete this sample action", isPresented: $browser.failed) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Try again or reopen the sample. Your Safari settings are unchanged.")
        }
    }
}

// 复用同一个 WebKit 页面，切换菜单不重新载入数据。
#if os(macOS)
private struct SampleWebView: NSViewRepresentable {
    let view: WKWebView
    func makeNSView(context: Context) -> WKWebView { view }
    func updateNSView(_ view: WKWebView, context: Context) {}
}
#else
private struct SampleWebView: UIViewRepresentable {
    let view: WKWebView
    func makeUIView(context: Context) -> WKWebView { view }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
#endif
