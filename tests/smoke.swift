// 起動中のアプリを外から確かめる道具。マウスを動かしてクリックし、本物のカーソルが見えるかを出力する
import AppKit

typealias IsVisible = @convention(c) () -> Int32
func cursorState() -> String {
    guard let f = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGCursorIsVisible") else { return "unknown" }
    return unsafeBitCast(f, to: IsVisible.self)() != 0 ? "visible" : "hidden"
}
func post(_ type: CGEventType, _ p: CGPoint) {
    CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap)
}
/// 画面写真のうち、マウスのまわりに猫の色がどれだけあるかを数える
func countCatColors(_ file: String) -> [String: Int] {
    guard let data = FileManager.default.contents(atPath: file), let image = NSBitmapImageRep(data: data) else { return [:] }
    let scale = CGFloat(image.pixelsWide) / NSScreen.screens[0].frame.width
    let mouse = NSEvent.mouseLocation
    let center = CGPoint(x: mouse.x * scale, y: (NSScreen.screens[0].frame.height - mouse.y) * scale)
    let r = Int(110 * scale)
    var count = ["白フチ": 0, "目と点の黄色": 0, "首輪の赤": 0]
    for y in max(0, Int(center.y) - r)..<min(image.pixelsHigh, Int(center.y) + r) {
        for x in max(0, Int(center.x) - r)..<min(image.pixelsWide, Int(center.x) + r) {
            guard let c = image.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else { continue }
            let (red, green, blue) = (c.redComponent, c.greenComponent, c.blueComponent)
            if red > 0.9, green > 0.9, blue > 0.9 { count["白フチ"]! += 1 }
            if red > 0.9, green > 0.7, blue < 0.4 { count["目と点の黄色"]! += 1 }
            if red > 0.75, green < 0.4, blue < 0.4 { count["首輪の赤"]! += 1 }
        }
    }
    return count
}

func dump(_ file: String) {
    guard let data = FileManager.default.contents(atPath: file), let image = NSBitmapImageRep(data: data) else { return }
    let screen = NSScreen.screens[0], scale = CGFloat(image.pixelsWide) / screen.frame.width, mouse = NSEvent.mouseLocation
    print("画像 \(image.pixelsWide)x\(image.pixelsHigh) / 画面 \(screen.frame.size) / 倍率 \(screen.backingScaleFactor) / 画像の倍率 \(scale)")
    let cx = Int(mouse.x * scale), cy = Int((screen.frame.height - mouse.y) * scale), w = Int(64 * scale)
    for y in stride(from: cy - Int(44 * scale), to: cy + Int(30 * scale), by: 1) {
        var row = ""
        for x in (cx - w)..<(cx + Int(14 * scale)) {
            guard x >= 0, y >= 0, x < image.pixelsWide, y < image.pixelsHigh, let c = image.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else { row += " "; continue }
            let (r, g, b) = (c.redComponent, c.greenComponent, c.blueComponent)
            row += r > 0.9 && g > 0.9 && b > 0.9 ? "#" : r > 0.9 && g > 0.7 && b < 0.4 ? "y" : r > 0.75 && g < 0.4 && b < 0.4 ? "R" : r > 0.55 && g < 0.5 ? "r" : r + g + b < 0.5 ? "." : r + g + b > 2.2 ? "+" : "-"
        }
        print(row)
    }
}

let mode = CommandLine.arguments.dropFirst().first ?? "move"
if mode == "cursor" {
    let expected = CommandLine.arguments.dropFirst(2).first ?? "visible", actual = cursorState()
    print("本物のカーソル: \(actual)(期待: \(expected))")
    exit(actual == expected ? 0 : 1)
}
if mode == "colors" {
    let before = countCatColors("build/smoke/before.png"), after = countCatColors("build/smoke/click.png")
    print("猫の色(起動前):", before)
    print("猫の色(起動後):", after)
    let shown = !after.isEmpty && after.allSatisfy { $0.value > (before[$0.key] ?? 0) + 2 }
    dump("build/smoke/click.png")
    print(shown ? "猫が画面に出ています" : "猫が画面に見つかりません")
    exit(shown ? 0 : 1)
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
if cats.isEmpty { exit(1) }
