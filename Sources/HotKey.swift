import Carbon.HIToolbox
import Foundation

extension Notification.Name {
    static let togglePause = Notification.Name("PawPointerTogglePause")
}

/// どのアプリを使っていても効くショートカット(⌃⌥C)。この方法は権限の許可がいらない
enum HotKey {
    private static var reference: EventHotKeyRef?

    static func register() {
        var type = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
            NotificationCenter.default.post(name: .togglePause, object: nil)
            return noErr
        }, 1, &type, nil, nil)
        let id = EventHotKeyID(signature: OSType(0x5041_5750), id: 1)
        RegisterEventHotKey(UInt32(kVK_ANSI_C), UInt32(controlKey | optionKey), id, GetApplicationEventTarget(), 0, &reference)
    }
}
