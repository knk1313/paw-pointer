import Foundation
import CoreGraphics

/// 本物のカーソルを隠す・戻す。
///
/// macOSでは、手前にいないアプリはカーソルを隠せない。そこで、非公開の関数
/// CGSSetConnectionProperty で「裏にいても変更できる」設定にしてから隠す。
/// 関数が見つからない環境では何も起きず、猫と本物のカーソルが両方見える。
/// アプリが終わると(強制終了でも)、macOSが自動でカーソルを戻す。
enum SystemCursor {
    private typealias DefaultConnection = @convention(c) () -> Int32
    private typealias SetProperty = @convention(c) (Int32, Int32, CFString, CFBoolean) -> Int32
    private typealias IsVisible = @convention(c) () -> Int32

    private static var isHidden = false
    private static var prepared = false

    private static func symbol(_ name: String) -> UnsafeMutableRawPointer? {
        dlsym(UnsafeMutableRawPointer(bitPattern: -2), name) // -2 = RTLD_DEFAULT
    }

    private static func prepare() {
        guard !prepared else { return }
        prepared = true
        guard let a = symbol("_CGSDefaultConnection"), let b = symbol("CGSSetConnectionProperty") else {
            NSLog("Paw Pointer: カーソルを隠す関数が見つかりません")
            return
        }
        let connection = unsafeBitCast(a, to: DefaultConnection.self)()
        let setProperty = unsafeBitCast(b, to: SetProperty.self)
        _ = setProperty(connection, connection, "SetsCursorInBackground" as CFString, kCFBooleanTrue)
    }

    static func hide() {
        prepare()
        guard !isHidden else { return }
        isHidden = CGDisplayHideCursor(CGMainDisplayID()) == .success
    }

    static func show() {
        guard isHidden else { return }
        CGDisplayShowCursor(CGMainDisplayID())
        isHidden = false
    }

    /// カーソルが戻っていたら隠し直す。macOSは隠した回数を数えるので、1回戻してから隠して回数を1に保つ
    static func keepHidden() {
        if isHidden {
            guard let c = symbol("CGCursorIsVisible"), unsafeBitCast(c, to: IsVisible.self)() != 0 else { return }
            show()
        }
        hide()
    }
}
