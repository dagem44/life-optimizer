import Capacitor
import UIKit

/// The bridge from Apple Health to the app's own screens. The other half is src/health/apple.ts.
@objc(LifeHealthPlugin)
public class LifeHealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LifeHealthPlugin"
    public let jsName = "LifeHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise)
    ]

    /// Shared, because iOS can wake the app for new health data before any screen exists.
    static let reader = HealthReader()
    static let changed = Notification.Name("life-health-changed")

    static func watch() {
        reader.watch { DispatchQueue.main.async { NotificationCenter.default.post(name: changed, object: nil) } }
    }

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(tell), name: Self.changed, object: nil)
    }
    @objc private func tell() { notifyListeners("changed", data: [:]) }

    @objc func available(_ call: CAPPluginCall) { call.resolve(["available": HealthReader.available]) }

    @objc func connect(_ call: CAPPluginCall) {
        Task {
            do {
                try await Self.reader.connect()
                Self.watch()
                call.resolve()
            } catch { call.reject("Apple Health said no: \(error.localizedDescription)") }
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        let days = call.getInt("days") ?? 14
        Task { call.resolve(["days": await Self.reader.read(days: days)]) }
    }
}

class LifeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() { bridge?.registerPluginInstance(LifeHealthPlugin()) }
}
