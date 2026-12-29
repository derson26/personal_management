package pt.personalmanagement.app;

import android.annotation.SuppressLint;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/** Avisos do servidor (`server/lib/avisos-nativos.ts`), também com a app fechada. */
public class AvisosService extends FirebaseMessagingService {
    @Override
    public void onMessageReceived(@NonNull RemoteMessage mensagem) {
        Map<String, String> d = mensagem.getData();
        String id = d.get("chamada");
        String titulo = d.get("titulo");
        String url = d.get("url");
        if ("fim".equals(d.get("tipo")) && id != null) {
            Chamadas.terminou(this, id);
        } else if ("chamada".equals(d.get("tipo")) && idValido(id)) {
            // Com a app à vista, toca ela.
            if (!MainActivity.aVista) Chamadas.tocar(this, id, titulo == null ? "" : titulo, url);
        } else if (titulo != null) {
            mostrar(titulo, d.get("corpo"), url, d.get("etiqueta"));
        }
    }

    /** O id entra no endereço do pedido de recusar. */
    private static boolean idValido(String id) {
        return id != null && id.matches("[0-9a-f-]{36}");
    }

    @SuppressLint("MissingPermission")
    private void mostrar(String titulo, String corpo, String url, String etiqueta) {
        String tag = etiqueta == null ? "mensagens" : etiqueta;
        Intent abrir = new Intent(this, MainActivity.class).setAction("abrir").putExtra(Chamadas.EXTRA_URL, url)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getSystemService(NotificationManager.class).notify(tag, 2, new NotificationCompat.Builder(this, App.CANAL_MENSAGENS)
                .setSmallIcon(R.drawable.ic_aviso)
                .setContentTitle(titulo)
                .setContentText(corpo)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(PendingIntent.getActivity(this, tag.hashCode(), abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
                .build());
    }
}
