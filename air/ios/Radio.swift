import AVFoundation
import Foundation
import CoreBluetooth
import Combine

struct Line: Identifiable {
    let id: UUID
    let body: String
    let mine: Bool
    var delivered: Bool
    let time = Date()
}

struct Packet: Codable {
    let kind: String
    let text: String
    var id = UUID()
}

// Each write or indication carries a continuation byte and part of one JSON packet.
struct Frames {
    var partial = Data()
    static func split(_ packet: Packet, mtu: Int) throws -> [Data] {
        let bytes = try JSONEncoder().encode(packet)
        let size = max(1, min(500, mtu) - 1)
        return stride(from: 0, to: bytes.count, by: size).map { start in
            let end = min(start + size, bytes.count)
            return Data([end == bytes.count ? 1 : 0]) + bytes[start..<end]
        }
    }
    mutating func receive(_ frame: Data) throws -> Packet? {
        guard frame.count > 1, let flag = frame.first, flag <= 1,
              partial.count + frame.count <= 16000 else { throw CocoaError(.fileReadCorruptFile) }
        partial.append(frame.dropFirst())
        if flag == 0 { return nil }
        defer { partial.removeAll() }
        return try JSONDecoder().decode(Packet.self, from: partial)
    }
}

final class Radio: NSObject, ObservableObject, CBCentralManagerDelegate, CBPeripheralDelegate, CBPeripheralManagerDelegate {
    enum Phase { case home, hosting, searching, connecting, invite, waiting, chat }
    @Published var phase = Phase.home
    @Published var name = UserDefaults.standard.string(forKey:"airName") ?? ""
    @Published var peer = ""
    @Published var notice = ""
    @Published var lines: [Line] = []
    @Published var nearby: [UUID:String] = [:]
    @Published var room = ""
    private let service = CBUUID(string:"A239CEBB-C376-4733-9A2C-06D171E48AC8")
    private let pipe = CBUUID(string:"3D19B3A1-263D-427D-A4F1-72AB17C59841")
    private var central: CBCentralManager?
    private var server: CBPeripheralManager?
    private var devices: [UUID:CBPeripheral] = [:]
    private var device: CBPeripheral?
    private var client: CBCentral?
    private var upstream: CBCharacteristic?
    private var downstream: CBMutableCharacteristic?
    private var frames = Frames()
    private var queue: [Data] = []
    private var writing = false
    private var sound:AVAudioPlayer?
    private func ring(){
        if sound == nil, let url=Bundle.main.url(forResource:"message",withExtension:"mp3"){
            sound=try? AVAudioPlayer(contentsOf:url)
        }
        sound?.currentTime=0
        sound?.play()
    }
    private var timeout: Timer?

