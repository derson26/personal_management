package pt.personalmanagement.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Arrays;

/** A app web num WebView, com a ponte `PMNativo` (ver `app/utils/nativo.ts`). */
public class MainActivity extends Activity {
    private static final int PEDIDO_REGISTO = 1;
    private static final int PEDIDO_MICROFONE = 2;
    private static final int PEDIDO_FICHEIRO = 3;
    /** Se a página não chegar a atender, o ecrã da chamada não fica preso. */
    private static final long ESPERA_ATENDER_MS = 60_000;
    static volatile boolean aVista;

    private final Uri origem = Uri.parse(BuildConfig.URL_APP);
    private final Handler relogio = new Handler(Looper.getMainLooper());
    private final Runnable desistirDeAtender = this::terminouChamada;
    private FrameLayout raiz;
    private WebView web;
    private Ecra bloqueado;
    private View semLigacao;
    private PermissionRequest pedidoMicrofone;
    private ValueCallback<Uri[]> pedidoFicheiro;
    private volatile String aAtender;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        raiz = new FrameLayout(this);
        raiz.setBackgroundColor(getColor(R.color.fundo));
        ViewCompat.setOnApplyWindowInsetsListener(raiz, (v, i) -> {
            Insets m = i.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(m.left, m.top, m.right, m.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.fundo));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        // O toque e a voz de uma chamada começam sem um toque da pessoa.
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " PersonalManagementApp/" + BuildConfig.VERSION_NAME);
        web.addJavascriptInterface(new Ponte(), "PMNativo");
        web.setWebViewClient(new Navegacao());
        web.setWebChromeClient(new Permissoes());
        raiz.addView(web);
        setContentView(raiz);
        String url = tratar(getIntent());
        web.loadUrl(BuildConfig.URL_APP + (url == null ? "/" : url));
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        String url = tratar(i);
        if (url != null) avisarPagina("abrir", "caminho", url);
    }

    /** Devolve a página a abrir (só caminhos da própria app). */
    private String tratar(Intent i) {
        // Ao reabrir pelas apps recentes o Android repete a intenção: a chamada já passou.
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return null;
        String id = i.getStringExtra(Chamadas.EXTRA_ID);
        String url = i.getStringExtra(Chamadas.EXTRA_URL);
        // A atividade é exportada: outra app não consegue atender nem abrir o microfone.
        if ("atender".equals(i.getAction()) && Chamadas.estaATocar(id)) {
            aAtender = id;
            Chamadas.calar(this);
            mostrarSobreBloqueio(i.getStringExtra(Chamadas.EXTRA_NOME));
            relogio.postDelayed(desistirDeAtender, ESPERA_ATENDER_MS);
        }
        return url != null && url.startsWith("/mensagens") ? url : null;
    }

    // ---- Chamada com o telemóvel bloqueado -------------------------------------------

    /** Fala-se sem desbloquear, mas por cima da app: os dados não ficam à vista de quem pega no telemóvel. */
    private void mostrarSobreBloqueio(String nome) {
        KeyguardManager trinco = getSystemService(KeyguardManager.class);
        if (!trinco.isKeyguardLocked()) return;
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true);
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        tirarEcraBloqueado();
        bloqueado = new Ecra(this, nome, getString(R.string.a_estabelecer));
        bloqueado.botoes(this,
                Ecra.botao(this, R.string.desbloquear, R.color.neutro, () -> trinco.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                    @Override
                    public void onDismissSucceeded() {
                        sairDoBloqueio();
                    }
                })),
                Ecra.botao(this, R.string.desligar, R.color.desligar, () -> {
                    aAtender = null;
                    avisarPagina("desligar", null, null);
                    terminouChamada();
                }));
        raiz.addView(bloqueado.raiz, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void tirarEcraBloqueado() {
        if (bloqueado != null) raiz.removeView(bloqueado.raiz);
        bloqueado = null;
    }

    private void sairDoBloqueio() {
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(false);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        tirarEcraBloqueado();
    }

    private void terminouChamada() {
        relogio.removeCallbacks(desistirDeAtender);
        stopService(new Intent(this, EmChamadaService.class));
        if (bloqueado == null) return;
        // Primeiro sai da frente do ecrã bloqueado; só depois a app volta a ver-se.
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(false);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        if (getSystemService(KeyguardManager.class).isKeyguardLocked()) moveTaskToBack(true);
        else tirarEcraBloqueado();
    }

    @Override
    protected void onResume() {
        super.onResume();
        aVista = true;
        // Já desbloqueado (ex.: impressão digital): mostra a app.
        if (bloqueado != null && !getSystemService(KeyguardManager.class).isKeyguardLocked()) sairDoBloqueio();
        // A app aberta mostra e toca a chamada.
        Chamadas.calar(this);
    }

    @Override
    protected void onPause() {
        aVista = false;
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        relogio.removeCallbacksAndMessages(null);
        stopService(new Intent(this, EmChamadaService.class));
        web.destroy();
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    @SuppressLint("GestureBackNavigation")
    public void onBackPressed() {
        if (bloqueado != null) return;
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    // ---- Página ----------------------------------------------------------------------

    /** Evento `pm-nativo` na página. */
    private void avisarPagina(String tipo, String campo, String valor) {
        JSONObject d = new JSONObject();
        try {
            d.put("tipo", tipo);
            if (campo != null) d.put(campo, valor);
        } catch (JSONException e) {
            return;
        }
        runOnUiThread(() -> web.evaluateJavascript("window.dispatchEvent(new CustomEvent('pm-nativo',{detail:" + d + "}))", null));
    }

    private boolean daApp(Uri u) {
        return "https".equals(u.getScheme()) && origem.getAuthority() != null && origem.getAuthority().equals(u.getAuthority());
    }

    private class Navegacao extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest p) {
            Uri u = p.getUrl();
            if (!p.isForMainFrame() || daApp(u)) return false;
            // Nada de fora abre aqui dentro, onde teria acesso à ponte.
            if (Arrays.asList("https", "http", "mailto", "tel").contains(u.getScheme())) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (RuntimeException e) {
                    // nenhuma app o abre
                }
            }
            return true;
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest p, WebResourceError e) {
            if (!p.isForMainFrame() || semLigacao != null) return;
            Ecra ecra = new Ecra(MainActivity.this, getString(R.string.app_nome), getString(R.string.sem_ligacao));
            ecra.botoes(MainActivity.this, Ecra.botao(MainActivity.this, R.string.tentar, R.color.neutro, () -> {
                raiz.removeView(semLigacao);
                semLigacao = null;
                web.reload();
            }));
            semLigacao = ecra.raiz;
            raiz.addView(semLigacao);
            if (bloqueado != null) bloqueado.raiz.bringToFront();
        }
    }

    private class Permissoes extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest p) {
            boolean soMicrofone = p.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(p.getResources()[0]);
            if (!soMicrofone || !daApp(p.getOrigin())) {
                p.deny();
            } else if (tem(Manifest.permission.RECORD_AUDIO)) {
                p.grant(p.getResources());
            } else {
                if (pedidoMicrofone != null) pedidoMicrofone.deny();
                pedidoMicrofone = p;
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, PEDIDO_MICROFONE);
            }
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> resposta, FileChooserParams p) {
            if (pedidoFicheiro != null) pedidoFicheiro.onReceiveValue(null);
            pedidoFicheiro = resposta;
            try {
                startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PEDIDO_FICHEIRO);
            } catch (RuntimeException e) {
                pedidoFicheiro = null;
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent dados) {
        super.onActivityResult(pedido, resultado, dados);
        if (pedido != PEDIDO_FICHEIRO || pedidoFicheiro == null) return;
        pedidoFicheiro.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultado, dados));
        pedidoFicheiro = null;
    }

    private boolean tem(String autorizacao) {
        return checkSelfPermission(autorizacao) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean avisosAutorizados() {
        return getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    @Override
    public void onRequestPermissionsResult(int pedido, @NonNull String[] nomes, @NonNull int[] respostas) {
        super.onRequestPermissionsResult(pedido, nomes, respostas);
        if (pedido == PEDIDO_MICROFONE && pedidoMicrofone != null) {
            if (tem(Manifest.permission.RECORD_AUDIO)) pedidoMicrofone.grant(pedidoMicrofone.getResources());
            else pedidoMicrofone.deny();
            pedidoMicrofone = null;
        } else if (pedido == PEDIDO_REGISTO) {
            pedirEcraInteiro();
            obterRegisto();
        }
    }

    /** Android 14+: sem isto a chamada toca mas não abre o ecrã inteiro. */
    private void pedirEcraInteiro() {
        if (Build.VERSION.SDK_INT < 34 || !avisosAutorizados() || getSystemService(NotificationManager.class).canUseFullScreenIntent()) return;
        try {
            startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getPackageName())));
        } catch (RuntimeException e) {
            // este telemóvel não tem essa definição
        }
    }

    private void obterRegisto() {
        if (!avisosAutorizados()) avisarPagina("registo", "erro", "bloqueadas");
        else if (FirebaseApp.getApps(this).isEmpty()) avisarPagina("registo", "erro", "indisponivel");
        else FirebaseMessaging.getInstance().getToken().addOnCompleteListener(r -> {
                if (r.isSuccessful()) avisarPagina("registo", "token", r.getResult());
                else avisarPagina("registo", "erro", "falhou");
            });
    }

    /** Só a própria app a usa: nenhuma outra página abre neste WebView. */
    private class Ponte {
        @JavascriptInterface
        public boolean avisosAutorizados() {
            return MainActivity.this.avisosAutorizados();
        }

        /** Responde com o evento `registo`. Com `perguntar`, pede antes as autorizações. */
        @JavascriptInterface
        public void registar(boolean perguntar) {
            runOnUiThread(() -> {
                ArrayList<String> faltam = new ArrayList<>();
                if (Build.VERSION.SDK_INT >= 33 && !tem(Manifest.permission.POST_NOTIFICATIONS)) faltam.add(Manifest.permission.POST_NOTIFICATIONS);
                // Já, para não o pedir com o telemóvel bloqueado ao atender.
                if (!tem(Manifest.permission.RECORD_AUDIO)) faltam.add(Manifest.permission.RECORD_AUDIO);
                if (perguntar && !faltam.isEmpty()) requestPermissions(faltam.toArray(new String[0]), PEDIDO_REGISTO);
                else {
                    if (perguntar) pedirEcraInteiro();
                    obterRegisto();
                }
            });
        }

        /** Id da chamada atendida no ecrã do telemóvel (uma só vez). */
        @JavascriptInterface
        public String pedidoAtender() {
            String id = aAtender;
            aAtender = null;
            return id;
        }

        @JavascriptInterface
        public void faseChamada(String fase) {
            runOnUiThread(() -> {
                boolean emChamada = "a-estabelecer".equals(fase) || "em-curso".equals(fase);
                if (emChamada) {
                    relogio.removeCallbacks(desistirDeAtender);
                    if (bloqueado != null) bloqueado.estado.setText("em-curso".equals(fase) ? R.string.em_chamada : R.string.a_estabelecer);
                    if (tem(Manifest.permission.RECORD_AUDIO)) {
                        try {
                            startForegroundService(new Intent(MainActivity.this, EmChamadaService.class));
                        } catch (RuntimeException e) {
                            // já em segundo plano: a chamada continua enquanto o sistema deixar
                        }
                    }
                } else if ("terminada".equals(fase) || "livre".equals(fase)) terminouChamada();
            });
        }

        @JavascriptInterface
        public void fecharAvisos(String etiqueta) {
            getSystemService(NotificationManager.class).cancel(etiqueta, 2);
        }

        /** Guarda um ficheiro feito pela página ou, com `abrir`, abre-o noutra app (ex.: para imprimir). */
        @JavascriptInterface
        public void ficheiro(String nome, String tipo, String base64, boolean abrir) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String limpo = new File(nome).getName();
                if (abrir || Build.VERSION.SDK_INT < 29) abrirFicheiro(limpo, tipo, bytes);
                else {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, limpo);
                    v.put(MediaStore.Downloads.MIME_TYPE, tipo);
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri destino = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    try (OutputStream saida = getContentResolver().openOutputStream(destino)) {
                        saida.write(bytes);
                    }
                    mensagem(R.string.guardado);
                }
            } catch (Exception e) {
                mensagem(R.string.erro_ficheiro);
            }
        }

        private void abrirFicheiro(String nome, String tipo, byte[] bytes) throws java.io.IOException {
            File pasta = new File(getCacheDir(), "abertos");
            pasta.mkdirs();
            // Relatórios financeiros: não se acumulam no telemóvel.
            File[] antigos = pasta.listFiles();
            if (antigos != null) for (File f : antigos) f.delete();
            File f = new File(pasta, nome);
            try (OutputStream saida = new FileOutputStream(f)) {
                saida.write(bytes);
            }
            Uri u = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".ficheiros", f);
            startActivity(Intent.createChooser(new Intent(Intent.ACTION_VIEW).setDataAndType(u, tipo)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null));
        }

        private void mensagem(int texto) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, texto, Toast.LENGTH_LONG).show());
        }
    }
}
