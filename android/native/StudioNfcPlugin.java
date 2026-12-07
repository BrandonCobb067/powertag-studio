package studio.powertag.mobile;

import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.NfcA;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "StudioNfc")
public class StudioNfcPlugin extends Plugin implements NfcAdapter.ReaderCallback {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile NfcA tech;
    private PluginCall waiting;
    private volatile int generation = 0;
    private final Runnable timeout = () -> stop("NFC session timed out.");

    @PluginMethod public void availability(PluginCall call) {
        NfcAdapter a = NfcAdapter.getDefaultAdapter(getContext());
        JSObject result = new JSObject(); result.put("supported", a != null); result.put("enabled", a != null && a.isEnabled());
        call.resolve(result);
    }
    @PluginMethod public void begin(PluginCall call) {
        main.post(() -> {
            NfcAdapter a = NfcAdapter.getDefaultAdapter(getContext());
            if (a == null || !a.isEnabled()) { call.reject("NFC is unavailable or turned off."); return; }
            stop("Previous NFC session canceled.");
            waiting = call;
            try {
                a.enableReaderMode(getActivity(), this, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK, null);
                main.postDelayed(timeout, 60000);
            } catch (Exception e) { stop("Could not start NFC reader."); }
        });
    }
    @Override public void onTagDiscovered(Tag tag) {
        main.post(() -> {
            if (waiting == null || tech != null) return;
            NfcA candidate = NfcA.get(tag);
            if (candidate == null) { stop("Unsupported NFC technology. Use NTAG215 or PowerTag."); return; }
            tech = candidate;
            int epoch = generation;
            io.execute(() -> {
                try {
                    candidate.connect(); candidate.setTimeout(1500);
                    main.post(() -> {
                        if (epoch != generation || waiting == null) { try { candidate.close(); } catch(Exception ignored) {} return; }
                        PluginCall pending = waiting; waiting = null; pending.resolve();
                    });
                } catch (Exception e) { main.post(() -> { if(epoch == generation) stop("Could not connect to tag. Hold it still and scan again."); }); }
            });
        });
    }
    @PluginMethod public void transceive(PluginCall call) {
        final NfcA active = tech;
        final int epoch = generation;
        JSArray input = call.getArray("data");
        if (active == null || input == null || input.length() < 1 || input.length() > 32) { call.reject("No active tag or invalid command."); return; }
        byte[] command = new byte[input.length()];
        try { for(int i=0;i<command.length;i++){ int b=input.getInt(i); if(b<0||b>255)throw new Exception(); command[i]=(byte)b; } }
        catch(Exception e){call.reject("Invalid NFC command.");return;}
        io.execute(() -> {
            if(epoch != generation){call.reject("NFC session ended.");return;}
            try {
                byte[] reply = active.transceive(command);
                if(epoch != generation){call.reject("NFC session ended.");return;}
                JSArray bytes = new JSArray(); for(byte b:reply)bytes.put(b&255);
                JSObject result = new JSObject();result.put("data",bytes);call.resolve(result);
            } catch(Exception e) {call.reject("NFC communication failed. The tag may have moved.");}
        });
    }
    @PluginMethod public void end(PluginCall call){main.post(()->{stop("NFC session canceled.");call.resolve();});}
    private void stop(String message){
        generation++; main.removeCallbacks(timeout);
        if(waiting!=null){waiting.reject(message);waiting=null;}
        NfcA old=tech;tech=null;
        if(old!=null)try{old.close();}catch(Exception ignored){}
        NfcAdapter a=NfcAdapter.getDefaultAdapter(getContext());
        if(a!=null)try{a.disableReaderMode(getActivity());}catch(Exception ignored){}
    }
    @Override protected void handleOnPause(){main.post(()->stop("App left the foreground. NFC session ended."));}
    @Override protected void handleOnDestroy(){main.post(()->stop("App closed."));io.shutdown();network.shutdown();}
    private static boolean allowed(URI u){
        String host=u.getHost();
        return "https".equals(u.getScheme()) && u.getUserInfo()==null && (u.getPort()==-1||u.getPort()==443) && host!=null && (host.equals("drive.google.com")||host.equals("drive.usercontent.google.com")||host.endsWith(".googleusercontent.com"));
    }
    @PluginMethod public void download(PluginCall call){
        String url=call.getString("url");
        network.execute(()->{
            HttpURLConnection conn=null;
            try{
                URI uri=URI.create(url==null?"":url);
                for(int hop=0;hop<6;hop++){
                    if(!allowed(uri))throw new Exception("Only HTTPS Google Drive downloads are allowed.");
                    conn=(HttpURLConnection)uri.toURL().openConnection();
                    conn.setInstanceFollowRedirects(false);conn.setUseCaches(false);conn.setConnectTimeout(15000);conn.setReadTimeout(30000);conn.setRequestProperty("Cache-Control","no-store");
                    int code=conn.getResponseCode();
                    if(code>=300&&code<400){String location=conn.getHeaderField("Location");conn.disconnect();if(location==null)throw new Exception("Drive redirect missing.");uri=uri.resolve(location);continue;}
                    if(code!=200)throw new Exception("Library server returned HTTP " + code + ". Check your connection and access.");
                    if(conn.getContentLengthLong()>8*1024*1024)throw new Exception("Drive archive exceeds 8 MB.");
                    if(String.valueOf(conn.getContentType()).contains("text/html"))throw new Exception("Drive returned a sign-in or confirmation page. Check file sharing permissions.");
                    ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                    try(InputStream stream=conn.getInputStream()){
                        byte[] buffer=new byte[8192];int n;
                        while((n=stream.read(buffer))!=-1){if(bytes.size()+n>8*1024*1024)throw new Exception("Archive exceeds 8 MB.");bytes.write(buffer,0,n);}
                    }
                    JSObject result=new JSObject();result.put("data",Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP));call.resolve(result);return;
                }
                throw new Exception("Too many Drive redirects.");
            }catch(Exception e){call.reject(e.getMessage()==null?"Drive download failed.":e.getMessage());}
            finally{if(conn!=null)conn.disconnect();}
        });
    }
}
