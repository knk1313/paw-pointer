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

/// ドット絵は決まった色だけでできている。コマが重なって見えると、中間の色の画素が増える
func countBlendedPixels(_ beforeFile: String, _ afterFile: String) -> (changed: Int, blended: Int) {
    guard let a = FileManager.default.contents(atPath: beforeFile), let b = FileManager.default.contents(atPath: afterFile),
          let before = NSBitmapImageRep(data: a), let after = NSBitmapImageRep(data: b) else { return (0, 0) }
    let hexes: [Int] = [0xffffff, 0x18181c, 0x303038, 0xffd21f, 0xffc928, 0xe23b3b, 0xf08a9b, 0x3f3f4a, 0xc8324a]
    var palette: [[CGFloat]] = []
    for hex in hexes {
        let red = CGFloat((hex >> 16) & 255) / 255
        let green = CGFloat((hex >> 8) & 255) / 255
        let blue = CGFloat(hex & 255) / 255
        palette.append([red, green, blue])
    }
    let screen = NSScreen.screens[0], scale = CGFloat(after.pixelsWide) / screen.frame.width, mouse = NSEvent.mouseLocation
    let cx = Int(mouse.x * scale), cy = Int((screen.frame.height - mouse.y) * scale), r = Int(110 * scale)
    var changed = 0, blended = 0
    for y in max(0, cy - r)..<min(after.pixelsHigh, cy + r) {
        for x in max(0, cx - r)..<min(after.pixelsWide, cx + r) {
            guard let p = before.colorAt(x: x, y: y)?.usingColorSpace(.sRGB), let q = after.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else { continue }
            let now: [CGFloat] = [q.redComponent, q.greenComponent, q.blueComponent]
            let old: [CGFloat] = [p.redComponent, p.greenComponent, p.blueComponent]
            var moved = false
            for i in 0..<3 where abs(now[i] - old[i]) > 0.03 { moved = true }
            if !moved { continue }
            changed += 1
            var pure = false
            for c in palette where abs(now[0] - c[0]) < 0.08 && abs(now[1] - c[1]) < 0.08 && abs(now[2] - c[2]) < 0.08 { pure = true }
            if !pure { blended += 1 }
        }
    }
    return (changed, blended)
}

let mode = CommandLine.arguments.dropFirst().first ?? "move"
if mode == "cursor" {
    let expected = CommandLine.arguments.dropFirst(2).first ?? "visible", actual = cursorState()
    print("本物のカーソル: \(actual)(期待: \(expected))")
    exit(actual == expected ? 0 : 1)
}
if mode == "click" {
    post(.leftMouseDown, CGPoint(x: 595, y: 300))
    post(.leftMouseUp, CGPoint(x: 595, y: 300))
    exit(0)
}
if mode == "blend" {
    let file = CommandLine.arguments.dropFirst(2).first ?? ""
    let pixels = countBlendedPixels("build/smoke/before.png", file)
    print("\(file): 変わった画素 \(pixels.changed)、中間の色の画素 \(pixels.blended)")
    if CommandLine.arguments.count > 3 {
        dump(file)
        if let data = FileManager.default.contents(atPath: file), let image = NSBitmapImageRep(data: data) {
            let mouse = NSEvent.mouseLocation, cx = Int(mouse.x), cy = Int(NSScreen.screens[0].frame.height - mouse.y)
            var seen: [String: Int] = [:]
            for y in (cy - 90)..<(cy + 60) {
                for x in (cx - 130)..<(cx + 30) {
                    guard x >= 0, y >= 0, x < image.pixelsWide, y < image.pixelsHigh, let c = image.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else { continue }
                    let key = String(format: "%02x%02x%02x", Int(c.redComponent * 255), Int(c.greenComponent * 255), Int(c.blueComponent * 255))
                    seen[key, default: 0] += 1
                }
            }
            print("色の数:", seen.sorted { $0.value > $1.value }.prefix(24).map { "\($0.key)=\($0.value)" }.joined(separator: " "))
        }
    }
    exit(0)
}
if mode == "colors" {
    let before = countCatColors("build/smoke/before.png"), after = countCatColors("build/smoke/click.png")
    print("猫の色(起動前):", before)
    print("猫の色(起動後):", after)
    let shown = !after.isEmpty && after.allSatisfy { $0.value > (before[$0.key] ?? 0) + 2 }
    let pixels = countBlendedPixels("build/smoke/before.png", "build/smoke/click.png")
    print("変わった画素 \(pixels.changed)、中間の色の画素 \(pixels.blended)")
    if pixels.blended * 20 > pixels.changed {
        print("コマが重なって見えています")
        exit(1)
    }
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
