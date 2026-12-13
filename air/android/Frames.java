package app.telejka.air;
import java.io.ByteArrayOutputStream;
import java.util.ArrayDeque;
import java.nio.charset.StandardCharsets;

final class Frames {
    private final ByteArrayOutputStream partial = new ByteArrayOutputStream();
    final ArrayDeque<byte[]> outgoing = new ArrayDeque<>();
    void queue(String json){
        byte[] bytes=json.getBytes(StandardCharsets.UTF_8);
        if(bytes.length>16000 || outgoing.size()>1600) throw new IllegalStateException();
        // Compatible with the minimum BLE ATT MTU (23 bytes) and Swift Frames.
        for(int at=0;at<bytes.length;at+=19){
            int n=Math.min(19,bytes.length-at);
            byte[] frame=new byte[n+1];
            if(at+n==bytes.length)frame[0]=1;
            System.arraycopy(bytes,at,frame,1,n);
            outgoing.add(frame);
        }
    }
    String read(byte[] data){
        if(data==null||data.length<2||data.length>500||data[0]<0||data[0]>1||partial.size()+data.length>16000)
            throw new IllegalArgumentException();
        partial.write(data,1,data.length-1);
        if(data[0]==0)return null;
        String json=new String(partial.toByteArray(),StandardCharsets.UTF_8);
        partial.reset();
        return json;
    }
}