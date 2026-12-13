import SwiftUI

@main struct Air: App {
    @StateObject private var radio = Radio()
    var body: some Scene { WindowGroup { AirView().environmentObject(radio).preferredColorScheme(.light) } }
}

private let blue = Color(red:0.02,green:0.44,blue:0.78)
private let sky = Color(red:0.87,green:0.95,blue:1)
private let ink = Color(red:0.06,green:0.2,blue:0.34)

struct AirView: View {
    @EnvironmentObject var r: Radio
    @State private var draft = ""
    @State private var confirm = false
    @FocusState private var typing: Bool
    var body: some View {
        VStack(spacing:0) {
            HStack(spacing:10) {
                Image(systemName:"paperplane.fill").foregroundColor(.white).padding(10).background(blue,in:Circle())
                if r.phase == .chat {
                    VStack(alignment:.leading) {
                        Text(r.peer).bold().lineLimit(1)
                        Text("Bluetooth · рядом").font(.caption).foregroundColor(blue)
                    }
                } else {
                    (Text("Telejka")+Text("Air").foregroundColor(blue)).font(.title2.bold())
                }
                Spacer()
                if r.phase != .home {
                    Button { if r.phase == .chat {confirm=true} else {r.stop()} } label:{
                        Image(systemName:"xmark").padding(12).background(sky,in:Circle())
                    }.accessibilityLabel("Закрыть")
                }
            }.padding().background(.white)
            if r.phase == .chat { chat } else {
                ScrollView {
                    VStack(spacing:18) {
                        ZStack {
                            Circle().fill(.white.opacity(0.5)).frame(width:176,height:176)
                            Circle().stroke(blue.opacity(0.16)).frame(width:140,height:140)
                            Circle().fill(LinearGradient(colors:[.cyan,blue],startPoint:.topLeading,endPoint:.bottomTrailing)).frame(width:104,height:104).shadow(color:blue.opacity(0.24),radius:18,y:8)
                            Image(systemName:"antenna.radiowaves.left.and.right").font(.system(size:42)).foregroundColor(.white)
                        }.padding(.top,22)
                        switch r.phase {
                        case .home:
                            Text("Чат рядом").font(.largeTitle.bold())
                            Text("Общайтесь между двумя iPhone по Bluetooth без интернета.").foregroundColor(.secondary)
                            TextField("Твоё имя",text:$r.name).padding().background(.white,in:RoundedRectangle(cornerRadius:18)).submitLabel(.done)
                            action("Создать чат","plus.bubble.fill"){r.start(host:true)}
                            action("Найти рядом","magnifyingglass",false){r.start(host:false)}
                            if !r.notice.isEmpty {Text(r.notice).foregroundColor(blue)}
                            Text("Держите приложение открытым на обоих устройствах. После отключения переписка исчезнет.").font(.footnote).foregroundColor(.secondary)
                        case .hosting:
                            Text(r.room).font(.largeTitle.bold().monospacedDigit())
                            Text("На втором iPhone нажми «Найти рядом» и выбери этот чат. Подтверди сопряжение, если попросит iOS.")
                            ProgressView()
                        case .searching:
                            Text("Чаты рядом").font(.title.bold())
                            if r.nearby.isEmpty {ProgressView();Text("На другом iPhone нажми «Создать чат».")}
                            ForEach(r.nearby.keys.sorted(by:{$0.uuidString<$1.uuidString}),id:\.self) { id in
                                action(r.nearby[id] ?? "TelejkaAir","bubble.left.fill"){r.connect(id)}
                            }
                        case .invite:
                            Text(r.peer).font(.title.bold())
                            Text("Хочет подключиться к чату")
                            action("Принять","checkmark"){r.accept()}
                            action("Отклонить","xmark",false){r.stop()}
                        default:
                            ProgressView()
                            Text(r.phase == .waiting ? "Ждём подтверждения" : "Подключаемся…")
                        }
                    }.multilineTextAlignment(.center).padding(24).frame(maxWidth:480).frame(maxWidth:.infinity)
                }.scrollDismissesKeyboard(.interactively)
            }
        }.background(LinearGradient(colors:[sky,.white],startPoint:.top,endPoint:.bottom).ignoresSafeArea())
        .foregroundColor(ink).tint(blue)
        .onChange(of:r.phase){_ in draft="";typing=false}
        .confirmationDialog("Переписка исчезнет",isPresented:$confirm,titleVisibility:.visible) {
            Button("Закрыть чат",role:.destructive){r.stop()}
            Button("Отмена",role:.cancel){}
        }
    }
    func action(_ label:String,_ icon:String,_ primary:Bool=true,_ run:@escaping ()->Void)->some View {
        Button(action:run) {
            Label(label,systemImage:icon).font(.headline).frame(maxWidth:.infinity).padding()
                .foregroundColor(primary ? .white : blue)
                .background(primary ? blue : Color.white,in:RoundedRectangle(cornerRadius:18))
        }
    }
    var chat: some View {
        VStack(spacing:0) {
            ScrollViewReader { reader in
                ScrollView {
                    LazyVStack(spacing:10) {
                        if r.lines.isEmpty { Text("Вы на связи").font(.footnote).foregroundColor(blue).padding() }
                        ForEach(r.lines) { line in
                            HStack {
                                if line.mine {Spacer(minLength:40)}
                                VStack(alignment:.trailing,spacing:4){
                                    Text(verbatim:line.body).textSelection(.enabled).frame(alignment:.leading)
                                    HStack(spacing:4) {
                                        Text(line.time,style:.time)
                                        if line.mine { Image(systemName:line.delivered ? "checkmark.circle.fill":"clock") }
                                    }.font(.caption2).opacity(0.8)
                                }.padding(12).foregroundColor(line.mine ? .white : ink)
                                .background(line.mine ? blue : Color.white,in:RoundedRectangle(cornerRadius:18))
                                .shadow(color:blue.opacity(0.08),radius:4,y:2)
                                if !line.mine {Spacer(minLength:40)}
                            }.id(line.id)
                        }
                    }.padding()
                }.scrollDismissesKeyboard(.interactively)
                .onChange(of:r.lines.last?.id) {id in if let id {withAnimation{reader.scrollTo(id,anchor:.bottom)}}}
            }
            if draft.utf8.count>2000 { Text("Сообщение слишком длинное").font(.caption).foregroundColor(.red) }
            HStack(alignment:.bottom){
                TextField("Сообщение",text:$draft,axis:.vertical).focused($typing).lineLimit(1...5).padding(12).background(sky,in:RoundedRectangle(cornerRadius:22))
                Button {
                    r.send(draft.trimmingCharacters(in:.whitespacesAndNewlines));draft=""
                } label:{Image(systemName:"arrow.up").bold().frame(width:44,height:44).foregroundColor(.white).background(blue,in:Circle())}
                .disabled(draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || draft.utf8.count>2000).accessibilityLabel("Отправить")
            }.padding(12).background(.white)
        }
    }
}
