import AppKit
let src = try! String(contentsOfFile: "Resources/cat.js", encoding: .utf8)
let e = CatEngine(source: src)!
let c = CGContext(data: nil, width: 440, height: 440, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue)!
func ms(_ name: String, _ f: () -> Void) { let t = CACurrentMediaTime(); for _ in 0..<300 { f() }; print("BENCH", name, (CACurrentMediaTime() - t) / 300 * 1000, "ms") }
ms("tick初回") { e.tick(dt: 1/60, pointer: CGPoint(x: 400, y: 300)) }
ms("tick") { e.tick(dt: 1/60, pointer: CGPoint(x: 400, y: 300)) }
c.translateBy(x: 220, y: 220)
ms("draw 1x") { e.draw(in: c) }
c.scaleBy(x: 2, y: 2)
ms("draw 2x") { e.draw(in: c) }
var n: [Int: Int] = [:]
print("BENCH path", e.path.count)
