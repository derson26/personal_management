package pt.personalmanagement.app;

import android.app.Activity;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;

/** Ecrã inteiro da chamada a tocar, também com o telemóvel bloqueado. */
public class ChamadaActivity extends Activity {
    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        Chamadas.ecra = this;
        mostrar(getIntent());
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        mostrar(i);
    }

    private void mostrar(Intent i) {
        String id = i.getStringExtra(Chamadas.EXTRA_ID);
        String nome = i.getStringExtra(Chamadas.EXTRA_NOME);
        // Terminou antes de o ecrã abrir.
        if (!Chamadas.estaATocar(id)) {
            finish();
            return;
        }
        Ecra ecra = new Ecra(this, nome, getString(R.string.a_ligar_te));
        ecra.botoes(this,
                Ecra.botao(this, R.string.recusar, R.color.desligar, () -> {
                    sendBroadcast(new Intent(this, RecusarReceiver.class).putExtra(Chamadas.EXTRA_ID, id));
                    finish();
                }),
                Ecra.botao(this, R.string.atender, R.color.atender, () -> {
                    startActivity(Chamadas.intencaoAtender(this, id, nome, i.getStringExtra(Chamadas.EXTRA_URL)));
                    finish();
                }));
        setContentView(ecra.raiz);
    }

    @Override
    protected void onDestroy() {
        if (Chamadas.ecra == this) Chamadas.ecra = null;
        super.onDestroy();
    }
}
