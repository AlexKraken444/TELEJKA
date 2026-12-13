package app.telejka.air;
import java.nio.charset.StandardCharsets;
public final class Check {
    public static void main(String[] args) {
        Frames f=new Frames();
        String json="{\"kind\":\"text\",\"text\":\""+"Привет 👋".repeat(90)+"\",\"id\":\"8C267F2C-7886-4E91-987F-A274F57FE5E7\"}";
        f.queue(json);
        String result=null;
        while(!f.outgoing.isEmpty()){
            byte[] frame=f.outgoing.remove();
            if(frame.length>20)throw new AssertionError();
            result=f.read(frame);
        }
        if(!json.equals(result))throw new AssertionError();
        byte[] raw=json.getBytes(StandardCharsets.UTF_8);
        for(int mtu:new int[]{20,185,512}){
            int size=Math.min(500,mtu)-1;
            for(int i=0;i<raw.length;i+=size){
                int n=Math.min(raw.length-i,size);
                byte[] chunk=new byte[n+1];
                if(n+i==raw.length)chunk[0]=1;
                System.arraycopy(raw,i,chunk,1,n);
                result=f.read(chunk);
            }
            if(!json.equals(result))throw new AssertionError();
        }
        System.out.println("PASS: packet assembly and UTF-8");
    }
}