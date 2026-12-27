import AppKit
import QuartzCore
import ServiceManagement

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var engine: CatEngine!
    private var view: CatView!
    private var window: CatWindow!
    private var link: CADisplayLink?
    private var statusItem: NSStatusItem!
    private var monitors: [Any] = []
    private var meow: NSSound?

    private var paused = false
    private var lastTime = 0.0
    private var lastPointer = CGPoint.zero
    private var leftButtonDown = false
    private var hasInput = false // 次のコマをすぐ描くかどうか
    private var volume: SystemVolume?
    private var launching: [String: Double] = [:] // 起動中のアプリと、始まった時刻

    private let defaults = UserDefaults.standard

    // MARK: 起動と終了

    func applicationDidFinishLaunching(_ notification: Notification) {
        defaults.register(defaults: ["coat": "black", "scale": 0.5, "mode": "follow", "style": "pixel", "dot": true, "sound": true, "sleepAfter": 30.0])
        guard let file = Bundle.main.url(forResource: "cat", withExtension: "js"),
              let source = try? String(contentsOf: file, encoding: .utf8),
              let engine = CatEngine(source: source) else {
            showAlert("cat.js を読み込めませんでした", "build.sh でアプリを作り直してください。")
            NSApp.terminate(nil)
            return
        }
        self.engine = engine
        if let file = Bundle.main.url(forResource: "meow", withExtension: "wav") {
            meow = NSSound(contentsOf: file, byReference: true)
        }
        view = CatView(engine: engine)
        window = CatWindow(view: view)
        applySettings()
        makeStatusItem()
        watchMouse()
        watchLaunches()

        volume = SystemVolume.read()
        let timer = Timer(timeInterval: 0.2, target: self, selector: #selector(watchSystem), userInfo: nil, repeats: true)
        RunLoop.main.add(timer, forMode: .common)

        let link = view.displayLink(target: self, selector: #selector(step(_:)))
        link.add(to: .main, forMode: .common) // メニューを開いているあいだも動かす
        self.link = link
        window.orderFrontRegardless()
        updateSystemCursor()
    }

    func applicationWillTerminate(_ notification: Notification) {
        SystemCursor.show()
    }

    // MARK: 毎コマの処理

    @objc private func step(_ link: CADisplayLink) {
        let now = CACurrentMediaTime()
        let pointer = pointerFromTop()
        let moved = pointer != lastPointer
        lastPointer = pointer
        // 描く時刻がまだなら、猫をポインタに付いて行かせるだけにする(高リフレッシュレートの画面でもなめらかに動く)
        let interval = 1 / (moved || hasInput ? 60 : engine.framesPerSecond)
        if now - lastTime < interval - 0.002 {
            if moved, defaults.string(forKey: "mode") == "replace" { placeWindow(x: Double(pointer.x), y: Double(pointer.y)) }
            return
        }
        hasInput = false
        let dt = lastTime == 0 ? 0 : now - lastTime
        lastTime = now

        engine.tick(dt: dt, pointer: pointer)
        if engine.wantsMeow, defaults.bool(forKey: "sound") {
            meow?.stop()
            meow?.play()
        }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        placeWindow(x: engine.x, y: engine.y)
        view.needsDisplay = true
        view.displayIfNeeded()
        CATransaction.commit()
    }

    /// 猫の基準の位置がウィンドウの中心に来るように置く
    private func placeWindow(x: Double, y: Double) {
        let r = engine.reach
        let top = Double(NSScreen.screens.first?.frame.maxY ?? 0)
        window.setFrame(NSRect(x: x - r, y: top - y - r, width: r * 2, height: r * 2), display: false)
    }

    /// macOSの座標は下が0なので、上が0になるように直す
    private func pointerFromTop() -> CGPoint {
        let p = NSEvent.mouseLocation
        return CGPoint(x: p.x, y: (NSScreen.screens.first?.frame.maxY ?? 0) - p.y)
    }

    // MARK: 入力

    private func watchMouse() {
        let mask: NSEvent.EventTypeMask = [
            .leftMouseDown, .rightMouseDown, .otherMouseDown,
            .leftMouseUp, .rightMouseUp, .otherMouseUp, .scrollWheel
        ]
        if let m = NSEvent.addGlobalMonitorForEvents(matching: mask, handler: { [weak self] event in self?.handle(event) }) { monitors.append(m) }
        if let m = NSEvent.addLocalMonitorForEvents(matching: mask, handler: { [weak self] event in self?.handle(event); return event }) { monitors.append(m) }
    }

    private func handle(_ event: NSEvent) {
        guard !paused else { return }
        hasInput = true
        switch event.type {
        case .leftMouseDown:
            leftButtonDown = true
            engine.input("down", 0)
        case .rightMouseDown: engine.input("down", 1)
        case .otherMouseDown: engine.input("down", 2)
        case .leftMouseUp: releaseLeftButton()
        case .scrollWheel:
            let delta = event.scrollingDeltaY
            if delta != 0 { engine.input("scroll", Double(event.hasPreciseScrollingDeltas ? delta : delta * 8)) }
        default: break
        }
    }

    private func releaseLeftButton() {
        leftButtonDown = false
        hasInput = true
        engine.input("up", 0)
    }

    private func watchLaunches() {
        let center = NSWorkspace.shared.notificationCenter
        center.addObserver(self, selector: #selector(willLaunch(_:)), name: NSWorkspace.willLaunchApplicationNotification, object: nil)
        center.addObserver(self, selector: #selector(didLaunch(_:)), name: NSWorkspace.didLaunchApplicationNotification, object: nil)
    }

    // 起動前はプロセス番号が決まっていないことがあるので、アプリのIDで見分ける
    private func appID(_ note: Notification) -> String? {
        (note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)?.bundleIdentifier
    }

    @objc private func willLaunch(_ note: Notification) {
        guard let id = appID(note) else { return }
        launching[id] = CACurrentMediaTime()
        engine.input("loading", 1)
    }

    @objc private func didLaunch(_ note: Notification) {
        guard let id = appID(note) else { return }
        launching[id] = nil
        if launching.isEmpty { engine.input("loading", 0) }
    }

    @objc private func watchSystem() {
        if leftButtonDown, NSEvent.pressedMouseButtons & 1 == 0 { releaseLeftButton() }
        let now = CACurrentMediaTime()
        if !launching.isEmpty {
            launching = launching.filter { now - $0.value < 10 }
            if launching.isEmpty { engine.input("loading", 0) }
        }
        let new = SystemVolume.read()
        // 出力先が変わっただけのときは鳴かない
        if !paused, let new, let old = volume, new.device == old.device, abs(new.level - old.level) > 0.001 {
            hasInput = true
            engine.input("volume")
        }
        volume = new
        if !paused, defaults.string(forKey: "mode") == "replace" { SystemCursor.keepHidden() }
    }

    // MARK: 設定

    private func applySettings() {
        engine.set("coat", defaults.string(forKey: "coat") ?? "black")
        engine.set("scale", defaults.double(forKey: "scale"))
        engine.set("mode", defaults.string(forKey: "mode") ?? "follow")
        engine.set("style", defaults.string(forKey: "style") ?? "pixel")
        engine.set("dot", defaults.bool(forKey: "dot"))
        engine.set("sleepAfter", defaults.double(forKey: "sleepAfter"))
    }

    private func updateSystemCursor() {
        if !paused, defaults.string(forKey: "mode") == "replace" { SystemCursor.hide() } else { SystemCursor.show() }
    }

    // MARK: メニュー

    private func makeStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        updateIcon()
        let menu = NSMenu()
        menu.autoenablesItems = false
        menu.delegate = self
        statusItem.menu = menu
    }

    private func updateIcon() {
        let image = NSImage(systemSymbolName: paused ? "pause.fill" : "cat.fill", accessibilityDescription: "Paw Pointer")
            ?? NSImage(systemSymbolName: "pawprint.fill", accessibilityDescription: "Paw Pointer")
        image?.isTemplate = true
        statusItem.button?.image = image
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        let pause = item(paused ? "再開" : "一時停止", #selector(togglePause))
        menu.addItem(pause)
        menu.addItem(.separator())
        menu.addItem(choices("見た目", key: "style", [("ドット絵", "pixel"), ("なめらか", "smooth")]))
        menu.addItem(choices("色", key: "coat", [("黒", "black"), ("茶トラ", "orange"), ("グレー", "gray"), ("白", "white")]))
        menu.addItem(choices("大きさ", key: "scale", [("小", 0.5), ("中", 0.7), ("大", 1.0), ("特大", 1.4)]))
        menu.addItem(choices("動き方", key: "mode", [("カーソルを猫に置き換える", "replace"), ("カーソルを追いかける", "follow")]))
        menu.addItem(choices("寝るまでの時間", key: "sleepAfter", [("15秒", 15.0), ("30秒", 30.0), ("1分", 60.0), ("5分", 300.0)]))
        menu.addItem(toggle("鳴き声", key: "sound"))
        menu.addItem(toggle("クリック位置に点を出す", key: "dot"))
        menu.addItem(.separator())

        let moves = NSMenu()
        for (title, name) in [("歩く", "walk"), ("走る", "run"), ("伸びをする", "stretch"), ("毛づくろい", "groom"), ("ごろん", "roll"),
                              ("鳴く", "meow"), ("回って転ぶ", "spin"), ("読み込み中", "load"), ("寝る", "sleep")] {
            let i = item(title, #selector(playMove(_:)))
            i.representedObject = name
            moves.addItem(i)
        }
        let movesItem = NSMenuItem(title: "動きを試す", action: nil, keyEquivalent: "")
        movesItem.submenu = moves
        movesItem.isEnabled = !paused
        menu.addItem(movesItem)
        menu.addItem(.separator())
        let login = item("ログイン時に開く", #selector(toggleLogin))
        switch SMAppService.mainApp.status {
        case .enabled: login.state = .on
        case .requiresApproval: login.state = .mixed
        default: login.state = .off
        }
        menu.addItem(login)
        menu.addItem(NSMenuItem(title: "Paw Pointer を終了", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
    }

    private func item(_ title: String, _ action: Selector) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: "")
        i.target = self
        return i
    }

    private func choices(_ title: String, key: String, _ list: [(String, Any)]) -> NSMenuItem {
        let parent = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        let sub = NSMenu()
        let now = defaults.object(forKey: key) as? NSObject
        for (name, value) in list {
            let i = item(name, #selector(choose(_:)))
            i.representedObject = [key, value] as [Any]
            i.state = (value as? NSObject) == now ? .on : .off
            sub.addItem(i)
        }
        parent.submenu = sub
        return parent
    }

    private func toggle(_ title: String, key: String) -> NSMenuItem {
        let i = item(title, #selector(flip(_:)))
        i.representedObject = key
        i.state = defaults.bool(forKey: key) ? .on : .off
        return i
    }

    @objc private func choose(_ sender: NSMenuItem) {
        guard let pair = sender.representedObject as? [Any], pair.count == 2, let key = pair[0] as? String else { return }
        defaults.set(pair[1], forKey: key)
        applySettings()
        updateSystemCursor()
    }

    @objc private func flip(_ sender: NSMenuItem) {
        guard let key = sender.representedObject as? String else { return }
        defaults.set(!defaults.bool(forKey: key), forKey: key)
        applySettings()
    }

    @objc private func playMove(_ sender: NSMenuItem) {
        guard let name = sender.representedObject as? String else { return }
        hasInput = true
        engine.play(name)
    }

    @objc private func togglePause() {
        paused.toggle()
        link?.isPaused = paused
        lastTime = 0
        if paused { window.orderOut(nil) } else { window.orderFrontRegardless() }
        leftButtonDown = false
        engine.input("reset")
        updateSystemCursor()
        updateIcon()
    }

    @objc private func toggleLogin() {
        let service = SMAppService.mainApp
        do {
            if service.status == .enabled {
                try service.unregister()
                return
            }
            if service.status != .requiresApproval { try service.register() }
        } catch {
            if service.status != .requiresApproval {
                showAlert("ログイン時に開く設定を変えられませんでした", error.localizedDescription)
                return
            }
        }
        if service.status == .requiresApproval {
            showAlert("システム設定での許可が必要です", "このあと開く「ログイン項目」で、Paw Pointerをオンにしてください。")
            SMAppService.openSystemSettingsLoginItems()
        }
    }

    private func showAlert(_ title: String, _ detail: String) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = detail
        NSApp.activate(ignoringOtherApps: true)
        alert.runModal()
    }
}
