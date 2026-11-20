import UIKit

/// The UI is designed in phone points, which look tiny on an iPad. So on iPad
/// the window is zoomed: React Native lays out in a phone-like point space and
/// UIKit magnifies everything. Phones are never zoomed.
/// Android counterpart: TabletZoom.kt.
enum TabletZoom {
  private static let phoneSize = CGSize(width: 393, height: 852)  // iPhone 15/16
  private static let maxZoom: CGFloat = 1.6

  static func apply(to window: UIWindow, in scene: UIWindowScene) {
    guard scene.traitCollection.userInterfaceIdiom == .pad else { return }
    // From the screen, not the window, so it doesn't change on rotate/resize.
    let screen = scene.screen.bounds.size
    let fit = min(
      min(screen.width, screen.height) / phoneSize.width,
      max(screen.width, screen.height) / phoneSize.height
    )
    let zoom = min(maxZoom, max(1, fit))
    guard zoom > 1 else { return }

    let size = scene.coordinateSpace.bounds.size
    window.transform = CGAffineTransform(scaleX: zoom, y: zoom)
    window.bounds = CGRect(x: 0, y: 0, width: size.width / zoom, height: size.height / zoom)
    window.center = CGPoint(x: size.width / 2, y: size.height / 2)
    if #available(iOS 17.0, *) {
      // Draw at the zoomed resolution so text stays sharp.
      window.traitOverrides.displayScale = scene.screen.scale * zoom
    }
  }
}
