import AppKit
import QuartzCore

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

/// 猫を描くレイヤー。中身が変わっても、前のコマから少しずつ切り替える動き(フェード)をしない
final class CatLayer: CALayer {
    var engine: CatEngine?

    override func action(forKey event: String) -> CAAction? { nil }

    override func draw(in context: CGContext) {
        guard let engine else { return }
        context.translateBy(x: bounds.midX, y: bounds.midY)
        context.scaleBy(x: 1, y: -1)
        engine.draw(in: context)
    }
}

final class CatView: NSView {
    private let catLayer = CatLayer()

    init(engine: CatEngine) {
        super.init(frame: NSRect(x: 0, y: 0, width: 220, height: 220))
        catLayer.engine = engine
        catLayer.isOpaque = false
        catLayer.needsDisplayOnBoundsChange = true
        catLayer.magnificationFilter = .nearest
        layer = catLayer
        wantsLayer = true
    }

    required init?(coder: NSCoder) { fatalError("使わない") }

    override func viewDidChangeBackingProperties() {
        super.viewDidChangeBackingProperties()
        catLayer.contentsScale = window?.backingScaleFactor ?? 2
        catLayer.setNeedsDisplay()
    }

    func redraw() { catLayer.setNeedsDisplay() }
}
