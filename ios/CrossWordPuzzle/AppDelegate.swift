import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import FirebaseCore

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  var window: UIWindow?

  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Firebase must be configured before any other Firebase call. Without
    // GoogleService-Info.plist in the bundle, configure() would crash, so the
    // app runs without analytics instead.
    if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
      FirebaseApp.configure()
    } else {
      NSLog("[Analytics] GoogleService-Info.plist missing; Firebase is disabled.")
    }

    RCTI18nUtil.sharedInstance().allowRTL(false)
    RCTI18nUtil.sharedInstance().forceRTL(false)

    hideRNScrollEdgeEffects()

    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    // The window is created by SceneDelegate: apps built with the current SDK
    // must adopt the UIScene life cycle or they fail to launch.
    return true
  }

  func application(
    _ application: UIApplication,
    configurationForConnecting connectingSceneSession: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let configuration = UISceneConfiguration(
      name: "Default Configuration",
      sessionRole: connectingSceneSession.role
    )
    configuration.delegateClass = SceneDelegate.self
    return configuration
  }
}

// iOS 26+ scroll edge effect blurs the top of RN scroll views until scrolled; RN core is prebuilt, so hide it here.
private func hideRNScrollEdgeEffects() {
  guard #available(iOS 26.0, *),
        let cls = NSClassFromString("RCTEnhancedScrollView"),
        let superImp = class_getMethodImplementation(UIScrollView.self, #selector(UIView.didMoveToWindow)) else { return }
  typealias DidMoveToWindow = @convention(c) (UIScrollView, Selector) -> Void
  let callSuper = unsafeBitCast(superImp, to: DidMoveToWindow.self)
  let block: @convention(block) (UIScrollView) -> Void = { scrollView in
    callSuper(scrollView, #selector(UIView.didMoveToWindow))
    scrollView.topEdgeEffect.isHidden = true
    scrollView.bottomEdgeEffect.isHidden = true
    scrollView.leftEdgeEffect.isHidden = true
    scrollView.rightEdgeEffect.isHidden = true
  }
  class_addMethod(cls, #selector(UIView.didMoveToWindow), imp_implementationWithBlock(block), "v@:")
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard
      let windowScene = scene as? UIWindowScene,
      let appDelegate = UIApplication.shared.delegate as? AppDelegate,
      let factory = appDelegate.reactNativeFactory
    else {
      return
    }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    appDelegate.window = window

    TabletZoom.apply(to: window, in: windowScene)  // before React Native lays out

    factory.startReactNative(
      withModuleName: "CrossWordPuzzle",
      in: window,
      launchOptions: nil
    )
  }

  func windowScene(
    _ windowScene: UIWindowScene,
    didUpdate previousCoordinateSpace: UICoordinateSpace,
    interfaceOrientation previousInterfaceOrientation: UIInterfaceOrientation,
    traitCollection previousTraitCollection: UITraitCollection
  ) {
    if let window { TabletZoom.apply(to: window, in: windowScene) }
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
