import FolioKit
import UIKit
import UserNotifications

/// Push notifications: iOS hands the phone's address here, and a tapped
/// notification opens the booking it is about.
@MainActor
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    let model = AppModel()

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        model.didRegister(deviceToken: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        // No notifications on this phone (e.g. the Simulator without a push setup); the app works the same.
    }

    /// While the app is open: show it anyway, and refresh what's on screen.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        Task { @MainActor in self.model.changedHere() }
        completionHandler([.banner, .list, .sound])
    }

    /// Tapped: open the booking.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        let bookingId = (response.notification.request.content.userInfo["bookingId"] as? NSNumber)?.intValue
        Task { @MainActor in
            if let bookingId { self.model.open(bookingId: bookingId) }
        }
        completionHandler()
    }
}
