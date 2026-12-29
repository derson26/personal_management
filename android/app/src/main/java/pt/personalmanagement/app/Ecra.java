package pt.personalmanagement.app;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Ecrã simples da chamada: quem é, o estado e dois botões em baixo. */
final class Ecra {
    final LinearLayout raiz;
    final TextView estado;

    Ecra(Activity a, String nome, String textoEstado) {
        int margem = dp(a, 32);
        raiz = new LinearLayout(a);
        raiz.setOrientation(LinearLayout.VERTICAL);
        raiz.setGravity(Gravity.CENTER_HORIZONTAL);
        raiz.setPadding(margem, dp(a, 96), margem, dp(a, 64));
        raiz.setBackgroundColor(a.getColor(R.color.fundo));
        // Nada do que está por trás recebe toques.
        raiz.setClickable(true);
        raiz.addView(texto(a, nome, 30, R.color.texto));
        estado = texto(a, textoEstado, 18, R.color.fraco);
        raiz.addView(estado);
        raiz.addView(new View(a), new LinearLayout.LayoutParams(1, 0, 1));
    }

    void botoes(Activity a, Button... botoes) {
        LinearLayout linha = new LinearLayout(a);
        for (Button b : botoes) {
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, dp(a, 64), 1);
            p.setMargins(dp(a, 8), 0, dp(a, 8), 0);
            linha.addView(b, p);
        }
        raiz.addView(linha, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
    }

    static Button botao(Activity a, int texto, int cor, Runnable acao) {
        Button b = new Button(a);
        b.setText(texto);
        b.setAllCaps(false);
        b.setTextSize(18);
        b.setTextColor(a.getColor(R.color.texto));
        GradientDrawable fundo = new GradientDrawable();
        fundo.setCornerRadius(dp(a, 32));
        fundo.setColor(ColorStateList.valueOf(a.getColor(cor)));
        b.setBackground(fundo);
        b.setOnClickListener(v -> acao.run());
        return b;
    }

    private static TextView texto(Activity a, String valor, int tamanho, int cor) {
        TextView t = new TextView(a);
        t.setText(valor);
        t.setTextSize(tamanho);
        t.setTextColor(a.getColor(cor));
        t.setGravity(Gravity.CENTER);
        t.setPadding(0, 0, 0, dp(a, 8));
        return t;
    }

    static int dp(Activity a, int valor) {
        return Math.round(valor * a.getResources().getDisplayMetrics().density);
    }
}
