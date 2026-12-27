import AppKit

/// 猫を描く透明なウィンドウ。クリックは素通りする
final class CatWindow: NSPanel {
    init(view: NSView) {
        super.init(contentRect: view.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        contentView = view
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        ignoresMouseEvents = true
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        animationBehavior = .none
        level = .screenSaver // メニューやDockより手前
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
    }

    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    // 画面の端やメニューバーの上にも動けるように、位置の自動調整を止める
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

/// 中身が変わっても、前の絵から少しずつ切り替える動き(フェード)をしないレイヤー
final class StillLayer: CALayer {
    override func action(forKey event: String) -> CAAction? { nil }
}

final class CatView: NSView {
    let engine: CatEngine

    init(engine: CatEngine) {
        self.engine = engine
        super.init(frame: NSRect(x: 0, y: 0, width: 220, height: 220))
        layerContentsRedrawPolicy = .onSetNeedsDisplay
        wantsLayer = true
    }

    required init?(coder: NSCoder) { fatalError("使わない") }

    override func makeBackingLayer() -> CALayer { StillLayer() }

    override var isFlipped: Bool { true } // yを下向きにして cat.js とそろえる
    override var isOpaque: Bool { false }

    override func draw(_ dirtyRect: NSRect) {
        guard let context = NSGraphicsContext.current?.cgContext else { return }
        context.clear(bounds)
        context.translateBy(x: bounds.midX, y: bounds.midY)
        engine.draw(in: context)
    }
}
