package pt.personalmanagement.app;

import android.app.Application;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;

public class App extends Application {
    static final String CANAL_CHAMADAS = "chamadas";
    static final String CANAL_MENSAGENS = "mensagens";
    static final String CANAL_EM_CHAMADA = "em-chamada";

    @Override
    public void onCreate() {
        super.onCreate();
        criarCanais();
        if (!BuildConfig.FIREBASE_APP.isEmpty()) {
            FirebaseApp.initializeApp(this, new FirebaseOptions.Builder()
                    .setProjectId(BuildConfig.FIREBASE_PROJETO)
                    .setApplicationId(BuildConfig.FIREBASE_APP)
                    .setApiKey(BuildConfig.FIREBASE_CHAVE)
                    .setGcmSenderId(BuildConfig.FIREBASE_REMETENTE)
                    .build());
        }
    }

    private void criarCanais() {
        NotificationManager gestor = getSystemService(NotificationManager.class);
        NotificationChannel chamadas = new NotificationChannel(CANAL_CHAMADAS, getString(R.string.canal_chamadas), NotificationManager.IMPORTANCE_HIGH);
        // O toque e o volume de chamada do próprio telemóvel.
        chamadas.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        chamadas.enableVibration(true);
        chamadas.setVibrationPattern(new long[]{0, 1000, 1000});
        gestor.createNotificationChannel(chamadas);
        gestor.createNotificationChannel(new NotificationChannel(CANAL_MENSAGENS, getString(R.string.canal_mensagens), NotificationManager.IMPORTANCE_HIGH));
        gestor.createNotificationChannel(new NotificationChannel(CANAL_EM_CHAMADA, getString(R.string.canal_em_chamada), NotificationManager.IMPORTANCE_LOW));
    }
}
