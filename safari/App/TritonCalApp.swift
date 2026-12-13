import SafariServices
import SwiftUI

@main
struct TritonCalApp: App {
    var body: some Scene {
        #if os(macOS)
        Window("TritonCal", id: "setup") {
            SetupView().frame(minWidth: 410, minHeight: 460)
        }
        .defaultSize(width: 490, height: 640)
        .windowResizability(.contentMinSize)
        Window("Sample timetable", id: "sample") {
            SampleView().frame(minWidth: 380, minHeight: 430)
        }
        .defaultLaunchBehavior(.suppressed)
        .restorationBehavior(.disabled)
        .defaultSize(width: 1120, height: 760)
        .windowResizability(.contentMinSize)
        #else
        WindowGroup { SetupView() }
        #endif
    }
}

// 启用说明和离线示例使用同一套外观，用户的真实课表始终留在 Safari。
private struct SetupView: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.scenePhase) private var phase
    @State private var enabled: Bool?
    @State private var failed = false
    #if os(macOS)
    @Environment(\.openWindow) private var openWindow
    #else
    @State private var showingSample = false
    #endif

    private let identifier = (Bundle.main.bundleIdentifier ?? "") + ".Extension"
    private let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
    private var dark: Bool { scheme == .dark }
    private var canvas: Color {
        dark ? Color(red: 0.157, green: 0.145, blue: 0.188) : Color(red: 0.914, green: 0.906, blue: 0.929)
    }
    private var accent: Color {
        dark ? Color(red: 0.765, green: 0.184, blue: 0.439) : Color(red: 0.780, green: 0.208, blue: 0.447)
    }

    var body: some View {
        GeometryReader { bounds in
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    HStack(spacing: 16) {
                        Image("Brand").resizable().scaledToFit()
                            .frame(width: 58, height: 58)
                            .background(canvas, in: RoundedRectangle(cornerRadius: 16))
                            .shadow(color: .black.opacity(dark ? 0.42 : 0.15), radius: 5, x: 4, y: 4)
                            .shadow(color: .white.opacity(dark ? 0.09 : 0.9), radius: 5, x: -4, y: -4)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: "TritonCal").font(.title.bold())
                            Text(verbatim: "Safari · " + version).font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                    VStack(alignment: .leading, spacing: 14) {
                        Label(enabled == true ? "Enabled in Safari" : "Set up TritonCal",
                              systemImage: enabled == true ? "checkmark.circle" : "safari")
                            .font(.headline)
                        if enabled != true {
                            #if os(macOS)
                            Text("In Safari, choose Settings → Extensions and enable TritonCal.")
                            #else
                            Text("Open Settings → Apps → Safari → Extensions → TritonCal and turn it on.")
                            #endif
                        }
                        Text("In Safari, allow access to the sites you use. Reload TSS Student Overview and choose Export beside More in Upcoming Classes.")
                        Text("Use the TritonCal menu in Safari for language, themes and site settings.")
                    }
                    .font(.body).lineSpacing(3)
                    .frame(maxWidth: .infinity, alignment: .leading).padding(20)
                    .background(RoundedRectangle(cornerRadius: 18).fill(canvas
                        .shadow(.inner(color: .black.opacity(dark ? 0.38 : 0.14), radius: 5, x: 4, y: 4))
                        .shadow(.inner(color: .white.opacity(dark ? 0.09 : 0.95), radius: 5, x: -4, y: -4))))
                    #if os(macOS)
                    settingsButton
                    #else
                    if #available(iOS 26.2, *) { settingsButton }
                    #endif
                    if failed {
                        Text("Couldn’t open Safari settings. Open the Extensions pane in Safari settings manually.")
                            .font(.callout).foregroundStyle(.secondary)
                    }
                    Button {
                        #if os(macOS)
                        openWindow(id: "sample")
                        #else
                        showingSample = true
                        #endif
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "calendar").font(.title2).foregroundStyle(accent)
                            VStack(alignment: .leading, spacing: 3) {
                                Text("Try a sample timetable").font(.headline)
                                Text("Fictional classes, offline. No sign-in needed.")
                                    .font(.callout).foregroundStyle(.secondary)
                            }
                            Spacer()
                            Image(systemName: "chevron.right").foregroundStyle(.secondary)
                        }
                        .padding(14).contentShape(Rectangle())
                        .overlay(RoundedRectangle(cornerRadius: 14).stroke(.secondary.opacity(0.35)))
                    }
                    .buttonStyle(.plain)
                    #if os(iOS)
                    .fullScreenCover(isPresented: $showingSample) { SampleView() }
                    #endif
                    // 启用扩展前即可查看政策。只有用户点击时才由系统浏览器打开链接。
                    VStack(alignment: .leading, spacing: 6) {
                        Text("TritonCal processes your timetable on this device. Manage website access in Safari settings.")
                            .foregroundStyle(.secondary)
                        Link("Privacy Policy", destination: URL(string: "https://github.com/Relay-studio-ucsd/TritonCal/blob/v1.0.1/extension/PRIVACY.md")!)
                    }
                    .font(.callout)
                }
                .padding(26).frame(maxWidth: 510)
                .frame(maxWidth: .infinity, minHeight: bounds.size.height)
            }
        }
        .background(canvas.ignoresSafeArea())
        .task(id: phase) {
            guard phase == .active else { return }
            #if os(macOS)
            enabled = try? await SFSafariExtensionManager.stateOfSafariExtension(withIdentifier: identifier).isEnabled
            #else
            if #available(iOS 26.2, *) {
                enabled = try? await SFSafariExtensionManager.stateOfExtension(withIdentifier: identifier).isEnabled
            }
            #endif
        }
    }

    // iOS 有时只会打开设置首页，所以上面始终展示手动路径。
    private var settingsTitle: LocalizedStringKey {
        #if os(macOS)
        "Open Safari Extensions"
        #else
        "Open Settings"
        #endif
    }

    // 只在用户点击时打开系统设置，由用户决定是否启用及授权。
    private var settingsButton: some View {
        Button {
            failed = false
            #if os(macOS)
            SFSafariApplication.showPreferencesForExtension(withIdentifier: identifier) { error in
                Task { @MainActor in failed = error != nil }
            }
            #else
            if #available(iOS 26.2, *) {
                Task {
                    do { try await SFSafariSettings.openExtensionsSettings(forIdentifiers: [identifier]) }
                    catch { failed = true }
                }
            }
            #endif
        } label: {
            Text(settingsTitle).font(.headline)
                .frame(maxWidth: .infinity).padding(.vertical, 13)
                .foregroundStyle(.white)
                .background(accent, in: RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }
}
