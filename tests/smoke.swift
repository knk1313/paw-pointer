// 起動中のアプリを外から確かめる道具。マウスを動かしてクリックし、本物のカーソルが見えるかを出力する
import AppKit

typealias IsVisible = @convention(c) () -> Int32
func cursorVisible() -> String {
    guard let f = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGCursorIsVisible") else { return "不明" }
    return unsafeBitCast(f, to: IsVisible.self)() != 0 ? "見える" : "隠れている"
}
func post(_ type: CGEventType, _ p: CGPoint) {
    CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap)
}
let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
let cats = windows.filter { ($0[kCGWindowOwnerName as String] as? String ?? "").hasPrefix("Paw") }
print("アプリのウィンドウ:", cats.map { "\($0[kCGWindowLayer as String] ?? "") \($0[kCGWindowBounds as String] ?? "")" })
for i in 0..<60 {
    post(.mouseMoved, CGPoint(x: 300 + i * 5, y: 300))
    usleep(16_000)
}
post(.leftMouseDown, CGPoint(x: 595, y: 300))
post(.leftMouseUp, CGPoint(x: 595, y: 300))
print("マウスの位置:", NSEvent.mouseLocation)
print("本物のカーソル:", cursorVisible())
if cats.isEmpty { exit(1) }
