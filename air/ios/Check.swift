import Foundation
@main struct Check {
 static func main() throws {
    let packet = Packet(kind:"text",text:String(repeating:"Привет 👋",count:90))
    for mtu in [20,185,512] {
        var receiver = Frames()
        var received:Packet?
        for chunk in try Frames.split(packet,mtu:mtu) {
            precondition(chunk.count<=mtu)
            received = try receiver.receive(chunk)
        }
        precondition(received?.text==packet.text && received?.id==packet.id)
    }
    print("Packet round trip OK")
 }
}