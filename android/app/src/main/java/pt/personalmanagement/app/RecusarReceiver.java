package pt.personalmanagement.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Botão «Recusar» do aviso: não abre a app. */
public class RecusarReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String id = i.getStringExtra(Chamadas.EXTRA_ID);
        if (id == null) return;
        Chamadas.terminou(c, id);
        PendingResult fim = goAsync();
        new Thread(() -> {
            Chamadas.recusar(id);
            fim.finish();
        }).start();
    }
}