    func start(host: Bool) {
        stop()
        name = String(name.trimmingCharacters(in:.whitespacesAndNewlines).prefix(24))
        guard !name.isEmpty else { notice = "Введи имя"; return }
        UserDefaults.standard.set(name, forKey:"airName")
        if host {
            phase = .hosting
            room = "Air-" + String(Int.random(in:1000...9999))
            server = CBPeripheralManager(delegate:self, queue:nil)
        } else {
            phase = .searching
            central = CBCentralManager(delegate:self, queue:nil)
        }
    }
    func stop(_ message: String = "") {
        timeout?.invalidate()
        central?.delegate = nil
        server?.delegate = nil
        device?.delegate = nil
        if let c = central, c.state == .poweredOn {
            c.stopScan()
            if let d = device { c.cancelPeripheralConnection(d) }
        }
        if let s = server, s.state == .poweredOn { s.stopAdvertising(); s.removeAllServices() }
        server = nil; central = nil; device = nil; client = nil
        upstream = nil; downstream = nil; queue = []; writing = false
        frames = Frames(); devices = [:]; nearby = [:]; lines = []
        phase = .home; notice = message; peer = ""
    }
    private func deadline(_ seconds: TimeInterval = 45) {
        timeout?.invalidate()
        timeout = Timer.scheduledTimer(withTimeInterval:seconds,repeats:false) { [weak self] _ in
            self?.stop("Нет ответа. Подключись ещё раз.")
        }
    }
    private func ready(_ state: CBManagerState) -> Bool {
        if state == .poweredOn { return true }
        if state != .unknown {
            stop(state == .unauthorized ? "Разреши Bluetooth для TelejkaAir в настройках iPhone." : "Включи Bluetooth и попробуй снова.")
        }
        return false
    }
    func peripheralManagerDidUpdateState(_ s: CBPeripheralManager) {
        guard s === server, ready(s.state) else { return }
        let ch = CBMutableCharacteristic(type:pipe,properties:[.write,.indicate,.indicateEncryptionRequired],value:nil,permissions:[.writeable,.writeEncryptionRequired])
        downstream = ch
        let svc = CBMutableService(type:service,primary:true)
        svc.characteristics = [ch]
        s.add(svc)
    }
    func peripheralManager(_ s: CBPeripheralManager,didAdd svc: CBService,error: Error?) {
        guard s === server else { return }
        if error != nil { stop("Не удалось создать чат."); return }
        s.startAdvertising([CBAdvertisementDataServiceUUIDsKey:[service],CBAdvertisementDataLocalNameKey:room])
    }
    func peripheralManagerDidStartAdvertising(_ s: CBPeripheralManager,error: Error?) {
        if s === server && error != nil { stop("Не удалось открыть чат по Bluetooth.") }
    }
    func peripheralManager(_ s: CBPeripheralManager,central c: CBCentral,didSubscribeTo ch: CBCharacteristic) {
        guard s === server, client == nil,phase == .hosting else { return }
        client = c; s.stopAdvertising(); deadline()
    }
    func peripheralManager(_ s: CBPeripheralManager,central c: CBCentral,didUnsubscribeFrom ch: CBCharacteristic) {
        if s === server && c.identifier == client?.identifier { stop("Собеседник отключился.") }
    }
    func peripheralManager(_ s: CBPeripheralManager,didReceiveWrite requests:[CBATTRequest]) {
        guard let r = requests.first else {return}
        guard s === server,requests.count == 1,r.central.identifier == client?.identifier,
              r.characteristic.uuid == pipe,r.offset == 0,let data = r.value else {
            s.respond(to:r,withResult:.writeNotPermitted);return
        }
        s.respond(to:r,withResult:.success)
        receive(data)
    }
    func peripheralManagerIsReady(toUpdateSubscribers s: CBPeripheralManager) { if s === server { flush() } }

    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        guard c === central,ready(c.state) else {return}
        c.scanForPeripherals(withServices:[service])
    }
    func centralManager(_ c: CBCentralManager,didDiscover d: CBPeripheral,advertisementData:[String:Any],rssi RSSI:NSNumber) {
        guard c === central,phase == .searching else {return}
        devices[d.identifier] = d
        nearby[d.identifier] = advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? "TelejkaAir рядом"
    }
    func connect(_ id:UUID) {
        guard let d = devices[id],phase == .searching else {return}
        central?.stopScan();device = d;d.delegate = self;phase = .connecting
        central?.connect(d); deadline()
    }
    func centralManager(_ c:CBCentralManager,didConnect d:CBPeripheral) {
        if d === device { d.discoverServices([service]) }
    }
    func centralManager(_ c:CBCentralManager,didFailToConnect d:CBPeripheral,error:Error?) {
        if d === device {stop("Не удалось подключиться.")}
    }
    func centralManager(_ c:CBCentralManager,didDisconnectPeripheral d:CBPeripheral,error:Error?) {
        if d === device {stop("Соединение прервано.")}
    }
    func peripheral(_ d:CBPeripheral,didModifyServices invalidatedServices:[CBService]) {
        if d === device && invalidatedServices.contains(where:{$0.uuid == service}) {stop("Чат закрыт.")}
    }
    func peripheral(_ d: CBPeripheral,didDiscoverServices error:Error?) {
        guard d === device else {return}
        guard let svc = d.services?.first(where:{$0.uuid == service}) else {stop("Чат уже закрыт.");return}
        d.discoverCharacteristics([pipe],for:svc)
    }
    func peripheral(_ d:CBPeripheral,didDiscoverCharacteristicsFor svc:CBService,error:Error?) {
        guard d === device else {return}
        guard let ch = svc.characteristics?.first(where:{$0.uuid == pipe}) else {stop("Не найден канал связи.");return}
        upstream = ch; d.setNotifyValue(true,for:ch)
    }
    func peripheral(_ d:CBPeripheral,didUpdateNotificationStateFor ch:CBCharacteristic,error:Error?) {
        guard d === device else {return}
        guard error == nil,ch.isNotifying else {stop("Подтверди сопряжение на обоих iPhone.");return}
        phase = .waiting;enqueue(Packet(kind:"hello",text:name))
    }
    func peripheral(_ d:CBPeripheral,didUpdateValueFor ch:CBCharacteristic,error:Error?) {
        guard d === device else {return}
        if let data = ch.value,error == nil {receive(data)} else {stop("Ошибка приёма.")}
    }
    func peripheral(_ d:CBPeripheral,didWriteValueFor ch:CBCharacteristic,error:Error?) {
        guard d === device else {return}
        if error != nil {stop("Ошибка передачи. Подключись ещё раз.");return}
        writing = false;flush()
    }
    private func enqueue(_ packet:Packet) {
        let mtu = client?.maximumUpdateValueLength ?? device?.maximumWriteValueLength(for:.withResponse) ?? 20
        guard let batch = try? Frames.split(packet,mtu:mtu),queue.count+batch.count<2500 else {stop("Канал перегружен.");return}
        queue += batch;flush()
    }
    private func flush() {
        if let s=server,let ch=downstream,let c=client {
            while let head=queue.first {
                if !s.updateValue(head,for:ch,onSubscribedCentrals:[c]) {return}
                queue.removeFirst()
            }
        } else if let d=device,let ch=upstream,!writing,!queue.isEmpty {
            writing = true;d.writeValue(queue.removeFirst(),for:ch,type:.withResponse)
        }
    }
    func accept() {
        guard phase == .invite else {return}
        timeout?.invalidate();phase = .chat;enqueue(Packet(kind:"accept",text:name))
    }
    func send(_ text:String) {
        guard phase == .chat,!text.isEmpty,text.utf8.count<=2000 else {return}
        let msg = Packet(kind:"text",text:text)
        append(Line(id:msg.id,body:text,mine:true,delivered:false))
        enqueue(msg)
    }
    private func append(_ line:Line){
        if lines.count>=300 {lines.removeFirst()}
        lines.append(line)
    }
    private func receive(_ data:Data) {
        do {
            guard let msg = try frames.receive(data) else {return}
            switch msg.kind {
            case "hello" where phase == .hosting:
                peer = String(msg.text.prefix(24));phase = .invite;deadline()
            case "accept" where phase == .waiting:
                peer = String(msg.text.prefix(24));phase = .chat;timeout?.invalidate()
            case "text" where phase == .chat && msg.text.utf8.count<=2000:
                if !lines.contains(where:{$0.id == msg.id}) {
                    ring()
                    append(Line(id:msg.id,body:msg.text,mine:false,delivered:true))
                }
                enqueue(Packet(kind:"ack",text:"",id:msg.id))
            case "ack" where phase == .chat:
                if let i=lines.firstIndex(where:{$0.mine && $0.id == msg.id}) {lines[i].delivered=true}
            default: break
            }
        } catch {stop("Не удалось прочитать сообщение.")}
    }
}
