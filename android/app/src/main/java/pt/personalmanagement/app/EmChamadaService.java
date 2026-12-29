package pt.personalmanagement.app;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/** Mantém o microfone e o som da chamada com a app em segundo plano. */
public class EmChamadaService extends Service {
    @Override
    public int onStartCommand(Intent i, int flags, int idInicio) {
        PendingIntent abrir = PendingIntent.getActivity(this, 4, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification aviso = new NotificationCompat.Builder(this, App.CANAL_EM_CHAMADA)
                .setSmallIcon(R.drawable.ic_aviso)
                .setContentTitle(getString(R.string.em_chamada))
                .setOngoing(true)
                .setContentIntent(abrir)
                .build();
        try {
            ServiceCompat.startForeground(this, 3, aviso, android.os.Build.VERSION.SDK_INT >= 30 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0);
        } catch (RuntimeException e) {
            // Sem autorização do microfone ou já em segundo plano: a chamada segue com a app à vista.
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent i) {
        stopSelf();
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }
}
