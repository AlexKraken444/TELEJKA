package app.telejka.air;

import android.app.*;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.os.*;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaPlayer;
import android.view.*;
import android.widget.*;
import android.text.InputFilter;
import java.util.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public final class Air extends Activity {
    static final UUID SERVICE=UUID.fromString("A239CEBB-C376-4733-9A2C-06D171E48AC8"),
        PIPE=UUID.fromString("3D19B3A1-263D-427D-A4F1-72AB17C59841"),
        CCC=UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    static final int BLUE=0xff087aca, WHITE=0xffffffff, NAVY=0xff113354, SKY=0xffedf8ff;
    final Handler ui=new Handler(Looper.getMainLooper());
    BluetoothAdapter adapter;
    LinearLayout root,body;
    ScrollView scroll;
    EditText nickname;
    String me;
    MediaPlayer sound;
    Link link;
    boolean pendingHost;
    final String[] permissions={"android.permission.BLUETOOTH_SCAN","android.permission.BLUETOOTH_CONNECT","android.permission.BLUETOOTH_ADVERTISE"};

    int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    GradientDrawable bg(int color){
        GradientDrawable g=new GradientDrawable();g.setColor(color);g.setCornerRadius(dp(20));return g;
    }
    LinearLayout box(int orientation){
        LinearLayout l=new LinearLayout(this);l.setOrientation(orientation);l.setGravity(Gravity.CENTER_HORIZONTAL);return l;
    }
    TextView label(String text,int size,int color){
        TextView t=new TextView(this);t.setText(text);t.setTextSize(size);t.setTextColor(color);t.setGravity(Gravity.CENTER);
        t.setPadding(dp(13),dp(13),dp(13),dp(13));return t;
    }
    TextView button(String title,Runnable run){
        TextView b=label(title,17,WHITE);b.setBackground(bg(BLUE));b.setOnClickListener(v->run.run());b.setMinHeight(dp(48));return b;
    }
    void add(View v){
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(10);body.addView(v,lp);
    }
    EditText field(String hint,int max){
        EditText t=new EditText(this);t.setBackground(bg(WHITE));t.setTextColor(NAVY);t.setHintTextColor(0xff517490);
        t.setHint(hint);t.setPadding(dp(16),dp(13),dp(16),dp(13));t.setFilters(new InputFilter[]{new InputFilter.LengthFilter(max)});return t;
    }
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        adapter=getSystemService(BluetoothManager.class).getAdapter();
        root=box(1);root.setBackgroundColor(SKY);
        getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((v,insets)->{
            android.graphics.Insets a=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.ime()|WindowInsets.Type.displayCutout());
            v.setPadding(a.left+dp(16),a.top+dp(6),a.right+dp(16),a.bottom+dp(12));return insets;
        });
        setContentView(root);
        sound=MediaPlayer.create(this,getResources().getIdentifier("message","raw",getPackageName()));
        home("");
    }
    void page(String title){
        root.removeAllViews();
        LinearLayout top=box(0);top.setGravity(Gravity.CENTER_VERTICAL);
        TextView brand=label(title,21,BLUE);brand.setSingleLine(true);brand.setTypeface(null,1);
        top.addView(brand,new LinearLayout.LayoutParams(0,-2,1));
        if(link!=null)top.addView(button("Закрыть",()->home("")));
        root.addView(top,-1,-2);
        body=box(1);scroll=new ScrollView(this);scroll.addView(body);
        root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
    }
    void home(String note){
        dispose();page("TelejkaAir");
        ImageView icon=new ImageView(this);icon.setImageResource(getApplicationInfo().icon);
        body.addView(icon,dp(100),dp(100));
        add(label("Чат по Bluetooth",24,NAVY));
        add(label("Два телефона рядом. Без Wi-Fi и интернета.",16,BLUE));
        nickname=field("Твоё имя",24);nickname.setSingleLine(true);nickname.setText(getPreferences(0).getString("name",""));add(nickname);
        add(button("Создать чат",()->begin(true)));
        TextView join=button("Найти рядом",()->begin(false));join.setBackground(bg(WHITE));join.setTextColor(BLUE);add(join);
        if(!note.isEmpty())add(label(note,15,0xff953344));
        add(label("Для связи с iPhone создай чат на iPhone. Держите приложения открытыми. При отключении сообщения исчезнут.",14,NAVY));
    }
    void begin(boolean host){
        me=nickname.getText().toString().trim();
        if(me.isEmpty()){nickname.setError("Введи имя");return;}
        getPreferences(0).edit().putString("name",me).apply();
        for(String p:permissions)if(checkSelfPermission(p)!=0){pendingHost=host;requestPermissions(permissions,42);return;}
        if(adapter==null||!adapter.isEnabled()){home("Включи Bluetooth и попробуй снова.");return;}
        link=new Link(host);page("TelejkaAir");
        try{link.start();}catch(RuntimeException e){home("Не удалось включить Bluetooth. Проверь разрешения.");}
    }
    @Override public void onRequestPermissionsResult(int code,String[] p,int[] results){
        super.onRequestPermissionsResult(code,p,results);
        if(code==42){for(String permission:permissions)if(checkSelfPermission(permission)!=0){home("Разреши доступ к устройствам поблизости.");return;}begin(pendingHost);}
    }
    void dispose(){Link old=link;link=null;if(old!=null)old.close();}
    @Override public void onDestroy(){dispose();if(sound!=null)sound.release();super.onDestroy();}
    @Override public void onBackPressed(){if(link!=null)home("");else super.onBackPressed();}

    final class Link {
        final boolean host;
        final Frames frames=new Frames();
        final Set<String> seen=new HashSet<>();
        final Map<UUID,TextView> pending=new HashMap<>();
        BluetoothGattServer server;
        BluetoothGatt gatt;
        BluetoothGattCharacteristic pipe;
        BluetoothDevice peer;
        BluetoothLeScanner scanner;
        BluetoothLeAdvertiser advertiser;
        boolean writing,chat,invited,subscribed;
        Link(boolean h){host=h;}
        void dispatch(Runnable r){
            ui.post(()->{if(link==this)try{r.run();}catch(Exception e){fail();}});
        }
        void fail(){if(link==this)home("Связь прервалась. Проверь сопряжение и подключись снова.");}
        void timeout(){ui.postDelayed(()->{if(link==this&&!chat)home("Нет ответа. Попробуй снова.");},90000);}
        void close(){
            try{
                if(scanner!=null)scanner.stopScan(scan);
                if(advertiser!=null)advertiser.stopAdvertising(ad);
                if(gatt!=null){gatt.disconnect();gatt.close();}
                if(server!=null){if(peer!=null)server.cancelConnection(peer);server.close();}
            }catch(RuntimeException ignored){}
        }
        void start(){
            if(!host){
                add(label("Поиск чатов рядом…",21,BLUE));
                add(label("Нажми «Создать чат» на другом телефоне и выбери его ниже.",15,NAVY));
                scanner=adapter.getBluetoothLeScanner();
                scanner.startScan(Collections.singletonList(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build()),new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),scan);
                timeout();return;
            }
            advertiser=adapter.getBluetoothLeAdvertiser();
            if(advertiser==null){home("Создай чат на другом устройстве, а здесь нажми «Найти рядом».");return;}
            server=getSystemService(BluetoothManager.class).openGattServer(Air.this,serverCb);
            BluetoothGattService svc=new BluetoothGattService(SERVICE,BluetoothGattService.SERVICE_TYPE_PRIMARY);
            pipe=new BluetoothGattCharacteristic(PIPE,BluetoothGattCharacteristic.PROPERTY_WRITE|BluetoothGattCharacteristic.PROPERTY_INDICATE,BluetoothGattCharacteristic.PERMISSION_WRITE_ENCRYPTED);
            pipe.addDescriptor(new BluetoothGattDescriptor(CCC,BluetoothGattDescriptor.PERMISSION_WRITE_ENCRYPTED|BluetoothGattDescriptor.PERMISSION_READ_ENCRYPTED));
            svc.addCharacteristic(pipe);
            if(!server.addService(svc)){fail();return;}
            add(label("Ждём собеседника",22,BLUE));
            add(label("На втором телефоне нажми «Найти рядом». Подтверди сопряжение на обоих устройствах.",16,NAVY));
        }
        final AdvertiseCallback ad=new AdvertiseCallback(){
            @Override public void onStartFailure(int error){dispatch(()->home("Создай чат на другом телефоне и выбери «Найти рядом» здесь."));}
        };
        final ScanCallback scan=new ScanCallback(){
            @Override public void onScanFailed(int code){dispatch(()->fail());}
            @Override public void onScanResult(int type,ScanResult result){dispatch(()->{
                BluetoothDevice d=result.getDevice();
                if(gatt!=null||!seen.add(d.getAddress()))return;
                String name=result.getScanRecord()==null?null:result.getScanRecord().getDeviceName();
                if(name==null)name=d.getName();
                add(button(name==null?"TelejkaAir рядом · "+seen.size():name,()->{
                    if(link!=Link.this||gatt!=null)return;
                    scanner.stopScan(scan);body.removeAllViews();
                    add(label("Подтверди сопряжение и дождись приглашения",17,NAVY));
                    gatt=d.connectGatt(Air.this,false,clientCb,BluetoothDevice.TRANSPORT_LE);
                    if(gatt==null)fail();
                }));
            });}
        };
        final BluetoothGattCallback clientCb=new BluetoothGattCallback(){
            @Override public void onConnectionStateChange(BluetoothGatt g,int status,int state){dispatch(()->{
                if(status!=0||state==0)fail();
                else if(state==2&&!g.discoverServices())fail();
            });}
            @Override public void onServicesDiscovered(BluetoothGatt g,int status){dispatch(()->{
                BluetoothGattService service=g.getService(SERVICE);
                if(status!=0||service==null){fail();return;}
                pipe=service.getCharacteristic(PIPE);
                if(pipe==null||!g.setCharacteristicNotification(pipe,true)){fail();return;}
                BluetoothGattDescriptor d=pipe.getDescriptor(CCC);
                d.setValue(BluetoothGattDescriptor.ENABLE_INDICATION_VALUE);
                if(!g.writeDescriptor(d))fail();
            });}
            @Override public void onDescriptorWrite(BluetoothGatt g,BluetoothGattDescriptor d,int status){dispatch(()->{
                if(status!=0){fail();return;}
                subscribed=true;packet("hello",me,UUID.randomUUID());
            });}
            @Override public void onCharacteristicWrite(BluetoothGatt g,BluetoothGattCharacteristic c,int status){dispatch(()->sent(status));}
            @Override public void onCharacteristicChanged(BluetoothGatt g,BluetoothGattCharacteristic c){
                byte[] data=c.getValue().clone();dispatch(()->read(data));
            }
        };
        final BluetoothGattServerCallback serverCb=new BluetoothGattServerCallback(){
            @Override public void onServiceAdded(int status,BluetoothGattService svc){dispatch(()->{
                if(status!=0){fail();return;}
                advertiser.startAdvertising(new AdvertiseSettings.Builder().setConnectable(true).setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY).build(),new AdvertiseData.Builder().addServiceUuid(new ParcelUuid(SERVICE)).build(),ad);
            });}
            @Override public void onConnectionStateChange(BluetoothDevice d,int status,int state){dispatch(()->{if(d.equals(peer)&&state==0)fail();});}
            @Override public void onDescriptorReadRequest(BluetoothDevice d,int id,int offset,BluetoothGattDescriptor desc){dispatch(()->server.sendResponse(d,id,0,0,d.equals(peer)?BluetoothGattDescriptor.ENABLE_INDICATION_VALUE:BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE));}
            @Override public void onDescriptorWriteRequest(BluetoothDevice d,int id,BluetoothGattDescriptor desc,boolean prepared,boolean respond,int offset,byte[] data){dispatch(()->{
                boolean ok=!prepared&&offset==0&&CCC.equals(desc.getUuid())&&(peer==null||d.equals(peer))&&Arrays.equals(data,BluetoothGattDescriptor.ENABLE_INDICATION_VALUE);
                if(respond)server.sendResponse(d,id,ok?0:3,0,null);
                if(ok){peer=d;subscribed=true;advertiser.stopAdvertising(ad);timeout();}
                else if(d.equals(peer))fail();
            });}
            @Override public void onCharacteristicWriteRequest(BluetoothDevice d,int id,BluetoothGattCharacteristic c,boolean prepared,boolean respond,int offset,byte[] data){dispatch(()->{
                boolean ok=d.equals(peer)&&PIPE.equals(c.getUuid())&&!prepared&&offset==0;
                if(respond)server.sendResponse(d,id,ok?0:3,0,null);
                if(ok)read(data);
            });}
            @Override public void onNotificationSent(BluetoothDevice d,int status){dispatch(()->{if(d.equals(peer))sent(status);});}
        };
        void packet(String kind,String text,UUID id){
            try{
                frames.queue(new JSONObject().put("kind",kind).put("text",text).put("id",id.toString()).toString());
                flush();
            }catch(Exception e){fail();}
        }
        void sent(int status){if(status!=0){fail();return;}writing=false;flush();}
        void flush(){
            if(writing||frames.outgoing.isEmpty())return;
            writing=true;pipe.setValue(frames.outgoing.remove());
            if(!(host?server.notifyCharacteristicChanged(peer,pipe,true):gatt.writeCharacteristic(pipe)))fail();
        }
        void read(byte[] frame){
            try{
                String data=frames.read(frame);if(data==null)return;
                JSONObject json=new JSONObject(data);
                String kind=json.getString("kind"),text=json.getString("text");
                UUID id=UUID.fromString(json.getString("id"));
                if(!subscribed)return;
                if(!chat&&host&&!invited&&kind.equals("hello")){
                    invited=true;body.removeAllViews();add(label(text+" хочет подключиться",19,NAVY));
                    add(button("Принять",()->{if(link==this){open(text);packet("accept",me,UUID.randomUUID());}}));
                    add(button("Отклонить",()->home("")));
                }else if(!chat&&!host&&kind.equals("accept"))open(text);
                else if(chat&&kind.equals("text")&&text.getBytes(StandardCharsets.UTF_8).length<=2000){
                    line(text,false,id);packet("ack","",id);
                    if(sound!=null){sound.seekTo(0);sound.start();}
                }else if(chat&&kind.equals("ack")){
                    TextView v=pending.remove(id);if(v!=null)v.append("  ✓");
                }
            }catch(Exception e){fail();}
        }
        void open(String person){
            chat=true;page(person+" · Bluetooth");
            LinearLayout row=box(0);row.setGravity(Gravity.CENTER_VERTICAL);
            EditText input=field("Сообщение",2000);input.setMaxLines(4);
            row.addView(input,new LinearLayout.LayoutParams(0,-2,1));
            row.addView(button("↑",()->{
                String text=input.getText().toString().trim();
                if(text.isEmpty())return;
                if(text.getBytes(StandardCharsets.UTF_8).length>2000){input.setError("Слишком длинное сообщение");return;}
                UUID id=UUID.randomUUID();input.setText("");line(text,true,id);packet("text",text,id);
            }));
            root.addView(row,-1,-2);
        }
        void line(String text,boolean mine,UUID id){
            TextView v=label(text+"\n"+android.text.format.DateFormat.format("HH:mm",System.currentTimeMillis()),16,mine?WHITE:NAVY);
            v.setGravity(Gravity.START);v.setMaxWidth((int)(getResources().getDisplayMetrics().widthPixels*.78));
            v.setBackground(bg(mine?BLUE:WHITE));v.setTextIsSelectable(true);
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,-2);lp.topMargin=dp(9);lp.gravity=mine?Gravity.END:Gravity.START;
            if(body.getChildCount()>=300)body.removeViewAt(0);
            body.addView(v,lp);if(mine)pending.put(id,v);
            scroll.post(()->scroll.fullScroll(View.FOCUS_DOWN));
        }
    }
}