import Foundation
import CoreGraphics
import JavaScriptCore

/// Resources/cat.js を動かし、描画命令を受け取る。
/// 猫の動きと絵はすべて cat.js にあり、Swift側は入力を渡して命令を描くだけ。
final class CatEngine {
    private let context: JSContext
    private let tickFunction: JSValue
    private let inputFunction: JSValue
    private let setFunction: JSValue
    private let playFunction: JSValue
    private let commands: JSValue
    private let info: JSValue

    private(set) var x = 0.0
    private(set) var y = 0.0
    private(set) var reach = 110.0
    private(set) var framesPerSecond = 60.0
    private(set) var wantsMeow = false
    private(set) var path: [Double] = []
    private(set) var needsRedraw = false

    init?(source: String) {
        guard let context = JSContext() else { return nil }
        context.exceptionHandler = { _, error in
            NSLog("Paw Pointer: cat.js のエラー %@", error?.toString() ?? "不明")
        }
        context.evaluateScript(source)
        // 1コマの結果を配列でまとめて返し、SwiftとJSの行き来を減らす
        context.evaluateScript("""
        var __info = new Float64Array(6);
        function __tick(dt, x, y) {
          Neko.update(dt, x, y);
          __info[0] = Neko.draw(); __info[1] = Neko.x; __info[2] = Neko.y;
          __info[3] = Neko.reach; __info[4] = Neko.fps; __info[5] = Neko.takeSound();
        }
        function __input(type, value) { Neko.input(type, value); }
        function __set(key, value) { Neko.set(key, value); }
        function __play(name, seconds) { Neko.play(name, seconds); }
        var __buf = Neko.buf;
        """)
        guard let tick = context.objectForKeyedSubscript("__tick"), !tick.isUndefined,
              let input = context.objectForKeyedSubscript("__input"),
              let set = context.objectForKeyedSubscript("__set"),
              let play = context.objectForKeyedSubscript("__play"),
              let buf = context.objectForKeyedSubscript("__buf"), !buf.isUndefined,
              let info = context.objectForKeyedSubscript("__info") else { return nil }
        self.context = context
        tickFunction = tick
        inputFunction = input
        setFunction = set
        playFunction = play
        commands = buf
        self.info = info
    }

    func tick(dt: Double, pointer: CGPoint) {
        tickFunction.call(withArguments: [dt, Double(pointer.x), Double(pointer.y)])
        let result = numbers(in: info, count: 6)
        guard result.count == 6 else { return }
        x = result[1]
        y = result[2]
        let oldReach = reach, oldPath = path
        reach = result[3]
        framesPerSecond = result[4]
        wantsMeow = result[5] > 0
        path = numbers(in: commands, count: Int(result[0]))
        needsRedraw = reach != oldReach || path != oldPath
    }

    func input(_ type: String, _ value: Double = 0) { inputFunction.call(withArguments: [type, value]) }
    func set(_ key: String, _ value: Any) { setFunction.call(withArguments: [key, value]) }
    func play(_ name: String, seconds: Double = 4) { playFunction.call(withArguments: [name, seconds]) }

    /// Float64Array の中身を写す。ポインタは次のJS呼び出しまでしか使えないので、すぐに配列へ移す
    private func numbers(in value: JSValue, count: Int) -> [Double] {
        guard count > 0, let object = value.jsValueRef,
              let raw = JSObjectGetTypedArrayBytesPtr(context.jsGlobalContextRef, object, nil) else { return [] }
        let start = raw.assumingMemoryBound(to: Double.self)
        return Array(UnsafeBufferPointer(start: start, count: count))
    }

    /// 描画命令を描く。命令の意味は cat.js の先頭に書いてある。
    /// 重なった部品を1つの図形にまとめて描くと、線の交差の計算でとても遅くなる。
    /// 不透明な色なら1つずつ描いても見た目は同じなので、部品ごとに分けて描く
    func draw(in context: CGContext) {
        context.setLineJoin(.round)
        context.setLineCap(.round)
        var parts: [CGMutablePath] = []
        var i = 0
        let p = path
        func color(_ k: Int) -> CGColor {
            CGColor(srgbRed: CGFloat(p[k]), green: CGFloat(p[k + 1]), blue: CGFloat(p[k + 2]), alpha: CGFloat(p[k + 3]))
        }
        while i < p.count {
            let op = Int(p[i])
            i += 1
            switch op {
            case 0:
                parts.removeAll(keepingCapacity: true)
            case 1 where i + 1 < p.count:
                let part = CGMutablePath()
                part.move(to: CGPoint(x: p[i], y: p[i + 1]))
                parts.append(part)
                i += 2
            case 2 where i + 1 < p.count:
                parts.last?.addLine(to: CGPoint(x: p[i], y: p[i + 1]))
                i += 2
            case 4:
                parts.last?.closeSubpath()
            case 5 where i + 3 < p.count:
                context.setFillColor(color(i))
                paint(parts, in: context, opaque: p[i + 3] >= 1) { context.fillPath() }
                i += 4
            case 6 where i + 4 < p.count:
                context.setLineWidth(CGFloat(p[i]))
                context.setStrokeColor(color(i + 1))
                paint(parts, in: context, opaque: p[i + 4] >= 1) { context.strokePath() }
                i += 5
            default:
                return
            }
        }
    }

    /// 半透明の色は、重なりが濃く見えないようにまとめて描く
    private func paint(_ parts: [CGMutablePath], in context: CGContext, opaque: Bool, _ draw: () -> Void) {
        for part in parts {
            context.addPath(part)
            if opaque { draw() }
        }
        if !opaque { draw() }
    }
}
