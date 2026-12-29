package pt.personalmanagement.app;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.webkit.CookieManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.Person;

import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.UUID;

/** A chamada a tocar neste telemóvel (uma de cada vez). */
final class Chamadas {
    static final String EXTRA_ID = "chamada";
    static final String EXTRA_NOME = "nome";
    static final String EXTRA_URL = "url";
    private static final int AVISO = 1;
    /** Um pouco mais do que o servidor toca (45 s), se o aviso de fim se perder. */
    private static final long MAX_A_TOCAR_MS = 50_000;

    private static String aTocar;
    /** As últimas terminadas: o aviso de fim pode chegar antes do da chamada. */
    private static final ArrayDeque<String> terminadas = new ArrayDeque<>();
    static ChamadaActivity ecra;

    private Chamadas() {}

    @SuppressLint("MissingPermission")
    static synchronized void tocar(Context c, String id, String nome, String url) {
        if (id.equals(aTocar) || terminadas.contains(id)) return;
        aTocar = id;
        PendingIntent abrir = PendingIntent.getActivity(c, 1, preparar(new Intent(c, ChamadaActivity.class), id, nome, url)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent atender = PendingIntent.getActivity(c, 2, intencaoAtender(c, id, nome, url),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent recusar = PendingIntent.getBroadcast(c, 3, new Intent(c, RecusarReceiver.class).putExtra(EXTRA_ID, id),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification aviso = new NotificationCompat.Builder(c, App.CANAL_CHAMADAS)
                .setSmallIcon(R.drawable.ic_aviso)
                .setContentTitle(nome)
                .setContentText(c.getString(R.string.a_ligar_te))
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setOngoing(true)
                .setTimeoutAfter(MAX_A_TOCAR_MS)
                .setContentIntent(abrir)
                .setFullScreenIntent(abrir, true)
                .setStyle(NotificationCompat.CallStyle.forIncomingCall(new Person.Builder().setName(nome).setImportant(true).build(), recusar, atender))
                .build();
        // O som repete-se até alguém reagir, como numa chamada normal.
        aviso.flags |= Notification.FLAG_INSISTENT;
        c.getSystemService(NotificationManager.class).notify(AVISO, aviso);
    }

    static Intent intencaoAtender(Context c, String id, String nome, String url) {
        return preparar(new Intent(c, MainActivity.class).setAction("atender"), id, nome, url)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    private static Intent preparar(Intent i, String id, String nome, String url) {
        return i.putExtra(EXTRA_ID, id).putExtra(EXTRA_NOME, nome).putExtra(EXTRA_URL, url);
    }

    static synchronized boolean estaATocar(String id) {
        return id != null && id.equals(aTocar);
    }

    /** Cala o toque sem recusar (atendida, ou a app já está à vista e toca ela). */
    static synchronized void calar(Context c) {
        aTocar = null;
        c.getSystemService(NotificationManager.class).cancel(AVISO);
        if (ecra != null) ecra.finish();
    }

    /** Terminou, foi recusada ou atendida noutro dispositivo. */
    static synchronized void terminou(Context c, String id) {
        terminadas.add(id);
        if (terminadas.size() > 20) terminadas.poll();
        if (id.equals(aTocar)) calar(c);
    }

    /** Recusa no servidor com a sessão da app. Não usar na thread principal. */
    static void recusar(String id) {
        HttpURLConnection ligacao = null;
        try {
            ligacao = (HttpURLConnection) new URL(BuildConfig.URL_APP + "/api/chamadas/" + id + "/terminar").openConnection();
            ligacao.setRequestMethod("POST");
            ligacao.setConnectTimeout(8000);
            ligacao.setReadTimeout(8000);
            ligacao.setDoOutput(true);
            ligacao.setRequestProperty("Content-Type", "application/json");
            String cookies = CookieManager.getInstance().getCookie(BuildConfig.URL_APP);
            if (cookies != null) ligacao.setRequestProperty("Cookie", cookies);
            byte[] corpo = ("{\"cliente\":\"" + UUID.randomUUID() + "\"}").getBytes(StandardCharsets.UTF_8);
            ligacao.setFixedLengthStreamingMode(corpo.length);
            ligacao.getOutputStream().write(corpo);
            ligacao.getResponseCode();
        } catch (Exception e) {
            // Sem rede: quem liga desiste ao fim de 45 s.
        } finally {
            if (ligacao != null) ligacao.disconnect();
        }
    }
}
